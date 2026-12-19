import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Kitap } from '../../types/kitap';

type Katman = '' | 'Kitap' | 'Yazar' | 'Tür';

interface Props {
  inputRef:   React.RefObject<HTMLInputElement | null>;
  value:      string;
  onChange:   (v: string) => void;
  kitaplar:   Kitap[];
  onKitapSec: (id: number) => void;
  onTurSec:   (tur: string) => void;
}

interface Hit {
  katman: 'Kitap' | 'Yazar' | 'Tür';
  baslik: string;
  alt:    string;
  action: () => void;
}

const KATMANLAR: { id: Katman; label: string }[] = [
  { id: '',      label: 'Tümü'  },
  { id: 'Kitap', label: 'Kitap' },
  { id: 'Yazar', label: 'Yazar' },
  { id: 'Tür',   label: 'Tür'   },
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
  const [seciliIdx, setSeciliIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const q = value.trim();
  const ql = q.toLocaleLowerCase('tr-TR');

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
            alt: `${n} cilt`,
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
            alt: `${n} cilt`,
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
      return { kalan: ilk.baslik.slice(q.length), tam: ilk.baslik };
    }
    return null;
  }, [q, ql, sonuclar]);

  const panelAcik = focused;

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
      style={{
        flex: 1,
        maxWidth: 420,
        position: 'relative',
        height: 32,
      }}
    >
      <div
        style={{
          height: 32,
          padding: '0 8px 0 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'var(--surface-elevated)',
          border: `1px solid ${focused ? 'var(--line-strong)' : 'var(--line-subtle)'}`,
          borderRadius: 'var(--radius-control)',
          transition: 'border-color 140ms var(--yay-egri)',
        }}
      >
        <Search size={16} strokeWidth={1.5} color="var(--ink-muted)" style={{ flexShrink: 0 }} />

        {katman && (
          <button
            type="button"
            onClick={() => setKatman('')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              height: 20,
              padding: '0 6px',
              borderRadius: 'var(--radius-chip)',
              border: '1px solid var(--line-subtle)',
              fontSize: 12,
              fontWeight: 500,
              background: 'var(--surface-inspector)',
              color: 'var(--ink-primary)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <span>{katman}</span>
            <X size={12} strokeWidth={1.5} color="var(--ink-muted)" />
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
            placeholder={katman ? `${katman} ara` : 'Kitap veya yazar ara'}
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
              padding: 4,
              flexShrink: 0,
            }}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        ) : (
          <kbd
            className="catalog-mono"
            style={{
              fontSize: 11,
              padding: '2px 6px',
              borderRadius: 'var(--radius-chip)',
              border: '1px solid var(--line-subtle)',
              background: 'var(--surface-inspector)',
              color: 'var(--ink-muted)',
              pointerEvents: 'none',
              flexShrink: 0,
            }}
          >
            Ctrl+F
          </kbd>
        )}
      </div>

      {/* Sakin açılır kapsam ve hızlı sonuç paneli */}
      <div
        className={`interrupt-dropdown ${panelAcik ? 'open' : ''}`}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 36,
          zIndex: 60,
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: 'var(--shadow-float)',
          padding: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingBottom: sonuclar.length > 0 || q.length > 0 ? 8 : 0 }}>
          {KATMANLAR.map((k) => {
            const aktif = katman === k.id;
            return (
              <button
                key={k.label}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setKatman(k.id);
                  inputRef.current?.focus();
                }}
                style={{
                  height: 24,
                  padding: '0 8px',
                  borderRadius: 'var(--radius-chip)',
                  border: aktif ? '1px solid var(--line-strong)' : '1px solid transparent',
                  background: aktif ? 'var(--surface-elevated)' : 'transparent',
                  color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)',
                  fontSize: 12,
                  fontWeight: aktif ? 500 : 400,
                  cursor: 'pointer',
                }}
              >
                {k.label}
              </button>
            );
          })}
        </div>

        {(q.length > 0 || katman !== '') && (
          <div style={{ borderTop: '1px solid var(--line-subtle)', paddingTop: 8, maxHeight: 280, overflowY: 'auto' }}>
            {sonuclar.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '8px 4px', textAlign: 'center' }}>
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
                        padding: '8px',
                        borderRadius: 'var(--radius-control)',
                        border: 'none',
                        background: hi ? 'var(--surface-elevated)' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{
                          fontSize: 13,
                          fontWeight: 500,
                          color: 'var(--ink-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}>
                          {h.baslik}
                        </div>
                        <div style={{
                          fontSize: 12,
                          color: 'var(--ink-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          marginTop: 2,
                        }}>
                          {h.alt}
                        </div>
                      </div>
                      <span className="catalog-mono" style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                        {h.katman}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
