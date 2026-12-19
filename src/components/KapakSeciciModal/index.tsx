import { useState, useEffect } from 'react';
import { X, Search, FolderOpen, FileImage, Loader2, Check } from 'lucide-react';
import {
  isTauri,
  kapakAdaylariAra,
  kapakUrldenAyarla,
  kapakYereldenAyarla,
  kapakDosyadanAl,
  type KapakAdayi,
} from '../../lib/tauri';

interface Props {
  kitapId:      number;
  kitapBaslik:  string;
  kitapYazar:   string;
  dosyaVar:     boolean;
  onKapat:      () => void;
  onGuncellendi: () => void;
  onToast:      (msg: string) => void;
}

export default function KapakSeciciModal({
  kitapId,
  kitapBaslik,
  kitapYazar,
  dosyaVar,
  onKapat,
  onGuncellendi,
  onToast,
}: Props) {
  const [sorgu, setSorgu] = useState(`${kitapBaslik}${kitapYazar ? ` ${kitapYazar}` : ''}`);
  const [adaylar, setAdaylar] = useState<KapakAdayi[]>([]);
  const [araniyor, setAraniyor] = useState(false);
  const [uygulanan, setUygulanan] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const ara = async (ozelSorgu?: string) => {
    if (!isTauri()) return;
    setAraniyor(true);
    setHata(null);
    try {
      const sonuc = await kapakAdaylariAra(kitapId, ozelSorgu ?? sorgu);
      setAdaylar(sonuc);
      if (sonuc.length === 0) {
        setHata('Bu arama için çevrimiçi kapak adayı bulunamadı. Farklı bir arama terimi deneyebilir veya bilgisayardan görsel seçebilirsin.');
      }
    } catch (e) {
      setHata(String(e));
    } finally {
      setAraniyor(false);
    }
  };

  useEffect(() => {
    ara();
  }, [kitapId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onKapat(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onKapat]);

  const yereldenSec = async () => {
    if (!isTauri()) return;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const secilen = await open({
      multiple: false,
      filters: [{ name: 'Görsel', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    });
    if (!secilen || typeof secilen !== 'string') return;
    setUygulanan('yerel');
    try {
      await kapakYereldenAyarla(kitapId, secilen);
      onGuncellendi();
      onToast('Kapak güncellendi');
      onKapat();
    } catch (e) {
      setHata(String(e));
    } finally {
      setUygulanan(null);
    }
  };

  const dosyadanCikar = async () => {
    if (!isTauri()) return;
    setUygulanan('dosya');
    try {
      await kapakDosyadanAl(kitapId);
      onGuncellendi();
      onToast('Kapak kitap dosyasından alındı');
      onKapat();
    } catch (e) {
      setHata(String(e));
    } finally {
      setUygulanan(null);
    }
  };

  const adaySec = async (url: string) => {
    setUygulanan(url);
    setHata(null);
    try {
      await kapakUrldenAyarla(kitapId, url);
      onGuncellendi();
      onToast('Yeni kapak uygulandı');
      onKapat();
    } catch (e) {
      setHata(String(e));
    } finally {
      setUygulanan(null);
    }
  };

  return (
    <div
      onClick={onKapat}
      style={{
        position: 'fixed', inset: 0, zIndex: 95,
        background: 'rgba(14, 12, 10, 0.62)',
        backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 740, maxHeight: '86vh',
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Başlık */}
        <div style={{
          padding: '15px 20px',
          borderBottom: '1px solid var(--line-subtle)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <div style={{ minWidth: 0 }}>
            <div className="display-font" style={{ fontSize: 17, fontWeight: 600 }}>Kapağı değiştir</div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {kitapBaslik}
            </div>
          </div>
          <button
            type="button"
            onClick={onKapat}
            style={{ background: 'none', border: 'none', color: 'var(--ink-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Hızlı kaynak butonları ve arama */}
        <div style={{
          padding: '14px 20px',
          borderBottom: '1px solid var(--line-subtle)',
          background: 'var(--surface-elevated)',
          display: 'flex', flexDirection: 'column', gap: 10,
        }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={uygulanan !== null}
              onClick={yereldenSec}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 13px', fontSize: 12.5, fontWeight: 500,
                background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              }}
            >
              <FolderOpen size={14} /> Bilgisayardan görsel seç
            </button>

            {dosyaVar && (
              <button
                type="button"
                disabled={uygulanan !== null}
                onClick={dosyadanCikar}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '7px 13px', fontSize: 12.5,
                  background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <FileImage size={14} /> Kitap dosyasından çıkar
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={sorgu}
              onChange={(e) => setSorgu(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') ara(); }}
              placeholder="Kitap adı, yazar veya ISBN ile kapak ara"
              style={{
                flex: 1, padding: '7px 11px', fontSize: 12.5,
                background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                outline: 'none',
              }}
            />
            <button
              type="button"
              disabled={araniyor}
              onClick={() => ara()}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 14px', fontSize: 12.5, fontWeight: 500,
                background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              }}
            >
              {araniyor ? <Loader2 size={14} className="ekdg-spin" /> : <Search size={14} />}
              İnternette ara
            </button>
          </div>
        </div>

        {/* Çevrimiçi kapak adayları ızgarası */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
          {hata && (
            <div style={{
              marginBottom: 14, padding: '10px 12px', fontSize: 12.5,
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
              borderRadius: 'var(--radius-control)', color: 'var(--ink-secondary)',
            }}>
              {hata}
            </div>
          )}

          {araniyor ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '42px 0', color: 'var(--ink-muted)', fontSize: 13 }}>
              <Loader2 size={18} className="ekdg-spin" /> Çevrimiçi kapaklar aranıyor…
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))',
              gap: 14,
            }}>
              {adaylar.map((aday) => {
                const yukleniyor = uygulanan === aday.url;
                return (
                  <button
                    key={aday.url}
                    type="button"
                    disabled={uygulanan !== null}
                    onClick={() => adaySec(aday.url)}
                    style={{
                      display: 'flex', flexDirection: 'column', gap: 6, padding: 8,
                      background: 'var(--surface-elevated)',
                      border: '1px solid var(--line-subtle)',
                      borderRadius: 'var(--radius-panel)',
                      cursor: uygulanan ? 'wait' : 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{
                      position: 'relative', width: '100%', aspectRatio: '2 / 3',
                      borderRadius: 4, overflow: 'hidden', background: 'var(--surface-bg)',
                    }}>
                      <img
                        src={aday.url}
                        alt={aday.baslik}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      {yukleniyor && (
                        <div style={{
                          position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
                        }}>
                          <Loader2 size={20} className="ekdg-spin" />
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--brand-accent)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>{aday.kaynak}</span>
                      <Check size={12} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
