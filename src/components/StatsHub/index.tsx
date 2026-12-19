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

const CILT_RENKLERI = [
  '#8C3F2B',
  '#2F5E4E',
  '#35526B',
  '#8E6327',
  '#633245',
  '#4B5D3B',
  '#5A4636',
  '#3E4E5E',
  '#7A3E3E',
  '#3F5E5B',
];

const BICIM_RENKLERI: Record<string, string> = {
  EPUB:  '#3B7A57',
  PDF:   '#B03A2E',
  Matbu: '#8A5A32',
  Diğer: '#6E665C',
};

// ─── SVG Halka (Donut) Grafiği ───────────────────────────────────────────────

function HalkaGrafik({
  dilimler,
  merkezUst,
  merkezAlt,
}: {
  dilimler: { ad: string; sayi: number; renk: string }[];
  merkezUst: string;
  merkezAlt: string;
}) {
  const toplam = Math.max(1, dilimler.reduce((t, d) => t + d.sayi, 0));
  const r = 46;
  const cevre = 2 * Math.PI * r;
  let biriken = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      <svg width={124} height={124} viewBox="0 0 124 124" style={{ flexShrink: 0 }}>
        <circle cx="62" cy="62" r={r} fill="none" stroke="var(--surface-elevated)" strokeWidth="14" />
        {dilimler.map((d) => {
          const oran = d.sayi / toplam;
          const uzunluk = Math.max(0, oran * cevre - (dilimler.length > 1 ? 2 : 0));
          const offset = -biriken * cevre;
          biriken += oran;
          return (
            <circle
              key={d.ad}
              cx="62"
              cy="62"
              r={r}
              fill="none"
              stroke={d.renk}
              strokeWidth="14"
              strokeDasharray={`${uzunluk} ${cevre}`}
              strokeDashoffset={offset}
              transform="rotate(-90 62 62)"
              strokeLinecap="butt"
            />
          );
        })}
        <text x="62" y="59" textAnchor="middle" fill="var(--ink-primary)" style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-display)' }}>
          {merkezUst}
        </text>
        <text x="62" y="75" textAnchor="middle" fill="var(--ink-muted)" style={{ fontSize: 10.5 }}>
          {merkezAlt}
        </text>
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: 1, minWidth: 0 }}>
        {dilimler.map((d) => {
          const yuzde = Math.round((d.sayi / toplam) * 100);
          return (
            <div key={d.ad} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12.5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--ink-secondary)' }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: d.renk, flexShrink: 0 }} />
                {d.ad}
              </span>
              <span className="tabular" style={{ color: 'var(--ink-primary)', fontWeight: 600 }}>
                {d.sayi.toLocaleString('tr-TR')}{' '}
                <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: 11 }}>%{yuzde}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Yatay Kitap Sırtı Yığını Grafiği ────────────────────────────────────────

function SirtYiginiGrafik({ baslik, veriler }: { baslik: string; veriler: SayimOge[] }) {
  const maks = Math.max(1, ...veriler.map((v) => v.sayi));
  return (
    <div style={kartStil}>
      <div style={kartBaslik}>{baslik}</div>
      {veriler.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Henüz veri yok.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {veriler.map((v, i) => {
            const genislik = Math.max(24, Math.round((v.sayi / maks) * 100));
            const renk = CILT_RENKLERI[i % CILT_RENKLERI.length];
            return (
              <div key={v.ad} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, background: 'var(--surface-elevated)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{
                    width: `${genislik}%`,
                    background: renk,
                    color: '#F5EFE6',
                    padding: '6px 11px',
                    borderRadius: '3px 5px 5px 3px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    boxShadow: 'inset 0 2px 3px rgba(255,255,255,0.14), inset 0 -2px 4px rgba(0,0,0,0.24)',
                    position: 'relative',
                  }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 7,
                      fontSize: 12, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      <span style={{ width: 2, height: 12, borderRadius: 1, background: 'rgba(232,199,138,0.85)', flexShrink: 0 }} />
                      {v.ad}
                    </span>
                    <span className="tabular" style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.92, flexShrink: 0 }}>
                      {v.sayi}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── SVG Yayın Dönemi Alan Grafiği ───────────────────────────────────────────

function AlanGrafik({ baslik, veriler }: { baslik: string; veriler: SayimOge[] }) {
  const gosterilen = veriler.slice(-9);
  const maks = Math.max(1, ...gosterilen.map((v) => v.sayi));
  const w = 440;
  const h = 148;
  const padX = 24;
  const padY = 20;
  const altY = h - 26;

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
      <div style={kartBaslik}>{baslik}</div>
      {noktalar.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Yayın yılı bilgisi henüz yok.</div>
      ) : (
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 158, display: 'block' }}>
          <defs>
            <linearGradient id="ekdgAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand-accent)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--brand-accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((r) => {
            const gy = altY - r * (altY - padY);
            return <line key={r} x1={padX} y1={gy} x2={w - padX} y2={gy} stroke="var(--line-subtle)" strokeDasharray="3 3" />;
          })}
          {alan && <path d={alan} fill="url(#ekdgAreaGrad)" />}
          {cizgi && <path d={cizgi} fill="none" stroke="var(--brand-accent)" strokeWidth="2.4" strokeLinejoin="round" />}
          {noktalar.map((p) => (
            <g key={p.ad}>
              <circle cx={p.x} cy={p.y} r="4" fill="var(--surface-inspector)" stroke="var(--brand-accent)" strokeWidth="2.2" />
              <text x={p.x} y={p.y - 8} textAnchor="middle" fill="var(--ink-primary)" style={{ fontSize: 10, fontWeight: 600 }}>
                {p.sayi}
              </text>
              <text x={p.x} y={h - 6} textAnchor="middle" fill="var(--ink-muted)" style={{ fontSize: 10 }}>
                {p.ad}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

// ─── Gerçek Kapaklı Vitrin Rafı ──────────────────────────────────────────────

function KapakVitrini({
  baslik,
  kitaplar,
  rozetFn,
  onAc,
}: {
  baslik: string;
  kitaplar: VitrinKitap[];
  rozetFn: (k: VitrinKitap) => string;
  onAc: (id: number) => void;
}) {
  return (
    <div style={kartStil}>
      <div style={kartBaslik}>{baslik}</div>
      {kitaplar.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Henüz yeterli veri yok.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>
          {kitaplar.map((k) => {
            const palet = kitapSirtPaleti(k.id, k.sirt_rengi);
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => onAc(k.id)}
                style={{
                  border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <div style={{
                  position: 'relative', width: '100%', aspectRatio: '2 / 3',
                  borderRadius: '2px 5px 5px 2px', overflow: 'hidden',
                  background: palet.bg, color: palet.ink,
                  boxShadow: 'inset 4px 0 8px rgba(0,0,0,0.24), 0 6px 14px rgba(0,0,0,0.16)',
                  marginBottom: 6,
                }}>
                  {k.kapak_dosya ? (
                    <img src={k.kapak_dosya} alt={k.baslik} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  ) : (
                    <div className="display-font" style={{ padding: 8, fontSize: 11, fontWeight: 600, lineHeight: 1.25 }}>
                      {k.baslik}
                    </div>
                  )}
                  <span className="tabular" style={{
                    position: 'absolute', bottom: 5, right: 5,
                    padding: '2px 6px', borderRadius: 4, fontSize: 10.5, fontWeight: 700,
                    background: 'rgba(20, 18, 16, 0.82)', color: '#F5EFE6',
                  }}>
                    {rozetFn(k)}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {k.baslik}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {k.yazar || 'Yazar yok'}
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
      <div style={{ padding: '28px 34px', color: 'var(--ink-muted)', fontSize: 13 }}>
        {yukleniyor ? 'Okuma atlası hazırlanıyor…' : 'İstatistik verisi yüklenemedi.'}
      </div>
    );
  }

  const okumaOrani = veri.toplam_kitap > 0 ? Math.round((veri.okunan_kitap / veri.toplam_kitap) * 100) : 0;
  const tahminiSaat = Math.round((veri.toplam_sayfa * 1.5) / 60);
  const okunanSaat = Math.round((veri.okunan_sayfa * 1.5) / 60);

  const bicimDilimler = veri.bicim_dagilimi.map((b) => ({
    ad: b.ad,
    sayi: b.sayi,
    renk: BICIM_RENKLERI[b.ad] ?? '#6E665C',
  }));

  const okumaDilimler = [
    { ad: 'Okundu',    sayi: veri.okunan_kitap, renk: '#2F7A4D' },
    { ad: 'Okunacak',  sayi: Math.max(0, veri.toplam_kitap - veri.okunan_kitap), renk: 'var(--line-strong)' },
  ];

  const puanMaks = Math.max(1, ...veri.puan_histogrami.map((p) => p.sayi));

  return (
    <div style={{ padding: '26px 34px 44px', overflowY: 'auto', height: '100%' }}>
      <div style={{ maxWidth: 1100 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <h1 className="display-font" style={{ margin: 0, fontSize: 23, fontWeight: 600 }}>
              Okuma atlası
            </h1>
            <div className="tabular" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'baseline' }}>
              <Odometer value={veri.toplam_kitap} /> cilt · <Odometer value={veri.toplam_sayfa} /> sayfa · yaklaşık <Odometer value={tahminiSaat} /> saatlik okuma arşivi
            </div>
          </div>
          <button
            type="button"
            disabled={yukleniyor}
            onClick={yukle}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', fontSize: 12,
              background: 'transparent', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} className={yukleniyor ? 'ekdg-spin' : ''} /> Yenile
          </button>
        </div>

        {/* Üst Halka Grafikler ve Özet */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16, marginBottom: 16 }}>
          <div style={kartStil}>
            <div style={kartBaslik}>Okuma ilerlemesi</div>
            <HalkaGrafik dilimler={okumaDilimler} merkezUst={`%${okumaOrani}`} merkezAlt="tamamlandı" />
          </div>

          <div style={kartStil}>
            <div style={kartBaslik}>Biçim dağılımı</div>
            <HalkaGrafik
              dilimler={bicimDilimler}
              merkezUst={veri.toplam_kitap.toLocaleString('tr-TR')}
              merkezAlt="toplam cilt"
            />
          </div>

          <div style={{ ...kartStil, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <MiniStat etiket="Ortalama puan" deger={veri.ortalama_puan ? veri.ortalama_puan.toFixed(2) : '—'} />
            <MiniStat etiket="Seçki kitaplar" deger={veri.favori_kitap.toLocaleString('tr-TR')} />
            <MiniStat etiket="Okunan sayfa" deger={veri.okunan_sayfa.toLocaleString('tr-TR')} />
            <MiniStat etiket="Okuma süresi" deger={`~${okunanSaat} sa`} />
          </div>
        </div>

        {/* Kitap Sırtı Yığınları: Türler ve Yazarlar */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <SirtYiginiGrafik baslik="Öne çıkan türler" veriler={veri.tur_dagilimi} />
          <SirtYiginiGrafik baslik="En çok eseri olan yazarlar" veriler={veri.yazar_dagilimi} />
        </div>

        {/* Yayın Dönemleri Alan Grafiği + Puan Histogramı */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 16, marginBottom: 16 }}>
          <AlanGrafik baslik="Yayın dönemleri" veriler={veri.yil_dagilimi} />

          <div style={kartStil}>
            <div style={kartBaslik}>Puan dağılımı</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 148, paddingTop: 18 }}>
              {veri.puan_histogrami.map((p, i) => {
                const yuzde = Math.max(5, Math.round((p.sayi / puanMaks) * 100));
                const renkler = ['#8B7E74', '#9E7B56', '#B88635', '#9A462A', '#2F6E52'];
                return (
                  <div key={p.ad} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                    <span className="tabular" style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-primary)' }}>
                      {p.sayi > 0 ? p.sayi : ''}
                    </span>
                    <div style={{ width: '100%', height: 94, display: 'flex', alignItems: 'flex-end' }}>
                      <div
                        className="stats-bar-grow"
                        style={{
                          width: '100%', height: `${yuzde}%`,
                          background: renkler[i],
                          borderRadius: '4px 4px 1px 1px',
                          boxShadow: 'inset 0 2px 3px rgba(255,255,255,0.18)',
                          '--bar-delay': `${i * 55}ms`,
                        } as React.CSSProperties}
                      />
                    </div>
                    <span className="tabular" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>{p.ad}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Gerçek Kapaklı Vitrinler */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <KapakVitrini
            baslik="Kütüphanenin zirvesi"
            kitaplar={veri.en_yuksek_puanlilar}
            rozetFn={(k) => k.puan ? k.puan.toFixed(2) : '—'}
            onAc={tamDetayAc}
          />
          <KapakVitrini
            baslik="En kalın ciltler"
            kitaplar={veri.en_kalin_kitaplar}
            rozetFn={(k) => k.sayfa_sayisi ? `${k.sayfa_sayisi} s.` : '—'}
            onAc={tamDetayAc}
          />
        </div>

        {/* Yayınevleri ve Diller */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 16 }}>
          <SirtYiginiGrafik baslik="Yayınevleri" veriler={veri.yayinevi_dagilimi} />
          <div style={kartStil}>
            <div style={kartBaslik}>Diller</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {veri.dil_dagilimi.map((d, i) => (
                <div
                  key={d.ad}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-control)',
                    background: 'var(--surface-elevated)',
                    borderLeft: `3px solid ${CILT_RENKLERI[i % CILT_RENKLERI.length]}`,
                    minWidth: 112,
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{d.ad}</div>
                  <div className="tabular display-font" style={{ fontSize: 19, fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {d.sayi.toLocaleString('tr-TR')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ etiket, deger }: { etiket: string; deger: string }) {
  return (
    <div style={{
      background: 'var(--surface-elevated)',
      borderRadius: 'var(--radius-control)',
      padding: '10px 12px',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
    }}>
      <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginBottom: 3 }}>{etiket}</div>
      <div className="tabular display-font" style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink-primary)' }}>
        {deger}
      </div>
    </div>
  );
}

const kartStil: React.CSSProperties = {
  background: 'var(--surface-inspector)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-panel)',
  padding: 18,
};

const kartBaslik: React.CSSProperties = {
  fontSize: 13.5,
  fontWeight: 600,
  color: 'var(--ink-primary)',
  marginBottom: 14,
};
