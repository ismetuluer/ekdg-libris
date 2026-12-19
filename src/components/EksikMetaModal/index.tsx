import { useState, useEffect, useMemo } from 'react';
import {
  X, Sparkles, RefreshCw, Link2, ChevronLeft, ChevronRight,
  Image as ImageIcon, CheckCircle2, AlertCircle, Play, Loader2,
} from 'lucide-react';
import {
  isTauri,
  getEksikMetaRaporu,
  getKitapDetay,
  kitapGuncelle,
  metaYenile,
  metaUrldenCek,
  topluMetaIndir,
  type EksikMetaRaporu,
  type EksikMetaKaydi,
} from '../../lib/tauri';
import type { Kitap, KitapDetay } from '../../types/kitap';
import { dosyaAdiCikar } from '../../lib/kitapGruplama';
import { useKitapStore } from '../../stores/kitapStore';
import SavedPill from '../../design/SavedPill';

interface Props {
  onKapat:     () => void;
  onKapakSec?: (kitap: Kitap) => void;
  onToast:     (msg: string) => void;
}

type FiltreTipi = 'tumu' | 'kapak' | 'aciklama' | 'yayinevi' | 'tur' | 'sayfa' | 'isbn';

const EKSIK_ETIKET: Record<string, string> = {
  kapak:    'Kapak',
  aciklama: 'Açıklama',
  yayinevi: 'Yayınevi',
  tur:      'Tür',
  sayfa:    'Sayfa',
  isbn:     'ISBN',
};

