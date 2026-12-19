import { useState, useRef, useLayoutEffect, useCallback } from 'react';
import {
  Library, Columns3, LayoutGrid, List, ImageDown, RefreshCw, Download, X, Layers, GitMerge, ClipboardCheck,
} from 'lucide-react';
import ExportDialog from '../ExportDialog';
import EksikMetaModal from '../EksikMetaModal';
import type { Kitap } from '../../types/kitap';
import { useKitapStore } from '../../stores/kitapStore';
import { useGorunumStore } from '../../stores/gorunumStore';
import type { KutuphaneGorunum } from '../../types/gorunum';
import type { EslemeOnerisi } from '../../lib/kitapGruplama';
import { dosyaAdiCikar } from '../../lib/kitapGruplama';
import {
  isTauri,
  topluKapakIndir,
  topluMetaIndir,
  kitaplariBirlestir,
  eslemeReddet,
} from '../../lib/tauri';

const GORUNUM_SECMELERI: {
  tip: KutuphaneGorunum;
  label: string;
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}[] = [
  { tip: 'karisik-raf',  label: 'Karışık raf', Icon: Library    },
  { tip: 'sirtlar',      label: 'Sırtlar',     Icon: Columns3   },
  { tip: 'kapak-duvari', label: 'Kapak',       Icon: LayoutGrid },
  { tip: 'liste',        label: 'Tablo',       Icon: List       },
];

const selectStyle: React.CSSProperties = {
  height: 32,
  padding: '0 8px',
  fontSize: 12,
  background: 'var(--surface-elevated)',
  color: 'var(--ink-primary)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  cursor: 'pointer',
  outline: 'none',
};

interface Props {
  oneriler?:        EslemeOnerisi[];
  onOneriDegisti?:  () => void;
  onKapakSec?:      (kitap: Kitap) => void;
  onToast?:         (msg: string) => void;
}

