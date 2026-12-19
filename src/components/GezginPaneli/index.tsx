import { useState, useEffect, useMemo } from 'react';
import { Users, Layers, Building2, Tag, Search, ArrowRight, StickyNote, RefreshCw } from 'lucide-react';
import {
  isTauri,
  getGezginAgaci,
  varlikNotuAl,
  varlikNotuKaydet,
  type GezginAgaci,
  type GezginOge,
} from '../../lib/tauri';
import { useKitapStore } from '../../stores/kitapStore';
import { useGorunumStore } from '../../stores/gorunumStore';
import SavedPill from '../../design/SavedPill';

type Kategori = 'yazar' | 'seri' | 'yayinevi' | 'tur';

const KATEGORILER: { id: Kategori; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'yazar',    label: 'Yazarlar',    Icon: Users     },
  { id: 'seri',     label: 'Seriler',     Icon: Layers    },
  { id: 'yayinevi', label: 'Yayınevleri', Icon: Building2 },
  { id: 'tur',      label: 'Türler',      Icon: Tag       },
];

export default function GezginPaneli() {
  const { kitaplar, filtreTemizle, filtreGuncelle, aramaGuncelle, tamDetayAc } = useKitapStore();
  const { gorunumDegistir, oncekiGorunum } = useGorunumStore();

  const [agac, setAgac] = useState<GezginAgaci | null>(null);
  const [kategori, setKategori] = useState<Kategori>('yazar');
  const [ara, setAra] = useState('');
  const [seciliAd, setSeciliAd] = useState<string | null>(null);
  const [notMetni, setNotMetni] = useState('');
  const [notKaydedildi, setNotKaydedildi] = useState(false);

  const yukle = () => {
    if (!isTauri()) return;
    getGezginAgaci().then(setAgac).catch(console.error);
  };

  useEffect(() => {
    yukle();
  }, []);

  const ogeler: GezginOge[] = useMemo(() => {
    if (!agac) return [];
    const ham =
      kategori === 'yazar'
        ? agac.yazarlar
        : kategori === 'seri'
          ? agac.seriler
          : kategori === 'yayinevi'
            ? agac.yayinevleri
            : agac.turler;
    const q = ara.trim().toLocaleLowerCase('tr-TR');
    if (!q) return ham;
    return ham.filter((o) => o.ad.toLocaleLowerCase('tr-TR').includes(q));
  }, [agac, kategori, ara]);

  useEffect(() => {
    if (!seciliAd || !isTauri()) {
      setNotMetni('');
      return;
    }
    varlikNotuAl(kategori, seciliAd).then(setNotMetni).catch(() => setNotMetni(''));
  }, [kategori, seciliAd]);

  const eslesenKitaplar = useMemo(() => {
    if (!seciliAd) return [];
    const hedef = seciliAd.toLocaleLowerCase('tr-TR');
    return kitaplar.filter((k) => {
      if (kategori === 'yazar') return k.yazar.some((y) => y.toLocaleLowerCase('tr-TR') === hedef);
      if (kategori === 'yayinevi') return (k.yayinevi ?? '').toLocaleLowerCase('tr-TR') === hedef;
      if (kategori === 'tur') return k.tur.some((t) => t.toLocaleLowerCase('tr-TR') === hedef);
      return k.baslik.toLocaleLowerCase('tr-TR').includes(hedef);
    });
  }, [kitaplar, kategori, seciliAd]);

  const kitapliktaGoster = () => {
    if (!seciliAd) return;
    filtreTemizle();
    if (kategori === 'tur') {
      aramaGuncelle('');
      filtreGuncelle({ tur: seciliAd });
    } else {
      aramaGuncelle(seciliAd);
    }
    gorunumDegistir(oncekiGorunum);
  };

  const notuKaydet = async () => {
    if (!seciliAd || !isTauri()) return;
    await varlikNotuKaydet(kategori, seciliAd, notMetni).catch(console.error);
    setNotKaydedildi(true);
    setTimeout(() => setNotKaydedildi(false), 1800);
    yukle();
  };

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'var(--surface-bg)' }}>
      {/* Üst başlık */}
      <div style={{
        padding: '18px 24px 14px',
        borderBottom: '1px solid var(--line-subtle)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      }}>
        <div>
          <h1 className="display-font" style={{ margin: 0, fontSize: 21, fontWeight: 600 }}>Gezgin</h1>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
            Yazar, seri, yayınevi ve türlere göre arşivi keşfet ve her biri için özel notlar tut.
          </div>
        </div>
        <button
          type="button"
          onClick={yukle}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '6px 12px', fontSize: 12,
            background: 'transparent', color: 'var(--ink-secondary)',
            border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
          }}
        >
          <RefreshCw size={13} /> Yenile
        </button>
      </div>

      {/* İki sütunlu çalışma alanı */}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '320px 1fr' }}>
        {/* Sol: Kategori sekmeleri ve ağaç listesi */}
        <div style={{
          borderRight: '1px solid var(--line-subtle)',
          background: 'var(--surface-sidebar)',
          display: 'flex', flexDirection: 'column', minHeight: 0,
        }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, padding: '10px 10px 8px' }}>
            {KATEGORILER.map(({ id, label, Icon }) => {
              const aktif = kategori === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setKategori(id); setSeciliAd(null); setAra(''); }}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                    padding: '7px 4px', fontSize: 11, fontWeight: aktif ? 600 : 400,
                    background: aktif ? 'var(--surface-active)' : 'transparent',
                    color: aktif ? 'var(--brand-accent)' : 'var(--ink-secondary)',
                    border: `1px solid ${aktif ? 'var(--brand-accent)' : 'transparent'}`,
                    borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div style={{ padding: '0 10px 8px', position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 19, top: '50%', transform: 'translateY(-65%)', color: 'var(--ink-muted)' }} />
            <input
              value={ara}
              onChange={(e) => setAra(e.target.value)}
              placeholder="Listede filtrele…"
              style={{
                width: '100%', padding: '6px 10px 6px 28px', fontSize: 12.5,
                background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', outline: 'none',
              }}
            />
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px 12px' }}>
            {ogeler.length === 0 ? (
              <div style={{ padding: 20, fontSize: 12.5, color: 'var(--ink-muted)', textAlign: 'center' }}>
                Kayıt bulunamadı.
              </div>
            ) : (
              ogeler.map((o) => {
                const aktif = seciliAd === o.ad;
                return (
                  <button
                    key={o.ad}
                    type="button"
                    onClick={() => setSeciliAd(o.ad)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                      padding: '7px 10px', marginBottom: 2, textAlign: 'left', cursor: 'pointer',
                      background: aktif ? 'var(--surface-active)' : 'transparent',
                      color: aktif ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      fontWeight: aktif ? 600 : 400, fontSize: 12.5,
                      border: 'none', borderRadius: 'var(--radius-control)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.ad}</span>
                      {o.not_var && <StickyNote size={11} color="var(--brand-accent)" style={{ flexShrink: 0 }} />}
                    </span>
                    <span className="tabular" style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                      {o.sayi}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Sağ: Seçili öğe kitapları ve özel not */}
        <div style={{ overflowY: 'auto', padding: 24 }}>
          {!seciliAd ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)', fontSize: 13.5 }}>
              Soldan bir yazar, seri, yayınevi veya tür seç.
            </div>
          ) : (
            <div style={{ maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 className="display-font" style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{seciliAd}</h2>
                  <div className="tabular" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Kitaplığında {eslesenKitaplar.length} eşleşen kayıt
                  </div>
                </div>
                <button
                  type="button"
                  onClick={kitapliktaGoster}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 7,
                    padding: '7px 14px', fontSize: 12.5, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  Kitaplıkta göster <ArrowRight size={14} />
                </button>
              </div>

              {/* Özel not alanı */}
              <div style={{
                padding: 16, background: 'var(--surface-inspector)',
                border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-panel)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {seciliAd} için özel notlar
                  </span>
                  {notKaydedildi && <SavedPill />}
                </div>
                <textarea
                  rows={3}
                  value={notMetni}
                  onChange={(e) => setNotMetni(e.target.value)}
                  onBlur={notuKaydet}
                  placeholder="Okuma sırası, çevirmen tercihi veya kişisel notlarını yaz…"
                  style={{
                    width: '100%', padding: '9px 11px', fontSize: 13, lineHeight: 1.55,
                    background: 'var(--surface-bg)', color: 'var(--ink-primary)',
                    border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                    outline: 'none', resize: 'vertical', fontFamily: 'inherit',
                  }}
                />
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={notuKaydet}
                    style={{
                      padding: '6px 13px', fontSize: 12, fontWeight: 500,
                      background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
                      border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                    }}
                  >
                    Notu kaydet
                  </button>
                </div>
              </div>

              {/* Eşleşen kitap kapakları */}
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 10 }}>
                  Kitaplar
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 14 }}>
                  {eslesenKitaplar.slice(0, 60).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => tamDetayAc(k.id)}
                      style={{
                        display: 'flex', flexDirection: 'column', gap: 6, padding: 0,
                        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
                      }}
                    >
                      <div style={{
                        width: '100%', aspectRatio: '2 / 3', borderRadius: 5, overflow: 'hidden',
                        background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                      }}>
                        {k.kapakDosya ? (
                          <img src={k.kapakDosya} alt={k.baslik} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ padding: 10, fontSize: 11.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>{k.baslik}</div>
                        )}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-primary)', lineHeight: 1.3 }}>
                        {k.baslik}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
