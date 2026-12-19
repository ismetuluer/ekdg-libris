import { useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import {
  BookOpen, Maximize2, Heart, Check, RefreshCw, ImageDown, Layers, FileUp, ExternalLink, Link2, Image as ImageIcon, Trash2,
} from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import FormatRozeti from '../FormatRozeti';
import CopyMorph from '../../design/CopyMorph';
import SavedPill from '../../design/SavedPill';
import HoldButton from '../../design/HoldButton';
import { useKitapStore } from '../../stores/kitapStore';
import { kitapSirtPaleti } from '../../theme/themeEngine';
import { dosyaAdiCikar, yilCikar, type KitapGrubu } from '../../lib/kitapGruplama';
import type { Kitap } from '../../types/kitap';
import { moduleRegistry } from '../../sdk/registry';
import {
  isTauri,
  kapakYenile,
  metaYenile,
  metaUrldenCek,
  metaDosyayaYaz,
  kitapGruptanAyir,
  paylasimSablonUret,
  metinPanoyaKopyala,
  topluKapakIndir,
  topluMetaIndir,
} from '../../lib/tauri';

interface Props {
  onToast:     (msg: string) => void;
  idToGrup?:   Map<number, KitapGrubu>;
  onKapakSec?: (kitap: Kitap) => void;
}

type Sekme = 'aciklama' | 'kunye' | 'duzenle' | 'paylas' | string;

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 9px',
  fontSize: 12.5,
  background: 'var(--surface-bg)',
  color: 'var(--ink-primary)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  outline: 'none',
  fontFamily: 'inherit',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11.5,
  color: 'var(--ink-muted)',
  marginBottom: 4,
};

