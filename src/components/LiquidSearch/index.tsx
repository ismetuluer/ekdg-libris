import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Search, Tag, Users, X } from 'lucide-react';
import type { Kitap } from '../../types/kitap';

type Katman = '' | 'Kitap' | 'Yazar' | 'Tür';

interface Props {
  inputRef:     React.RefObject<HTMLInputElement | null>;
  value:        string;
  onChange:     (v: string) => void;
  kitaplar:     Kitap[];
  onKitapSec:   (id: number) => void;
  onTurSec:     (tur: string) => void;
}

interface Hit {
  katman: 'Kitap' | 'Yazar' | 'Tür';
  baslik: string;
  alt:    string;
  action: () => void;
}

const DAMLACIKLAR: { id: Exclude<Katman, ''>; label: string; Icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: 'Kitap', label: 'Kitaplar', Icon: BookOpen },
  { id: 'Yazar', label: 'Yazarlar', Icon: Users },
  { id: 'Tür',   label: 'Türler',   Icon: Tag },
];

export default function LiquidSearch({
  inputRef,
  value,
  onChange,
  kitaplar,
  onKitapSec,
  onTurSec,
}: Props) {
  const [katman, setKatman] = useState<Katman>('');
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dropletsOut, setDropletsOut] = useState(false);
  const [seciliIdx, setSeciliIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const q = value.trim();
  const ql = q.toLocaleLowerCase('tr-TR');

  // Boşken odaklanınca veya üzerine gelince katman damlacıkları yumuşakça belirir; yazarken geri erir
  useEffect(() => {
    if (q.length > 0 || katman !== '') {
      setDropletsOut(false);
      return;
    }
    if (!focused && !hovered) {
      setDropletsOut(false);
      return;
    }
    const t = window.setTimeout(() => setDropletsOut(true), 220);
    return () => window.clearTimeout(t);
  }, [focused, hovered, q, katman]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, []);

  const sonuclar = useMemo<Hit[]>(() => {
    if (!focused || (q.length === 0 && katman === '')) return [];
    const liste: Hit[] = [];
    const iste = (k: Exclude<Katman, ''>) => katman === '' || katman === k;

    if (iste('Kitap')) {
      for (const k of kitaplar) {
        if (!ql || k.baslik.toLocaleLowerCase('tr-TR').includes(ql)) {
          liste.push({
            katman: 'Kitap',
            baslik: k.baslik,
            alt: [k.yazar.join(', '), k.yayinevi].filter(Boolean).join(' · ') || k.dosyaTuru.toUpperCase(),
            action: () => {
              onKitapSec(k.id);
              setFocused(false);
            },
          });
          if (liste.length >= 6) break;
        }
      }
    }

    if (iste('Yazar')) {
      const yazarlar = new Map<string, number>();
      for (const k of kitaplar) {
        for (const y of k.yazar) {
          yazarlar.set(y, (yazarlar.get(y) ?? 0) + 1);
        }
      }
      Array.from(yazarlar.entries())
        .sort((a, b) => b[1] - a[1])
        .filter(([y]) => !ql || y.toLocaleLowerCase('tr-TR').includes(ql))
        .slice(0, 4)
        .forEach(([y, n]) => {
          liste.push({
            katman: 'Yazar',
            baslik: y,
            alt: `${n} kitap`,
            action: () => {
              onChange(y);
              setKatman('');
              setFocused(false);
            },
          });
        });
    }

    if (iste('Tür')) {
      const turler = new Map<string, number>();
      for (const k of kitaplar) {
        for (const t of k.tur) {
          turler.set(t, (turler.get(t) ?? 0) + 1);
        }
      }
      Array.from(turler.entries())
        .sort((a, b) => b[1] - a[1])
        .filter(([t]) => !ql || t.toLocaleLowerCase('tr-TR').includes(ql))
        .slice(0, 4)
        .forEach(([t, n]) => {
          liste.push({
            katman: 'Tür',
            baslik: t,
            alt: `${n} kitap`,
            action: () => {
              onTurSec(t);
              setKatman('');
              setFocused(false);
            },
          });
        });
    }

    return liste.slice(0, 8);
  }, [focused, q, ql, katman, kitaplar, onKitapSec, onChange, onTurSec]);

  useEffect(() => {
    setSeciliIdx(0);
  }, [q, katman]);

  const hayaletTamamlama = useMemo(() => {
    if (!q || sonuclar.length === 0) return null;
    const ilk = sonuclar[0];
    if (ilk.baslik.toLocaleLowerCase('tr-TR').startsWith(ql) && ilk.baslik.length > q.length) {
      return { kalan: ilk.baslik.slice(q.length), tam: ilk.baslik, katman: ilk.katman };
    }
    return null;
  }, [q, ql, sonuclar]);

  const sonuclarAcik = focused && (q.length > 0 || katman !== '');

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && q === '' && katman !== '') {
      setKatman('');
      return;
    }
    if ((e.key === 'Tab' || e.key === 'ArrowRight') && hayaletTamamlama) {
      e.preventDefault();
      onChange(hayaletTamamlama.tam);
      return;
    }
    if (e.key === 'ArrowDown' && sonuclar.length > 0) {
      e.preventDefault();
      setSeciliIdx((i) => (i + 1) % sonuclar.length);
      return;
    }
    if (e.key === 'ArrowUp' && sonuclar.length > 0) {
      e.preventDefault();
      setSeciliIdx((i) => (i - 1 + sonuclar.length) % sonuclar.length);
      return;
    }
    if (e.key === 'Enter' && sonuclar[seciliIdx]) {
      e.preventDefault();
      sonuclar[seciliIdx].action();
      return;
    }
    if (e.key === 'Escape') {
      if (q || katman) {
        onChange('');
        setKatman('');
      } else {
        setFocused(false);
        inputRef.current?.blur();
      }
    }
  };

  return (
    <div
      ref={wrapRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="rubber-search"
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 6,
        position: 'relative',
        height: 32,
      }}
    >
      {/* Tek gövdede aşağı genişleyen arama kapsülü */}
      <div style={{ position: 'relative', flex: 1, minWidth: 180, height: 32 }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            zIndex: 50,
            background: 'var(--surface-elevated)',
            border: `1px solid ${focused ? 'var(--brand-accent)' : 'var(--line-subtle)'}`,
            borderRadius: 'var(--radius-control)',
            boxShadow: sonuclarAcik ? '0 14px 36px rgba(0,0,0,0.22)' : 'none',
            transition: 'border-color 140ms ease, box-shadow 200ms ease',
          }}
        >
          <div style={{ height: 30, padding: '0 8px 0 10px', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Search size={14} strokeWidth={1.6} color="var(--ink-muted)" style={{ flexShrink: 0 }} />

            {katman && (
              <button
                type="button"
                onClick={() => setKatman('')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '2px 7px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: 11,
                  fontWeight: 600,
                  background: 'var(--surface-active)',
                  color: 'var(--brand-accent)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <span>{katman}</span>
                <X size={11} />
              </button>
            )}

            <div style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
              <input
                ref={inputRef}
                type="text"
                value={value}
                onFocus={() => setFocused(true)}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={katman ? `${katman} içinde ara` : 'Kitap, yazar, ISBN veya tür ara'}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  fontSize: 13,
                  color: 'var(--ink-primary)',
                  position: 'relative',
                  zIndex: 2,
                }}
              />
              {hayaletTamamlama && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    pointerEvents: 'none',
                    fontSize: 13,
                    whiteSpace: 'pre',
                    overflow: 'hidden',
                  }}
                >
                  <span style={{ visibility: 'hidden' }}>{value}</span>
                  <span style={{ color: 'var(--ink-muted)', opacity: 0.65 }}>{hayaletTamamlama.kalan}</span>
                </div>
              )}
            </div>

            {value || katman ? (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setKatman('');
                  inputRef.current?.focus();
                }}
                aria-label="Temizle"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--ink-muted)',
                  display: 'inline-flex',
                  padding: 2,
                  flexShrink: 0,
                }}
              >
                <X size={13} />
              </button>
            ) : (
              <kbd
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 3,
                  border: '1px solid var(--line-subtle)',
                  background: 'var(--surface-bg)',
                  color: 'var(--ink-muted)',
                  pointerEvents: 'none',
                  flexShrink: 0,
                }}
              >
                Ctrl+F
              </kbd>
            )}
          </div>

          {/* Aşağı doğru kesintisiz açılan canlı hızlı sonuçlar */}
          <div className={`interrupt-expand ${sonuclarAcik ? 'open' : ''}`}>
            <div>
              <div
                style={{
                  borderTop: '1px solid var(--line-subtle)',
                  padding: '6px',
                  maxHeight: 270,
                  overflowY: 'auto',
                }}
              >
                {sonuclar.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '10px 8px', textAlign: 'center' }}>
                    Eşleşen kayıt bulunamadı
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {sonuclar.map((h, idx) => {
                      const hi = idx === seciliIdx;
                      return (
                        <button
                          key={`${h.katman}-${h.baslik}-${idx}`}
                          type="button"
                          onMouseEnter={() => setSeciliIdx(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            h.action();
                          }}
                          style={{
                            width: '100%',
                            padding: '6px 9px',
                            borderRadius: 'calc(var(--radius-control) - 2px)',
                            border: 'none',
                            background: hi ? 'var(--surface-active)' : 'transparent',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              color: hi ? 'var(--brand-accent)' : 'var(--ink-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}>
                              {h.baslik}
                            </div>
                            <div style={{
                              fontSize: 11,
                              color: 'var(--ink-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}>
                              {h.alt}
                            </div>
                          </div>
                          <span style={{
                            fontSize: 10.5,
                            color: 'var(--ink-muted)',
                            flexShrink: 0,
                          }}>
                            {h.katman}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Yuvarlak simge damlacıkları: boşken odak/hover ile belirir, yazarken erir */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          overflow: 'hidden',
          gap: dropletsOut ? 4 : 0,
          maxWidth: dropletsOut ? DAMLACIKLAR.length * 36 : 0,
          opacity: dropletsOut ? 1 : 0,
          pointerEvents: dropletsOut ? 'auto' : 'none',
          transition: 'max-width 280ms var(--yay-egri), opacity 200ms ease, gap 280ms var(--yay-egri)',
          flexShrink: 0,
        }}
      >
        {DAMLACIKLAR.map((d) => {
          const Icon = d.Icon;
          return (
            <button
              key={d.id}
              type="button"
              title={`${d.label} içinde ara`}
              aria-label={d.label}
              onClick={() => {
                setKatman(d.id);
                setFocused(true);
                inputRef.current?.focus();
              }}
              className="lg-specular"
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: '1px solid var(--line-subtle)',
                background: 'var(--surface-elevated)',
                color: 'var(--brand-accent)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
                padding: 0,
              }}
            >
              <Icon size={14} strokeWidth={1.7} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