export default function ViewToolbar({ oneriler = [], onOneriDegisti, onKapakSec, onToast }: Props) {
  const {
    kitaplar, aktifFiltre, filtreSecenekleri,
    filtreGuncelle, filtreTemizle, kitaplariYukle,
  } = useKitapStore();
  const {
    aktifGorunum, siralamaAnahtar, siralamaYon, birlesikMod,
    gorunumDegistir, siralamaGuncelle, birlesikModSec,
  } = useGorunumStore();

  const [exportAcik, setExportAcik] = useState(false);
  const [eksikAcik, setEksikAcik] = useState(false);
  const [oneriAcik, setOneriAcik] = useState(false);
  const lensTrackRef = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const syncLens = useCallback(() => {
    const track = lensTrackRef.current;
    if (!track) return;
    const active = track.querySelector('[data-lens-active="true"]') as HTMLElement | null;
    if (!active) {
      setLens((prev) => ({ ...prev, ready: false }));
      return;
    }
    setLens({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, []);

  useLayoutEffect(() => {
    syncLens();
    window.addEventListener('resize', syncLens);
    return () => window.removeEventListener('resize', syncLens);
  }, [aktifGorunum, syncLens]);

  const kapaklaIndir = async () => {
    if (!isTauri()) return;
    const ids = kitaplar.filter((k) => !k.kapakDosya).map((k) => k.id);
    if (ids.length === 0) {
      onToast?.('Eksik kapak yok');
      return;
    }
    topluKapakIndir(ids).catch(console.error);
  };

  const metaGuncelle = async () => {
    if (!isTauri()) return;
    const ids = kitaplar.map((k) => k.id);
    if (ids.length === 0) return;
    topluMetaIndir(ids).catch(console.error);
  };

  const filtreVar = Boolean(
    aktifFiltre.tur || aktifFiltre.dil || aktifFiltre.dosya_turu ||
    aktifFiltre.okundu !== undefined || aktifFiltre.favori !== undefined,
  );

  const oneriBirlestir = async (oneri: EslemeOnerisi) => {
    if (!isTauri()) return;
    await kitaplariBirlestir(oneri.kitaplar.map((k) => k.id));
    await kitaplariYukle();
    onOneriDegisti?.();
    onToast?.('Kitap sürümleri birleştirildi');
  };

  const oneriReddet = async (oneri: EslemeOnerisi) => {
    if (!isTauri()) return;
    const ids = oneri.kitaplar.map((k) => k.id);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        await eslemeReddet(ids[i], ids[j]);
      }
    }
    onOneriDegisti?.();
    onToast?.('Ayrı tutulacak');
  };

  return (
    <>
      <div style={{
        padding: '8px 20px',
        borderBottom: '1px solid var(--line-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        flexShrink: 0,
        background: 'var(--surface-bg)',
      }}>
        {/* Sol: Görünüm Seçici + Filtreler */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div ref={lensTrackRef} className="lens-track" style={{ height: 32 }}>
            {lens.ready && (
              <div
                className="lens-thumb"
                style={{
                  transform: `translateX(${lens.left}px)`,
                  width: lens.width,
                }}
              />
            )}
            {GORUNUM_SECMELERI.map(({ tip, label, Icon }) => {
              const aktif = aktifGorunum === tip;
              return (
                <button
                  key={tip}
                  type="button"
                  data-lens-active={aktif ? 'true' : 'false'}
                  onClick={() => gorunumDegistir(tip)}
                  title={label}
                  className="lens-item"
                  style={{
                    height: 26,
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '0 10px',
                    fontSize: 12,
                    fontWeight: aktif ? 500 : 400,
                    background: 'transparent',
                    color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    border: 'none',
                    borderRadius: 'calc(var(--radius-control) - 2px)',
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div style={{ width: 1, height: 16, background: 'var(--line-subtle)' }} />

          <select
            value={aktifFiltre.dosya_turu ?? ''}
            onChange={(e) => filtreGuncelle({ dosya_turu: e.target.value || undefined })}
            style={selectStyle}
          >
            <option value="">Tüm biçimler</option>
            <option value="epub">EPUB</option>
            <option value="pdf">PDF</option>
            <option value="basili">Matbu</option>
          </select>

          {filtreSecenekleri && filtreSecenekleri.turler.length > 0 && (
            <select
              value={aktifFiltre.tur ?? ''}
              onChange={(e) => filtreGuncelle({ tur: e.target.value || undefined })}
              style={selectStyle}
            >
              <option value="">Tüm türler</option>
              {filtreSecenekleri.turler.map((t) => (
                <option key={t.ad} value={t.ad}>{t.ad} ({t.sayi})</option>
              ))}
            </select>
          )}

          {filtreSecenekleri && filtreSecenekleri.diller.length > 0 && (
            <select
              value={aktifFiltre.dil ?? ''}
              onChange={(e) => filtreGuncelle({ dil: e.target.value || undefined })}
              style={selectStyle}
            >
              <option value="">Tüm diller</option>
              {filtreSecenekleri.diller.map((d) => (
                <option key={d.ad} value={d.ad}>{d.ad} ({d.sayi})</option>
              ))}
            </select>
          )}

          {filtreVar && (
            <button
              type="button"
              onClick={filtreTemizle}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 12, color: 'var(--brand-accent)', padding: '2px 4px',
              }}
            >
              <X size={12} strokeWidth={1.8} /> Temizle
            </button>
          )}
        </div>

        {/* Sağ: Birleşik/Ayrı + Eşleme Önerisi + Sıralama + Araçlar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {oneriler.length > 0 && (
            <button
              type="button"
              onClick={() => setOneriAcik(true)}
              className="ekdg-control"
              style={{
                height: 32,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0 10px',
                fontSize: 12,
                fontWeight: 500,
                background: 'var(--surface-elevated)',
                color: 'var(--brand-accent)',
                border: '1px solid var(--line-strong)',
                borderRadius: 'var(--radius-control)',
                cursor: 'pointer',
              }}
            >
              <GitMerge size={16} strokeWidth={1.5} />
              <span className="catalog-mono">{oneriler.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => birlesikModSec(!birlesikMod)}
            title={birlesikMod ? 'Aynı kitabın EPUB, PDF ve Matbu sürümleri birleşik' : 'Tüm biçimler ayrı gösteriliyor'}
            className="ekdg-control"
            style={{
              height: 32,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 10px',
              fontSize: 12,
              background: birlesikMod ? 'var(--surface-inspector)' : 'var(--surface-elevated)',
              color: birlesikMod ? 'var(--ink-primary)' : 'var(--ink-muted)',
              border: `1px solid ${birlesikMod ? 'var(--line-strong)' : 'var(--line-subtle)'}`,
              borderRadius: 'var(--radius-control)',
              cursor: 'pointer',
              fontWeight: birlesikMod ? 500 : 400,
            }}
          >
            <Layers size={16} strokeWidth={1.5} color="var(--ink-muted)" />
            {birlesikMod ? 'Birleşik' : 'Ayrı'}
          </button>

          <select
            value={`${siralamaAnahtar}`}
            onChange={(e) => {
              siralamaGuncelle(e.target.value);
              kitaplariYukle();
            }}
            title={`Sıralama yönü: ${siralamaYon}`}
            style={selectStyle}
          >
            <option value="tarih">Eklenme tarihi</option>
            <option value="baslik">Başlık</option>
            <option value="yazar">Yazar</option>
            <option value="sayfa_sayisi">Sayfa sayısı</option>
            <option value="puan">Puan</option>
            <option value="yayin_tarihi">Yayın yılı</option>
          </select>

          <button
            type="button"
            onClick={kapaklaIndir}
            title="Eksik kapakları indir"
            className="ekdg-control"
            style={toolBtnStyle}
          >
            <ImageDown size={16} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={metaGuncelle}
            title="Meta veriyi yenile"
            className="ekdg-control"
            style={toolBtnStyle}
          >
            <RefreshCw size={16} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setEksikAcik(true)}
            title="Eksik meta raporu ve sıralı tamamlama"
            className="ekdg-control"
            style={toolBtnStyle}
          >
            <ClipboardCheck size={16} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setExportAcik(true)}
            title="Dışa aktar ve CSV meta paylaşımı"
            className="ekdg-control"
            style={toolBtnStyle}
          >
            <Download size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {exportAcik && <ExportDialog onKapat={() => setExportAcik(false)} />}
      {eksikAcik && (
        <EksikMetaModal
          onKapat={() => setEksikAcik(false)}
          onKapakSec={onKapakSec}
          onToast={(m) => onToast?.(m)}
        />
      )}

      {/* Olası aynı kitaplar inceleme penceresi */}
      {oneriAcik && (
        <div
          onClick={() => setOneriAcik(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 100,
            background: 'rgba(15, 13, 11, 0.56)',
            backdropFilter: 'blur(3px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 660, maxWidth: '94vw', maxHeight: '82vh',
              background: 'var(--surface-inspector)',
              border: '1px solid var(--line-strong)',
              borderRadius: 'var(--radius-panel)',
              display: 'flex', flexDirection: 'column', overflow: 'hidden',
              boxShadow: '0 20px 56px rgba(0,0,0,0.34)',
            }}
          >
            <div style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--line-subtle)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
                  Olası aynı kitaplar
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  Başlık ve yazar eşleşiyor, yayınevi eksik. Aynı baskıysa birleştir.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOneriAcik(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {oneriler.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--ink-muted)', textAlign: 'center', padding: 24 }}>
                  Bekleyen öneri yok.
                </div>
              ) : (
                oneriler.map((o) => (
                  <div
                    key={o.anahtar}
                    style={{
                      border: '1px solid var(--line-subtle)',
                      borderRadius: 'var(--radius-control)',
                      background: 'var(--surface-elevated)',
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>{o.baslik}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 8 }}>{o.yazar}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                      {o.kitaplar.map((k) => {
                        const parcalar = (k.dosyaYolu ?? '').split(/[\\/]/).filter(Boolean);
                        const ustKlasor = parcalar.length >= 2 ? parcalar[parcalar.length - 2] : null;
                        return (
                          <div
                            key={k.id}
                            style={{
                              display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
                              fontSize: 12, color: 'var(--ink-secondary)',
                              padding: '7px 10px', background: 'var(--surface-inspector)',
                              borderRadius: 6, border: '1px solid var(--line-subtle)',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ wordBreak: 'break-word', lineHeight: 1.4, color: 'var(--ink-primary)' }}>
                                <span style={{ fontWeight: 600, color: 'var(--brand-accent)' }}>{k.dosyaTuru.toUpperCase()}</span>
                                {' · '}
                                {dosyaAdiCikar(k.dosyaYolu) ?? k.baslik}
                              </div>
                              {ustKlasor && (
                                <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                                  Klasör: {ustKlasor}
                                </div>
                              )}
                            </div>
                            <span style={{ color: 'var(--ink-muted)', flexShrink: 0, fontSize: 11.5, paddingTop: 1 }}>
                              {k.yayinevi ?? 'Yayınevi yok'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => oneriReddet(o)}
                        style={{
                          padding: '5px 11px', fontSize: 12,
                          background: 'transparent', color: 'var(--ink-secondary)',
                          border: '1px solid var(--line-strong)',
                          borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        Ayrı tut
                      </button>
                      <button
                        type="button"
                        onClick={() => oneriBirlestir(o)}
                        style={{
                          padding: '5px 12px', fontSize: 12, fontWeight: 500,
                          background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                          border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        Birleştir
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const toolBtnStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--surface-elevated)',
  color: 'var(--ink-muted)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  cursor: 'pointer',
};
