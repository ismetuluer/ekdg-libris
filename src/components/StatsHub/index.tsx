import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Odometer from '../../design/Odometer';
import {
  isTauri,
  getKutuphaneIstatistikleri,
  type KutuphaneIstatistikleri,
  type SayimOge,
  type VitrinKitap,
} from '../../lib/tauri';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import { useKitapStore } from '../../stores/kitapStore';

// ─── Sıralı Liste (Tek Vurgu: Yalnızca Birinci Sıra) ─────────────────────────

function SiraliListe({ baslik, veriler }: { baslik: string; veriler: SayimOge[] }) {
  const maks = Math.max(1, ...veriler.map((v) => v.sayi));
  return (
    <div style={kartStil}>
      <div style={kartBaslik}>{baslik}</div>
      {veriler.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>Henüz veri yok</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {veriler.slice(0, 8).map((v, i) => {
            const oran = Math.max(0.06, v.sayi / maks);
            const lider = i === 0;
            return (
              <div key={v.ad} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{
                    fontSize: 13,
                    fontWeight: lider ? 500 : 400,
                    color: lider ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {v.ad}
                  </span>
                  <span className="catalog-mono" style={{
                    fontSize: 12,
                    color: lider ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    fontWeight: lider ? 500 : 400,
                    flexShrink: 0,
                  }}>
                    {v.sayi.toLocaleString('tr-TR')}
                  </span>
                </div>
                <div style={{ height: 4, borderRadius: 2, background: 'var(--surface-elevated)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      background: lider ? 'var(--brand-accent)' : 'var(--line-strong)',
                      transform: `scaleX(${oran})`,
                      transformOrigin: 'left center',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Ana Grafik: Yayın Dönemleri (Sayfanın Baskın Grafiği) ──────────────────

function AnaYayinGrafigi({ veriler }: { veriler: SayimOge[] }) {
  const gosterilen = veriler.slice(-10);
  const maks = Math.max(1, ...gosterilen.map((v) => v.sayi));
  const zirve = gosterilen.reduce((m, v) => (v.sayi > m.sayi ? v : m), gosterilen[0] ?? { ad: '', sayi: 0 });
  const w = 640;
  const h = 232;
  const padX = 28;
  const padY = 24;
  const altY = h - 32;

  const noktalar = gosterilen.map((v, i) => {
    const x = gosterilen.length === 1
      ? w / 2
      : padX + (i / (gosterilen.length - 1)) * (w - padX * 2);
    const y = altY - (v.sayi / maks) * (altY - padY);
    return { x, y, ...v };
  });

  const cizgi = noktalar.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const alan = noktalar.length > 0
    ? `${cizgi} L ${noktalar[noktalar.length - 1].x.toFixed(1)} ${altY} L ${noktalar[0].x.toFixed(1)} ${altY} Z`
    : '';

  return (
    <div style={kartStil}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ ...kartBaslik, marginBottom: 0 }}>Yayın dönemleri</div>
        {zirve.ad && (
          <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            En yoğun dönem: {zirve.ad} · {zirve.sayi} cilt
          </span>
        )}
      </div>
      {noktalar.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>Yayın yılı bilgisi henüz yok</div>
      ) : (
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 232, display: 'block' }}>
          <defs>
            <linearGradient id="ekdgAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand-accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--brand-accent)" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((r) => {
            const gy = altY - r * (altY - padY);
            return <line key={r} x1={padX} y1={gy} x2={w - padX} y2={gy} stroke="var(--line-subtle)" />;
          })}
          <line x1={padX} y1={altY} x2={w - padX} y2={altY} stroke="var(--line-strong)" />
          {alan && <path d={alan} fill="url(#ekdgAreaGrad)" />}
          {cizgi && <path d={cizgi} fill="none" stroke="var(--brand-accent)" strokeWidth="2" strokeLinejoin="round" />}
          {noktalar.map((p) => {
            const enYuksek = p.ad === zirve.ad;
            return (
              <g key={p.ad}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={enYuksek ? 4.5 : 3}
                  fill={enYuksek ? 'var(--brand-accent)' : 'var(--surface-inspector)'}
                  stroke="var(--brand-accent)"
                  strokeWidth="2"
                />
                <text
                  x={p.x}
                  y={p.y - 10}
                  textAnchor="middle"
                  fill={enYuksek ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: enYuksek ? 500 : 400 }}
                >
                  {p.sayi}
                </text>
                <text
                  x={p.x}
                  y={h - 8}
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  style={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}
                >
                  {p.ad}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

// ─── Gerçek Kapaklı Vitrin Rafı (Odak Anı) ──────────────────────────────────

function KapakVitrini({
  baslik,
  kitaplar,
  rozetFn,
  onAc,
}: {
  baslik:   string;
  kitaplar: VitrinKitap[];
  rozetFn:  (k: VitrinKitap) => string;
  onAc:     (id: number) => void;
}) {
  return (
    <div style={kartStil}>
      <div style={kartBaslik}>{baslik}</div>
      {kitaplar.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>Henüz yeterli veri yok</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 16 }}>
          {kitaplar.map((k) => {
            const palet = kitapSirtPaleti(k.id, k.sirt_rengi);
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => onAc(k.id)}
                className="ekdg-control"
                style={{
                  border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <div style={{
                  position: 'relative', width: '100%', aspectRatio: '2 / 3',
                  borderRadius: '2px 6px 6px 2px', overflow: 'hidden',
                  background: palet.bg, color: palet.ink,
                  border: '1px solid var(--line-subtle)',
                  boxShadow: 'inset 4px 0 8px rgba(0,0,0,0.18)',
                  marginBottom: 8,
                }}>
                  {k.kapak_dosya ? (
                    <img src={k.kapak_dosya} alt={k.baslik} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  ) : (
                    <div className="display-font" style={{ padding: 8, fontSize: 12, fontWeight: 500, lineHeight: 1.25 }}>
                      {k.baslik}
                    </div>
                  )}
                  <span className="catalog-mono" style={{
                    position: 'absolute', bottom: 4, right: 4,
                    padding: '2px 6px', borderRadius: 'var(--radius-chip)', fontSize: 11, fontWeight: 500,
                    background: 'rgba(20, 18, 16, 0.84)', color: '#F5EFE6',
                  }}>
                    {rozetFn(k)}
                  </span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {k.baslik}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {k.yazar || 'Yazar bilinmiyor'}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Ana Okuma Atlası ────────────────────────────────────────────────────────

export default function StatsHub() {
  const { tamDetayAc } = useKitapStore();
  const [veri, setVeri] = useState<KutuphaneIstatistikleri | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);

  const yukle = async () => {
    if (!isTauri()) return;
    setYukleniyor(true);
    try {
      setVeri(await getKutuphaneIstatistikleri());
    } finally {
      setYukleniyor(false);
    }
  };

  useEffect(() => {
    yukle();
  }, []);

  if (!veri) {
    return (
      <div style={{ padding: '24px 32px', color: 'var(--ink-muted)', fontSize: 13 }}>
        {yukleniyor ? 'Okuma atlası hazırlanıyor' : 'İstatistik verisi yüklenemedi'}
      </div>
    );
  }

  const okumaOrani = veri.toplam_kitap > 0 ? Math.round((veri.okunan_kitap / veri.toplam_kitap) * 100) : 0;
  const kapakOrani = veri.toplam_kitap > 0 ? Math.round((veri.kapakli_kitap / veri.toplam_kitap) * 100) : 0;
  const okunanSaat = Math.round((veri.okunan_sayfa * 1.5) / 60);
  const bicimToplam = Math.max(1, veri.bicim_dagilimi.reduce((t, b) => t + b.sayi, 0));
  const puanMaks = Math.max(1, ...veri.puan_histogrami.map((p) => p.sayi));

  return (
    <div style={{ padding: '24px 32px 48px', overflowY: 'auto', height: '100%' }}>
      <div style={{ maxWidth: 1120 }}>
        {/* Sayfa Başlığı */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div>
            <h1 className="display-font" style={{ margin: 0, fontSize: 28, fontWeight: 500, lineHeight: 1.15 }}>
              Okuma atlası
            </h1>
            <div className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4, display: 'flex', gap: 6, alignItems: 'baseline' }}>
              <Odometer value={veri.toplam_kitap} /> cilt · <Odometer value={veri.toplam_sayfa} /> sayfa · %{kapakOrani} kapaklı
            </div>
          </div>
          <button
            type="button"
            disabled={yukleniyor}
            onClick={yukle}
            className="ekdg-control"
            style={{
              height: 32,
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '0 12px', fontSize: 13, fontWeight: 500,
              background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} strokeWidth={1.5} color="var(--ink-muted)" className={yukleniyor ? 'ekdg-spin' : ''} /> Yenile
          </button>
        </div>

        {/* 4 Yalın Sayısal Özet Kartı */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16, marginBottom: 24 }}>
          <StatKart
            etiket="Toplam cilt"
            deger={veri.toplam_kitap.toLocaleString('tr-TR')}
            alt={`${veri.favori_kitap.toLocaleString('tr-TR')} seçki`}
          />
          <StatKart
            etiket="Okunan"
            deger={veri.okunan_kitap.toLocaleString('tr-TR')}
            alt={`%${okumaOrani} tamamlandı`}
            vurgulu
          />
          <StatKart
            etiket="Okunan sayfa"
            deger={veri.okunan_sayfa.toLocaleString('tr-TR')}
            alt={`yaklaşık ${okunanSaat.toLocaleString('tr-TR')} saat`}
          />
          <StatKart
            etiket="Ortalama puan"
            deger={veri.ortalama_puan ? veri.ortalama_puan.toFixed(2) : '—'}
            alt="5 üzerinden ortalama"
          />
        </div>

        {/* Asimetrik Ana Satır: Geniş Ana Grafik (2/3) + Biçim Dağılımı (1/3) */}
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16, marginBottom: 24 }}>
          <AnaYayinGrafigi veriler={veri.yil_dagilimi} />

          <div style={{ ...kartStil, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={kartBaslik}>Biçim paylaşımı</div>
              {/* Tek yığılmış paylaşım çubuğu */}
              <div style={{
                display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden',
                background: 'var(--surface-elevated)', marginBottom: 20, gap: 2,
              }}>
                {veri.bicim_dagilimi.map((b, i) => (
                  <div
                    key={b.ad}
                    style={{
                      flex: b.sayi,
                      background: i === 0 ? 'var(--brand-accent)' : i === 1 ? 'var(--ink-secondary)' : 'var(--line-strong)',
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {veri.bicim_dagilimi.map((b, i) => {
                  const yuzde = Math.round((b.sayi / bicimToplam) * 100);
                  return (
                    <div key={b.ad} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-secondary)' }}>
                        <span style={{
                          width: 8, height: 8, borderRadius: 2,
                          background: i === 0 ? 'var(--brand-accent)' : i === 1 ? 'var(--ink-secondary)' : 'var(--line-strong)',
                        }} />
                        {b.ad}
                      </span>
                      <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-primary)' }}>
                        {b.sayi.toLocaleString('tr-TR')}{' '}
                        <span style={{ color: 'var(--ink-muted)' }}>%{yuzde}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{
              marginTop: 20, paddingTop: 12, borderTop: '1px solid var(--line-subtle)',
              display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-muted)',
            }}>
              <span>Meta verisi tam</span>
              <span className="catalog-mono" style={{ color: 'var(--ink-primary)' }}>
                {veri.meta_tam_kitap.toLocaleString('tr-TR')} / {veri.toplam_kitap.toLocaleString('tr-TR')}
              </span>
            </div>
          </div>
        </div>

        {/* Türler ve Yazarlar Sıralı Listeleri */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
          <SiraliListe baslik="Öne çıkan türler" veriler={veri.tur_dagilimi} />
          <SiraliListe baslik="En çok eseri olan yazarlar" veriler={veri.yazar_dagilimi} />
        </div>

        {/* Puan Histogramı ve Diller */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, marginBottom: 24 }}>
          <div style={kartStil}>
            <div style={kartBaslik}>Puan dağılımı</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 152, paddingTop: 20 }}>
              {veri.puan_histogrami.map((p, i) => {
                const yuzde = Math.max(4, Math.round((p.sayi / puanMaks) * 100));
                const zirve = p.sayi === puanMaks && p.sayi > 0;
                return (
                  <div key={p.ad} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <span className="catalog-mono" style={{ fontSize: 12, color: zirve ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                      {p.sayi > 0 ? p.sayi : ''}
                    </span>
                    <div style={{ width: '100%', height: 96, display: 'flex', alignItems: 'flex-end' }}>
                      <div
                        className="stats-bar-grow"
                        style={{
                          width: '100%', height: `${yuzde}%`,
                          background: zirve ? 'var(--brand-accent)' : 'var(--line-strong)',
                          borderRadius: '4px 4px 0 0',
                          '--bar-delay': `${i * 45}ms`,
                        } as React.CSSProperties}
                      />
                    </div>
                    <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{p.ad}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={kartStil}>
            <div style={kartBaslik}>Diller</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {veri.dil_dagilimi.map((d) => (
                <div
                  key={d.ad}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 0',
                    borderBottom: '1px solid var(--line-subtle)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: 'var(--ink-secondary)' }}>{d.ad}</span>
                  <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-primary)' }}>
                    {d.sayi.toLocaleString('tr-TR')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Gerçek Kapaklı Vitrinler */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
          <KapakVitrini
            baslik="Kütüphanenin zirvesi"
            kitaplar={veri.en_yuksek_puanlilar}
            rozetFn={(k) => k.puan ? k.puan.toFixed(2) : '—'}
            onAc={tamDetayAc}
          />
          <KapakVitrini
            baslik="En kalın ciltler"
            kitaplar={veri.en_kalin_kitaplar}
            rozetFn={(k) => k.sayfa_sayisi ? `${k.sayfa_sayisi} s` : '—'}
            onAc={tamDetayAc}
          />
        </div>

        {/* Yayınevleri */}
        <SiraliListe baslik="Yayınevleri" veriler={veri.yayinevi_dagilimi} />
      </div>
    </div>
  );
}

function StatKart({
  etiket,
  deger,
  alt,
  vurgulu,
}: {
  etiket:   string;
  deger:    string;
  alt:      string;
  vurgulu?: boolean;
}) {
  return (
    <div style={{
      background: 'var(--surface-inspector)',
      border: '1px solid var(--line-subtle)',
      borderRadius: 'var(--radius-panel)',
      padding: 20,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}>
      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{etiket}</div>
      <div
        className="catalog-mono"
        style={{
          fontSize: 28,
          lineHeight: 1,
          fontWeight: 500,
          color: vurgulu ? 'var(--brand-accent)' : 'var(--ink-primary)',
        }}
      >
        {deger}
      </div>
      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{alt}</div>
    </div>
  );
}

const kartStil: React.CSSProperties = {
  background: 'var(--surface-inspector)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-panel)',
  padding: 20,
};

const kartBaslik: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 500,
  color: 'var(--ink-primary)',
  marginBottom: 16,
};
