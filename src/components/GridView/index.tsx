import { useRef, useState, useEffect, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import BookCard from '../BookCard';
import { useKitapStore } from '../../stores/kitapStore';
import type { Kitap } from '../../types/kitap';

interface Props {
  kitaplar:         Kitap[];
  bicimHaritasi?:   Map<number, ('epub' | 'pdf' | 'basili')[]>;
  onContextMenu:    (e: React.MouseEvent, kitap: Kitap) => void;
  minKartGenislik?: number;
}

const GAP = 18;

interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export default function GridView({ kitaplar, bicimHaritasi, onContextMenu, minKartGenislik = 148 }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [alanGenislik, setAlanGenislik] = useState(960);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const marqueeBasRef = useRef<{ x: number; y: number; ctrl: boolean; mevcut: number[] } | null>(null);

  const { seciliIdler, okunduToggle, favoriToggle, kitapSec, kitapAralikSec, cokluSecSet, kitapCiftTikla } = useKitapStore();
  const gorunenIdler = useMemo(() => kitaplar.map((k) => k.id), [kitaplar]);

  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 180) setAlanGenislik(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fareyle sürükleyerek dikdörtgen çoklu seçim (Marquee)
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const bas = marqueeBasRef.current;
      if (!bas) return;
      const dx = Math.abs(e.clientX - bas.x);
      const dy = Math.abs(e.clientY - bas.y);
      if (dx < 6 && dy < 6) return;

      const rect: MarqueeRect = { x1: bas.x, y1: bas.y, x2: e.clientX, y2: e.clientY };
      setMarquee(rect);

      const left = Math.min(rect.x1, rect.x2);
      const right = Math.max(rect.x1, rect.x2);
      const top = Math.min(rect.y1, rect.y2);
      const bottom = Math.max(rect.y1, rect.y2);

      const container = parentRef.current;
      if (!container) return;
      const kartlar = container.querySelectorAll<HTMLElement>('[data-book-id]');
      const kesisen: number[] = [];
      kartlar.forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
          const id = Number(node.dataset.bookId);
          if (!Number.isNaN(id)) kesisen.push(id);
        }
      });

      const yeni = bas.ctrl ? Array.from(new Set([...bas.mevcut, ...kesisen])) : kesisen;
      if (yeni.length > 0) cokluSecSet(yeni);
    };

    const onUp = () => {
      if (marqueeBasRef.current) {
        marqueeBasRef.current = null;
        setMarquee(null);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [cokluSecSet]);

  const { sutunSayisi, kartW } = useMemo(() => {
    const ic = Math.max(200, alanGenislik - 44);
    const w = Math.min(240, Math.max(96, Math.round(minKartGenislik)));
    const cols = Math.max(1, Math.floor((ic + GAP) / (w + GAP)));
    return { sutunSayisi: cols, kartW: w };
  }, [alanGenislik, minKartGenislik]);

  const satirSayisi = Math.ceil(kitaplar.length / sutunSayisi);
  const satirYukseklik = Math.round(kartW * 1.48) + 64;

  const virtualizer = useVirtualizer({
    count: satirSayisi,
    getScrollElement: () => parentRef.current,
    estimateSize: () => satirYukseklik,
    overscan: 4,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [satirYukseklik, sutunSayisi, virtualizer]);

  const onMouseDownBos = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-book-id]')) return;
    marqueeBasRef.current = {
      x: e.clientX,
      y: e.clientY,
      ctrl: e.ctrlKey || e.metaKey,
      mevcut: seciliIdler,
    };
  };

  return (
    <div
      ref={parentRef}
      onMouseDown={onMouseDownBos}
      style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', position: 'relative' }}
    >
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
        {virtualizer.getVirtualItems().map((vRow) => {
          const bas = vRow.index * sutunSayisi;
          const satirKitaplar = kitaplar.slice(bas, bas + sutunSayisi);
          return (
            <div
              key={vRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start}px)`,
                display: 'flex',
                gap: GAP,
              }}
            >
              {satirKitaplar.map((k) => (
                <div key={k.id} data-book-id={k.id}>
                  <BookCard
                    kitap={k}
                    bicimler={bicimHaritasi?.get(k.id)}
                    genislikPx={kartW}
                    secili={seciliIdler.includes(k.id)}
                    onSec={(e) => {
                      e.stopPropagation();
                      if (e.shiftKey) {
                        kitapAralikSec(k.id, gorunenIdler);
                      } else {
                        kitapSec(k.id, e.ctrlKey || e.metaKey);
                      }
                    }}
                    onTamDetay={() => kitapCiftTikla(k)}
                    onContextMenu={(e) => onContextMenu(e, k)}
                    onFavoriToggle={() => favoriToggle(k.id)}
                    onOkunduToggle={() => okunduToggle(k.id)}
                  />
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {marquee && (
        <div
          className="ekdg-marquee-box"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}
    </div>
  );
}
