import { useState } from 'react';
import { Download, Upload, X, FileSpreadsheet, FileText, Check, Share2 } from 'lucide-react';
import { useKitapStore } from '../../stores/kitapStore';
import {
  isTauri,
  exportKitapListesi,
  metaCsvDisaAktar,
  metaCsvIceAktar,
  type ExportFiltre,
  type MetaCsvAktarimSonucu,
} from '../../lib/tauri';

const TUM_ALANLAR: { id: string; label: string }[] = [
  { id: 'baslik',       label: 'Başlık'     },
  { id: 'yazar',        label: 'Yazar'      },
  { id: 'yayinevi',     label: 'Yayınevi'   },
  { id: 'yayin_tarihi', label: 'Yayın yılı' },
  { id: 'dil',          label: 'Dil'        },
  { id: 'sayfa_sayisi', label: 'Sayfa'      },
  { id: 'tur',          label: 'Tür'        },
  { id: 'puan',         label: 'Puan'       },
  { id: 'oy_sayisi',    label: 'Oy sayısı'  },
  { id: 'isbn',         label: 'ISBN'       },
  { id: 'cevirmen',     label: 'Çevirmen'   },
  { id: 'dosya_turu',   label: 'Format'     },
  { id: 'kaynak',       label: 'Kaynak'     },
  { id: 'okundu',       label: 'Okundu'     },
  { id: 'favori',       label: 'Favori'     },
];

const VARSAYILAN_ALANLAR = ['baslik', 'yazar', 'yayinevi', 'yayin_tarihi', 'tur', 'puan'];

interface Props {
  onKapat: () => void;
}

