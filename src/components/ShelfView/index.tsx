import { useRef, useState, useEffect, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Kitap } from '../../types/kitap';
import { useKitapStore } from '../../stores/kitapStore';
import { useGorunumStore, type SirtEtiketModu } from '../../stores/gorunumStore';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import { yilCikar } from '../../lib/kitapGruplama';
import FormatRozeti from '../FormatRozeti';

interface Props {
  kitaplar:      Kitap[];
  mod:           'karisik' | 'sirtlar';
  bicimHaritasi?: Map<number, ('epub' | 'pdf' | 'basili')[]>;
  onContextMenu: (e: React.MouseEvent, kitap: Kitap) => void;
}

type RafOge =
  | { tip: 'sirt'; kitap: Kitap; genislik: number; yukseklik: number; egik?: boolean }
  | { tip: 'kapak'; kitap: Kitap }
  | { tip: 'yigin'; kitaplar: Kitap[] };

interface RafSatiri {
  index:   number;
  ogeler:  RafOge[];
  adet:    number;
}

function sirtGenislikPx(sayfa: number | null): number {
  const s = sayfa && sayfa > 0 ? sayfa : 260;
  const w = Math.round(14 + Math.sqrt(s) * 1.22);
  return Math.max(20, Math.min(64, w));
}

function sirtYukseklikPx(k: Kitap): number {
  const seed = (k.id * 37 + (k.sayfa_sayisi ?? 240)) % 28;
  return 162 + seed;
}

/**
 * Tek satır otomatik ölçekleme: metin asla 2 satıra bölünmez;
 * sırt yüksekliğine sığacak şekilde en az 8.5px boyuta kadar dinamik küçülür.
 */
function sirtYaziBoyutu(metin: string, yukseklik: number, genislik: number, yazarVar: boolean): number {
  const maksBoyut = genislik >= 38 ? 12.5 : genislik >= 28 ? 11.2 : 10;
  const kullanilabilirUzunluk = Math.max(82, yukseklik - (yazarVar ? 54 : 28));
  const harfSayisi = Math.max(1, metin.length);
  const hesaplanan = kullanilabilirUzunluk / (harfSayisi * 0.56);
  const sonuc = Math.min(maksBoyut, Math.max(8.5, hesaplanan));
  return Math.round(sonuc * 10) / 10;
}

function sirtMetinHazirla(k: Kitap, etiketModu: SirtEtiketModu, genislik: number): {
  anaMetin: string;
  altYazar: string | null;
} {
  const yazarTam = k.yazar.join(', ');
  const yazarSoyad = k.yazar[0]?.split(' ').slice(-1)[0] ?? null;

  if (etiketModu === 'yazar') {
    return {
      anaMetin: yazarTam || k.baslik,
      altYazar: null,
    };
  }
  if (etiketModu === 'baslik-yazar') {
    return {
      anaMetin: k.baslik,
      altYazar: genislik >= 26 ? yazarSoyad : null,
    };
  }
  // Varsayılan: yalnızca kitap adı
  return {
    anaMetin: k.baslik,
    altYazar: null,
  };
}

function raflariPaketle(kitaplar: Kitap[], satirGenisligi: number, mod: 'karisik' | 'sirtlar'): RafSatiri[] {
  const kullanilabilir = Math.max(360, satirGenisligi - 72);
  const raflar: RafSatiri[] = [];
  let i = 0;
  let rafNo = 0;

  while (i < kitaplar.length) {
    const ogeler: RafOge[] = [];
    let kalan = kullanilabilir;
    let adet = 0;
    let kapakKullanildi = false;
    let yiginKullanildi = false;
    const kapakPozisyonu = (rafNo % 3) + 2;

    while (i < kitaplar.length) {
      const k = kitaplar[i];

      if (mod === 'karisik' && !kapakKullanildi && adet >= kapakPozisyonu && k.kapakDosya && kalan >= 144) {
        ogeler.push({ tip: 'kapak', kitap: k });
        kalan -= 144;
        adet += 1;
        kapakKullanildi = true;
        i += 1;
        continue;
      }

      if (
        mod === 'karisik' &&
        !yiginKullanildi &&
        rafNo % 2 === 0 &&
        adet >= 5 &&
        i + 1 < kitaplar.length &&
        kalan >= 156 &&
        kalan < 260
      ) {
        ogeler.push({ tip: 'yigin', kitaplar: [kitaplar[i], kitaplar[i + 1]] });
        kalan -= 156;
        adet += 2;
        yiginKullanildi = true;
        i += 2;
        continue;
      }

      const w = sirtGenislikPx(k.sayfa_sayisi);
      if (kalan < w + 4 && ogeler.length > 0) {
        break;
      }
      ogeler.push({
        tip: 'sirt',
        kitap: k,
        genislik: w,
        yukseklik: sirtYukseklikPx(k),
      });
      kalan -= w + 4;
      adet += 1;
      i += 1;
    }

    const son = ogeler[ogeler.length - 1];
    if (son && son.tip === 'sirt' && kalan > 18 && kalan < 120) {
      son.egik = true;
    }

    raflar.push({ index: rafNo, ogeler, adet });
    rafNo += 1;
  }

  return raflar;
}

