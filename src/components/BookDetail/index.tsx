import { useState, useEffect } from 'react';
import { X, BookOpen, RefreshCw, Copy, ExternalLink, Image as ImageIcon, Star, Heart, Check } from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { Kitap, KitapDetay } from '../../types/kitap';
import { useKitapStore } from '../../stores/kitapStore';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import { dosyaAdiCikar, yilCikar, type KitapGrubu } from '../../lib/kitapGruplama';
import FormatRozeti from '../FormatRozeti';
import { isTauri, metaYenile, telegramPanoyaKopyala } from '../../lib/tauri';

interface Props {
  kitap:       KitapDetay;
  grup?:       KitapGrubu;
  onKapat:     () => void;
  onKapakSec?: (kitap: Kitap) => void;
  onToast:     (msg: string) => void;
}

export default function BookDetail({ kitap, grup, onKapat, onKapakSec, onToast }: Props) {
  const { notlarGuncelle, tamDetayAc, kitabiOku, kitaplariYukle, favoriToggle, okunduToggle } = useKitapStore();
  const [notlar, setNotlar] = useState(kitap.notlar ?? '');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [metaYenileniyor, setMetaYenileniyor] = useState(false);

  const palet = kitapSirtPaleti(kitap.id, kitap.sirtRengi);
  const surumler = grup && grup.surumler.length > 0 ? grup.surumler : [kitap];
  const birincilAcilabilir = surumler.find((s) => Boolean(s.dosyaYolu)) ?? kitap;
  const yayinYili = yilCikar(kitap.yayin_tarihi);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onKapat(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onKapat]);

  useEffect(() => {
    setNotlar(kitap.notlar ?? '');
  }, [kitap.id]);

  return (
    <div
      onClick={onKapat}
      style={{
        position: 'fixed', inset: 0, zIndex: 80,
        background: 'rgba(14, 12, 10, 0.66)',
        backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 940, maxHeight: '88vh',
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'calc(var(--radius-panel) + 4px)',
          boxShadow: '0 28px 72px rgba(0,0,0,0.42)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative',
        }}
      >
        {/* Kapat düğmesi */}
        <button
          onClick={onKapat}
          aria-label="Kapat"
          style={{
            position: 'absolute', top: 16, right: 16, zIndex: 4,
            width: 32, height: 32, borderRadius: 'var(--radius-control)',
            background: 'var(--surface-inspector)', border: '1px solid var(--line-subtle)',
            color: 'var(--ink-secondary)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <X size={15} strokeWidth={1.6} />
        </button>

        {/* Üst Editoryal Başlık Şeridi (Kapak renginden hafif atmosfer tonu) */}
        <div style={{
          padding: '28px 32px 24px',
          background: `linear-gradient(135deg, ${palet.bg}24 0%, var(--surface-elevated) 62%, var(--surface-inspector) 100%)`,
          borderBottom: '1px solid var(--line-subtle)',
          display: 'flex',
          gap: 28,
          alignItems: 'flex-start',
        }}>
          {/* Kapak + Değiştir */}
          <div style={{ width: 176, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{
              position: 'relative',
              width: 176, aspectRatio: '2 / 3',
              borderRadius: '3px 8px 8px 3px', overflow: 'hidden',
              background: palet.bg, color: palet.ink,
              boxShadow: 'inset 7px 0 14px rgba(0,0,0,0.28), 0 16px 34px rgba(0,0,0,0.26)',
            }}>
              {kitap.kapakDosya ? (
                <img
                  src={kitap.kapakDosya}
                  alt={kitap.baslik}
                  decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <div style={{ padding: 16, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div className="display-font" style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.3 }}>
                    {kitap.baslik}
                  </div>
                  <div style={{ fontSize: 11.5, opacity: 0.8 }}>{kitap.yazar.join(', ')}</div>
                </div>
              )}
              <div style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', gap: 4 }}>
                {(grup?.bicimler ?? [kitap.dosyaTuru]).map((b) => (
                  <FormatRozeti key={b} tur={b} boyut={22} />
                ))}
              </div>
            </div>

            {onKapakSec && (
              <button
                type="button"
                onClick={() => onKapakSec(kitap)}
                style={sheetSecondaryBtn}
              >
                <ImageIcon size={13} strokeWidth={1.6} /> Kapağı değiştir
              </button>
            )}
          </div>

          {/* Sağ Üst Bilgiler */}
          <div style={{ flex: 1, minWidth: 0, paddingRight: 32 }}>
            {kitap.seri && (
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--brand-accent)', marginBottom: 6 }}>
                {kitap.seri}{kitap.seri_no != null ? ` · Kitap #${kitap.seri_no}` : ''}
              </div>
            )}

            <h1 className="display-font selectable" style={{
              margin: 0, fontSize: 27, fontWeight: 600, lineHeight: 1.2, color: 'var(--ink-primary)',
            }}>
              {kitap.baslik}
            </h1>

            <div className="selectable" style={{ fontSize: 15, color: 'var(--brand-accent)', fontWeight: 500, marginTop: 6 }}>
              {kitap.yazar.join(', ') || 'Yazar belirtilmemiş'}
            </div>

            {kitap.cevirmen && (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                Çeviren veya düzenleyen: <span style={{ color: 'var(--ink-secondary)' }}>{kitap.cevirmen}</span>
              </div>
            )}

            {/* Tür rozetleri */}
            {kitap.tur.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                {kitap.tur.map((t) => (
                  <span
                    key={t}
                    style={{
                      padding: '4px 10px', fontSize: 11.5, fontWeight: 500,
                      borderRadius: 99,
                      background: 'var(--surface-inspector)',
                      border: '1px solid var(--line-subtle)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}

            {/* Bibliyografik Bilgi Kartları */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))',
              gap: 8,
              marginTop: 16,
            }}>
              {kitap.yayinevi && <StatKutusu etiket="Yayınevi" deger={kitap.yayinevi} />}
              {yayinYili && <StatKutusu etiket="Yayın yılı" deger={yayinYili} tabular />}
              {kitap.sayfa_sayisi && <StatKutusu etiket="Sayfa" deger={`${kitap.sayfa_sayisi}`} tabular />}
              {kitap.dil && <StatKutusu etiket="Dil" deger={kitap.dil} />}
              {kitap.puan != null && (
                <StatKutusu
                  etiket="Puan"
                  deger={`${kitap.puan.toFixed(2)} / 5`}
                  alt={kitap.oy_sayisi ? `${kitap.oy_sayisi.toLocaleString('tr-TR')} oy` : undefined}
                  ikon={<Star size={12} fill="currentColor" color="var(--brand-accent)" />}
                  tabular
                />
              )}
              {(kitap.isbn13 || kitap.isbn) && (
                <StatKutusu etiket="ISBN" deger={kitap.isbn13 || kitap.isbn || ''} tabular />
              )}
            </div>

            {/* Ana Eylemler */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16, alignItems: 'center' }}>
              <button
                type="button"
                disabled={!birincilAcilabilir.dosyaYolu}
                onClick={() => kitabiOku(birincilAcilabilir).catch((e) => onToast(`Dosya açılamadı: ${e}`))}
                style={{
                  padding: '8px 18px', fontSize: 13, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)',
                  cursor: birincilAcilabilir.dosyaYolu ? 'pointer' : 'not-allowed',
                  opacity: birincilAcilabilir.dosyaYolu ? 1 : 0.45,
                  display: 'inline-flex', alignItems: 'center', gap: 7,
                }}
              >
                <BookOpen size={14} strokeWidth={1.7} />
                {birincilAcilabilir.dosyaTuru === 'basili'
                  ? 'Matbu kayıt'
                  : `Kitabı aç (${birincilAcilabilir.dosyaTuru.toUpperCase()})`}
              </button>

              <button
                type="button"
                onClick={() => favoriToggle(kitap.id)}
                style={{
                  ...pillActionBtn,
                  color: kitap.favori ? 'var(--brand-accent)' : 'var(--ink-secondary)',
                  borderColor: kitap.favori ? 'var(--brand-accent)' : 'var(--line-strong)',
                }}
              >
                <Heart size={13} fill={kitap.favori ? 'currentColor' : 'none'} />
                {kitap.favori ? 'Seçkide' : 'Seçkiye ekle'}
              </button>

              <button
                type="button"
                onClick={() => okunduToggle(kitap.id)}
                style={{
                  ...pillActionBtn,
                  color: kitap.okundu ? 'var(--status-ok)' : 'var(--ink-secondary)',
                  borderColor: kitap.okundu ? 'var(--status-ok)' : 'var(--line-strong)',
                }}
              >
                <Check size={13} />
                {kitap.okundu ? 'Okundu' : 'Okundu işaretle'}
              </button>

              <button
                type="button"
                onClick={() => isTauri() && telegramPanoyaKopyala(kitap.id).then(() => onToast('Telegram kartı kopyalandı'))}
                style={pillActionBtn}
              >
                <Copy size={13} /> Telegram kopyala
              </button>

              <button
                type="button"
                disabled={metaYenileniyor}
                onClick={async () => {
                  if (!isTauri()) return;
                  setMetaYenileniyor(true);
                  try {
                    await metaYenile(kitap.id);
                    await kitaplariYukle();
                    await tamDetayAc(kitap.id);
                    onToast('Meta veri güncellendi');
                  } catch (e) {
                    onToast(`Meta bulunamadı: ${e}`);
                  } finally {
                    setMetaYenileniyor(false);
                  }
                }}
                style={pillActionBtn}
              >
                <RefreshCw size={13} className={metaYenileniyor ? 'ekdg-spin' : ''} />
                Meta yenile
              </button>

              {(kitap.kaynak || kitap.kaynak_url) && (
                kitap.kaynak_url ? (
                  <button
                    type="button"
                    onClick={() => openUrl(kitap.kaynak_url!).catch(() => window.open(kitap.kaynak_url!, '_blank'))}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '6px 10px', border: 'none', background: 'none', cursor: 'pointer',
                      color: 'var(--brand-accent)', fontSize: 12.5, fontWeight: 500,
                    }}
                  >
                    {kitap.kaynak || 'Kaynak'} <ExternalLink size={12} />
                  </button>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '0 6px' }}>
                    Kaynak: {kitap.kaynak}
                  </span>
                )
              )}
            </div>
          </div>
        </div>

        {/* Alt İçerik Alanı: Açıklama, Tüm Dosyalar ve Kişisel Notlar */}
        <div style={{
          flex: 1, overflowY: 'auto', padding: '24px 32px 28px',
          display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: 28,
        }}>
          {/* Sol: Açıklama */}
          <div>
            <h3 style={{ margin: '0 0 10px', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
              Kitap açıklaması
            </h3>
            {kitap.aciklama ? (
              <p className="selectable" style={{
                margin: 0, fontSize: 14, lineHeight: 1.75,
                color: 'var(--ink-secondary)', whiteSpace: 'pre-line',
              }}>
                {kitap.aciklama}
              </p>
            ) : (
              <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', fontStyle: 'italic' }}>
                Bu kitap için henüz açıklama kaydedilmemiş.
              </div>
            )}
          </div>

          {/* Sağ: Tüm Sürümler / Dosyalar + Kişisel Notlar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <h3 style={{ margin: '0 0 10px', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
                Dosyalar ve biçimler ({surumler.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {surumler.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      padding: '10px 12px',
                      background: 'var(--surface-elevated)',
                      border: '1px solid var(--line-subtle)',
                      borderRadius: 'var(--radius-control)',
                      display: 'flex', flexDirection: 'column', gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                        <FormatRozeti tur={s.dosyaTuru} boyut={18} />
                        {s.dosyaTuru === 'basili' ? 'Matbu kopya' : s.dosyaTuru.toUpperCase()}
                      </span>
                      {s.dosyaYolu && (
                        <button
                          type="button"
                          onClick={() => kitabiOku(s).catch((e) => onToast(`Dosya açılamadı: ${e}`))}
                          style={{
                            padding: '4px 10px', fontSize: 11.5, fontWeight: 500,
                            background: 'var(--surface-active)', color: 'var(--brand-accent)',
                            border: '1px solid var(--brand-accent)', borderRadius: 'var(--radius-control)',
                            cursor: 'pointer',
                          }}
                        >
                          {s.dosyaTuru.toUpperCase()} aç
                        </button>
                      )}
                    </div>
                    {s.dosyaYolu && (
                      <div
                        className="selectable"
                        title={s.dosyaYolu}
                        style={{
                          fontSize: 11.5, fontFamily: 'var(--font-mono)',
                          color: 'var(--ink-muted)', wordBreak: 'break-all', lineHeight: 1.4,
                        }}
                      >
                        {dosyaAdiCikar(s.dosyaYolu)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
                Kişisel notlar
              </h3>
              <textarea
                rows={4}
                value={notlar}
                onChange={(e) => setNotlar(e.target.value)}
                placeholder="Kitapla ilgili notlarınız"
                style={{
                  width: '100%', padding: '10px 12px', fontSize: 13, lineHeight: 1.55,
                  background: 'var(--surface-bg)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                  outline: 'none', resize: 'vertical', fontFamily: 'inherit',
                }}
              />
              <button
                type="button"
                disabled={kaydediliyor}
                onClick={async () => {
                  setKaydediliyor(true);
                  await notlarGuncelle(kitap.id, notlar);
                  setKaydediliyor(false);
                  onToast('Not kaydedildi');
                }}
                style={{
                  marginTop: 8, padding: '7px 14px', fontSize: 12.5, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                {kaydediliyor ? 'Kaydediliyor…' : 'Notu kaydet'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatKutusu({
  etiket,
  deger,
  alt,
  ikon,
  tabular,
}: {
  etiket:   string;
  deger:    string;
  alt?:     string;
  ikon?:    React.ReactNode;
  tabular?: boolean;
}) {
  return (
    <div style={{
      padding: '8px 10px',
      background: 'var(--surface-inspector)',
      border: '1px solid var(--line-subtle)',
      borderRadius: 'var(--radius-control)',
    }}>
      <div style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginBottom: 3 }}>{etiket}</div>
      <div className={tabular ? 'tabular' : undefined} style={{
        fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)',
        display: 'flex', alignItems: 'center', gap: 4,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }} title={deger}>
        {ikon}
        <span>{deger}</span>
      </div>
      {alt && <div className="tabular" style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginTop: 1 }}>{alt}</div>}
    </div>
  );
}

const sheetSecondaryBtn: React.CSSProperties = {
  width: '100%', padding: '7px 12px', fontSize: 12, fontWeight: 500,
  background: 'var(--surface-inspector)', color: 'var(--ink-secondary)',
  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
};

const pillActionBtn: React.CSSProperties = {
  padding: '7px 12px', fontSize: 12, fontWeight: 500,
  background: 'var(--surface-inspector)', color: 'var(--ink-secondary)',
  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
};
