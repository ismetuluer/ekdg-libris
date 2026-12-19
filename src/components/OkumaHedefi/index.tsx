import { useEffect, useState } from 'react';
import { Target, Upload, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  isTauri,
  getOkumaHedefi,
  okumaHedefiKaydet,
  goodreadsCsvIceAktar,
  type OkumaHedefiVerisi,
} from '../../lib/tauri';
import { useKitapStore } from '../../stores/kitapStore';

const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export default function OkumaHedefi() {
  const { kitaplariYukle, tamDetayAc } = useKitapStore();
  const [yil, setYil] = useState<number>(() => new Date().getFullYear());
  const [veri, setVeri] = useState<OkumaHedefiVerisi | null>(null);
  const [hedefGiris, setHedefGiris] = useState('24');
  const [kaydedildi, setKaydedildi] = useState(false);
  const [aktariliyor, setAktariliyor] = useState(false);
  const [mesaj, setMesaj] = useState<string | null>(null);

  const yukle = async (y: number) => {
    if (!isTauri()) return;
    try {
      const res = await getOkumaHedefi(y);
      setVeri(res);
      setHedefGiris(String(res.hedef_kitap));
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    yukle(yil);
  }, [yil]);

  const hedefKaydet = async () => {
    const n = Number(hedefGiris);
    if (!isTauri() || !Number.isFinite(n) || n < 1) return;
    await okumaHedefiKaydet(yil, Math.round(n));
    setKaydedildi(true);
    setTimeout(() => setKaydedildi(false), 1600);
    await yukle(yil);
  };

  const goodreadsAktar = async () => {
    if (!isTauri()) return;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sec = await open({
      multiple: false,
      filters: [{ name: 'Goodreads CSV', extensions: ['csv'] }],
    });
    if (!sec || typeof sec !== 'string') return;
    setAktariliyor(true);
    setMesaj(null);
    try {
      const sonuc = await goodreadsCsvIceAktar(sec);
      setMesaj(`Goodreads içe aktarıldı: ${sonuc.eklenen} yeni kitap, ${sonuc.guncellenen} güncellendi.`);
      await kitaplariYukle();
      await yukle(yil);
    } catch (e) {
      setMesaj(`Aktarım hatası: ${e}`);
    } finally {
      setAktariliyor(false);
    }
  };

  const yuzde = veri && veri.hedef_kitap > 0
    ? Math.min(100, Math.round((veri.okunan_yil / veri.hedef_kitap) * 100))
    : 0;
  const maksAy = Math.max(1, ...(veri?.aylik_dagilim ?? [1]));

  return (
    <div style={{ padding: '24px 32px', overflowY: 'auto', height: '100%' }}>
      <div style={{ maxWidth: 960 }}>
        {/* Üst başlık ve Goodreads içe aktarma */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 className="display-font" style={{ margin: 0, fontSize: 28, fontWeight: 500, lineHeight: 1.15 }}>
              Okuma hedefi
            </h1>
            <div style={{
              height: 32,
              display: 'inline-flex', alignItems: 'center', gap: 4,
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
              borderRadius: 'var(--radius-control)', padding: '0 4px',
            }}>
              <button type="button" onClick={() => setYil((y) => y - 1)} style={yilBtn}>
                <ChevronLeft size={16} strokeWidth={1.5} />
              </button>
              <span className="catalog-mono" style={{ fontSize: 13, fontWeight: 500, padding: '0 8px' }}>{yil}</span>
              <button type="button" onClick={() => setYil((y) => y + 1)} style={yilBtn}>
                <ChevronRight size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={aktariliyor}
            onClick={goodreadsAktar}
            className="ekdg-control"
            style={{
              height: 32,
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '0 12px', fontSize: 13, fontWeight: 500,
              background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
              cursor: aktariliyor ? 'wait' : 'pointer',
            }}
          >
            <Upload size={16} strokeWidth={1.5} color="var(--ink-muted)" />
            {aktariliyor ? 'Aktarılıyor' : 'Goodreads CSV içe aktar'}
          </button>
        </div>

        {mesaj && (
          <div style={{
            marginBottom: 16, padding: '8px 12px', borderRadius: 'var(--radius-control)',
            background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
            color: 'var(--ink-primary)', fontSize: 13, fontWeight: 400,
          }}>
            {mesaj}
          </div>
        )}

        {/* Ana hedef kartı */}
        <div style={{
          display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 16, marginBottom: 20,
        }}>
          <div style={kartStil}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Target size={16} strokeWidth={1.5} color="var(--ink-muted)" />
                <span style={{ fontSize: 14, fontWeight: 500 }}>{yil} okuma hedefi</span>
              </div>
              <span className="catalog-mono" style={{ fontSize: 13, fontWeight: 500, color: 'var(--brand-accent)' }}>
                %{yuzde}
              </span>
            </div>

            <div className="catalog-mono" style={{ fontSize: 32, fontWeight: 500, lineHeight: 1, marginBottom: 12 }}>
              {veri?.okunan_yil ?? 0}{' '}
              <span style={{ fontSize: 16, color: 'var(--ink-muted)', fontWeight: 400 }}>
                / {veri?.hedef_kitap ?? 24} cilt
              </span>
            </div>

            <div style={{ height: 6, borderRadius: 4, background: 'var(--surface-elevated)', overflow: 'hidden', marginBottom: 16 }}>
              <div style={{
                height: '100%', width: '100%', background: 'var(--brand-accent)',
                transform: `scaleX(${yuzde / 100})`, transformOrigin: 'left center',
                transition: 'transform 220ms var(--yay-egri)',
              }} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div className="tabular" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Bu yıl okunan sayfa: {(veri?.okunan_sayfa ?? 0).toLocaleString('tr-TR')} · Toplam okunan: {veri?.toplam_okunan ?? 0}
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={hedefGiris}
                  onChange={(e) => setHedefGiris(e.target.value)}
                  style={{
                    width: 68, padding: '4px 8px', fontSize: 12.5,
                    background: 'var(--surface-bg)', color: 'var(--ink-primary)',
                    border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                  }}
                />
                <button
                  type="button"
                  onClick={hedefKaydet}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '5px 11px', fontSize: 12, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  {kaydedildi && <Check size={12} />}
                  {kaydedildi ? 'Kaydedildi' : 'Hedefi güncelle'}
                </button>
              </div>
            </div>
          </div>

          {/* Aylık dağılım */}
          <div style={kartStil}>
            <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 12 }}>Aylık tempo ({yil})</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 118 }}>
              {AYLAR.map((ay, idx) => {
                const sayi = veri?.aylik_dagilim[idx] ?? 0;
                const h = sayi > 0 ? Math.max(8, Math.round((sayi / maksAy) * 100)) : 3;
                return (
                  <div key={ay} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <span className="tabular" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
                      {sayi > 0 ? sayi : ''}
                    </span>
                    <div style={{ width: '100%', height: 74, display: 'flex', alignItems: 'flex-end' }}>
                      <div style={{
                        width: '100%', height: `${h}%`,
                        background: sayi > 0 ? 'var(--brand-accent)' : 'var(--surface-elevated)',
                        borderRadius: '2px 2px 0 0',
                      }} />
                    </div>
                    <span style={{ fontSize: 10, color: 'var(--ink-muted)' }}>{ay}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Okunan kitaplar listesi */}
        <div style={kartStil}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 12 }}>
            Tamamlanan kitaplar
          </div>
          {!veri || veri.son_okunanlar.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
              Henüz okundu olarak işaretlenmiş kitap yok. Goodreads CSV dosyanı içe aktarabilir veya kitapları okundu işaretleyebilirsin.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {veri.son_okunanlar.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => tamDetayAc(k.id)}
                  style={{
                    textAlign: 'left', padding: '9px 11px',
                    background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                    borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {k.baslik}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {k.yazar || 'Yazar yok'}
                    </span>
                    <span className="tabular" style={{ flexShrink: 0 }}>
                      {k.okunma_tarihi ?? ''}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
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

const yilBtn: React.CSSProperties = {
  width: 24, height: 24, border: 'none', background: 'transparent',
  color: 'var(--ink-secondary)', cursor: 'pointer', display: 'inline-flex',
  alignItems: 'center', justifyContent: 'center',
};