export default function ShelfView({ kitaplar, mod, bicimHaritasi, onContextMenu }: Props) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [genislik, setGenislik] = useState(960);
  const { seciliIdler, kitapSec, kitapAralikSec, kitapCiftTikla } = useKitapStore();
  const { sirtEtiketModu } = useGorunumStore();
  const gorunenIdler = useMemo(() => kitaplar.map((k) => k.id), [kitaplar]);

  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 200) setGenislik(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const raflar = useMemo(
    () => raflariPaketle(kitaplar, genislik, mod),
    [kitaplar, genislik, mod],
  );

  const virtualizer = useVirtualizer({
    count: raflar.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 268,
    overscan: 3,
  });

  const handleClick = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (e.shiftKey) {
      kitapAralikSec(id, gorunenIdler);
    } else {
      kitapSec(id, e.ctrlKey || e.metaKey);
    }
  };

  const kisaKunyeIpucu = (k: Kitap) => {
    const satirlar = [
      k.baslik,
      k.yazar.length ? k.yazar.join(', ') : null,
      [k.yayinevi, yilCikar(k.yayin_tarihi), k.sayfa_sayisi ? `${k.sayfa_sayisi} sayfa` : null]
        .filter(Boolean)
        .join(' · ') || null,
    ].filter(Boolean);
    return satirlar.join('\n');
  };

  return (
    <div
      ref={parentRef}
      style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', position: 'relative' }}
    >
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
        {virtualizer.getVirtualItems().map((vRow) => {
          const raf = raflar[vRow.index];
          return (
            <div
              key={vRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start}px)`,
                paddingBottom: 22,
              }}
            >
              <section className="shelf-bay">
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                  fontSize: 11,
                  color: 'var(--ink-muted)',
                }}>
                  <span>Raf {raf.index + 1}</span>
                  <span className="tabular">{raf.adet} cilt</span>
                </div>

                <div className="shelf-row-stage">
                  {raf.ogeler.map((oge, idx) => {
                    if (oge.tip === 'sirt') {
                      const k = oge.kitap;
                      const palet = kitapSirtPaleti(k.id, k.sirtRengi);
                      const secili = seciliIdler.includes(k.id);
                      const bicimler = bicimHaritasi?.get(k.id);
                      const coklu = bicimler && bicimler.length > 1;
                      const { anaMetin, altYazar } = sirtMetinHazirla(k, sirtEtiketModu, oge.genislik);
                      const yaziBoyutu = sirtYaziBoyutu(anaMetin, oge.yukseklik, oge.genislik, Boolean(altYazar));

                      return (
                        <div
                          key={k.id}
                          className={`book-spine${secili ? ' is-selected' : ''}${oge.egik ? ' is-leaning' : ''}`}
                          onClick={(e) => handleClick(e, k.id)}
                          onDoubleClick={() => kitapCiftTikla(k)}
                          onContextMenu={(e) => onContextMenu(e, k)}
                          title={kisaKunyeIpucu(k)}
                          style={{
                            width: oge.genislik,
                            height: oge.yukseklik,
                            background: palet.bg,
                            color: palet.ink,
                          }}
                        >
                          <div style={{ width: '100%', height: 3, background: palet.band, borderRadius: 1, flexShrink: 0 }} />
                          <div
                            className="spine-title"
                            style={{
                              fontSize: yaziBoyutu,
                              whiteSpace: 'nowrap',
                              letterSpacing: yaziBoyutu <= 9.2 ? '-0.02em' : '0',
                            }}
                          >
                            {anaMetin}
                          </div>
                          {altYazar ? (
                            <div className="spine-author" style={{ flexShrink: 0 }}>
                              {altYazar}
                            </div>
                          ) : coklu ? (
                            <div
                              className="tabular"
                              style={{
                                fontSize: 8,
                                opacity: 0.85,
                                fontWeight: 600,
                                flexShrink: 0,
                              }}
                            >
                              ×{bicimler.length}
                            </div>
                          ) : (
                            <div style={{ height: 3, flexShrink: 0 }} />
                          )}
                          <div style={{ width: '62%', height: 2, background: palet.band, opacity: 0.7, flexShrink: 0 }} />
                        </div>
                      );
                    }

                    if (oge.tip === 'kapak') {
                      const k = oge.kitap;
                      const palet = kitapSirtPaleti(k.id, k.sirtRengi);
                      const secili = seciliIdler.includes(k.id);
                      const bicimler = bicimHaritasi?.get(k.id);
                      const coklu = bicimler && bicimler.length > 1;
                      return (
                        <div
                          key={k.id}
                          className={`book-faceout${secili ? ' is-selected' : ''}`}
                          onClick={(e) => handleClick(e, k.id)}
                          onDoubleClick={() => kitapCiftTikla(k)}
                          onContextMenu={(e) => onContextMenu(e, k)}
                          title={kisaKunyeIpucu(k)}
                          style={{ background: palet.bg, color: palet.ink }}
                        >
                          {k.kapakDosya ? (
                            <img
                              src={k.kapakDosya}
                              alt={k.baslik}
                              loading="lazy"
                              decoding="async"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                          ) : (
                            <div style={{
                              height: '100%', padding: '12px 10px',
                              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                            }}>
                              <div style={{ borderTop: `2px solid ${palet.band}`, paddingTop: 6 }}>
                                <div style={{ fontSize: 10, opacity: 0.8 }}>{k.yazar[0] ?? ''}</div>
                                <div className="display-font" style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.2, marginTop: 4 }}>
                                  {k.baslik}
                                </div>
                              </div>
                              <div className="tabular" style={{ fontSize: 10, opacity: 0.75 }}>
                                {k.sayfa_sayisi ? `${k.sayfa_sayisi} s.` : k.dosyaTuru.toUpperCase()}
                              </div>
                            </div>
                          )}
                          {coklu && (
                            <span style={{
                              position: 'absolute',
                              bottom: 5,
                              right: 5,
                              display: 'inline-flex',
                              gap: 3,
                            }}>
                              {bicimler.map((b) => <FormatRozeti key={b} tur={b} boyut={18} />)}
                            </span>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div key={`stack-${raf.index}-${idx}`} className="book-stack">
                        {oge.kitaplar.map((k, sIdx) => {
                          const palet = kitapSirtPaleti(k.id, k.sirtRengi);
                          const secili = seciliIdler.includes(k.id);
                          const h = Math.max(24, Math.min(40, Math.round(sirtGenislikPx(k.sayfa_sayisi) * 0.75)));
                          const w = 136 - sIdx * 10;
                          return (
                            <div
                              key={k.id}
                              className={`book-horizontal${secili ? ' is-selected' : ''}`}
                              onClick={(e) => handleClick(e, k.id)}
                              onDoubleClick={() => kitapCiftTikla(k)}
                              onContextMenu={(e) => onContextMenu(e, k)}
                              title={`${k.baslik}${k.sayfa_sayisi ? ` · ${k.sayfa_sayisi} sayfa` : ''}`}
                              style={{ width: w, height: h, background: palet.bg, color: palet.ink }}
                            >
                              <span className="display-font" style={{
                                fontSize: 11, fontWeight: 600,
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 6,
                              }}>
                                {k.baslik}
                              </span>
                              <span className="tabular" style={{ fontSize: 9.5, opacity: 0.78, flexShrink: 0 }}>
                                {k.sayfa_sayisi ? `${k.sayfa_sayisi} s.` : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                <div className="shelf-plank" />
              </section>
            </div>
          );
        })}
      </div>
    </div>
  );
}
