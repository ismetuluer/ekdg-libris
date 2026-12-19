import { useState, useEffect, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, List, Minus, Plus, Loader2 } from 'lucide-react';
import { epubAc, epubBolumOku, okumaKonumuKaydet, type EpubKitapBilgi } from '../../lib/tauri';

interface Props {
  kitapId:        number;
  baslangicBolum?: number;
  onKapat:        () => void;
}

type OkumaTemasi = 'kagit' | 'sepya' | 'gece';

const TEMA_STIL: Record<OkumaTemasi, { bg: string; fg: string; kenar: string; panel: string }> = {
  kagit: { bg: '#FAF8F4', fg: '#1E1B18', kenar: 'rgba(30,27,24,0.12)', panel: '#F2EFE9' },
  sepya: { bg: '#F2E7D3', fg: '#2C2115', kenar: 'rgba(44,33,21,0.14)', panel: '#E8DAC2' },
  gece:  { bg: '#151413', fg: '#E6DFD3', kenar: 'rgba(230,223,211,0.12)', panel: '#1D1B19' },
};

export default function EpubOkuyucu({ kitapId, baslangicBolum, onKapat }: Props) {
  const [bilgi, setBilgi] = useState<EpubKitapBilgi | null>(null);
  const [bolumIndeks, setBolumIndeks] = useState<number>(baslangicBolum ?? 0);
  const [html, setHtml] = useState('');
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [icindekilerAcik, setIcindekilerAcik] = useState(false);

  const [tema, setTema] = useState<OkumaTemasi>('kagit');
  const [yaziTipi, setYaziTipi] = useState<'serif' | 'sans'>('serif');
  const [yaziBoyutu, setYaziBoyutu] = useState(18);
  const icerikRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setYukleniyor(true);
    setHata(null);
    epubAc(kitapId)
      .then((b) => {
        setBilgi(b);
        const hedef = baslangicBolum !== undefined ? baslangicBolum : b.kayitli_bolum;
        setBolumIndeks(Math.max(0, Math.min(hedef, Math.max(0, b.toplam_bolum - 1))));
      })
      .catch((e) => {
        setHata(String(e));
        setYukleniyor(false);
      });
  }, [kitapId, baslangicBolum]);

  useEffect(() => {
    if (!bilgi) return;
    setYukleniyor(true);
    setHata(null);
    epubBolumOku(kitapId, bolumIndeks)
      .then((icerik) => {
        setHtml(icerik);
        if (icerikRef.current) icerikRef.current.scrollTop = 0;
        okumaKonumuKaydet(kitapId, bolumIndeks, 0).catch(() => {});
      })
      .catch((e) => setHata(String(e)))
      .finally(() => setYukleniyor(false));
  }, [kitapId, bilgi, bolumIndeks]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
      if (e.key === 'ArrowRight' && bilgi && bolumIndeks + 1 < bilgi.toplam_bolum) {
        setBolumIndeks((i) => i + 1);
      }
      if (e.key === 'ArrowLeft' && bolumIndeks > 0) {
        setBolumIndeks((i) => i - 1);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onKapat, bilgi, bolumIndeks]);

  const palet = TEMA_STIL[tema];

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 120,
      background: palet.bg, color: palet.fg,
      display: 'flex', flexDirection: 'column',
    }}>
      {/* Üst Okuma Çubuğu */}
      <header style={{
        height: 48, flexShrink: 0,
        background: palet.panel, borderBottom: `1px solid ${palet.kenar}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 16px', gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setIcindekilerAcik((v) => !v)}
            title="İçindekiler"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '5px 10px', fontSize: 12, background: 'transparent', color: palet.fg,
              border: `1px solid ${palet.kenar}`, borderRadius: 6, cursor: 'pointer',
            }}
          >
            <List size={14} /> İçindekiler
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {bilgi?.baslik ?? 'Yükleniyor…'}
            </div>
          </div>
        </div>

        {/* Tipografi ve tema kontrolleri */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', border: `1px solid ${palet.kenar}`, borderRadius: 6, overflow: 'hidden' }}>
            {(['kagit', 'sepya', 'gece'] as OkumaTemasi[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTema(t)}
                style={{
                  padding: '4px 9px', fontSize: 11.5, border: 'none', cursor: 'pointer',
                  background: tema === t ? 'var(--brand-accent)' : 'transparent',
                  color: tema === t ? 'var(--brand-accent-ink)' : palet.fg,
                }}
              >
                {t === 'kagit' ? 'Kağıt' : t === 'sepya' ? 'Sepya' : 'Gece'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setYaziTipi((f) => (f === 'serif' ? 'sans' : 'serif'))}
            style={{
              padding: '4px 9px', fontSize: 11.5, background: 'transparent', color: palet.fg,
              border: `1px solid ${palet.kenar}`, borderRadius: 6, cursor: 'pointer',
            }}
          >
            {yaziTipi === 'serif' ? 'Serif' : 'Sans'}
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: `1px solid ${palet.kenar}`, borderRadius: 6, padding: '2px 5px' }}>
            <button type="button" onClick={() => setYaziBoyutu((s) => Math.max(13, s - 1))} style={{ background: 'none', border: 'none', color: palet.fg, cursor: 'pointer', display: 'flex' }}>
              <Minus size={12} />
            </button>
            <span className="tabular" style={{ fontSize: 11.5, minWidth: 24, textAlign: 'center' }}>{yaziBoyutu}</span>
            <button type="button" onClick={() => setYaziBoyutu((s) => Math.min(28, s + 1))} style={{ background: 'none', border: 'none', color: palet.fg, cursor: 'pointer', display: 'flex' }}>
              <Plus size={12} />
            </button>
          </div>

          <button
            type="button"
            onClick={onKapat}
            title="Okuyucuyu kapat (Esc)"
            style={{
              width: 30, height: 30, borderRadius: 6,
              background: 'transparent', color: palet.fg,
              border: `1px solid ${palet.kenar}`, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* Gövde */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {icindekilerAcik && bilgi && (
          <aside style={{
            width: 268, flexShrink: 0, overflowY: 'auto',
            background: palet.panel, borderRight: `1px solid ${palet.kenar}`,
            padding: 12,
          }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.7, padding: '4px 8px 8px' }}>
              Bölümler ({bilgi.toplam_bolum})
            </div>
            {bilgi.bolumler.map((b) => {
              const aktif = b.indeks === bolumIndeks;
              return (
                <button
                  key={b.indeks}
                  type="button"
                  onClick={() => setBolumIndeks(b.indeks)}
                  style={{
                    width: '100%', textAlign: 'left', padding: '7px 9px', marginBottom: 2,
                    fontSize: 12.5, border: 'none', borderRadius: 6, cursor: 'pointer',
                    background: aktif ? 'var(--brand-accent)' : 'transparent',
                    color: aktif ? 'var(--brand-accent-ink)' : palet.fg,
                    fontWeight: aktif ? 600 : 400,
                  }}
                >
                  {b.baslik}
                </button>
              );
            })}
          </aside>
        )}

        <main
          ref={icerikRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const max = Math.max(1, el.scrollHeight - el.clientHeight);
            const oran = el.scrollTop / max;
            if (bilgi && Math.abs(oran - bilgi.kayitli_oran) > 0.08) {
              okumaKonumuKaydet(kitapId, bolumIndeks, oran).catch(() => {});
            }
          }}
          style={{ flex: 1, overflowY: 'auto', padding: '36px 28px 64px' }}
        >
          {yukleniyor ? (
            <div style={{ padding: 60, display: 'flex', justifyContent: 'center', opacity: 0.7 }}>
              <Loader2 size={22} className="ekdg-spin" />
            </div>
          ) : hata ? (
            <div style={{ maxWidth: 640, margin: '40px auto', fontSize: 14, color: 'var(--status-danger)' }}>{hata}</div>
          ) : (
            <article
              className="selectable"
              style={{
                maxWidth: 700,
                margin: '0 auto',
                fontSize: yaziBoyutu,
                lineHeight: 1.8,
                fontFamily: yaziTipi === 'serif'
                  ? 'Georgia, "Palatino Linotype", "Book Antiqua", serif'
                  : '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </main>
      </div>

      {/* Alt Bölüm Gezinme Çubuğu */}
      {bilgi && (
        <footer style={{
          height: 44, flexShrink: 0,
          background: palet.panel, borderTop: `1px solid ${palet.kenar}`,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 20px', fontSize: 12.5,
        }}>
          <button
            type="button"
            disabled={bolumIndeks <= 0}
            onClick={() => setBolumIndeks((i) => Math.max(0, i - 1))}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              padding: '5px 12px', background: 'transparent', color: palet.fg,
              border: `1px solid ${palet.kenar}`, borderRadius: 6,
              cursor: bolumIndeks <= 0 ? 'default' : 'pointer', opacity: bolumIndeks <= 0 ? 0.35 : 1,
            }}
          >
            <ChevronLeft size={14} /> Önceki bölüm
          </button>

          <span className="tabular" style={{ opacity: 0.75 }}>
            {bilgi.bolumler[bolumIndeks]?.baslik ?? ''} · {bolumIndeks + 1} / {bilgi.toplam_bolum}
          </span>

          <button
            type="button"
            disabled={bolumIndeks + 1 >= bilgi.toplam_bolum}
            onClick={() => setBolumIndeks((i) => Math.min(bilgi.toplam_bolum - 1, i + 1))}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              padding: '5px 12px', background: 'transparent', color: palet.fg,
              border: `1px solid ${palet.kenar}`, borderRadius: 6,
              cursor: bolumIndeks + 1 >= bilgi.toplam_bolum ? 'default' : 'pointer',
              opacity: bolumIndeks + 1 >= bilgi.toplam_bolum ? 0.35 : 1,
            }}
          >
            Sonraki bölüm <ChevronRight size={14} />
          </button>
        </footer>
      )}
    </div>
  );
}
