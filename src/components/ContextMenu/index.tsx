import { useEffect, useRef, useLayoutEffect, useState } from 'react';
import {
  BookOpen, ExternalLink, FolderOpen, Pencil,
  Database, Image as ImageIcon, Share2,
  Check, Heart, Trash2, ChevronRight,
} from 'lucide-react';
import type { Kitap } from '../../types/kitap';

export type MenuAction =
  | 'oku'
  | 'sistemleAc'
  | 'klasorAc'
  | 'duzenle'
  | 'metaYenile'
  | 'metaKopyala'
  | 'metaYapistir'
  | 'metaDosyadan'
  | 'dosyayaYaz'
  | 'kapakSec'
  | 'kapakIndir'
  | 'kapakDosyadan'
  | 'paylasTelegram'
  | 'paylasForumHtml'
  | 'paylasForumBbcode'
  | 'okundu'
  | 'favori'
  | 'sil';

interface Props {
  x:                 number;
  y:                 number;
  kitap:             Kitap;
  kopyalananMetaAd?: string | null;
  onKapat:           () => void;
  onAction:          (action: MenuAction, kitap: Kitap) => void;
}

interface SubItemDef {
  action:      MenuAction;
  label:       string;
  dosyaGerek?: boolean;
  devreDisi?:  boolean;
  altMetin?:   string;
}

interface ItemDef {
  id:          string;
  action?:     MenuAction;
  label:       string | ((k: Kitap) => string);
  Icon:        React.ComponentType<{ size?: number; strokeWidth?: number }>;
  danger?:     boolean;
  separator?:  'before';
  dosyaGerek?: boolean;
  altOgeler?:  SubItemDef[];
}

const MENU_WIDTH = 246;
const SUBMENU_WIDTH = 208;