export default function EksikMetaModal({ onKapat, onKapakSec, onToast }: Props) {
  const { kitaplariYukle, tekKitapYenile } = useKitapStore();
  const [rapor, setRapor] = useState<EksikMetaRaporu | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [filtre, setFiltre] = useState<FiltreTipi>('tumu');
  const [sihirbazIndeks, setSihirbazIndeks] = useState<number | null>(null);

  // Sihirbaz form durumu
  const [aktifDetay, setAktifDetay] = useState<KitapDetay | null>(null);
  const [detayYukleniyor, setDetayYukleniyor] = useState(false);
  const [islemSuruyor, setIslemSuruyor] = useState(false);
  const [kaydedildi, setKaydedildi] = useState(false);
  const [urlGiris, setUrlGiris] = useState('');

  const [fBaslik, setFBaslik] = useState('');
  const [fYazar, setFYazar] = useState('');
  const [fYayinevi, setFYayinevi] = useState('');
  const [fYil, setFYil] = useState('');
  const [fSayfa, setFSayfa] = useState('');
  const [fDil, setFDil] = useState('');
  const [fIsbn, setFIsbn] = useState('');
  const [fTur, setFTur] = useState('');
  const [fAciklama, setFAciklama] = useState('');

  const raporuYukle = async () => {
    if (!isTauri()) {
      setYukleniyor(false);
      return;
    }
    setYukleniyor(true);
    try {
      const r = await getEksikMetaRaporu();
      setRapor(r);
    } catch (e) {
      onToast(`Rapor alınamadı: ${e}`);
    } finally {
      setYukleniyor(false);
    }
  };

  useEffect(() => {
    raporuYukle();
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onKapat(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onKapat]);

  const filtrelenmis: EksikMetaKaydi[] = useMemo(() => {
    if (!rapor) return [];
    if (filtre === 'tumu') return rapor.kayitlar;
    return rapor.kayitlar.filter((k) => k.eksikler.includes(filtre));
  }, [rapor, filtre]);

  const formuDoldur = (d: KitapDetay) => {
    setAktifDetay(d);
    setFBaslik(d.baslik);
    setFYazar(d.yazar.join(', '));
    setFYayinevi(d.yayinevi ?? '');
    setFYil(d.yayin_tarihi ?? '');
    setFSayfa(d.sayfa_sayisi != null ? String(d.sayfa_sayisi) : '');
    setFDil(d.dil ?? '');
    setFIsbn(d.isbn13 ?? d.isbn ?? '');
    setFTur(d.tur.join(', '));
    setFAciklama(d.aciklama ?? '');
    setUrlGiris('');
  };

  const sihirbazYukle = async (idx: number) => {
    const kayit = filtrelenmis[idx];
    if (!kayit) {
      setSihirbazIndeks(null);
      return;
    }
    setSihirbazIndeks(idx);
    setDetayYukleniyor(true);
    setKaydedildi(false);
    try {
      const d = await getKitapDetay(kayit.id);
      formuDoldur(d);
    } catch (e) {
      onToast(`Kitap yüklenemedi: ${e}`);
    } finally {
      setDetayYukleniyor(false);
    }
  };

  const kaydetVeIlerle = async (ilerle: boolean) => {
    if (!aktifDetay || sihirbazIndeks === null) return;
    setIslemSuruyor(true);
    try {
      const temizIsbn = fIsbn.replace(/[^0-9xX]/g, '').toUpperCase();
      await kitapGuncelle({
        id: aktifDetay.id,
        baslik: fBaslik.trim() || aktifDetay.baslik,
        yazar: fYazar.split(',').map((s) => s.trim()).filter(Boolean),
        yayinevi: fYayinevi.trim() || null,
        cevirmen: aktifDetay.cevirmen,
        yayin_tarihi: fYil.trim() || null,
        sayfa_sayisi: fSayfa.trim() ? Number(fSayfa) || null : null,
        dil: fDil.trim() || null,
        tur: fTur.split(',').map((s) => s.trim()).filter(Boolean),
        seri: aktifDetay.seri,
        seri_no: aktifDetay.seri_no,
        isbn: temizIsbn.length === 10 ? temizIsbn : null,
        isbn13: temizIsbn.length === 13 ? temizIsbn : null,
        ozgun_ad: aktifDetay.ozgun_ad,
        aciklama: fAciklama.trim() || null,
        notlar: aktifDetay.notlar,
      });
      await tekKitapYenile(aktifDetay.id);
      setKaydedildi(true);
      setTimeout(() => setKaydedildi(false), 1600);

      if (ilerle) {
        if (sihirbazIndeks + 1 < filtrelenmis.length) {
          await sihirbazYukle(sihirbazIndeks + 1);
        } else {
          await raporuYukle();
          setSihirbazIndeks(null);
          onToast('Listedeki tüm kitaplar gözden geçirildi');
        }
      }
    } catch (e) {
      onToast(`Kaydedilemedi: ${e}`);
    } finally {
      setIslemSuruyor(false);
    }
  };

  const internettenCek = async () => {
    if (!aktifDetay) return;
    setIslemSuruyor(true);
    try {
      await metaYenile(aktifDetay.id);
      const taze = await getKitapDetay(aktifDetay.id);
      formuDoldur(taze);
      await tekKitapYenile(aktifDetay.id);
      onToast('Meta veri çevrimiçi kaynaklardan çekildi');
    } catch (e) {
      onToast(`Bulunamadı: ${e}`);
    } finally {
      setIslemSuruyor(false);
    }
  };

  const linktenCek = async () => {
    if (!aktifDetay || !urlGiris.trim()) return;
    setIslemSuruyor(true);
    try {
      const msg = await metaUrldenCek(aktifDetay.id, urlGiris.trim());
      const taze = await getKitapDetay(aktifDetay.id);
      formuDoldur(taze);
      await tekKitapYenile(aktifDetay.id);
      onToast(msg);
    } catch (e) {
      onToast(String(e));
    } finally {
      setIslemSuruyor(false);
    }
  };

  const topluOtomatikBaslat = async () => {
    if (!isTauri() || filtrelenmis.length === 0) return;
    const idler = filtrelenmis.map((k) => k.id);
    onToast(`${idler.length} kitap için arka plan meta taraması başlatıldı`);
    onKapat();
    topluMetaIndir(idler)
      .then(() => kitaplariYukle())
      .catch(() => {});
  };

  const tamamlanmaOrani = rapor && rapor.toplam_kitap > 0
    ? Math.round((rapor.eksiksiz_sayi / rapor.toplam_kitap) * 100)
    : 100;

  return (
    <div
      onClick={onKapat}
      style={{
        position: 'fixed', inset: 0, zIndex: 90,
        background: 'rgba(14, 12, 10, 0.64)',
        backdropFilter: 'blur(5px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 880, maxHeight: '88vh',
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 26px 68px rgba(0,0,0,0.40)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Üst Başlık */}
        <div style={{
          padding: '15px 20px',
          borderBottom: '1px solid var(--line-subtle)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {sihirbazIndeks !== null && (
              <button
                type="button"
                onClick={async () => {
                  await raporuYukle();
                  setSihirbazIndeks(null);
                }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  padding: '4px 9px', fontSize: 12,
                  background: 'var(--surface-elevated)', color: 'var(--ink-secondary)',
                  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <ChevronLeft size={13} /> Rapor
              </button>
            )}
            <div>
              <div className="display-font" style={{ fontSize: 17, fontWeight: 600 }}>
                {sihirbazIndeks === null ? 'Eksik meta veri raporu' : 'Sıralı meta tamamlama'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 1 }}>
                {sihirbazIndeks === null
                  ? 'Eksik alanı olan kitapları gör, otomatik doldur veya tek tek tamamla.'
                  : `${sihirbazIndeks + 1} / ${filtrelenmis.length} kitap`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {kaydedildi && <SavedPill />}
            <button
              type="button"
              onClick={onKapat}
              style={{ background: 'none', border: 'none', color: 'var(--ink-muted)', cursor: 'pointer', padding: 4 }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* İçerik */}
        {yukleniyor ? (
          <div style={{ padding: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--ink-muted)' }}>
            <Loader2 size={18} className="ekdg-spin" /> Kitaplık taranıyor…
          </div>
        ) : !rapor ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
            Rapor yalnızca masaüstü uygulamasında oluşturulur.
          </div>
        ) : sihirbazIndeks === null ? (
          /* ─── Rapor Özeti Görünümü ─── */
          <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Tamamlanma çubuğu ve aksiyonlar */}
            <div style={{
              padding: 16, background: 'var(--surface-elevated)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-panel)',
              display: 'flex', flexDirection: 'column', gap: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div className="tabular" style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
                    %{tamamlanmaOrani} eksiksiz · {rapor.eksiksiz_sayi} / {rapor.toplam_kitap} kitap
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {rapor.eksik_kitap === 0
                      ? 'Tüm kitaplarının temel meta verileri eksiksiz.'
                      : `${rapor.eksik_kitap} kitapta en az bir eksik bilgi bulundu.`}
                  </div>
                </div>
                {filtrelenmis.length > 0 && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={topluOtomatikBaslat}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '7px 13px', fontSize: 12.5, fontWeight: 500,
                        background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                        border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                      }}
                    >
                      <Sparkles size={13} /> Tümünü otomatik çek ({filtrelenmis.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => sihirbazYukle(0)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '7px 14px', fontSize: 12.5, fontWeight: 500,
                        background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                        border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                      }}
                    >
                      <Play size={13} /> Sırayla tamamla
                    </button>
                  </div>
                )}
              </div>

              <div style={{ height: 6, background: 'var(--surface-bg)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{
                  height: '100%', width: '100%',
                  background: tamamlanmaOrani === 100 ? 'var(--status-ok)' : 'var(--brand-accent)',
                  transform: `scaleX(${tamamlanmaOrani / 100})`, transformOrigin: 'left center',
                  transition: 'transform 220ms var(--yay-egri)',
                }} />
              </div>
            </div>

            {/* Alan bazlı filtre çipleri */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {([
                { id: 'tumu',     ad: 'Tümü',     sayi: rapor.eksik_kitap },
                { id: 'aciklama', ad: 'Açıklama', sayi: rapor.aciklamasiz },
                { id: 'yayinevi', ad: 'Yayınevi', sayi: rapor.yayinevsiz  },
                { id: 'tur',      ad: 'Tür',      sayi: rapor.tursuz      },
                { id: 'kapak',    ad: 'Kapak',    sayi: rapor.kapaksiz    },
                { id: 'sayfa',    ad: 'Sayfa',    sayi: rapor.sayfasiz    },
                { id: 'isbn',     ad: 'ISBN',     sayi: rapor.isbnsiz     },
              ] as const).map((c) => {
                const aktif = filtre === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFiltre(c.id)}
                    className="tabular"
                    style={{
                      padding: '5px 11px', fontSize: 12, fontWeight: aktif ? 600 : 400,
                      borderRadius: 99, cursor: 'pointer',
                      background: aktif ? 'var(--brand-accent)' : 'var(--surface-elevated)',
                      color: aktif ? 'var(--brand-accent-ink)' : 'var(--ink-secondary)',
                      border: `1px solid ${aktif ? 'var(--brand-accent)' : 'var(--line-subtle)'}`,
                    }}
                  >
                    {c.ad} ({c.sayi})
                  </button>
                );
              })}
            </div>

            {/* Eksik kayıt listesi */}
            {filtrelenmis.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--status-ok)', fontSize: 13.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={28} />
                Bu kategoride eksik bilgi yok.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filtrelenmis.slice(0, 200).map((k, idx) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => sihirbazYukle(idx)}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                      padding: '9px 12px', textAlign: 'left', cursor: 'pointer',
                      background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                      borderRadius: 'var(--radius-control)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {k.baslik}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 1 }}>
                        {k.yazar.join(', ') || 'Yazar belirtilmemiş'} · {k.dosya_turu.toUpperCase()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end' }}>
                      {k.eksikler.map((ex) => (
                        <span
                          key={ex}
                          style={{
                            padding: '2px 7px', borderRadius: 99, fontSize: 10.5, fontWeight: 500,
                            background: 'var(--surface-inspector)', border: '1px solid var(--line-subtle)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          {EKSIK_ETIKET[ex] ?? ex}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
                {filtrelenmis.length > 200 && (
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', textAlign: 'center', padding: 8 }}>
                    İlk 200 kayıt gösteriliyor; Sırayla tamamla tüm {filtrelenmis.length} kitapta ilerler.
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ─── Sıralı Tamamlama Sihirbazı ─── */
          <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
            {detayYukleniyor || !aktifDetay ? (
              <div style={{ padding: 48, display: 'flex', justifyContent: 'center', color: 'var(--ink-muted)' }}>
                <Loader2 size={20} className="ekdg-spin" />
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 22 }}>
                {/* Sol: Kapak ve hızlı çekim */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    onClick={() => onKapakSec && onKapakSec(aktifDetay)}
                    title="Kapağı değiştirmek için tıkla"
                    style={{
                      width: 170, aspectRatio: '2 / 3', borderRadius: 6, overflow: 'hidden',
                      background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                      cursor: onKapakSec ? 'pointer' : 'default',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)',
                    }}
                  >
                    {aktifDetay.kapakDosya ? (
                      <img src={aktifDetay.kapakDosya} alt={aktifDetay.baslik} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 12, textAlign: 'center', padding: 12 }}>Kapak yok</span>
                    )}
                  </div>

                  {onKapakSec && (
                    <button type="button" onClick={() => onKapakSec(aktifDetay)} style={wizBtn}>
                      <ImageIcon size={13} /> Kapağı değiştir
                    </button>
                  )}

                  <button type="button" disabled={islemSuruyor} onClick={internettenCek} style={wizBtn}>
                    <RefreshCw size={13} className={islemSuruyor ? 'ekdg-spin' : ''} /> İnternetten çek
                  </button>

                  {aktifDetay.dosyaYolu && (
                    <div style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)', wordBreak: 'break-all', lineHeight: 1.4 }}>
                      {dosyaAdiCikar(aktifDetay.dosyaYolu)}
                    </div>
                  )}
                </div>

                {/* Sağ: Form alanları */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Eksik alan uyarısı */}
                  {filtrelenmis[sihirbazIndeks] && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--brand-accent)' }}>
                      <AlertCircle size={13} />
                      <span>Eksik:</span>
                      {filtrelenmis[sihirbazIndeks].eksikler.map((ex) => (
                        <span key={ex} style={{ padding: '1px 7px', borderRadius: 99, background: 'var(--surface-active)', fontWeight: 600 }}>
                          {EKSIK_ETIKET[ex] ?? ex}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Doğrudan linkten çek */}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      value={urlGiris}
                      onChange={(e) => setUrlGiris(e.target.value)}
                      placeholder="Kaynak linki yapıştır (Kitapyurdu, Goodreads, 1000Kitap…)"
                      style={{ ...inp, flex: 1 }}
                    />
                    <button
                      type="button"
                      disabled={islemSuruyor || !urlGiris.trim()}
                      onClick={linktenCek}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '0 11px', fontSize: 12, fontWeight: 500,
                        background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
                        border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                        cursor: urlGiris.trim() ? 'pointer' : 'default', opacity: urlGiris.trim() ? 1 : 0.5,
                      }}
                    >
                      <Link2 size={13} /> Çek
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={lbl}>Başlık</label>
                      <input value={fBaslik} onChange={(e) => setFBaslik(e.target.value)} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Yazar</label>
                      <input value={fYazar} onChange={(e) => setFYazar(e.target.value)} style={inp} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr 0.7fr 0.8fr', gap: 8 }}>
                    <div>
                      <label style={lbl}>Yayınevi</label>
                      <input value={fYayinevi} onChange={(e) => setFYayinevi(e.target.value)} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Yıl</label>
                      <input value={fYil} onChange={(e) => setFYil(e.target.value)} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Sayfa</label>
                      <input type="number" value={fSayfa} onChange={(e) => setFSayfa(e.target.value)} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Dil</label>
                      <input value={fDil} onChange={(e) => setFDil(e.target.value)} style={inp} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={lbl}>Türler (virgülle)</label>
                      <input value={fTur} onChange={(e) => setFTur(e.target.value)} style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>ISBN</label>
                      <input value={fIsbn} onChange={(e) => setFIsbn(e.target.value)} style={inp} />
                    </div>
                  </div>

                  <div>
                    <label style={lbl}>Açıklama</label>
                    <textarea rows={4} value={fAciklama} onChange={(e) => setFAciklama(e.target.value)} style={{ ...inp, resize: 'vertical', lineHeight: 1.5 }} />
                  </div>

                  {/* Sihirbaz Alt Gezinme */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, paddingTop: 10, borderTop: '1px solid var(--line-subtle)' }}>
                    <button
                      type="button"
                      disabled={sihirbazIndeks <= 0 || islemSuruyor}
                      onClick={() => sihirbazYukle(sihirbazIndeks - 1)}
                      style={{ ...wizBtn, width: 'auto', opacity: sihirbazIndeks <= 0 ? 0.4 : 1 }}
                    >
                      <ChevronLeft size={14} /> Önceki
                    </button>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        disabled={islemSuruyor}
                        onClick={() => {
                          if (sihirbazIndeks + 1 < filtrelenmis.length) sihirbazYukle(sihirbazIndeks + 1);
                          else setSihirbazIndeks(null);
                        }}
                        style={{ ...wizBtn, width: 'auto' }}
                      >
                        Atla <ChevronRight size={14} />
                      </button>

                      <button
                        type="button"
                        disabled={islemSuruyor}
                        onClick={() => kaydetVeIlerle(true)}
                        style={{
                          padding: '7px 16px', fontSize: 12.5, fontWeight: 500,
                          background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                          border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        Kaydet ve sonraki
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const lbl: React.CSSProperties = {
  display: 'block', fontSize: 11, color: 'var(--ink-muted)', marginBottom: 3,
};

const inp: React.CSSProperties = {
  width: '100%', padding: '6px 9px', fontSize: 12.5,
  background: 'var(--surface-bg)', color: 'var(--ink-primary)',
  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
  outline: 'none', fontFamily: 'inherit',
};

const wizBtn: React.CSSProperties = {
  width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  padding: '7px 11px', fontSize: 12, fontWeight: 500,
  background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
};
