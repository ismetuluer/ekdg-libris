import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowUp, ArrowDown } from 'lucide-react';
import type { Kitap } from '../../types/kitap';
import { useGorunumStore } from '../../stores/gorunumStore';
import { useKitapStore } from '../../stores/kitapStore';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import { yilCikar } from '../../lib/kitapGruplama';
import FormatRozeti from '../FormatRozeti';
import SutunMenu from './SutunMenu';

const ROW_H = 40;
const MIN_COL = 50;

interface Props {
  kitaplar:       Kitap[];
  bicimHaritasi?: Map<number, ('epub' | 'pdf' | 'basili')[]>;
  onContextMenu:  (e: React.MouseEvent, kitap: Kitap) => void;
}

export default function ListView({ kitaplar, bicimHaritasi, onContextMenu }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);
  const {
    sutunlar, siralamaAnahtar, siralamaYon,
    siralamaGuncelle, sutunGuncelle, sutunlariSifirla,
  } = useGorunumStore();
  const { seciliIdler, kitaplariYukle, kitapSec, kitapAralikSec, kitapCiftTikla } = useKitapStore();
  const gorunenIdler = useMemo(() => kitaplar.map((k) => k.id), [kitaplar]);

  const gorunurSutunlar = sutunlar.filter((s) => s.gorunur);
  const gridTemplate = gorunurSutunlar.map((s) => `${s.genislik}px`).join(' ');

  const resizeRef = useRef<{ id: string; startX: number; startW: number } | null>(null);

  const onResizeStart = useCallback((e: React.MouseEvent, id: string, startW: number) => {
    e.preventDefault();
    resizeRef.current = { id, startX: e.clientX, startW };
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const yeniGenislik = Math.max(MIN_COL, r.startW + (e.clientX - r.startX));
      sutunGuncelle(r.id, { genislik: yeniGenislik });
    };
    const onUp = () => { resizeRef.current = null; };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  }, [sutunGuncelle]);

  const [sutunMenu, setSutunMenu] = useState<{ x: number; y: number } | null>(null);

  const handleSort = (anahtar: string) => {
    siralamaGuncelle(anahtar);
    kitaplariYukle();
  };

  const virtualizer = useVirtualizer({
    count: kitaplar.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_H,
    overscan: 20,
  });

  const hucreIcerigi = (kitap: Kitap, id: string) => {
    switch (id) {
      case 'kapak': {
        const palet = kitapSirtPaleti(kitap.id, kitap.sirtRengi);
        return kitap.kapakDosya ? (
          <img
            src={kitap.kapakDosya}
            alt=""
            loading="lazy"
            decoding="async"
            style={{ width: 24, height: 34, objectFit: 'cover', borderRadius: 2, display: 'block' }}
          />
        ) : (
          <div style={{ width: 24, height: 34, background: palet.bg, borderRadius: 2 }} />
        );
      }
      case 'baslik':
        return (
          <span style={{ fontWeight: 500, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {kitap.baslik}
          </span>
        );
      case 'yazar':
        return (
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ink-secondary)' }}>
            {kitap.yazar.join(', ') || '—'}
          </span>
        );
      case 'yayinevi':
        return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{kitap.yayinevi ?? '—'}</span>;
      case 'yayin_tarihi':
        return <span className="catalog-mono" style={{ fontSize: 12 }}>{yilCikar(kitap.yayin_tarihi) ?? '—'}</span>;
      case 'sayfa_sayisi':
        return <span className="catalog-mono" style={{ fontSize: 12 }}>{kitap.sayfa_sayisi ?? '—'}</span>;
      case 'dil':
        return <span>{kitap.dil ?? '—'}</span>;
      case 'tur':
        return (
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {kitap.tur.slice(0, 2).join(', ') || '—'}
          </span>
        );
      case 'puan':
        return (
          <span className="catalog-mono" style={{ fontSize: 12, color: kitap.puan != null ? 'var(--ink-primary)' : 'var(--ink-muted)', fontWeight: kitap.puan != null ? 500 : 400 }}>
            {kitap.puan != null ? kitap.puan.toFixed(2) : '—'}
          </span>
        );
      case 'dosya_turu': {
        const bicimler = bicimHaritasi?.get(kitap.id) ?? [kitap.dosyaTuru];
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {bicimler.map((b) => (
              <FormatRozeti key={b} tur={b} boyut={20} />
            ))}
          </div>
        );
      }
      case 'kaynak':
        return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{kitap.kaynak ?? '—'}</span>;
      case 'okundu':
        return (
          <div
            title={kitap.okundu ? 'Okundu' : 'Okunmadı'}
            style={{
              width: 8, height: 8, borderRadius: '50%',
              background: kitap.okundu ? 'var(--status-ok)' : 'var(--line-strong)',
            }}
          />
        );
      default:
        return null;
    }
  };

  const hizalama = (id: string): React.CSSProperties['justifyContent'] => {
    if (id === 'kapak' || id === 'okundu' || id === 'dosya_turu') return 'center';
    if (id === 'puan' || id === 'sayfa_sayisi' || id === 'yayin_tarihi') return 'flex-end';
    return 'flex-start';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: gridTemplate,
          flexShrink: 0,
          background: 'var(--surface-elevated)',
          borderBottom: '1px solid var(--line-strong)',
          userSelect: 'none',
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setSutunMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {gorunurSutunlar.map((sutun) => {
          const aktif = sutun.siralamaAnahtar === siralamaAnahtar;
          return (
            <div
              key={sutun.id}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: hizalama(sutun.id),
                gap: 4,
                padding: '0 10px',
                height: 36,
                fontSize: 12,
                fontWeight: 500,
                color: aktif ? 'var(--brand-accent)' : 'var(--ink-muted)',
                cursor: sutun.siralamaAnahtar ? 'pointer' : 'default',
                overflow: 'hidden',
              }}
              onClick={() => sutun.siralamaAnahtar && handleSort(sutun.siralamaAnahtar)}
            >
              {sutun.id !== 'kapak' && (
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {sutun.baslik}
                </span>
              )}
              {aktif && (
                siralamaYon === 'asc'
                  ? <ArrowUp size={12} color="var(--brand-accent)" />
                  : <ArrowDown size={12} color="var(--brand-accent)" />
              )}
              <div
                onMouseDown={(e) => onResizeStart(e, sutun.id, sutun.genislik)}
                onClick={(e) => e.stopPropagation()}
                style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 5, cursor: 'col-resize', zIndex: 1 }}
              />
            </div>
          );
        })}
      </div>

      <div ref={parentRef} style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', position: 'relative' }}>
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((vRow) => {
            const kitap = kitaplar[vRow.index];
            const secili = seciliIdler.includes(kitap.id);
            return (
              <div
                key={vRow.key}
                data-index={vRow.index}
                style={{
                  position: 'absolute',
                  top: 0,
                  transform: `translateY(${vRow.start}px)`,
                  width: '100%',
                  height: ROW_H,
                  display: 'grid',
                  gridTemplateColumns: gridTemplate,
                  alignItems: 'center',
                  borderBottom: '1px solid var(--line-subtle)',
                  cursor: 'pointer',
                  background: secili ? 'var(--surface-active)' : 'transparent',
                  transition: 'background-color 100ms',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.shiftKey) {
                    kitapAralikSec(kitap.id, gorunenIdler);
                  } else {
                    kitapSec(kitap.id, e.ctrlKey || e.metaKey);
                  }
                }}
                onDoubleClick={() => kitapCiftTikla(kitap)}
                onContextMenu={(e) => onContextMenu(e, kitap)}
                onMouseEnter={(e) => { if (!secili) e.currentTarget.style.background = 'var(--surface-hover)'; }}
                onMouseLeave={(e) => { if (!secili) e.currentTarget.style.background = 'transparent'; }}
              >
                {gorunurSutunlar.map((sutun) => (
                  <div
                    key={sutun.id}
                    style={{
                      padding: sutun.id === 'kapak' ? '0 6px' : '0 10px',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: hizalama(sutun.id),
                      height: '100%',
                      fontSize: 13,
                      color: 'var(--ink-muted)',
                    }}
                  >
                    {hucreIcerigi(kitap, sutun.id)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {sutunMenu && (
        <SutunMenu
          x={sutunMenu.x}
          y={sutunMenu.y}
          sutunlar={sutunlar}
          onSutunToggle={(id) => {
            const s = sutunlar.find((x) => x.id === id);
            if (s) sutunGuncelle(id, { gorunur: !s.gorunur });
          }}
          onSifirla={sutunlariSifirla}
          onKapat={() => setSutunMenu(null)}
        />
      )}
    </div>
  );
}
