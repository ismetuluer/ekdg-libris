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
  gosterilenSayi:    number;
  toplamDosya:       number;
  birlesikMod:       boolean;
  seciliSayi?:       number;
  onSecimTemizle?:   () => void;
  zoomGoster?:       boolean;
  kartGenislik?:     number;
  onKartGenislik?:   (n: number) => void;
  durum:             CanliDurum;
  onDurduruldu?:     (tur: 'kapak' | 'meta') => void;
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
        height: 28,
        flexShrink: 0,
        background: 'var(--surface-sidebar)',
        borderTop: '1px solid var(--line-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 14px',
        fontSize: 11.5,
        color: 'var(--ink-muted)',
        position: 'relative',
      }}
    >
      {/* Sol: Koleksiyon özeti + çoklu seçim göstergesi */}
      <div className="tabular" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {birlesikMod && gosterilenSayi !== toplamDosya ? (
            <>
              <Odometer value={gosterilenSayi} /> kitap · {toplamDosya.toLocaleString('tr-TR')} sürüm
            </>
          ) : (
            <>
              <Odometer value={toplamDosya} /> kitap
            </>
          )}
        </span>
        {seciliSayi > 1 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--brand-accent)', fontWeight: 500 }}>
            · {seciliSayi} seçili
            {onSecimTemizle && (
              <button
                type="button"
                onClick={onSecimTemizle}
                style={{
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  color: 'var(--ink-muted)', fontSize: 11, textDecoration: 'underline',
                }}
              >
                Temizle
              </button>
            )}
          </span>
        )}
      </div>

      {/* Orta/Sağ: Zoom çubuğu ve canlı işlem göstergesi */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {zoomGoster && onKartGenislik && (
          <div
            title="Kapak boyutu (Ctrl + fare tekerleği)"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <button
              type="button"
              onClick={() => onKartGenislik(Math.max(96, kartGenislik - 16))}
              style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--ink-muted)', display: 'flex' }}
            >
              <ZoomOut size={12} />
            </button>
            <input
              type="range"
              min={96}
              max={240}
              step={4}
              value={kartGenislik}
              onChange={(e) => onKartGenislik(Number(e.target.value))}
              style={{ width: 88, accentColor: 'var(--brand-accent)', cursor: 'pointer' }}
            />
            <button
              type="button"
              onClick={() => onKartGenislik(Math.min(240, kartGenislik + 16))}
              style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--ink-muted)', display: 'flex' }}
            >
              <ZoomIn size={12} />
            </button>
          </div>
        )}

      {/* Sağ: Canlı işlem göstergesi */}
      <button
        type="button"
        onClick={() => setAcik((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          maxWidth: 480,
          padding: '2px 8px',
          border: 'none',
          borderRadius: 4,
          background: aktifSayi > 0 ? 'var(--surface-active)' : 'transparent',
          color: aktifSayi > 0 ? 'var(--brand-accent)' : 'var(--ink-muted)',
          fontSize: 11.5,
          cursor: 'pointer',
          fontWeight: aktifSayi > 0 ? 500 : 400,
        }}
      >
        {aktifSayi > 0 ? (
          <Loader2 size={12} className="ekdg-spin" style={{ flexShrink: 0 }} />
        ) : (
          <CheckCircle2 size={12} style={{ flexShrink: 0, opacity: 0.7 }} />
        )}
        <span className="tabular" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {ozetMetin()}
        </span>
        {aktifSayi > 1 && (
          <span className="tabular" style={{ fontSize: 10.5, opacity: 0.85, flexShrink: 0 }}>
            +{aktifSayi - 1}
          </span>
        )}
        <ChevronUp size={12} style={{ flexShrink: 0, transform: acik ? 'rotate(180deg)' : 'none', transition: 'transform 140ms' }} />
      </button>
      </div>

      {/* İşlem Merkezi Popover */}
      {acik && (
        <div style={{
          position: 'absolute',
          right: 12,
          bottom: 34,
          width: 340,
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 14px 38px rgba(0,0,0,0.28)',
          padding: 14,
          zIndex: 120,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
            İşlem merkezi
          </div>

          {aktifSayi === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '6px 0' }}>
              Arka planda çalışan işlem yok.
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
                  alt={durum.kapak.son_baslik || 'İşleniyor…'}
                  yuzde={Math.round((durum.kapak.tamamlanan / Math.max(1, durum.kapak.toplam)) * 100)}
                  etiket={`${durum.kapak.tamamlanan}/${durum.kapak.toplam}`}
                  onDurdur={() => durdur('kapak')}
                />
              )}
              {metaAktif && durum.meta && (
                <IslemSatiri
                  baslik="Meta veri güncelleme"
                  alt={durum.meta.son_baslik || 'İşleniyor…'}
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-primary)' }}>{baslik}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="tabular" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{etiket}</span>
          {onDurdur && (
            <button
              type="button"
              onClick={onDurdur}
              title="Durdur"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 7px',
                fontSize: 11,
                background: 'transparent',
                color: 'var(--status-danger)',
                border: '1px solid var(--line-strong)',
                borderRadius: 4,
                cursor: 'pointer',
              }}
            >
              <Square size={9} fill="currentColor" /> Durdur
            </button>
          )}
        </div>
      </div>
      <div style={{ height: 4, borderRadius: 99, background: 'var(--surface-elevated)', overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${Math.max(4, Math.min(100, yuzde))}%`,
          background: 'var(--brand-accent)',
          transition: 'width 180ms ease',
        }} />
      </div>
      <div style={{
        fontSize: 11,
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