export default function ExportDialog({ onKapat }: Props) {
  const { aktifFiltre, aramaMetni, kitaplariYukle, filtreSecenekYukle } = useKitapStore();

  const [sekme, setSekme] = useState<'liste' | 'meta_paylas'>('liste');
  const [format, setFormat]         = useState<'csv' | 'txt'>('csv');
  const [kapsam, setKapsam]         = useState<'tum' | 'filtreli'>('tum');
  const [alanlar, setAlanlar]       = useState<string[]>(VARSAYILAN_ALANLAR);
  const [mesaj, setMesaj]           = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);

  // CSV meta paylaşımı durumları
  const [sadeceBoslar, setSadeceBoslar] = useState(true);
  const [csvSonuc, setCsvSonuc] = useState<MetaCsvAktarimSonucu | null>(null);

  const alanToggle = (id: string) => {
    setAlanlar((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  const aktar = async () => {
    if (!isTauri()) {
      setMesaj('Dışa aktarma yalnızca masaüstü uygulamasında çalışır.');
      return;
    }
    if (alanlar.length === 0) {
      setMesaj('En az bir sütun seçin.');
      return;
    }

    const { save } = await import('@tauri-apps/plugin-dialog');
    const bugun = new Date().toISOString().slice(0, 10);
    const varsayilanAd = `kitap-listesi-${bugun}.${format}`;
    const yol = await save({
      defaultPath: varsayilanAd,
      filters: format === 'csv'
        ? [{ name: 'CSV', extensions: ['csv'] }]
        : [{ name: 'Metin', extensions: ['txt'] }],
    });

    if (!yol) return;

    const siraliAlanlar = TUM_ALANLAR
      .filter((a) => alanlar.includes(a.id))
      .map((a) => a.id);

    const filtre: ExportFiltre | undefined = kapsam === 'filtreli'
      ? {
          arama:      aramaMetni.trim() || aktifFiltre.arama,
          tur:        aktifFiltre.tur,
          dil:        aktifFiltre.dil,
          okundu:     aktifFiltre.okundu,
          favori:     aktifFiltre.favori,
          dosya_turu: aktifFiltre.dosya_turu,
        }
      : undefined;

    setYukleniyor(true);
    try {
      const sayi = await exportKitapListesi({
        format,
        alanListesi: siraliAlanlar,
        filtre,
        kayitYolu: yol,
      });
      setMesaj(`${sayi} kitap dışa aktarıldı`);
      setTimeout(() => { setMesaj(null); onKapat(); }, 1800);
    } catch (e) {
      setMesaj(`Hata: ${e}`);
    } finally {
      setYukleniyor(false);
    }
  };

  const metaDisaAktar = async () => {
    if (!isTauri()) {
      setMesaj('Bu işlem yalnızca masaüstü uygulamasında çalışır.');
      return;
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const bugun = new Date().toISOString().slice(0, 10);
    const yol = await save({
      defaultPath: `ekdg-libris-meta-${bugun}.csv`,
      filters: [{ name: 'CSV Meta Paketi', extensions: ['csv'] }],
    });
    if (!yol) return;
    setYukleniyor(true);
    setMesaj(null);
    try {
      const sayi = await metaCsvDisaAktar(yol);
      setMesaj(`${sayi} kitabın paylaşılabilir meta verisi kaydedildi`);
    } catch (e) {
      setMesaj(`Hata: ${e}`);
    } finally {
      setYukleniyor(false);
    }
  };

  const metaIceAktar = async () => {
    if (!isTauri()) {
      setMesaj('Bu işlem yalnızca masaüstü uygulamasında çalışır.');
      return;
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const yol = await open({
      multiple: false,
      filters: [{ name: 'CSV Meta Paketi', extensions: ['csv'] }],
    });
    if (!yol || typeof yol !== 'string') return;
    setYukleniyor(true);
    setMesaj(null);
    setCsvSonuc(null);
    try {
      const sonuc = await metaCsvIceAktar(yol, sadeceBoslar);
      setCsvSonuc(sonuc);
      await kitaplariYukle();
      await filtreSecenekYukle();
    } catch (e) {
      setMesaj(`Hata: ${e}`);
    } finally {
      setYukleniyor(false);
    }
  };

  const radioStyle = (secili: boolean): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '7px 12px',
    borderRadius: 'var(--radius-control)',
    cursor: 'pointer',
    border: `1px solid ${secili ? 'var(--brand-accent)' : 'var(--line-strong)'}`,
    background: secili ? 'var(--surface-active)' : 'transparent',
    color: secili ? 'var(--brand-accent)' : 'var(--ink-secondary)',
    fontSize: 13,
    fontWeight: secili ? 600 : 400,
    userSelect: 'none',
  });

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(15, 13, 11, 0.56)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
      onClick={onKapat}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 484,
          background: 'var(--surface-inspector)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 20px 56px rgba(0,0,0,0.34)',
          border: '1px solid var(--line-strong)',
          overflow: 'hidden',
        }}
      >
        {/* Başlık */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '15px 18px',
          borderBottom: '1px solid var(--line-subtle)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Download size={16} color="var(--brand-accent)" />
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Dışa aktar ve meta paylaşımı
            </span>
          </div>
          <button
            type="button"
            onClick={onKapat}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4, display: 'flex' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Sekme çubuğu */}
        <div style={{
          display: 'flex', gap: 6, padding: '10px 18px 0',
          borderBottom: '1px solid var(--line-subtle)',
        }}>
          {([
            { id: 'liste',       label: 'Liste dışa aktar' },
            { id: 'meta_paylas', label: 'Meta paylaşımı (CSV)' },
          ] as const).map((t) => {
            const aktif = sekme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => { setSekme(t.id); setMesaj(null); }}
                style={{
                  padding: '6px 2px 9px', marginRight: 14,
                  fontSize: 12.5, fontWeight: aktif ? 600 : 400,
                  background: 'none', border: 'none', cursor: 'pointer',
                  borderBottom: `2px solid ${aktif ? 'var(--brand-accent)' : 'transparent'}`,
                  color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {sekme === 'meta_paylas' ? (
          <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{
              padding: 13, borderRadius: 'var(--radius-control)',
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
              fontSize: 12.5, lineHeight: 1.55, color: 'var(--ink-secondary)',
            }}>
              Meta verilerini kişisel dosya yolları olmadan CSV olarak paylaşabilir, başka bir kullanıcının paylaştığı CSV dosyasını içe aktarabilirsin. İçe aktarma yalnızca kitaplığında zaten bulunan kitaplarla ISBN veya başlık ile eşleşir; sahip olmadığın kitapları eklemez.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                disabled={yukleniyor}
                onClick={metaDisaAktar}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '9px 14px', fontSize: 13, fontWeight: 500,
                  background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <Share2 size={14} /> Paylaşılabilir meta CSV dışa aktar
              </button>

              <div style={{
                padding: 12, borderRadius: 'var(--radius-control)',
                background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                display: 'flex', flexDirection: 'column', gap: 10,
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ink-primary)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sadeceBoslar}
                    onChange={(e) => setSadeceBoslar(e.target.checked)}
                    style={{ accentColor: 'var(--brand-accent)' }}
                  />
                  Yalnızca eksik alanları doldur (mevcut dolu bilgileri koru)
                </label>

                <button
                  type="button"
                  disabled={yukleniyor}
                  onClick={metaIceAktar}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '9px 14px', fontSize: 13, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <Upload size={14} /> {yukleniyor ? 'Eşleştiriliyor…' : 'Paylaşılan meta CSV içe aktar'}
                </button>
              </div>
            </div>

            {csvSonuc && (
              <div className="tabular" style={{
                padding: '10px 12px', borderRadius: 'var(--radius-control)',
                background: 'var(--surface-active)', border: '1px solid var(--brand-accent)',
                fontSize: 12.5, color: 'var(--ink-primary)', lineHeight: 1.5,
              }}>
                Toplam {csvSonuc.toplam_satir} satır okundu · {csvSonuc.eslesen_kitap} kendi kitabınla eşleşti · {csvSonuc.guncellenen_kitap} kayıt güncellendi · {csvSonuc.eslesmeyen_satir} yabancı kayıt atlandı.
              </div>
            )}

            {mesaj && (
              <div style={{ fontSize: 12.5, color: mesaj.startsWith('Hata') ? 'var(--status-danger)' : 'var(--status-ok)', fontWeight: 500 }}>
                {mesaj}
              </div>
            )}
          </div>
        ) : (
        <>
        <div style={{ padding: '18px 18px 0' }}>
          {/* Format */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
              Format
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <label style={radioStyle(format === 'csv')} onClick={() => setFormat('csv')}>
                <input type="radio" checked={format === 'csv'} onChange={() => setFormat('csv')} style={{ display: 'none' }} />
                <FileSpreadsheet size={14} />
                CSV tablosu
              </label>
              <label style={radioStyle(format === 'txt')} onClick={() => setFormat('txt')}>
                <input type="radio" checked={format === 'txt'} onChange={() => setFormat('txt')} style={{ display: 'none' }} />
                <FileText size={14} />
                Düz metin (TXT)
              </label>
            </div>
          </div>

          {/* Kapsam */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
              Kapsam
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <label style={radioStyle(kapsam === 'tum')} onClick={() => setKapsam('tum')}>
                <input type="radio" checked={kapsam === 'tum'} onChange={() => setKapsam('tum')} style={{ display: 'none' }} />
                Tüm kitaplar
              </label>
              <label style={radioStyle(kapsam === 'filtreli')} onClick={() => setKapsam('filtreli')}>
                <input type="radio" checked={kapsam === 'filtreli'} onChange={() => setKapsam('filtreli')} style={{ display: 'none' }} />
                Filtrelenmiş liste
              </label>
            </div>
          </div>

          {/* Alan seçimi */}
          <div style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
                Sütunlar
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setAlanlar(TUM_ALANLAR.map((a) => a.id))}
                  style={{ fontSize: 12, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-accent)', padding: 0 }}
                >
                  Tümü
                </button>
                <span style={{ color: 'var(--line-strong)' }}>|</span>
                <button
                  type="button"
                  onClick={() => setAlanlar([])}
                  style={{ fontSize: 12, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 0 }}
                >
                  Temizle
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {TUM_ALANLAR.map(({ id, label }) => {
                const secili = alanlar.includes(id);
                return (
                  <label
                    key={id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 10px',
                      borderRadius: 'var(--radius-control)',
                      border: `1px solid ${secili ? 'var(--brand-accent)' : 'var(--line-strong)'}`,
                      background: secili ? 'var(--surface-active)' : 'transparent',
                      color: secili ? 'var(--brand-accent)' : 'var(--ink-secondary)',
                      fontSize: 12,
                      cursor: 'pointer',
                      fontWeight: secili ? 600 : 400,
                      userSelect: 'none',
                    }}
                  >
                    <input type="checkbox" checked={secili} onChange={() => alanToggle(id)} style={{ display: 'none' }} />
                    {label}
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Alt butonlar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '13px 18px',
          borderTop: '1px solid var(--line-subtle)',
          background: 'var(--surface-elevated)',
        }}>
          {mesaj ? (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12.5,
              color: mesaj.startsWith('Hata') ? '#b91c1c' : 'var(--brand-accent)',
              fontWeight: 600,
            }}>
              {!mesaj.startsWith('Hata') && <Check size={14} />}
              {mesaj}
            </span>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontVariantNumeric: 'tabular-nums' }}>
              {alanlar.length} sütun seçili
            </span>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={onKapat}
              style={{
                padding: '7px 14px',
                background: 'transparent',
                border: '1px solid var(--line-strong)',
                borderRadius: 'var(--radius-control)',
                fontSize: 13,
                color: 'var(--ink-secondary)',
                cursor: 'pointer',
              }}
            >
              İptal
            </button>
            <button
              type="button"
              onClick={aktar}
              disabled={yukleniyor || alanlar.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 16px',
                background: 'var(--brand-accent)',
                border: 'none',
                borderRadius: 'var(--radius-control)',
                color: 'var(--brand-accent-ink)',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                opacity: (yukleniyor || alanlar.length === 0) ? 0.55 : 1,
              }}
            >
              <Download size={14} />
              {yukleniyor ? 'Aktarılıyor…' : 'Dışa aktar'}
            </button>
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
