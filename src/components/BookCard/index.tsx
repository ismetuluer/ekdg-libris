import { useState } from 'react';
import { Heart, Check } from 'lucide-react';
import type { Kitap } from '../../types/kitap';
import { useGorunumStore, type RozetPozisyonu } from '../../stores/gorunumStore';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import FormatRozeti from '../FormatRozeti';

interface Props {
  kitap:           Kitap;
  bicimler?:       ('epub' | 'pdf' | 'basili')[];
  genislikPx:      number;
  secili:          boolean;
  onSec:           (e: React.MouseEvent) => void;
  onTamDetay:      () => void;
  onContextMenu:   (e: React.MouseEvent) => void;
  onFavoriToggle:  () => void;
  onOkunduToggle:  () => void;
}

function rozetStili(poz: RozetPozisyonu): React.CSSProperties {
  switch (poz) {
    case 'sag-ust': return { top: 6, right: 6 };
    case 'sol-alt': return { bottom: 6, left: 6 };
    case 'sag-alt': return { bottom: 6, right: 6 };
    default:        return { top: 6, left: 6 };
  }
}

export default function BookCard({
  kitap,
  bicimler,
  genislikPx,
  secili,
  onSec,
  onTamDetay,
  onContextMenu,
  onFavoriToggle,
  onOkunduToggle,
}: Props) {
  const { rozetPozisyonu } = useGorunumStore();
  const [uzerinde, setUzerinde] = useState(false);
  const yukseklik = Math.round(genislikPx * 1.48);
  const palet = kitapSirtPaleti(kitap.id, kitap.sirtRengi);
  const gosterilenBicimler = bicimler && bicimler.length > 0 ? bicimler : [kitap.dosyaTuru];

  return (
    <div
      onClick={onSec}
      onDoubleClick={onTamDetay}
      onContextMenu={onContextMenu}
      style={{
        position: 'relative',
        width: genislikPx,
        cursor: 'pointer',
        userSelect: 'none',
        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
        transform: uzerinde ? 'translateY(-4px)' : 'translateY(0)',
      }}
      onMouseEnter={() => setUzerinde(true)}
      onMouseLeave={() => setUzerinde(false)}
    >
      {/* Kapak */}
      <div style={{
        position: 'relative',
        width: genislikPx,
        height: yukseklik,
        borderRadius: '2px 6px 6px 2px',
        overflow: 'hidden',
        background: palet.bg,
        color: palet.ink,
        outline: secili ? '2px solid var(--brand-accent)' : '1px solid var(--line-subtle)',
        outlineOffset: secili ? 2 : 0,
        boxShadow: uzerinde
          ? 'inset 5px 0 10px rgba(0,0,0,0.22), 0 10px 22px rgba(0,0,0,0.20)'
          : 'inset 5px 0 10px rgba(0,0,0,0.22), 0 5px 12px rgba(0,0,0,0.13)',
        transition: 'box-shadow 160ms ease',
      }}>
        {kitap.kapakDosya ? (
          <img
            src={kitap.kapakDosya}
            alt={kitap.baslik}
            loading="lazy"
            decoding="async"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <div style={{
            width: '100%', height: '100%', padding: '14px 12px',
            display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          }}>
            <div style={{ borderTop: `2px solid ${palet.band}`, paddingTop: 8 }}>
              <div style={{ fontSize: 10, opacity: 0.8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {kitap.yazar[0] ?? ''}
              </div>
              <div className="display-font" style={{
                fontSize: 14, fontWeight: 600, lineHeight: 1.25, marginTop: 4,
                display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden',
              }}>
                {kitap.baslik}
              </div>
            </div>
            <div className="tabular" style={{ fontSize: 10, opacity: 0.72, display: 'flex', justifyContent: 'space-between' }}>
              <span>{kitap.dosyaTuru === 'basili' ? 'Matbu' : kitap.dosyaTuru.toUpperCase()}</span>
              <span>{kitap.sayfa_sayisi ? `${kitap.sayfa_sayisi} s.` : ''}</span>
            </div>
          </div>
        )}

        {/* Resmi biçim rozetleri (birleşik kitaplarda EPUB + PDF yan yana) */}
        <div style={{ position: 'absolute', display: 'flex', gap: 3, alignItems: 'center', ...rozetStili(rozetPozisyonu) }}>
          {gosterilenBicimler.map((b) => (
            <FormatRozeti key={b} tur={b} boyut={22} />
          ))}
        </div>

        {/* Favori ve Okundu kontrolleri: yalnızca fare üstündeyken veya aktif işaretliyken göster */}
        {(uzerinde || kitap.favori || kitap.okundu) && (
          <div style={{
            position: 'absolute',
            top: 6,
            ...(rozetPozisyonu === 'sag-ust' ? { left: 6 } : { right: 6 }),
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}>
            {(uzerinde || kitap.favori) && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onFavoriToggle(); }}
                title={kitap.favori ? 'Seçkiden çıkar' : 'Seçkiye ekle'}
                style={{
                  width: 22, height: 22, borderRadius: '50%',
                  background: kitap.favori ? 'var(--brand-accent)' : 'rgba(20,18,16,0.68)',
                  color: '#FAF7F1', border: 'none', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Heart size={11} fill={kitap.favori ? 'currentColor' : 'none'} strokeWidth={1.8} />
              </button>
            )}
            {(uzerinde || kitap.okundu) && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onOkunduToggle(); }}
                title={kitap.okundu ? 'Okunmadı işaretle' : 'Okundu işaretle'}
                style={{
                  width: 22, height: 22, borderRadius: '50%',
                  background: kitap.okundu ? 'var(--status-ok)' : 'rgba(20,18,16,0.68)',
                  color: '#FAF7F1', border: 'none', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Check size={11} strokeWidth={2.2} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Alt metin */}
      <div style={{ paddingTop: 7 }}>
        <div style={{
          fontSize: 12.5,
          fontWeight: 600,
          color: 'var(--ink-primary)',
          lineHeight: 1.3,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}>
          {kitap.baslik}
        </div>
        <div style={{
          fontSize: 11,
          color: 'var(--ink-muted)',
          marginTop: 2,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}>
          {kitap.yazar.join(', ') || 'Yazar bilinmiyor'}
        </div>
      </div>
    </div>
  );
}
