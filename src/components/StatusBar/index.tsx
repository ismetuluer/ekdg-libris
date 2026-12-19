import { useState, useRef, useEffect } from 'react';
import { Loader2, Square, CheckCircle2, ChevronUp, ZoomIn, ZoomOut } from 'lucide-react';
import Odometer from '../../design/Odometer';
import {
  isTauri,
  islemDurdur,
  type ScanProgressPayload,
  type KapakProgressPayload,
  type MetaProgressPayload,
} from '../../lib/tauri';

export interface CanliDurum {
  tarama: ScanProgressPayload | null;
  kapak:  KapakProgressPayload | null;
  meta:   MetaProgressPayload | null;
}

interface Props {
  gosterilenSayi:  number;
  toplamDosya:     number;
  birlesikMod:     boolean;
  seciliSayi?:     number;
  onSecimTemizle?: () => void;
  zoomGoster?:     boolean;
  kartGenislik?:   number;
  onKartGenislik?: (n: number) => void;
  durum:           CanliDurum;
  onDurduruldu?:   (tur: 'kapak' | 'meta') => void;
}

export default function StatusBar({
  gosterilenSayi,
  toplamDosya,
  birlesikMod,
  seciliSayi = 0,
  onSecimTemizle,
  zoomGoster = false,
  kartGenislik = 148,
  onKartGenislik,
  durum,
  onDurduruldu,
}: Props) {
  const [acik, setAcik] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!acik) return;
    const h = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setAcik(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [acik]);

  const taramaAktif = Boolean(durum.tarama && durum.tarama.tarama_yuzde > 0 && durum.tarama.tarama_yuzde < 100);
  const kapakAktif = Boolean(durum.kapak && !durum.kapak.bitti && durum.kapak.toplam > 0);
  const metaAktif = Boolean(durum.meta && !durum.meta.bitti && durum.meta.toplam > 0);
  const aktifSayi = (taramaAktif ? 1 : 0) + (kapakAktif ? 1 : 0) + (metaAktif ? 1 : 0);

  const ozetMetin = () => {
    if (taramaAktif && durum.tarama) {
      const asama = durum.tarama.asama || 'Taranıyor';
      const sayi = durum.tarama.bulunan_sayi ? ` · ${durum.tarama.bulunan_sayi} dosya` : '';
      return `${asama} · %${durum.tarama.tarama_yuzde}${sayi}`;
    }
    if (kapakAktif && durum.kapak) {
      return `Kapak · ${durum.kapak.tamamlanan}/${durum.kapak.toplam}${durum.kapak.son_baslik ? ` · ${durum.kapak.son_baslik}` : ''}`;
    }
    if (metaAktif && durum.meta) {
      return `Meta · ${durum.meta.tamamlanan}/${durum.meta.toplam}${durum.meta.son_baslik ? ` · ${durum.meta.son_baslik}` : ''}`;
    }
    return 'Hazır';
  };

  const durdur = async (tur: 'kapak' | 'meta') => {
    if (!isTauri()) return;
    await islemDurdur(tur).catch(console.error);
    onDurduruldu?.(tur);
  };

  return (
    <footer
      ref={popRef}
      style={{
        height: 32,
        flexShrink: 0,
        background: 'var(--surface-sidebar)',
        borderTop: '1px solid var(--line-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        fontSize: 12,
        color: 'var(--ink-muted)',
        position: 'relative',
      }}
    >
      {/* Sol: Koleksiyon özeti (katalog fişi monospace) */}
      <div className="catalog-mono" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {birlesikMod && gosterilenSayi !== toplamDosya ? (
            <>
              <Odometer value={gosterilenSayi} /> cilt · {toplamDosya.toLocaleString('tr-TR')} sürüm
            </>
          ) : (
            <>
              <Odometer value={toplamDosya} /> cilt
            </>
          )}
        </span>
        {seciliSayi > 1 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-primary)', fontWeight: 500 }}>
            {seciliSayi} seçili
            {onSecimTemizle && (
              <button
                type="button"
                onClick={onSecimTemizle}
                style={{
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  color: 'var(--ink-muted)', fontSize: 12, textDecoration: 'underline',
                }}
              >
                Temizle
              </button>
            )}
          </span>
        )}
      </div>

      {/* Sağ: Yakınlaştırma ve canlı işlem göstergesi */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {zoomGoster && onKartGenislik && (
          <div
            title="Kapak boyutu (Ctrl + fare tekerleği)"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <button
              type="button"
              onClick={() => onKartGenislik(Math.max(96, kartGenislik - 16))}
              aria-label="Küçült"
              style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--ink-muted)', display: 'flex' }}
            >
              <ZoomOut size={16} strokeWidth={1.5} />
            </button>
            <input
              type="range"
              min={96}
              max={240}
              step={4}
              value={kartGenislik}
              onChange={(e) => onKartGenislik(Number(e.target.value))}
              style={{ width: 96, accentColor: 'var(--brand-accent)', cursor: 'pointer' }}
            />
            <button
              type="button"
              onClick={() => onKartGenislik(Math.min(240, kartGenislik + 16))}
              aria-label="Büyüt"
              style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--ink-muted)', display: 'flex' }}
            >
              <ZoomIn size={16} strokeWidth={1.5} />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setAcik((v) => !v)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            height: 24,
            maxWidth: 440,
            padding: '0 8px',
            border: 'none',
            borderRadius: 'var(--radius-chip)',
            background: aktifSayi > 0 ? 'var(--surface-active)' : 'transparent',
            color: aktifSayi > 0 ? 'var(--brand-accent)' : 'var(--ink-muted)',
            fontSize: 12,
            cursor: 'pointer',
            fontWeight: aktifSayi > 0 ? 500 : 400,
          }}
        >
          {aktifSayi > 0 ? (
            <Loader2 size={14} strokeWidth={1.5} className="ekdg-spin" style={{ flexShrink: 0 }} />
          ) : (
            <CheckCircle2 size={14} strokeWidth={1.5} style={{ flexShrink: 0 }} />
          )}
          <span className="catalog-mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {ozetMetin()}
          </span>
          {aktifSayi > 1 && (
            <span className="catalog-mono" style={{ fontSize: 11, flexShrink: 0 }}>
              +{aktifSayi - 1}
            </span>
          )}
          <ChevronUp
            size={14}
            strokeWidth={1.5}
            style={{ flexShrink: 0, transform: acik ? 'rotate(180deg)' : 'none', transition: 'transform 140ms var(--yay-egri)' }}
          />
        </button>
      </div>

      {/* İşlem Merkezi Popover */}
      {acik && (
        <div
          className="interrupt-popover"
          style={{
            position: 'absolute',
            right: 16,
            bottom: 36,
            width: 344,
            background: 'var(--surface-inspector)',
            border: '1px solid var(--line-strong)',
            borderRadius: 'var(--radius-panel)',
            boxShadow: 'var(--shadow-float)',
            padding: 16,
            zIndex: 120,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-primary)' }}>
            İşlem merkezi
          </div>

          {aktifSayi === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '4px 0' }}>
              Arka planda çalışan işlem yok
            </div>
          ) : (
            <>
              {taramaAktif && durum.tarama && (
                <IslemSatiri
                  baslik={durum.tarama.asama || 'Klasör taraması'}
                  alt={durum.tarama.mevcut_klasor || `${durum.tarama.bulunan_sayi ?? 0} dosya`}
                  yuzde={durum.tarama.tarama_yuzde}
                  etiket={`%${durum.tarama.tarama_yuzde}`}
                />
              )}
              {kapakAktif && durum.kapak && (
                <IslemSatiri
                  baslik="Kapak çıkarma ve indirme"
                  alt={durum.kapak.son_baslik || 'İşleniyor'}
                  yuzde={Math.round((durum.kapak.tamamlanan / Math.max(1, durum.kapak.toplam)) * 100)}
                  etiket={`${durum.kapak.tamamlanan}/${durum.kapak.toplam}`}
                  onDurdur={() => durdur('kapak')}
                />
              )}
              {metaAktif && durum.meta && (
                <IslemSatiri
                  baslik="Meta veri güncelleme"
                  alt={durum.meta.son_baslik || 'İşleniyor'}
                  yuzde={Math.round((durum.meta.tamamlanan / Math.max(1, durum.meta.toplam)) * 100)}
                  etiket={`${durum.meta.tamamlanan}/${durum.meta.toplam}`}
                  onDurdur={() => durdur('meta')}
                />
              )}
            </>
          )}
        </div>
      )}
    </footer>
  );
}