export default function Inspector({ onToast, idToGrup, onKapakSec }: Props) {
  const {
    kitaplar,
    seciliIdler,
    incelemeKitap,
    incelemeYukleniyor,
    kitaplariYukle,
    kitapSec,
    secimiTemizle,
    tamDetayAc,
    kitabiOku,
    okunduToggle,
    favoriToggle,
    notlarGuncelle,
    kitapGuncelleAction,
    kitapSilAction,
    topluGuncelleAction,
  } = useKitapStore();

  const [sekme, setSekme] = useState<Sekme>('aciklama');
  const [paylasBicim, setPaylasBicim] = useState<'telegram' | 'forum_html' | 'forum_bbcode'>('telegram');
  const [islemSuruyor, setIslemSuruyor] = useState(false);
  const [kaynakUrlGiris, setKaynakUrlGiris] = useState('');
  const [kopyalandi, setKopyalandi] = useState(false);
  const [kaydedildiRozet, setKaydedildiRozet] = useState(false);
  const tabTrackRef = useRef<HTMLDivElement>(null);
  const [tabLens, setTabLens] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const syncTabLens = useCallback(() => {
    const track = tabTrackRef.current;
    if (!track) return;
    const active = track.querySelector('[data-tab-active="true"]') as HTMLElement | null;
    if (!active) {
      setTabLens((p) => ({ ...p, ready: false }));
      return;
    }
    setTabLens({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, []);

  useLayoutEffect(() => {
    syncTabLens();
  }, [sekme, incelemeKitap?.id, syncTabLens]);

  // Tekli düzenleme form state
  const [fBaslik, setFBaslik] = useState('');
  const [fYazar, setFYazar] = useState('');
  const [fYayinevi, setFYayinevi] = useState('');
  const [fCevirmen, setFCevirmen] = useState('');
  const [fYil, setFYil] = useState('');
  const [fSayfa, setFSayfa] = useState('');
  const [fDil, setFDil] = useState('');
  const [fTur, setFTur] = useState('');
  const [fSeri, setFSeri] = useState('');
  const [fIsbn, setFIsbn] = useState('');
  const [fAciklama, setFAciklama] = useState('');
  const [fNotlar, setFNotlar] = useState('');

  // Paylaşım önizleme
  const [tgOnizleme, setTgOnizleme] = useState('');

  // Toplu düzenleme form state
  const [bYayinevi, setBYayinevi] = useState('');
  const [bSeri, setBSeri] = useState('');
  const [bDil, setBDil] = useState('');
  const [bTurEkle, setBTurEkle] = useState('');

  const eklentiSekmeleri = moduleRegistry.getInspectorTabs();
  const topluEklentiEylemleri = moduleRegistry.getBulkActions();

  useEffect(() => {
    if (!incelemeKitap) return;
    setFBaslik(incelemeKitap.baslik);
    setFYazar(incelemeKitap.yazar.join(', '));
    setFYayinevi(incelemeKitap.yayinevi ?? '');
    setFCevirmen(incelemeKitap.cevirmen ?? '');
    setFYil(incelemeKitap.yayin_tarihi ?? '');
    setFSayfa(incelemeKitap.sayfa_sayisi != null ? String(incelemeKitap.sayfa_sayisi) : '');
    setFDil(incelemeKitap.dil ?? '');
    setFTur(incelemeKitap.tur.join(', '));
    setFSeri(incelemeKitap.seri ?? '');
    setFIsbn(incelemeKitap.isbn13 ?? incelemeKitap.isbn ?? '');
    setFAciklama(incelemeKitap.aciklama ?? '');
    setFNotlar(incelemeKitap.notlar ?? '');
  }, [incelemeKitap]);

  useEffect(() => {
    if (sekme === 'paylas' && incelemeKitap) {
      if (isTauri()) {
        paylasimSablonUret(incelemeKitap.id, paylasBicim)
          .then(setTgOnizleme)
          .catch(() => setTgOnizleme(''));
      } else {
        setTgOnizleme(
          `Yazar: ${incelemeKitap.yazar.join(', ')}\nKitap: ${incelemeKitap.baslik}\nYayınevi: ${incelemeKitap.yayinevi ?? '—'}`,
        );
      }
    }
  }, [sekme, paylasBicim, incelemeKitap?.id]);

  // ─── Çoklu Seçim: Toplu Düzenleme Paneli ───────────────────────────────────
  if (seciliIdler.length > 1) {
    const seciliKitaplar = kitaplar.filter((k) => seciliIdler.includes(k.id));
    const toplamSayfa = seciliKitaplar.reduce((t, k) => t + (k.sayfa_sayisi ?? 0), 0);

    const topluKaydet = async () => {
      setIslemSuruyor(true);
      try {
        const n = await topluGuncelleAction({
          ids: seciliIdler,
          yayinevi: bYayinevi || null,
          seri: bSeri || null,
          dil: bDil || null,
          tur_ekle: bTurEkle || null,
        });
        setBYayinevi('');
        setBSeri('');
        setBDil('');
        setBTurEkle('');
        onToast(`${n} kitap güncellendi`);
      } catch (e) {
        onToast(`Hata: ${e}`);
      } finally {
        setIslemSuruyor(false);
      }
    };

    return (
      <aside style={{
        width: 336, flexShrink: 0,
        background: 'var(--surface-inspector)',
        borderLeft: '1px solid var(--line-subtle)',
        display: 'flex', flexDirection: 'column', overflowY: 'auto',
      }}>
        <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--line-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={16} strokeWidth={1.6} color="var(--brand-accent)" />
              <h2 className="display-font" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
                <span className="tabular">{seciliIdler.length}</span> kitap seçili
              </h2>
            </div>
            <button
              onClick={secimiTemizle}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-accent)', fontSize: 12, padding: 0 }}
            >
              Tekli seçime dön
            </button>
          </div>
          <div className="tabular" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4 }}>
            Toplam {toplamSayfa.toLocaleString('tr-TR')} sayfa
          </div>
        </div>

        <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
            Toplu meta düzenleme
          </div>

          <div>
            <label style={labelStyle}>Ortak yayınevi</label>
            <input value={bYayinevi} onChange={(e) => setBYayinevi(e.target.value)} placeholder="Değiştirmek için yazın" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Seri adı</label>
            <input value={bSeri} onChange={(e) => setBSeri(e.target.value)} placeholder="Örn. Modern Klasikler" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Dil</label>
            <input value={bDil} onChange={(e) => setBDil(e.target.value)} placeholder="Örn. Türkçe" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Tür ekle</label>
            <input value={bTurEkle} onChange={(e) => setBTurEkle(e.target.value)} placeholder="Virgülle ayırın" style={inputStyle} />
          </div>

          <button
            onClick={topluKaydet}
            disabled={islemSuruyor}
            style={{
              width: '100%', padding: '8px 12px', fontSize: 13, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              opacity: islemSuruyor ? 0.6 : 1,
            }}
          >
            Seçili {seciliIdler.length} kitaba uygula
          </button>

          <div style={{ borderTop: '1px solid var(--line-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 4 }}>
              Toplu işlemler
            </div>
            <button
              onClick={() => topluGuncelleAction({ ids: seciliIdler, okundu: true }).then((n) => onToast(`${n} kitap okundu işaretlendi`))}
              style={actionBtnStyle}
            >
              <span>Okundu işaretle</span>
            </button>
            <button
              onClick={() => topluGuncelleAction({ ids: seciliIdler, favori: true }).then((n) => onToast(`${n} kitap seçkiye eklendi`))}
              style={actionBtnStyle}
            >
              <span>Seçkiye ekle</span>
            </button>
            <button
              onClick={() => isTauri() && topluMetaIndir(seciliIdler).then(() => kitaplariYukle())}
              style={actionBtnStyle}
            >
              <span>Meta veriyi toplu yenile</span>
            </button>
            <button
              onClick={() => isTauri() && topluKapakIndir(seciliIdler).then(() => kitaplariYukle())}
              style={actionBtnStyle}
            >
              <span>Kapakları toplu indir</span>
            </button>
            {topluEklentiEylemleri.map((act) => (
              <button key={act.id} onClick={() => act.onRun(seciliKitaplar)} style={actionBtnStyle}>
                <span>{act.label}</span>
                {act.etiket && <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{act.etiket}</span>}
              </button>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  // ─── Boş Durum ─────────────────────────────────────────────────────────────
  if (!incelemeKitap) {
    return (
      <aside style={{
        width: 336, flexShrink: 0,
        background: 'var(--surface-inspector)',
        borderLeft: '1px solid var(--line-subtle)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13,
      }}>
        {incelemeYukleniyor ? 'Künye yükleniyor…' : 'İncelemek için raftan bir kitap seçin.'}
      </aside>
    );
  }

  const palet = kitapSirtPaleti(incelemeKitap.id, incelemeKitap.sirtRengi);

  const tekliKaydet = async () => {
    setIslemSuruyor(true);
    try {
      const temizIsbn = fIsbn.replace(/[^0-9xX]/g, '').toUpperCase();
      const yeniIsbn13 = temizIsbn.length === 13 ? temizIsbn : null;
      const yeniIsbn10 = temizIsbn.length === 10 ? temizIsbn : (temizIsbn.length > 0 && temizIsbn.length !== 13 ? fIsbn.trim() : null);

      await kitapGuncelleAction({
        id: incelemeKitap.id,
        baslik: fBaslik.trim() || incelemeKitap.baslik,
        yazar: fYazar.split(',').map((s) => s.trim()).filter(Boolean),
        yayinevi: fYayinevi.trim() || null,
        cevirmen: fCevirmen.trim() || null,
        yayin_tarihi: fYil.trim() || null,
        sayfa_sayisi: fSayfa.trim() ? Number(fSayfa) || null : null,
        dil: fDil.trim() || null,
        tur: fTur.split(',').map((s) => s.trim()).filter(Boolean),
        seri: fSeri.trim() || null,
        seri_no: incelemeKitap.seri_no,
        isbn: yeniIsbn10,
        isbn13: yeniIsbn13,
        ozgun_ad: incelemeKitap.ozgun_ad,
        aciklama: fAciklama.trim() || null,
        notlar: fNotlar.trim() || null,
      });
      setKaydedildiRozet(true);
      setTimeout(() => setKaydedildiRozet(false), 1800);
      onToast('Değişiklikler kaydedildi');
      setSekme('aciklama');
    } catch (e) {
      onToast(`Kaydedilemedi: ${e}`);
    } finally {
      setIslemSuruyor(false);
    }
  };

  return (
    <aside style={{
      width: 344, flexShrink: 0,
      background: 'var(--surface-inspector)',
      borderLeft: '1px solid var(--line-subtle)',
      display: 'flex', flexDirection: 'column', overflowY: 'auto',
    }}>
      {/* Üst Odak Alanı: Kapak, Başlık ve Yazar */}
      <div style={{
        padding: '24px 20px 20px',
        borderBottom: '1px solid var(--line-subtle)',
        background: 'var(--surface-bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
      }}>
        <div
          onClick={() => onKapakSec && onKapakSec(incelemeKitap)}
          title={onKapakSec ? 'Kapağı değiştirmek için tıkla' : undefined}
          style={{
            position: 'relative',
            width: 128,
            height: 192,
            borderRadius: '2px 8px 8px 2px',
            overflow: 'hidden',
            background: palet.bg,
            color: palet.ink,
            border: '1px solid var(--line-subtle)',
            boxShadow: 'inset 4px 0 8px rgba(0,0,0,0.18), 0 6px 16px rgba(0,0,0,0.14)',
            marginBottom: 16,
            cursor: onKapakSec ? 'pointer' : 'default',
          }}
        >
          {incelemeKitap.kapakDosya ? (
            <img
              src={incelemeKitap.kapakDosya}
              alt={incelemeKitap.baslik}
              decoding="async"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <div style={{ padding: 12, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left' }}>
              <div className="display-font" style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.25 }}>
                {incelemeKitap.baslik}
              </div>
              <div className="catalog-mono" style={{ fontSize: 11, opacity: 0.8 }}>
                {incelemeKitap.sayfa_sayisi ? `${incelemeKitap.sayfa_sayisi} s` : incelemeKitap.dosyaTuru.toUpperCase()}
              </div>
            </div>
          )}
          <div style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', gap: 4 }}>
            {(idToGrup?.get(incelemeKitap.id)?.bicimler ?? [incelemeKitap.dosyaTuru]).map((b) => (
              <FormatRozeti key={b} tur={b} boyut={20} />
            ))}
          </div>
        </div>

        <h2 className="display-font selectable" style={{
          margin: 0,
          fontSize: 20,
          fontWeight: 500,
          lineHeight: 1.25,
          color: 'var(--ink-primary)',
          maxWidth: '100%',
        }}>
          {incelemeKitap.baslik}
        </h2>
        <div className="selectable" style={{ fontSize: 13, color: 'var(--ink-secondary)', fontWeight: 400, marginTop: 4 }}>
          {incelemeKitap.yazar.join(', ') || 'Yazar belirtilmemiş'}
        </div>

        <div className="catalog-mono" style={{
          fontSize: 12,
          color: 'var(--ink-muted)',
          marginTop: 8,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '4px 12px',
        }}>
          {incelemeKitap.yayinevi && <span>{incelemeKitap.yayinevi}</span>}
          {yilCikar(incelemeKitap.yayin_tarihi) && <span>{yilCikar(incelemeKitap.yayin_tarihi)}</span>}
          {incelemeKitap.sayfa_sayisi && <span>{incelemeKitap.sayfa_sayisi} s</span>}
          {incelemeKitap.puan != null && (
            <span style={{ color: 'var(--ink-primary)', fontWeight: 500 }}>
              {incelemeKitap.puan.toFixed(2)} / 5
            </span>
          )}
        </div>

        {/* Ana Eylem Satırı */}
        <div style={{ display: 'flex', gap: 8, marginTop: 16, width: '100%' }}>
          <button
            type="button"
            onClick={() => kitabiOku(incelemeKitap).catch((e) => onToast(`Dosya açılamadı: ${e}`))}
            disabled={!incelemeKitap.dosyaYolu}
            className="ekdg-control"
            style={{
              flex: 1, height: 32, padding: '0 12px', fontSize: 13, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)',
              cursor: incelemeKitap.dosyaYolu ? 'pointer' : 'not-allowed',
              opacity: incelemeKitap.dosyaYolu ? 1 : 0.45,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            <BookOpen size={16} strokeWidth={1.5} />
            Kitabı aç
          </button>

          <button
            type="button"
            onClick={() => favoriToggle(incelemeKitap.id)}
            title={incelemeKitap.favori ? 'Seçkiden çıkar' : 'Seçkiye ekle'}
            className="ekdg-control"
            style={{
              ...iconBtnStyle,
              color: incelemeKitap.favori ? 'var(--brand-accent)' : 'var(--ink-muted)',
              background: incelemeKitap.favori ? 'var(--surface-active)' : 'var(--surface-inspector)',
            }}
          >
            <Heart size={16} strokeWidth={1.5} fill={incelemeKitap.favori ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            onClick={() => okunduToggle(incelemeKitap.id)}
            title={incelemeKitap.okundu ? 'Okunmadı işaretle' : 'Okundu işaretle'}
            className="ekdg-control"
            style={{
              ...iconBtnStyle,
              color: incelemeKitap.okundu ? 'var(--status-ok)' : 'var(--ink-muted)',
              background: 'var(--surface-inspector)',
            }}
          >
            <Check size={16} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => tamDetayAc(incelemeKitap.id)}
            title="Ayrıntılı kitap kartı"
            className="ekdg-control"
            style={{ ...iconBtnStyle, background: 'var(--surface-inspector)', color: 'var(--ink-muted)' }}
          >
            <Maximize2 size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Sekmeler */}
      <div
        ref={tabTrackRef}
        style={{
          position: 'relative',
          display: 'flex',
          borderBottom: '1px solid var(--line-subtle)',
          padding: '0 20px',
          gap: 16,
        }}
      >
        {tabLens.ready && (
          <div
            style={{
              position: 'absolute',
              bottom: -1,
              left: 0,
              height: 2,
              background: 'var(--brand-accent)',
              transform: `translateX(${tabLens.left}px)`,
              width: tabLens.width,
              transition: 'transform 220ms var(--yay-egri)',
              pointerEvents: 'none',
            }}
          />
        )}
        {[
          { id: 'aciklama', label: 'Açıklama' },
          { id: 'kunye',    label: 'Künye'    },
          { id: 'duzenle',  label: 'Düzenle'  },
          { id: 'paylas',   label: 'Paylaş'   },
          ...eklentiSekmeleri.map((t) => ({ id: t.id, label: t.label })),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            data-tab-active={sekme === t.id ? 'true' : 'false'}
            onClick={() => setSekme(t.id)}
            className="lens-item"
            style={{
              height: 36,
              padding: 0,
              fontSize: 13,
              fontWeight: sekme === t.id ? 500 : 400,
              background: 'none',
              border: 'none',
              color: sekme === t.id ? 'var(--ink-primary)' : 'var(--ink-muted)',
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sekme İçeriği */}
      <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13 }}>
        {sekme === 'aciklama' && (
          <>
            {incelemeKitap.tur.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {incelemeKitap.tur.map((t) => (
                  <span
                    key={t}
                    style={{
                      padding: '2px 8px',
                      fontSize: 12,
                      borderRadius: 'var(--radius-chip)',
                      background: 'var(--surface-elevated)',
                      border: '1px solid var(--line-subtle)',
                      color: 'var(--ink-secondary)',
                      fontWeight: 400,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}

            <div>
              <div style={labelStyle}>Açıklama</div>
              {incelemeKitap.aciklama ? (
                <p className="selectable" style={{ margin: 0, color: 'var(--ink-secondary)', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
                  {incelemeKitap.aciklama}
                </p>
              ) : (
                <div style={{ color: 'var(--ink-muted)' }}>
                  Bu kitap için henüz açıklama eklenmedi
                </div>
              )}
            </div>

            <div>
              <label style={labelStyle}>Kişisel notlar</label>
              <textarea
                rows={3}
                value={fNotlar}
                onChange={(e) => setFNotlar(e.target.value)}
                onBlur={() => notlarGuncelle(incelemeKitap.id, fNotlar)}
                placeholder="Notunuzu yazın"
                style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
              />
            </div>
          </>
        )}

        {sekme === 'kunye' && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {[
                { k: 'Yayınevi', v: incelemeKitap.yayinevi },
                { k: 'Yayın yılı', v: yilCikar(incelemeKitap.yayin_tarihi) },
                { k: 'Sayfa sayısı', v: incelemeKitap.sayfa_sayisi ? `${incelemeKitap.sayfa_sayisi} sayfa` : null },
                { k: 'Dil', v: incelemeKitap.dil },
                { k: 'Çevirmen / Düzenleyici', v: incelemeKitap.cevirmen },
                { k: 'Seri', v: incelemeKitap.seri ? `${incelemeKitap.seri}${incelemeKitap.seri_no != null ? ` #${incelemeKitap.seri_no}` : ''}` : null },
                { k: 'Özgün ad', v: incelemeKitap.ozgun_ad },
                { k: 'ISBN', v: incelemeKitap.isbn13 || incelemeKitap.isbn },
                { k: 'Puan', v: incelemeKitap.puan != null ? `${incelemeKitap.puan.toFixed(2)} / 5${incelemeKitap.oy_sayisi ? ` (${incelemeKitap.oy_sayisi.toLocaleString('tr-TR')} oy)` : ''}` : null },
                { k: 'Türler', v: incelemeKitap.tur.length > 0 ? incelemeKitap.tur.join(', ') : null },
              ]
                .filter((x) => Boolean(x.v))
                .map(({ k, v }) => (
                  <div
                    key={k}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10,
                      paddingBottom: 7, borderBottom: '1px solid var(--line-subtle)',
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', flexShrink: 0 }}>{k}</span>
                    <span className="selectable" style={{ color: 'var(--ink-primary)', textAlign: 'right', fontWeight: 500, wordBreak: 'break-word' }}>
                      {v}
                    </span>
                  </div>
                ))}
            </div>

            {(incelemeKitap.kaynak || incelemeKitap.kaynak_url) && (
              <div>
                <div style={labelStyle}>Meta veri kaynağı</div>
                {incelemeKitap.kaynak_url ? (
                  <button
                    type="button"
                    onClick={() => openUrl(incelemeKitap.kaynak_url!).catch(() => window.open(incelemeKitap.kaynak_url!, '_blank'))}
                    title={incelemeKitap.kaynak_url}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: 0, border: 'none', background: 'none', cursor: 'pointer',
                      color: 'var(--brand-accent)', fontSize: 12.5, fontWeight: 500,
                    }}
                  >
                    <span>{incelemeKitap.kaynak || 'Kaynak sayfası'}</span>
                    <ExternalLink size={12} />
                  </button>
                ) : (
                  <div style={{ color: 'var(--ink-primary)' }}>{incelemeKitap.kaynak}</div>
                )}
              </div>
            )}

            {(() => {
              const grup = idToGrup?.get(incelemeKitap.id);
              const surumler = grup && grup.surumler.length > 0 ? grup.surumler : [incelemeKitap];
              return (
                <div>
                  <div style={labelStyle}>Dosyalar ({surumler.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {surumler.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          padding: '7px 9px',
                          borderRadius: 'var(--radius-control)',
                          background: 'var(--surface-elevated)',
                          border: '1px solid var(--line-subtle)',
                          display: 'flex', flexDirection: 'column', gap: 4,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 11.5, color: 'var(--ink-primary)' }}>
                            <FormatRozeti tur={s.dosyaTuru} boyut={16} />
                            {s.dosyaTuru === 'basili' ? 'Matbu' : s.dosyaTuru.toUpperCase()}
                          </span>
                          <div style={{ display: 'flex', gap: 8 }}>
                            {s.dosyaYolu && (
                              <button
                                type="button"
                                onClick={() => kitabiOku(s).catch((e) => onToast(`Dosya açılamadı: ${e}`))}
                                style={{
                                  background: 'none', border: 'none', cursor: 'pointer',
                                  color: 'var(--brand-accent)', fontSize: 11.5, fontWeight: 500, padding: 0,
                                }}
                              >
                                Aç
                              </button>
                            )}
                            {s.eslemeGrubu && surumler.length > 1 && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!isTauri()) return;
                                  await kitapGruptanAyir(s.id);
                                  await kitaplariYukle();
                                  onToast('Sürüm ayrıldı');
                                }}
                                style={{
                                  background: 'none', border: 'none', cursor: 'pointer',
                                  color: 'var(--ink-muted)', fontSize: 11.5, padding: 0,
                                }}
                              >
                                Ayır
                              </button>
                            )}
                          </div>
                        </div>
                        {s.dosyaYolu && (
                          <div
                            className="selectable"
                            title={s.dosyaYolu}
                            style={{
                              fontSize: 11, fontFamily: 'var(--font-mono)',
                              color: 'var(--ink-muted)', wordBreak: 'break-all',
                            }}
                          >
                            {dosyaAdiCikar(s.dosyaYolu)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {sekme === 'duzenle' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={labelStyle}>Başlık</label>
              <input value={fBaslik} onChange={(e) => setFBaslik(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Yazar</label>
              <input value={fYazar} onChange={(e) => setFYazar(e.target.value)} placeholder="Virgülle ayırın" style={inputStyle} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={labelStyle}>Sayfa sayısı</label>
                <input value={fSayfa} onChange={(e) => setFSayfa(e.target.value)} className="tabular" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Yayın yılı</label>
                <input value={fYil} onChange={(e) => setFYil(e.target.value)} className="tabular" style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>Yayınevi</label>
              <input value={fYayinevi} onChange={(e) => setFYayinevi(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Çevirmen</label>
              <input value={fCevirmen} onChange={(e) => setFCevirmen(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={labelStyle}>Dil</label>
                <input value={fDil} onChange={(e) => setFDil(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>ISBN</label>
                <input value={fIsbn} onChange={(e) => setFIsbn(e.target.value)} className="tabular" style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>Seri</label>
              <input value={fSeri} onChange={(e) => setFSeri(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Türler</label>
              <input value={fTur} onChange={(e) => setFTur(e.target.value)} placeholder="Virgülle ayırın" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Açıklama</label>
              <textarea rows={4} value={fAciklama} onChange={(e) => setFAciklama(e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
              <button
                onClick={tekliKaydet}
                disabled={islemSuruyor}
                style={{
                  flex: 1, padding: '8px 14px', fontSize: 13, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                {islemSuruyor ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}
              </button>
              {kaydedildiRozet && <SavedPill />}
            </div>

            <div style={{ borderTop: '1px solid var(--line-subtle)', paddingTop: 12, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>
                <div style={labelStyle}>Bağlantıdan meta çek</div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <input
                    value={kaynakUrlGiris}
                    onChange={(e) => setKaynakUrlGiris(e.target.value)}
                    placeholder="Kitapyurdu, Goodreads, 1000Kitap…"
                    style={{ ...inputStyle, flex: 1, fontSize: 11.5 }}
                  />
                  <button
                    type="button"
                    disabled={islemSuruyor || !kaynakUrlGiris.trim()}
                    onClick={async () => {
                      if (!isTauri() || !kaynakUrlGiris.trim()) return;
                      setIslemSuruyor(true);
                      try {
                        const msg = await metaUrldenCek(incelemeKitap.id, kaynakUrlGiris.trim());
                        setKaynakUrlGiris('');
                        await kitaplariYukle();
                        await kitapSec(incelemeKitap.id, false);
                        onToast(msg);
                      } catch (e) {
                        onToast(String(e));
                      } finally {
                        setIslemSuruyor(false);
                      }
                    }}
                    title="Verilen bağlantıdan meta çek"
                    style={{
                      padding: '0 9px', borderRadius: 'var(--radius-control)',
                      background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                      border: 'none', cursor: kaynakUrlGiris.trim() ? 'pointer' : 'default',
                      opacity: kaynakUrlGiris.trim() ? 1 : 0.45,
                      display: 'inline-flex', alignItems: 'center',
                    }}
                  >
                    <Link2 size={13} />
                  </button>
                </div>
              </div>

              {onKapakSec && (
                <button
                  type="button"
                  onClick={() => onKapakSec(incelemeKitap)}
                  style={actionBtnStyle}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ImageIcon size={13} strokeWidth={1.6} />
                    Kapağı değiştir…
                  </span>
                </button>
              )}

              <button
                disabled={islemSuruyor}
                onClick={async () => {
                  if (!isTauri()) return;
                  setIslemSuruyor(true);
                  try {
                    await metaYenile(incelemeKitap.id);
                    await kitaplariYukle();
                    await kitapSec(incelemeKitap.id, false);
                    onToast('Meta veri güncellendi');
                  } catch (e) {
                    onToast(`Meta bulunamadı: ${e}`);
                  } finally {
                    setIslemSuruyor(false);
                  }
                }}
                style={actionBtnStyle}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <RefreshCw size={13} strokeWidth={1.6} className={islemSuruyor ? 'ekdg-spin' : ''} />
                  Meta veriyi yenile
                </span>
              </button>

              <button
                disabled={islemSuruyor}
                onClick={async () => {
                  if (!isTauri()) return;
                  setIslemSuruyor(true);
                  try {
                    await kapakYenile(incelemeKitap.id);
                    await kitaplariYukle();
                    await kitapSec(incelemeKitap.id, false);
                    onToast('Kapak güncellendi');
                  } catch (e) {
                    onToast(`Kapak bulunamadı: ${e}`);
                  } finally {
                    setIslemSuruyor(false);
                  }
                }}
                style={actionBtnStyle}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ImageDown size={13} strokeWidth={1.6} />
                  Kapağı otomatik yenile
                </span>
              </button>

              {incelemeKitap.dosyaYolu && (
                <button
                  disabled={islemSuruyor}
                  onClick={async () => {
                    if (!isTauri()) return;
                    const onay = window.confirm(`"${incelemeKitap.baslik}" meta verileri kaynak dosyaya yazılsın mı?`);
                    if (!onay) return;
                    setIslemSuruyor(true);
                    try {
                      const msg = await metaDosyayaYaz(incelemeKitap.id);
                      onToast(msg);
                    } catch (e) {
                      onToast(`Yazılamadı: ${e}`);
                    } finally {
                      setIslemSuruyor(false);
                    }
                  }}
                  style={actionBtnStyle}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileUp size={13} strokeWidth={1.6} />
                    Meta veriyi dosyaya yaz
                  </span>
                </button>
              )}
              <HoldButton
                disabled={islemSuruyor}
                onConfirm={async () => {
                  await kitapSilAction(incelemeKitap.id);
                  onToast('Katalogdan kaldırıldı');
                }}
                style={{
                  ...actionBtnStyle,
                  marginTop: 4,
                  color: 'var(--status-danger)',
                  borderColor: 'color-mix(in srgb, var(--status-danger) 35%, var(--line-subtle))',
                }}
              >
                <Trash2 size={13} strokeWidth={1.6} />
                <span>Katalogdan kaldır (basılı tut)</span>
              </HoldButton>
            </div>
          </div>
        )}

        {sekme === 'paylas' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{
              display: 'inline-flex', padding: 2, borderRadius: 'var(--radius-control)',
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)', gap: 2,
            }}>
              {([
                { id: 'telegram',     label: 'Telegram'   },
                { id: 'forum_html',   label: 'Forum HTML' },
                { id: 'forum_bbcode', label: 'BBCode'     },
              ] as const).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setPaylasBicim(b.id)}
                  style={{
                    flex: 1, padding: '4px 6px', fontSize: 11.5,
                    fontWeight: paylasBicim === b.id ? 600 : 400,
                    background: paylasBicim === b.id ? 'var(--surface-inspector)' : 'transparent',
                    color: paylasBicim === b.id ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    border: 'none', borderRadius: 'calc(var(--radius-control) - 2px)', cursor: 'pointer',
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {paylasBicim === 'forum_html' && tgOnizleme && (
              <div>
                <div style={labelStyle}>Görsel HTML önizlemesi</div>
                <iframe
                  title="Forum HTML önizleme"
                  sandbox=""
                  srcDoc={`<!doctype html><html><head><style>body{margin:0;padding:10px;font-family:"Segoe UI",sans-serif;font-size:12.5px;line-height:1.5;color:#1F1B16;background:#FAF7F1;}h3{margin:0 0 6px;font-size:14px;}p{margin:4px 0;}</style></head><body>${tgOnizleme}</body></html>`}
                  style={{
                    width: '100%', height: 150,
                    border: '1px solid var(--line-subtle)',
                    borderRadius: 'var(--radius-control)',
                    background: '#FAF7F1',
                  }}
                />
              </div>
            )}

            <div className="selectable" style={{
              padding: 11,
              background: 'var(--surface-bg)',
              border: '1px solid var(--line-subtle)',
              borderRadius: 'var(--radius-control)',
              fontSize: 11.5,
              fontFamily: 'var(--font-mono)',
              lineHeight: 1.55,
              color: 'var(--ink-secondary)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: 220,
              overflowY: 'auto',
            }}>
              {tgOnizleme || 'Şablon hazırlanıyor…'}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!tgOnizleme) return;
                const bitir = () => {
                  setKopyalandi(true);
                  setTimeout(() => setKopyalandi(false), 1600);
                  onToast('Panoya kopyalandı');
                };
                if (isTauri()) {
                  metinPanoyaKopyala(tgOnizleme)
                    .then(bitir)
                    .catch((e) => onToast(`Hata: ${e}`));
                } else {
                  navigator.clipboard?.writeText(tgOnizleme).then(bitir);
                }
              }}
              style={{
                padding: '8px 12px', fontSize: 12.5, fontWeight: 500,
                background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
              }}
            >
              <CopyMorph done={kopyalandi} size={14} />
              <span>{kopyalandi ? 'Kopyalandı' : 'Panoya kopyala'}</span>
            </button>
          </div>
        )}

        {eklentiSekmeleri.map((t) =>
          sekme === t.id ? <div key={t.id}>{t.render(incelemeKitap)}</div> : null,
        )}
      </div>
    </aside>
  );
}

const iconBtnStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--line-subtle)',
  background: 'transparent',
  color: 'var(--ink-secondary)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

const actionBtnStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  fontSize: 12.5,
  textAlign: 'left',
  background: 'transparent',
  color: 'var(--ink-secondary)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};