export default function ContextMenu({
  x,
  y,
  kitap,
  kopyalananMetaAd,
  onKapat,
  onAction,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusIdx, setFocusIdx] = useState(0);
  const [altMenuAcik, setAltMenuAcik] = useState<string | null>(null);
  const [pos, setPos] = useState({ x, y });
  const altSolAc = pos.x + MENU_WIDTH + SUBMENU_WIDTH + 12 > window.innerWidth;

  const dosyaVar = Boolean(kitap.dosyaYolu);

  const tumOgeler: ItemDef[] = [
    {
      id: 'oku',
      action: 'oku',
      Icon: BookOpen,
      label: kitap.dosyaTuru === 'epub' ? 'Kitabı oku' : 'Kitabı aç',
      dosyaGerek: true,
    },
    ...(kitap.dosyaTuru === 'epub' && dosyaVar
      ? [{
          id: 'sistemleAc',
          action: 'sistemleAc' as MenuAction,
          Icon: ExternalLink,
          label: 'Sistem uygulamasıyla aç',
          dosyaGerek: true,
        }]
      : []),
    {
      id: 'klasorAc',
      action: 'klasorAc',
      Icon: FolderOpen,
      label: 'Dosya konumunu aç',
      dosyaGerek: true,
    },
    {
      id: 'duzenle',
      action: 'duzenle',
      Icon: Pencil,
      label: 'Ayrıntılı kitap kartı',
    },
    {
      id: 'metaAltMenu',
      Icon: Database,
      label: 'Meta veri',
      separator: 'before',
      altOgeler: [
        { action: 'metaYenile',   label: 'Meta veriyi yenile' },
        { action: 'metaKopyala',  label: 'Meta veriyi kopyala' },
        {
          action: 'metaYapistir',
          label: 'Meta veriyi yapıştır',
          devreDisi: !kopyalananMetaAd,
          altMetin: kopyalananMetaAd ? `Kaynak: ${kopyalananMetaAd}` : 'Önce bir kitaptan kopyala',
        },
        { action: 'metaDosyadan', label: 'Meta veriyi dosyadan al', dosyaGerek: true },
        { action: 'dosyayaYaz',   label: 'Meta veriyi dosyaya yaz', dosyaGerek: true },
      ],
    },
    {
      id: 'kapakAltMenu',
      Icon: ImageIcon,
      label: 'Kapak',
      altOgeler: [
        { action: 'kapakSec',      label: 'Kapağı değiştir…' },
        { action: 'kapakIndir',    label: 'Kapağı otomatik yenile' },
        { action: 'kapakDosyadan', label: 'Kapağı dosyadan al', dosyaGerek: true },
      ],
    },
    {
      id: 'paylasAltMenu',
      Icon: Share2,
      label: 'Meta veri paylaş',
      altOgeler: [
        { action: 'paylasTelegram',    label: 'Telegram'     },
        { action: 'paylasForumHtml',   label: 'Forum HTML'   },
        { action: 'paylasForumBbcode', label: 'Forum BBCode' },
      ],
    },
    {
      id: 'okundu',
      action: 'okundu',
      Icon: Check,
      label: (k) => (k.okundu ? 'Okunmadı işaretle' : 'Okundu işaretle'),
      separator: 'before',
    },
    {
      id: 'favori',
      action: 'favori',
      Icon: Heart,
      label: (k) => (k.favori ? 'Seçkiden çıkar' : 'Seçkiye ekle'),
    },
    {
      id: 'sil',
      action: 'sil',
      Icon: Trash2,
      label: 'Katalogdan kaldır',
      separator: 'before',
      danger: true,
    },
  ];

  const gorunurOgeler = tumOgeler.filter((it) => !it.dosyaGerek || dosyaVar);

  useLayoutEffect(() => {
    if (!menuRef.current) return;
    const h = menuRef.current.offsetHeight;
    const adjX = x + MENU_WIDTH > window.innerWidth ? window.innerWidth - MENU_WIDTH - 8 : x;
    const adjY = y + h > window.innerHeight ? window.innerHeight - h - 8 : y;
    setPos({ x: Math.max(4, adjX), y: Math.max(4, adjY) });
  }, [x, y]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onKapat();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onKapat]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onKapat(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((i) => {
          const n = Math.min(i + 1, gorunurOgeler.length - 1);
          itemRefs.current[n]?.focus();
          return n;
        });
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((i) => {
          const n = Math.max(i - 1, 0);
          itemRefs.current[n]?.focus();
          return n;
        });
      }
      if (e.key === 'ArrowRight') {
        const aktif = gorunurOgeler[focusIdx];
        if (aktif?.altOgeler && aktif.altOgeler.length > 0) {
          setAltMenuAcik(aktif.id);
        }
      }
      if (e.key === 'ArrowLeft') {
        setAltMenuAcik(null);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onKapat, gorunurOgeler, focusIdx]);

  useEffect(() => {
    itemRefs.current[0]?.focus();
  }, []);

  return (
    <div
      ref={menuRef}
      className="interrupt-popover"
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: MENU_WIDTH,
        zIndex: 9999,
        background: 'var(--surface-inspector)',
        border: '1px solid var(--line-strong)',
        borderRadius: 'var(--radius-panel)',
        boxShadow: 'var(--shadow-float)',
        padding: 4,
        outline: 'none',
      }}
    >
      {/* Bağlam başlığı */}
      <div style={{
        padding: '6px 12px 8px',
        borderBottom: '1px solid var(--line-subtle)',
        marginBottom: 4,
      }}>
        <div style={{
          fontSize: 12,
          fontWeight: 500,
          color: 'var(--ink-primary)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {kitap.baslik}
        </div>
        {kitap.yazar.length > 0 && (
          <div style={{
            fontSize: 11,
            color: 'var(--ink-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            marginTop: 2,
          }}>
            {kitap.yazar.join(', ')}
          </div>
        )}
      </div>

      {gorunurOgeler.map((item, idx) => {
        const label = typeof item.label === 'function' ? item.label(kitap) : item.label;
        const Icon = item.Icon;
        const gorunurAlt = item.altOgeler?.filter((sub) => !sub.dosyaGerek || dosyaVar) ?? [];
        const altVar = gorunurAlt.length > 0;
        const altAcik = altVar && altMenuAcik === item.id;

        return (
          <div
            key={item.id}
            style={{ position: 'relative' }}
            onMouseEnter={() => {
              setFocusIdx(idx);
              itemRefs.current[idx]?.focus();
              setAltMenuAcik(altVar ? item.id : null);
            }}
            onMouseLeave={() => {
              if (altVar) setAltMenuAcik(null);
            }}
          >
            {item.separator === 'before' && idx > 0 && (
              <div style={{ height: 1, background: 'var(--line-subtle)', margin: '4px 0' }} />
            )}
            <button
              ref={(el) => { itemRefs.current[idx] = el; }}
              type="button"
              onClick={() => {
                if (altVar) {
                  setAltMenuAcik((v) => (v === item.id ? null : item.id));
                  return;
                }
                if (item.action) {
                  onAction(item.action, kitap);
                  onKapat();
                }
              }}
              style={{
                width: '100%',
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '0 10px',
                borderRadius: 'calc(var(--radius-panel) - 4px)',
                background: focusIdx === idx ? 'var(--surface-elevated)' : 'transparent',
                border: 'none',
                color: item.danger ? 'var(--status-danger)' : 'var(--ink-primary)',
                fontSize: 13,
                cursor: 'pointer',
                textAlign: 'left',
                outline: 'none',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 16, display: 'inline-flex', justifyContent: 'center', color: item.danger ? 'var(--status-danger)' : 'var(--ink-muted)' }}>
                  <Icon size={16} strokeWidth={1.5} />
                </span>
                <span>{label}</span>
              </span>
              {altVar && <ChevronRight size={14} strokeWidth={1.5} color="var(--ink-muted)" />}
            </button>

            {altAcik && (
              <div
                className="interrupt-popover"
                style={{
                  position: 'absolute',
                  top: -4,
                  ...(altSolAc ? { right: '100%', marginRight: 4 } : { left: '100%', marginLeft: 4 }),
                  width: SUBMENU_WIDTH,
                  background: 'var(--surface-inspector)',
                  border: '1px solid var(--line-strong)',
                  borderRadius: 'var(--radius-panel)',
                  boxShadow: 'var(--shadow-float)',
                  padding: 4,
                  zIndex: 10000,
                }}
              >
                {gorunurAlt.map((sub) => (
                  <button
                    key={sub.action}
                    type="button"
                    disabled={sub.devreDisi}
                    onClick={() => {
                      if (sub.devreDisi) return;
                      onAction(sub.action, kitap);
                      onKapat();
                    }}
                    onMouseEnter={(e) => {
                      if (!sub.devreDisi) e.currentTarget.style.background = 'var(--surface-elevated)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                    style={{
                      width: '100%',
                      display: 'block',
                      padding: '6px 10px',
                      borderRadius: 'calc(var(--radius-panel) - 4px)',
                      background: 'transparent',
                      border: 'none',
                      color: sub.devreDisi ? 'var(--ink-muted)' : 'var(--ink-primary)',
                      opacity: sub.devreDisi ? 0.55 : 1,
                      fontSize: 13,
                      cursor: sub.devreDisi ? 'default' : 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div>{sub.label}</div>
                    {sub.altMetin && (
                      <div style={{
                        fontSize: 10.5,
                        color: 'var(--ink-muted)',
                        marginTop: 1,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}>
                        {sub.altMetin}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