function IslemSatiri({
  baslik,
  alt,
  yuzde,
  etiket,
  onDurdur,
}: {
  baslik:    string;
  alt:       string;
  yuzde:     number;
  etiket:    string;
  onDurdur?: () => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-primary)' }}>{baslik}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{etiket}</span>
          {onDurdur && (
            <button
              type="button"
              onClick={onDurdur}
              title="Durdur"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                height: 24,
                padding: '0 8px',
                fontSize: 12,
                background: 'transparent',
                color: 'var(--status-danger)',
                border: '1px solid var(--line-strong)',
                borderRadius: 'var(--radius-chip)',
                cursor: 'pointer',
              }}
            >
              <Square size={10} fill="currentColor" /> Durdur
            </button>
          )}
        </div>
      </div>
      <div style={{ height: 4, borderRadius: 4, background: 'var(--surface-elevated)', overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: '100%',
          background: 'var(--brand-accent)',
          transform: `scaleX(${Math.max(0.04, Math.min(1, yuzde / 100))})`,
          transformOrigin: 'left center',
          transition: 'transform 160ms var(--yay-egri)',
        }} />
      </div>
      <div style={{
        fontSize: 12,
        color: 'var(--ink-muted)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}>
        {alt}
      </div>
    </div>
  );
}
