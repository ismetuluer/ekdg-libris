import { useState, useEffect, useRef } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import {
  SlidersHorizontal, Palette, FolderOpen, Globe, Share2, BrainCircuit, Info,
  Plus, X, GripVertical, ArrowLeft, ChevronUp, ChevronDown, Eye, EyeOff, Check, BookA, ExternalLink,
} from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import EkdgLogo from '../Logo/EkdgLogo';
import GorunumStudyosu from './GorunumStudyosu';
import TurSozluguModal from './TurSozluguModal';
import {
  useGorunumStore,
  type AcilisGorunumu,
  type VarsayilanOkuyucu,
  type CiftTiklamaEylemi,
  type SirtEtiketModu,
  type RozetPozisyonu,
} from '../../stores/gorunumStore';
import { useKitapStore } from '../../stores/kitapStore';
import {
  isTauri,
  getSetting, setSetting,
  getDataDir, setDataDir,
  getPluginListesi, pluginGuncelle,
  getEpubEditorKurallari, epubEditorKuralEkle, epubEditorKuralSil,
  getKaynakKurallari, kaynakKuralEkle, kaynakKuralSil,
  getTumTurSozlugu,
  getLibraryFolders, addLibraryFolder, removeLibraryFolder,
  aiTestBaglanti,
  guncellemeKontrolEt,
  guncellemeIndirVeKur,
  onGuncellemeIlerleme,
  calibreKutuphaneIceAktar,
  calibreKutuphaneDisaAktar,
  getAppInfo, getChangelog,
  type PluginDurum, type AppInfo, type SurumNotu, type GuncellemeBilgisi, type GuncellemeIlerleme,
} from '../../lib/tauri';

// ─── Ortak bileşenler ────────────────────────────────────────────────────────

function SekmeBasligi({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="display-font" style={{ margin: '0 0 20px', fontSize: 24, fontWeight: 500, color: 'var(--ink-primary)' }}>
      {children}
    </h2>
  );
}

function AyarGrubu({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 12, fontWeight: 400, color: 'var(--ink-muted)', marginBottom: 8 }}>{baslik}</div>
      <div style={{
        background: 'var(--surface-inspector)',
        borderRadius: 'var(--radius-panel)',
        border: '1px solid var(--line-subtle)',
        overflow: 'hidden',
      }}>
        {children}
      </div>
    </div>
  );
}

function AyarSatiri({
  label, aciklama, son, children,
}: {
  label: string; aciklama?: string; son?: boolean; children: React.ReactNode;
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '12px 16px',
      borderBottom: son ? 'none' : '1px solid var(--line-subtle)',
      gap: 16,
    }}>
      <div>
        <div style={{ fontSize: 13, color: 'var(--ink-primary)', fontWeight: 500 }}>{label}</div>
        {aciklama && <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>{aciklama}</div>}
      </div>
      <div style={{ flexShrink: 0 }}>{children}</div>
    </div>
  );
}

function Toggle({ aktif, onChange }: { aktif: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={aktif}
      onClick={() => onChange(!aktif)}
      style={{
        width: 40, height: 22, borderRadius: 999, border: 'none', padding: 0,
        background: aktif ? 'var(--brand-accent)' : 'var(--line-strong)',
        position: 'relative', cursor: 'pointer', transition: 'background 160ms ease',
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: aktif ? 20 : 2,
        width: 18, height: 18, borderRadius: '50%',
        background: 'var(--brand-accent-ink)',
        transition: 'left 160ms ease',
        boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

const inputStil: React.CSSProperties = {
  padding: '6px 9px',
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--line-strong)',
  background: 'var(--surface-elevated)',
  color: 'var(--ink-primary)',
  fontSize: 12.5,
  outline: 'none',
};

const selectStil: React.CSSProperties = {
  ...inputStil,
  cursor: 'pointer',
  minWidth: 168,
};

// ─── 1. Genel sekmesi ────────────────────────────────────────────────────────

function GenelSekme() {
  const {
    acilisGorunumu, acilisGorunumuSec,
    varsayilanOkuyucu, varsayilanOkuyucuSec,
    ciftTiklamaEylemi, ciftTiklamaEylemiSec,
    incelemePaneliGoster, incelemePaneliGosterSec,
    silmeOnayiIste, silmeOnayiIsteSec,
    animasyonlarAktif, animasyonlarAktifSec,
    siralamaAnahtar, siralamaAyarla,
    birlesikMod, birlesikModSec,
    sirtEtiketModu, sirtEtiketModuSec,
    rozetPozisyonu, rozetPozisyonuGuncelle,
    kartGenislik, kartGenislikGuncelle,
  } = useGorunumStore();
  const { kitaplariYukle } = useKitapStore();

  const [benzerlik, setBenzerlik] = useState(0.35);
  const [kelimeOrani, setKelimeOrani] = useState(0.65);
  const [canliIzleme, setCanliIzleme] = useState(true);
  const [silinenKaldir, setSilinenKaldir] = useState(true);
  const [otomatikGuncelle, setOtomatikGuncelle] = useState(true);

  useEffect(() => {
    if (!isTauri()) return;
    Promise.all([
      getSetting('benzerlik_orani').catch(() => null),
      getSetting('kelime_eslesme_orani').catch(() => null),
      getSetting('canli_izleme_aktif').catch(() => null),
      getSetting('silinen_dosyalari_kaldir').catch(() => null),
      getSetting('otomatik_guncelleme_kontrol').catch(() => null),
    ]).then(([b, k, izle, sil, gunc]) => {
      if (b && !Number.isNaN(Number(b))) setBenzerlik(Number(b));
      if (k && !Number.isNaN(Number(k))) setKelimeOrani(Number(k));
      if (izle !== null) setCanliIzleme(izle !== 'false');
      if (sil !== null) setSilinenKaldir(sil !== 'false');
      if (gunc !== null) setOtomatikGuncelle(gunc !== 'false');
    });
  }, []);

  return (
    <div style={{ maxWidth: 680 }}>
      <SekmeBasligi>Genel</SekmeBasligi>

      <AyarGrubu baslik="Başlangıç ve etkileşim">
        <AyarSatiri
          label="Açılış görünümü"
          aciklama="Uygulama açıldığında kullanılacak raf düzeni"
        >
          <select
            value={acilisGorunumu}
            onChange={(e) => acilisGorunumuSec(e.target.value as AcilisGorunumu)}
            style={selectStil}
          >
            <option value="son">Son kaldığım görünüm</option>
            <option value="karisik-raf">Karışık raf</option>
            <option value="sirtlar">Kitap sırtları</option>
            <option value="kapak-duvari">Kapak duvarı</option>
            <option value="liste">Tablo</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Varsayılan EPUB okuyucu"
          aciklama="EPUB kitapların açılacağı okuyucu tercihi"
        >
          <select
            value={varsayilanOkuyucu}
            onChange={(e) => varsayilanOkuyucuSec(e.target.value as VarsayilanOkuyucu)}
            style={selectStil}
          >
            <option value="yerlesik">Yerleşik EPUB okuyucu</option>
            <option value="sistem">Sistem uygulaması</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Kitaba çift tıklama"
          aciklama="Raf, kapak veya tablo satırına çift tıklama eylemi"
        >
          <select
            value={ciftTiklamaEylemi}
            onChange={(e) => ciftTiklamaEylemiSec(e.target.value as CiftTiklamaEylemi)}
            style={selectStil}
          >
            <option value="detay">Ayrıntılı kitap kartını aç</option>
            <option value="ac">Kitabı doğrudan aç</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Sağ inceleme panelini göster"
          aciklama="Kapatıldığında kitaplık alanı tüm genişliği kullanır"
          son
        >
          <Toggle aktif={incelemePaneliGoster} onChange={incelemePaneliGosterSec} />
        </AyarSatiri>
      </AyarGrubu>

      <AyarGrubu baslik="Kitaplık ve raf düzeni">
        <AyarSatiri
          label="Varsayılan sıralama"
          aciklama="Kitapların raflarda ve kapak duvarında listelenme ölçütü"
        >
          <select
            value={siralamaAnahtar}
            onChange={(e) => {
              siralamaAyarla(e.target.value);
              kitaplariYukle();
            }}
            style={selectStil}
          >
            <option value="tarih">Eklenme tarihi</option>
            <option value="baslik">Kitap adı</option>
            <option value="yazar">Yazar adı</option>
            <option value="yayin_tarihi">Yayın yılı</option>
            <option value="sayfa_sayisi">Sayfa sayısı</option>
            <option value="puan">Puan</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Çoklu biçimleri birleştir"
          aciklama="Aynı kitabın EPUB, PDF ve matbu kopyalarını tek kartta gruplar"
        >
          <Toggle aktif={birlesikMod} onChange={birlesikModSec} />
        </AyarSatiri>

        <AyarSatiri
          label="Kitap sırtı etiketi"
          aciklama="Raf görünümlerinde sırt üzerinde gösterilecek metin"
        >
          <select
            value={sirtEtiketModu}
            onChange={(e) => sirtEtiketModuSec(e.target.value as SirtEtiketModu)}
            style={selectStil}
          >
            <option value="baslik">Yalnızca kitap adı</option>
            <option value="baslik-yazar">Kitap adı ve yazar</option>
            <option value="yazar">Yalnızca yazar</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Biçim rozeti konumu"
          aciklama="Kapak kartlarındaki EPUB, PDF ve Matbu rozet köşesi"
        >
          <select
            value={rozetPozisyonu}
            onChange={(e) => rozetPozisyonuGuncelle(e.target.value as RozetPozisyonu)}
            style={selectStil}
          >
            <option value="sol-ust">Sol üst</option>
            <option value="sag-ust">Sağ üst</option>
            <option value="sol-alt">Sol alt</option>
            <option value="sag-alt">Sağ alt</option>
          </select>
        </AyarSatiri>

        <AyarSatiri
          label="Kapak duvarı kart boyutu"
          aciklama="Alt çubuktaki yakınlaştırma ve Ctrl + fare tekerleği ile eşzamanlı"
          son
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <input
              type="range"
              min={96}
              max={240}
              step={4}
              value={kartGenislik}
              onChange={(e) => kartGenislikGuncelle(Number(e.target.value))}
              style={{ accentColor: 'var(--brand-accent)', width: 150 }}
            />
            <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)', minWidth: 44 }}>
              {kartGenislik} px
            </span>
          </div>
        </AyarSatiri>
      </AyarGrubu>

      <AyarGrubu baslik="Dosya ve katalog güvenliği">
        <AyarSatiri
          label="Klasörleri canlı izle"
          aciklama="Kitaplık klasörüne yeni dosya geldiğinde otomatik tarama başlatır"
        >
          <Toggle
            aktif={canliIzleme}
            onChange={(v) => {
              setCanliIzleme(v);
              setSetting('canli_izleme_aktif', String(v)).catch(() => {});
            }}
          />
        </AyarSatiri>

        <AyarSatiri
          label="Diskten silinen dosyaları katalogdan kaldır"
          aciklama="Klasörden silinen e-kitapları tarama sırasında katalogdan temizler"
        >
          <Toggle
            aktif={silinenKaldir}
            onChange={(v) => {
              setSilinenKaldir(v);
              setSetting('silinen_dosyalari_kaldir', String(v)).catch(() => {});
            }}
          />
        </AyarSatiri>

        <AyarSatiri
          label="Katalogdan kaldırırken onay iste"
          aciklama="Sağ tıkla katalogdan kaldırma işleminden önce doğrulama ister"
          son
        >
          <Toggle aktif={silmeOnayiIste} onChange={silmeOnayiIsteSec} />
        </AyarSatiri>
      </AyarGrubu>

      <AyarGrubu baslik="Eşleştirme hassasiyeti">
        <AyarSatiri
          label="Başlık benzerlik eşiği"
          aciklama={`Meta veri aramasında minimum başlık skoru: ${benzerlik.toFixed(2)}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <input
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={benzerlik}
              onChange={(e) => {
                const v = Number(e.target.value);
                setBenzerlik(v);
                setSetting('benzerlik_orani', String(v)).catch(() => {});
              }}
              style={{ accentColor: 'var(--brand-accent)', width: 150 }}
            />
            <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)', minWidth: 36 }}>
              {benzerlik.toFixed(2)}
            </span>
          </div>
        </AyarSatiri>

        <AyarSatiri
          label="Kelime eşleşme oranı"
          aciklama={`Yazar ve başlık kelime örtüşme alt sınırı: ${kelimeOrani.toFixed(2)}`}
          son
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <input
              type="range"
              min={0.2}
              max={0.95}
              step={0.05}
              value={kelimeOrani}
              onChange={(e) => {
                const v = Number(e.target.value);
                setKelimeOrani(v);
                setSetting('kelime_eslesme_orani', String(v)).catch(() => {});
              }}
              style={{ accentColor: 'var(--brand-accent)', width: 150 }}
            />
            <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)', minWidth: 36 }}>
              {kelimeOrani.toFixed(2)}
            </span>
          </div>
        </AyarSatiri>
      </AyarGrubu>

      <AyarGrubu baslik="Hareket ve güncellemeler">
        <AyarSatiri
          label="Arayüz geçişleri"
          aciklama="Kayan mercekler, sayaçlar ve açılır menü geçişleri"
        >
          <Toggle aktif={animasyonlarAktif} onChange={animasyonlarAktifSec} />
        </AyarSatiri>
        <AyarSatiri
          label="Başlangıçta güncellemeleri otomatik denetle"
          aciklama="Yeni sürüm çıktığında üst çubukta güncelleme düğmesini gösterir"
          son
        >
          <Toggle
            aktif={otomatikGuncelle}
            onChange={(v) => {
              setOtomatikGuncelle(v);
              setSetting('otomatik_guncelleme_kontrol', String(v)).catch(() => {});
            }}
          />
        </AyarSatiri>
      </AyarGrubu>
    </div>
  );
}

// ─── 3. Kitaplık sekmesi ─────────────────────────────────────────────────────

function KuralTablosu({
  satirlar, sutun1, sutun2, onEkle, onSil,
}: {
  satirlar: [string, string][];
  sutun1: string;
  sutun2: string;
  onEkle: (a: string, b: string) => void;
  onSil: (a: string) => void;
}) {
  const [yeniA, setYeniA] = useState('');
  const [yeniB, setYeniB] = useState('');
  return (
    <div>
      {satirlar.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10, fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--surface-elevated)' }}>
              <th style={{ padding: '6px 10px', textAlign: 'left', color: 'var(--ink-muted)', fontWeight: 600 }}>{sutun1}</th>
              <th style={{ padding: '6px 10px', textAlign: 'left', color: 'var(--ink-muted)', fontWeight: 600 }}>{sutun2}</th>
              <th style={{ width: 30 }} />
            </tr>
          </thead>
          <tbody>
            {satirlar.map(([a, b]) => (
              <tr key={a} style={{ borderTop: '1px solid var(--line-subtle)' }}>
                <td style={{ padding: '6px 10px', color: 'var(--ink-primary)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>{a}</td>
                <td style={{ padding: '6px 10px', color: 'var(--ink-secondary)' }}>{b}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => onSil(a)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
                  >
                    <X size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input value={yeniA} onChange={(e) => setYeniA(e.target.value)} placeholder={sutun1} style={{ ...inputStil, flex: 1 }} />
        <input value={yeniB} onChange={(e) => setYeniB(e.target.value)} placeholder={sutun2} style={{ ...inputStil, flex: 1 }} />
        <button
          type="button"
          onClick={() => {
            if (yeniA.trim() && yeniB.trim()) {
              onEkle(yeniA.trim(), yeniB.trim());
              setYeniA('');
              setYeniB('');
            }
          }}
          style={{
            padding: '6px 11px', background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
            border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer', display: 'inline-flex',
          }}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function KutuphaneSekme() {
  const { taramaBaslat, kitaplariYukle, yukleniyor } = useKitapStore();
  const [klasorler, setKlasorler] = useState<string[]>([]);
  const [veriDizini, setVeriDizini] = useState('');
  const [epubKurallar, setEpubKurallar] = useState<[string, string][]>([]);
  const [kaynakKurallar, setKaynakKurallar] = useState<[string, string][]>([]);
  const [sozlukOzet, setSozlukOzet] = useState<{ toplam: number; eksik: number }>({ toplam: 150, eksik: 0 });
  const [sozlukAcik, setSozlukAcik] = useState(false);
  const [gelismisKurallarAcik, setGelismisKurallarAcik] = useState(false);
  const [yedekAl, setYedekAl] = useState(true);
  const [calibreDurum, setCalibreDurum] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    getLibraryFolders().then(setKlasorler).catch(() => {});
    getDataDir().then(setVeriDizini).catch(() => {});
    getEpubEditorKurallari().then(setEpubKurallar).catch(() => {});
    getKaynakKurallari().then(setKaynakKurallar).catch(() => {});
    getTumTurSozlugu()
      .then((p) => setSozlukOzet({ toplam: p.sozluk.length, eksik: p.eksik_turler.length }))
      .catch(() => {});
    getSetting('dosya_yaz_yedek_al').then((v) => v && setYedekAl(v !== 'false'));
  }, []);

  const klasorEkle = async () => {
    if (!isTauri()) return;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sec = await open({ directory: true, multiple: false });
    if (sec && typeof sec === 'string') {
      await addLibraryFolder(sec);
      setKlasorler(await getLibraryFolders());
    }
  };

  const veriDiziniDegistir = async () => {
    if (!isTauri()) return;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sec = await open({ directory: true, multiple: false });
    if (sec && typeof sec === 'string') {
      try {
        const mesaj = await setDataDir(sec);
        setVeriDizini(sec);
        alert(mesaj);
      } catch (e) {
        alert(`Veri dizini değiştirilemedi: ${e}`);
      }
    }
  };

  return (
    <div style={{ maxWidth: 720 }}>
      <SekmeBasligi>Kitaplık</SekmeBasligi>

      <AyarGrubu baslik="Kütüphane klasörleri">
        <div style={{ padding: 16 }}>
          {klasorler.length === 0 ? (
            <div style={{ color: 'var(--ink-muted)', fontSize: 13, marginBottom: 10 }}>Henüz klasör eklenmedi.</div>
          ) : (
            klasorler.map((k) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <FolderOpen size={14} color="var(--ink-muted)" />
                <span className="selectable" style={{ flex: 1, fontSize: 12.5, color: 'var(--ink-primary)', fontFamily: 'var(--font-mono)' }}>
                  {k}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await removeLibraryFolder(k);
                    setKlasorler((p) => p.filter((x) => x !== k));
                  }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
                >
                  <X size={14} />
                </button>
              </div>
            ))
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              onClick={klasorEkle}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 14px', background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                border: 'none', borderRadius: 'var(--radius-control)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
              }}
            >
              <Plus size={14} /> Klasör ekle
            </button>
            <button
              type="button"
              disabled={yukleniyor}
              onClick={() => isTauri() && taramaBaslat()}
              style={{
                padding: '7px 14px', background: 'transparent', color: 'var(--ink-secondary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                fontSize: 13, cursor: yukleniyor ? 'wait' : 'pointer', opacity: yukleniyor ? 0.6 : 1,
              }}
            >
              {yukleniyor ? 'Taranıyor…' : 'Şimdi tara'}
            </button>
          </div>
        </div>
      </AyarGrubu>

      <AyarGrubu baslik="Veri klasörü">
        <div style={{ padding: 16 }}>
          <div className="selectable" style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 10, wordBreak: 'break-all' }}>
            {veriDizini || '—'}
          </div>
          <button
            type="button"
            onClick={veriDiziniDegistir}
            style={{
              padding: '6px 13px', background: 'transparent', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', fontSize: 12.5, cursor: 'pointer',
            }}
          >
            Değiştir…
          </button>
        </div>
      </AyarGrubu>

      <AyarGrubu baslik="Dosyaya yazma">
        <AyarSatiri
          label="Yazmadan önce .bak yedeği oluştur"
          aciklama="EPUB ve PDF dosyalarına meta yazılırken orijinal dosyanın yedeği saklanır."
          son
        >
          <Toggle
            aktif={yedekAl}
            onChange={(v) => {
              setYedekAl(v);
              setSetting('dosya_yaz_yedek_al', String(v)).catch(() => {});
            }}
          />
        </AyarSatiri>
      </AyarGrubu>

      <AyarGrubu baslik="Calibre uyumluluğu">
        <div style={{ padding: 16 }}>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginBottom: 10 }}>
            Calibre kütüphanesindeki metadata.db dosyasını içe aktar veya kitaplığını Calibre klasör yapısında dışa aktar.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={async () => {
                if (!isTauri()) return;
                const { open } = await import('@tauri-apps/plugin-dialog');
                const sec = await open({ directory: true, multiple: false });
                if (!sec || typeof sec !== 'string') return;
                setCalibreDurum('Calibre içe aktarılıyor…');
                try {
                  const s = await calibreKutuphaneIceAktar(sec);
                  await kitaplariYukle();
                  setCalibreDurum(`${s.eklenen} kitap içe aktarıldı (${s.atlanan} zaten vardı).`);
                } catch (e) {
                  setCalibreDurum(`Hata: ${e}`);
                }
              }}
              style={{
                padding: '7px 13px', fontSize: 12.5, fontWeight: 500,
                background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              }}
            >
              Calibre içe aktar
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!isTauri()) return;
                const { open } = await import('@tauri-apps/plugin-dialog');
                const sec = await open({ directory: true, multiple: false });
                if (!sec || typeof sec !== 'string') return;
                setCalibreDurum('Calibre biçiminde dışa aktarılıyor…');
                try {
                  const s = await calibreKutuphaneDisaAktar(sec);
                  setCalibreDurum(`${s.eklenen} kitap Calibre yapısında dışa aktarıldı.`);
                } catch (e) {
                  setCalibreDurum(`Hata: ${e}`);
                }
              }}
              style={{
                padding: '7px 13px', fontSize: 12.5,
                background: 'transparent', color: 'var(--ink-secondary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              }}
            >
              Calibre dışa aktar
            </button>
          </div>
          {calibreDurum && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--brand-accent)' }}>{calibreDurum}</div>
          )}
        </div>
      </AyarGrubu>

      <AyarGrubu baslik="Tür çeviri sözlüğü">
        <AyarSatiri
          label="Yerleşik ve kullanıcı tür sözlüğü"
          aciklama={`${sozlukOzet.toplam} çeviri kayıtlı${sozlukOzet.eksik > 0 ? ` · ${sozlukOzet.eksik} çevrilmemiş tür bulundu` : ''}`}
          son
        >
          <button
            type="button"
            onClick={() => setSozlukAcik(true)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 13px', fontSize: 12.5, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            <BookA size={14} /> Sözlüğü aç
          </button>
        </AyarSatiri>
      </AyarGrubu>

      {/* Gelişmiş tarama kuralları (varsayılan kapalı) */}
      <div style={{ marginBottom: 24 }}>
        <button
          type="button"
          onClick={() => setGelismisKurallarAcik((v) => !v)}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '11px 15px', borderRadius: 'var(--radius-panel)',
            background: 'var(--surface-inspector)', border: '1px solid var(--line-subtle)',
            color: 'var(--ink-secondary)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
          }}
        >
          <span>Gelişmiş tarama kuralları (EPUB editör ve dosya adı etiketleri)</span>
          {gelismisKurallarAcik ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {gelismisKurallarAcik && (
          <div style={{ marginTop: 12 }}>
            <AyarGrubu baslik="EPUB editör kuralları">
              <div style={{ padding: 16 }}>
                <KuralTablosu
                  satirlar={epubKurallar}
                  sutun1="CSS parçası"
                  sutun2="Editör adı"
                  onEkle={(a, b) => epubEditorKuralEkle(a, b).then(() => setEpubKurallar((p) => [...p, [a, b]])).catch(() => {})}
                  onSil={(a) => epubEditorKuralSil(a).then(() => setEpubKurallar((p) => p.filter(([k]) => k !== a))).catch(() => {})}
                />
              </div>
            </AyarGrubu>

            <AyarGrubu baslik="Kaynak kuralları">
              <div style={{ padding: 16 }}>
                <KuralTablosu
                  satirlar={kaynakKurallar}
                  sutun1="Dosya adı parçası"
                  sutun2="Kaynak adı"
                  onEkle={(a, b) => kaynakKuralEkle(a, b).then(() => setKaynakKurallar((p) => [...p, [a, b]])).catch(() => {})}
                  onSil={(a) => kaynakKuralSil(a).then(() => setKaynakKurallar((p) => p.filter(([k]) => k !== a))).catch(() => {})}
                />
              </div>
            </AyarGrubu>
          </div>
        )}
      </div>

      {sozlukAcik && (
        <TurSozluguModal
          onKapat={() => {
            setSozlukAcik(false);
            if (isTauri()) {
              getTumTurSozlugu()
                .then((p) => setSozlukOzet({ toplam: p.sozluk.length, eksik: p.eksik_turler.length }))
                .catch(() => {});
            }
          }}
        />
      )}
    </div>
  );
}

// ─── 4. Veri kaynakları sekmesi (sade sıralama listesi, kaydırıcısız) ────────

const KAYNAK_ADLARI: Record<string, string> = {
  kitapyurdu_meta:    'Kitapyurdu',
  goodreads:          'Goodreads',
  binkitap:           '1000Kitap',
  open_library:       'Open Library',
  amazon_tr:          'Amazon Türkiye',
  bkm:                'BKM Kitap',
  idefix:             'İdefix',
  storytel:           'Storytel',
  marti:              'Martı Yayınları',
  cover_file:         'Dosyadan (EPUB / PDF)',
  kitapyurdu:         'Kitapyurdu',
  google_books:       'Google Books',
  cover_goodreads:    'Goodreads',
  cover_open_library: 'Open Library',
  cover_amazon_tr:    'Amazon Türkiye',
};

function KaynakSatiri({
  plugin, sira, toplam, onToggle, onTasi,
}: {
  plugin: PluginDurum;
  sira: number;
  toplam: number;
  onToggle: (aktif: boolean) => void;
  onTasi: (yon: -1 | 1) => void;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item value={plugin} dragListener={false} dragControls={dragControls}>
      <div style={{
        background: 'var(--surface-inspector)',
        border: '1px solid var(--line-subtle)',
        borderRadius: 'var(--radius-control)',
        padding: '10px 14px',
        marginBottom: 6,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        opacity: plugin.aktif ? 1 : 0.52,
      }}>
        <div
          onPointerDown={(e) => dragControls.start(e)}
          style={{ cursor: 'grab', display: 'flex', color: 'var(--ink-muted)', touchAction: 'none' }}
        >
          <GripVertical size={15} />
        </div>

        <span
          className="tabular"
          style={{
            width: 22, height: 22, borderRadius: 4,
            background: 'var(--surface-elevated)',
            color: 'var(--ink-muted)',
            fontSize: 11.5, fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {sira}
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
            {KAYNAK_ADLARI[plugin.ad] ?? plugin.ad}
          </div>
          {plugin.aciklama && (
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 1 }}>{plugin.aciklama}</div>
          )}
        </div>

        <div style={{ display: 'inline-flex', gap: 2 }}>
          <button
            type="button"
            disabled={sira === 1}
            onClick={() => onTasi(-1)}
            title="Yukarı taşı"
            style={okBtn(sira === 1)}
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            disabled={sira === toplam}
            onClick={() => onTasi(1)}
            title="Aşağı taşı"
            style={okBtn(sira === toplam)}
          >
            <ChevronDown size={14} />
          </button>
        </div>

        <Toggle aktif={plugin.aktif} onChange={onToggle} />
      </div>
    </Reorder.Item>
  );
}

const okBtn = (disabled: boolean): React.CSSProperties => ({
  width: 26, height: 26,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: '1px solid var(--line-subtle)',
  borderRadius: 4,
  background: 'transparent',
  color: 'var(--ink-secondary)',
  cursor: disabled ? 'default' : 'pointer',
  opacity: disabled ? 0.35 : 1,
});

function VeriKaynaklariSekme() {
  const [altSekme, setAltSekme] = useState<'metadata' | 'cover'>('metadata');
  const [pluginler, setPluginler] = useState<PluginDurum[]>([]);

  useEffect(() => {
    if (!isTauri()) return;
    getPluginListesi().then(setPluginler).catch(console.error);
  }, []);

  const gorunurler = pluginler
    .filter((p) => p.tur === altSekme)
    .sort((a, b) => a.oncelik - b.oncelik);

  const siraKaydet = (yeniListe: PluginDurum[]) => {
    const guncellenen = yeniListe.map((p, i) => ({ ...p, oncelik: (i + 1) * 10 }));
    setPluginler((prev) => [...prev.filter((p) => p.tur !== altSekme), ...guncellenen]);
    if (isTauri()) {
      guncellenen.forEach((p) => pluginGuncelle(p.ad, p.aktif, p.oncelik).catch(() => {}));
    }
  };

  const toggleEt = (ad: string, aktif: boolean) => {
    setPluginler((prev) => prev.map((p) => (p.ad === ad ? { ...p, aktif } : p)));
    const p = pluginler.find((x) => x.ad === ad);
    if (p && isTauri()) {
      pluginGuncelle(p.ad, aktif, p.oncelik).catch(console.error);
    }
  };

  const tasi = (idx: number, yon: -1 | 1) => {
    const hedef = idx + yon;
    if (hedef < 0 || hedef >= gorunurler.length) return;
    const kopya = [...gorunurler];
    [kopya[idx], kopya[hedef]] = [kopya[hedef], kopya[idx]];
    siraKaydet(kopya);
  };

  return (
    <div style={{ maxWidth: 680 }}>
      <SekmeBasligi>Veri kaynakları</SekmeBasligi>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {(['metadata', 'cover'] as const).map((t) => {
            const aktif = altSekme === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setAltSekme(t)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 'var(--radius-control)',
                  fontSize: 13,
                  cursor: 'pointer',
                  background: aktif ? 'var(--brand-accent)' : 'var(--surface-inspector)',
                  color: aktif ? 'var(--brand-accent-ink)' : 'var(--ink-secondary)',
                  border: `1px solid ${aktif ? 'var(--brand-accent)' : 'var(--line-strong)'}`,
                  fontWeight: aktif ? 600 : 400,
                }}
              >
                {t === 'metadata' ? 'Meta veri' : 'Kapak'}
              </button>
            );
          })}
        </div>
        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          Üstteki kaynak önce denenir.
        </span>
      </div>

      <Reorder.Group values={gorunurler} onReorder={siraKaydet} style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {gorunurler.map((p, idx) => (
          <KaynakSatiri
            key={p.ad}
            plugin={p}
            sira={idx + 1}
            toplam={gorunurler.length}
            onToggle={(v) => toggleEt(p.ad, v)}
            onTasi={(yon) => tasi(idx, yon)}
          />
        ))}
      </Reorder.Group>
    </div>
  );
}

// ─── 5. Paylaşım şablonları sekmesi (Telegram ve Forum HTML ayrı) ────────────

const VARSAYILAN_TELEGRAM = '👤 <b>Yazar</b>  {yazar}\n📘 <b>Kitap</b>  {baslik}\n🏷 <b>Tür</b>  {tur_hashtag}\n⭐ <b>Puan</b>  {puan}/5 ({oy_sayisi} oy)\n🏢 <b>Yayınevi</b>  {yayinevi}\n📅 <b>Tarih</b>  {yayin_tarihi} · 📄 {sayfa_sayisi} sayfa\n💾 {dosya_turu}\n\n📝 <b>Açıklama</b>\n{aciklama_kisa}\n\n🔗 Kaynak: {kaynak}';
const VARSAYILAN_FORUM = '<div class="kitap-kart">\n  <h3>{baslik}</h3>\n  <p><strong>Yazar:</strong> {yazar} · <strong>Yayınevi:</strong> {yayinevi} ({yayin_tarihi})</p>\n  <p><strong>Tür:</strong> {tur} · <strong>Sayfa:</strong> {sayfa_sayisi} · <strong>Puan:</strong> {puan}/5</p>\n  <p>{aciklama_kisa}</p>\n</div>';
const VARSAYILAN_BBCODE = '[b]{baslik}[/b]\n[b]Yazar:[/b] {yazar}\n[b]Yayınevi:[/b] {yayinevi} ({yayin_tarihi})\n[b]Tür:[/b] {tur} · [b]Sayfa:[/b] {sayfa_sayisi} · [b]Puan:[/b] {puan}/5\n\n{aciklama_kisa}';

const ORNEK_KITAP: Record<string, string> = {
  baslik: 'Suç ve Ceza',
  yazar: 'Fyodor Dostoyevski',
  yayinevi: 'İş Bankası Kültür Yayınları',
  cevirmen: 'Mazlum Beyhan',
  ozgun_ad: 'Prestupleniye i nakazaniye',
  seri: 'Modern Klasikler #1',
  yayin_tarihi: '1866',
  sayfa_sayisi: '687',
  dil: 'Türkçe',
  isbn: '9789754589023',
  tur: 'Roman, Klasikler',
  tur_hashtag: '#Roman #Klasikler',
  puan: '4.62',
  oy_sayisi: '59.296',
  dosya_turu: 'EPUB',
  kalite: 'Clear Scan',
  kaynak: 'Kitapyurdu',
  aciklama_kisa: 'St. Petersburg\'da yaşayan yoksul bir öğrencinin suç ve vicdan arasındaki yolculuğu.',
};

function PaylasimSablonlariSekme() {
  const [altSekme, setAltSekme] = useState<'telegram' | 'forum' | 'bbcode'>('telegram');
  const [telegramSablon, setTelegramSablon] = useState(VARSAYILAN_TELEGRAM);
  const [forumSablon, setForumSablon] = useState(VARSAYILAN_FORUM);
  const [bbcodeSablon, setBbcodeSablon] = useState(VARSAYILAN_BBCODE);
  const [kaydedildi, setKaydedildi] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isTauri()) return;
    getSetting('telegram_sablonu').then((v) => v && setTelegramSablon(v));
    getSetting('forum_sablonu').then((v) => v && setForumSablon(v));
    getSetting('forum_bbcode_sablonu').then((v) => v && setBbcodeSablon(v));
  }, []);

  const aktifSablon = altSekme === 'telegram' ? telegramSablon : altSekme === 'forum' ? forumSablon : bbcodeSablon;
  const setAktifSablon = altSekme === 'telegram' ? setTelegramSablon : altSekme === 'forum' ? setForumSablon : setBbcodeSablon;

  const degiskenEkle = (degisken: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const bas = el.selectionStart;
    const son = el.selectionEnd;
    const yeni = aktifSablon.slice(0, bas) + `{${degisken}}` + aktifSablon.slice(son);
    setAktifSablon(yeni);
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = bas + degisken.length + 2;
      el.focus();
    });
  };

  const onizle = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => ORNEK_KITAP[k] ?? `{${k}}`);

  const kaydet = () => {
    const anahtar = altSekme === 'telegram' ? 'telegram_sablonu' : altSekme === 'forum' ? 'forum_sablonu' : 'forum_bbcode_sablonu';
    setSetting(anahtar, aktifSablon)
      .then(() => {
        setKaydedildi(true);
        setTimeout(() => setKaydedildi(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <div style={{ maxWidth: 820 }}>
      <SekmeBasligi>Paylaşım şablonları</SekmeBasligi>

      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {([
          { id: 'telegram', label: 'Telegram' },
          { id: 'forum',    label: 'Forum HTML' },
          { id: 'bbcode',   label: 'Forum BBCode' },
        ] as const).map((t) => {
          const aktif = altSekme === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAltSekme(t.id)}
              style={{
                padding: '6px 14px', borderRadius: 'var(--radius-control)', fontSize: 13, cursor: 'pointer',
                background: aktif ? 'var(--brand-accent)' : 'var(--surface-inspector)',
                color: aktif ? 'var(--brand-accent-ink)' : 'var(--ink-secondary)',
                border: `1px solid ${aktif ? 'var(--brand-accent)' : 'var(--line-strong)'}`,
                fontWeight: aktif ? 600 : 400,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>Şablon</div>
          <textarea
            ref={textareaRef}
            value={aktifSablon}
            onChange={(e) => setAktifSablon(e.target.value)}
            rows={12}
            style={{
              width: '100%', padding: '10px 12px',
              background: 'var(--surface-inspector)', border: '1px solid var(--line-strong)',
              borderRadius: 'var(--radius-panel)', fontSize: 12.5, color: 'var(--ink-primary)',
              resize: 'vertical', fontFamily: 'var(--font-mono)', lineHeight: 1.6,
            }}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, margin: '10px 0' }}>
            {Object.keys(ORNEK_KITAP).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => degiskenEkle(k)}
                style={{
                  padding: '3px 7px', borderRadius: 'var(--radius-control)', fontSize: 11,
                  background: 'var(--surface-active)', color: 'var(--brand-accent)',
                  border: '1px solid var(--line-subtle)', cursor: 'pointer', fontFamily: 'var(--font-mono)',
                }}
              >
                {`{${k}}`}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={kaydet}
              style={{
                padding: '7px 16px', background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                border: 'none', borderRadius: 'var(--radius-control)', fontSize: 13, cursor: 'pointer', fontWeight: 500,
              }}
            >
              {kaydedildi ? 'Kaydedildi' : 'Kaydet'}
            </button>
            <button
              type="button"
              onClick={() => setAktifSablon(
                altSekme === 'telegram' ? VARSAYILAN_TELEGRAM : altSekme === 'forum' ? VARSAYILAN_FORUM : VARSAYILAN_BBCODE,
              )}
              style={{
                padding: '7px 14px', background: 'transparent', color: 'var(--ink-secondary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', fontSize: 13, cursor: 'pointer',
              }}
            >
              Varsayılana döndür
            </button>
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>Önizleme</div>
          <div
            className="selectable"
            style={{
              padding: '14px 16px', background: 'var(--surface-inspector)', borderRadius: 'var(--radius-panel)',
              border: '1px solid var(--line-subtle)', fontSize: 12.5, lineHeight: 1.65,
              fontFamily: 'var(--font-mono)', color: 'var(--ink-primary)', whiteSpace: 'pre-wrap',
              wordBreak: 'break-word', minHeight: 210,
            }}
          >
            {onizle(aktifSablon)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── 6. Yapay zeka sekmesi ───────────────────────────────────────────────────

const VARSAYILAN_MODELLER: Record<string, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  claude: 'claude-3-5-haiku-latest',
  custom: 'llama3.1',
};

function YapayZekaSekme() {
  const [saglayici, setSaglayici] = useState('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [baseUrl, setBaseUrl] = useState('');
  const [metaYedek, setMetaYedek] = useState(false);
  const [anahtarGoster, setAnahtarGoster] = useState(false);
  const [testSonuc, setTestSonuc] = useState<{ ok: boolean; mesaj: string } | null>(null);
  const [testEdiliyor, setTestEdiliyor] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    getSetting('ai_saglayici').then((v) => v && setSaglayici(v));
    getSetting('ai_api_key').then((v) => v !== null && setApiKey(v));
    getSetting('ai_model').then((v) => v && setModel(v));
    getSetting('ai_base_url').then((v) => v !== null && setBaseUrl(v));
    getSetting('ai_meta_yedek').then((v) => v && setMetaYedek(v === 'true'));
  }, []);

  const kaydet = async () => {
    if (!isTauri()) return;
    await Promise.all([
      setSetting('ai_saglayici', saglayici),
      setSetting('ai_api_key', apiKey.trim()),
      setSetting('ai_model', model.trim()),
      setSetting('ai_base_url', baseUrl.trim()),
      setSetting('ai_meta_yedek', String(metaYedek)),
    ]);
  };

  const baglantiTestEt = async () => {
    if (!isTauri()) return;
    setTestEdiliyor(true);
    setTestSonuc(null);
    try {
      await kaydet();
      const yanit = await aiTestBaglanti();
      setTestSonuc({ ok: true, mesaj: yanit || 'Bağlantı başarılı' });
    } catch (e) {
      setTestSonuc({ ok: false, mesaj: String(e) });
    } finally {
      setTestEdiliyor(false);
    }
  };

  return (
    <div style={{ maxWidth: 680 }}>
      <SekmeBasligi>Yapay zeka</SekmeBasligi>

      <AyarGrubu baslik="Sağlayıcı bağlantısı">
        <AyarSatiri label="Sağlayıcı" aciklama="Harici eklentiler bu bağlantıyı EKDG.ai üzerinden ortak kullanır.">
          <select
            value={saglayici}
            onChange={(e) => {
              const s = e.target.value;
              setSaglayici(s);
              setModel(VARSAYILAN_MODELLER[s] ?? '');
              setSetting('ai_saglayici', s).catch(() => {});
              setSetting('ai_model', VARSAYILAN_MODELLER[s] ?? '').catch(() => {});
            }}
            style={selectStil}
          >
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="claude">Anthropic Claude</option>
            <option value="custom">Özel / Ollama (OpenAI uyumlu)</option>
          </select>
        </AyarSatiri>

        <AyarSatiri label="API anahtarı">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type={anahtarGoster ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onBlur={() => setSetting('ai_api_key', apiKey.trim()).catch(() => {})}
              placeholder={saglayici === 'custom' ? 'İsteğe bağlı' : 'API anahtarını gir'}
              style={{ ...inputStil, width: 220, fontFamily: 'var(--font-mono)' }}
            />
            <button
              type="button"
              onClick={() => setAnahtarGoster((v) => !v)}
              style={{
                width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                background: 'transparent', color: 'var(--ink-muted)', cursor: 'pointer',
              }}
            >
              {anahtarGoster ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </AyarSatiri>

        <AyarSatiri label="Model">
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            onBlur={() => setSetting('ai_model', model.trim()).catch(() => {})}
            style={{ ...inputStil, width: 220, fontFamily: 'var(--font-mono)' }}
          />
        </AyarSatiri>

        {saglayici === 'custom' && (
          <AyarSatiri label="Sunucu adresi" aciklama="Örn. http://localhost:11434/v1">
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              onBlur={() => setSetting('ai_base_url', baseUrl.trim()).catch(() => {})}
              placeholder="http://localhost:11434/v1"
              style={{ ...inputStil, width: 250, fontFamily: 'var(--font-mono)' }}
            />
          </AyarSatiri>
        )}

        <AyarSatiri
          label="Meta veri yedeği"
          aciklama="Klasik kaynaklar sonuç bulamadığında yapay zekaya danış."
          son
        >
          <Toggle
            aktif={metaYedek}
            onChange={(v) => {
              setMetaYedek(v);
              setSetting('ai_meta_yedek', String(v)).catch(() => {});
            }}
          />
        </AyarSatiri>
      </AyarGrubu>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          disabled={testEdiliyor}
          onClick={baglantiTestEt}
          style={{
            padding: '7px 16px', background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
            border: 'none', borderRadius: 'var(--radius-control)', fontSize: 13, fontWeight: 500,
            cursor: testEdiliyor ? 'wait' : 'pointer', opacity: testEdiliyor ? 0.65 : 1,
          }}
        >
          {testEdiliyor ? 'Test ediliyor…' : 'Bağlantıyı test et'}
        </button>

        {testSonuc && (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5,
            color: testSonuc.ok ? 'var(--status-ok)' : 'var(--status-danger)',
          }}>
            {testSonuc.ok && <Check size={14} />}
            {testSonuc.mesaj}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── 7. Hakkında sekmesi ─────────────────────────────────────────────────────

function HakkindaSekme() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [degisiklikler, setDegisiklikler] = useState<SurumNotu[]>([]);
  const [guncelleme, setGuncelleme] = useState<GuncellemeBilgisi | null>(null);
  const [ilerleme, setIlerleme] = useState<GuncellemeIlerleme | null>(null);
  const [kuruluyor, setKuruluyor] = useState(false);
  const [kontrolEdiliyor, setKontrolEdiliyor] = useState(false);
  const [kontrolHata, setKontrolHata] = useState<string | null>(null);
  const [notlarAcik, setNotlarAcik] = useState(false);
  const [teknikAcik, setTeknikAcik] = useState(false);

  useEffect(() => {
    if (!isTauri()) {
      setAppInfo({ surum: '1.0.0', schema_version: 13, data_dir: 'Yerel veri klasörü', config_dir: 'Yerel yapılandırma klasörü', portable: false });
      return;
    }
    getAppInfo().then(setAppInfo).catch(() => {});
    getChangelog().then(setDegisiklikler).catch(() => {});
    let unlisten: (() => void) | undefined;
    onGuncellemeIlerleme((p) => setIlerleme(p))
      .then((fn) => { unlisten = fn; })
      .catch(() => {});
    return () => { if (unlisten) unlisten(); };
  }, []);

  const guncellemeDenetle = async () => {
    if (!isTauri()) return;
    setKontrolEdiliyor(true);
    setKontrolHata(null);
    try {
      setGuncelleme(await guncellemeKontrolEt());
    } catch (e) {
      setKontrolHata(String(e));
    } finally {
      setKontrolEdiliyor(false);
    }
  };

  const simdiGuncelle = async () => {
    if (!guncelleme || kuruluyor) return;
    if (!guncelleme.can_self_update) {
      openUrl(guncelleme.release_url).catch(() => {});
      return;
    }
    setKuruluyor(true);
    setKontrolHata(null);
    setIlerleme({ stage: 'downloading', percent: 0, downloaded_mb: 0, total_mb: 0 });
    try {
      await guncellemeIndirVeKur(guncelleme);
    } catch (e) {
      setKuruluyor(false);
      setIlerleme(null);
      setKontrolHata(String(e));
    }
  };

  return (
    <div style={{ maxWidth: 560, margin: '8px auto 0' }}>
      {/* Merkezli Masaüstü Marka Kartı */}
      <div style={{
        background: 'var(--surface-inspector)',
        border: '1px solid var(--line-subtle)',
        borderRadius: 'var(--radius-panel)',
        padding: '32px 28px 26px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        marginBottom: 16,
      }}>
        <EkdgLogo size={64} style={{ marginBottom: 14 }} />
        <h2 className="display-font" style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 600 }}>
          EKDG Libris
        </h2>
        <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 10 }}>
          Kişisel e-kitap kitaplığı ve modüler okuma platformu
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
          <span
            className="catalog-mono"
            style={{
              padding: '2px 8px', borderRadius: 'var(--radius-chip)', fontSize: 12, fontWeight: 500,
              background: 'var(--surface-elevated)', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-subtle)',
            }}
          >
            v{appInfo?.surum ?? '1.0.0'}
          </span>
          {appInfo?.portable && (
            <span
              className="catalog-mono"
              style={{
                padding: '2px 8px', borderRadius: 'var(--radius-chip)', fontSize: 12, fontWeight: 500,
                background: 'var(--surface-elevated)', color: 'var(--brand-accent)',
                border: '1px solid var(--line-strong)',
              }}
            >
              Taşınabilir
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            disabled={kontrolEdiliyor}
            onClick={guncellemeDenetle}
            className="ekdg-control"
            style={{
              height: 32, padding: '0 16px', fontSize: 13, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)',
              cursor: kontrolEdiliyor ? 'wait' : 'pointer',
            }}
          >
            {kontrolEdiliyor ? 'Denetleniyor' : 'Güncellemeleri denetle'}
          </button>

          <button
            type="button"
            onClick={() => openUrl('https://github.com/ismetuluer/ekdg-libris').catch(() => {})}
            className="ekdg-control"
            style={{
              height: 32, display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '0 12px', fontSize: 13, fontWeight: 500,
              background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            GitHub <ExternalLink size={16} strokeWidth={1.5} color="var(--ink-muted)" />
          </button>
        </div>

        {guncelleme && (
          <div style={{ marginTop: 16, width: '100%', fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            {!guncelleme.has_update ? (
              <span style={{ color: 'var(--status-ok)', fontWeight: 500 }}>
                En güncel sürüm yüklü · v{guncelleme.current_version}
              </span>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <span className="catalog-mono" style={{ color: 'var(--ink-primary)', fontWeight: 500 }}>
                    Yeni sürüm hazır: v{guncelleme.latest_version}
                  </span>
                  <button
                    type="button"
                    disabled={kuruluyor}
                    onClick={simdiGuncelle}
                    className="ekdg-control"
                    style={{
                      height: 32, display: 'inline-flex', alignItems: 'center', gap: 8,
                      padding: '0 12px', fontSize: 12, fontWeight: 500,
                      background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                      border: 'none', borderRadius: 'var(--radius-control)',
                      cursor: kuruluyor ? 'wait' : 'pointer',
                    }}
                  >
                    {kuruluyor
                      ? ilerleme?.stage === 'verifying'
                        ? 'SHA-256 doğrulanıyor'
                        : ilerleme?.stage === 'installing'
                          ? 'Yeniden başlatılıyor'
                          : `İndiriliyor %${ilerleme?.percent ?? 0}`
                      : guncelleme.can_self_update
                        ? 'İndir ve otomatik güncelle'
                        : 'İndirme sayfasını aç'}
                  </button>
                </div>

                {kuruluyor && ilerleme && (
                  <div style={{ width: '100%', maxWidth: 320 }}>
                    <div style={{ height: 4, borderRadius: 4, background: 'var(--surface-elevated)', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: '100%',
                        background: 'var(--status-ok)',
                        transform: `scaleX(${ilerleme.percent / 100})`,
                        transformOrigin: 'left center',
                        transition: 'transform 160ms var(--yay-egri)',
                      }} />
                    </div>
                    {ilerleme.total_mb > 0 && (
                      <div className="catalog-mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 4 }}>
                        {ilerleme.downloaded_mb.toFixed(1)} MB / {ilerleme.total_mb.toFixed(1)} MB
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {kontrolHata && (
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--status-danger)' }}>{kontrolHata}</div>
        )}

        <div style={{ marginTop: 22, fontSize: 11.5, color: 'var(--ink-muted)' }}>
          © {new Date().getFullYear()} EKDG · Yerel öncelikli, reklamsız masaüstü yazılımı
        </div>
      </div>

      {/* Açılır Sürüm Notları */}
      {degisiklikler.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <button
            type="button"
            onClick={() => setNotlarAcik((v) => !v)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px', borderRadius: 'var(--radius-panel)',
              background: 'var(--surface-inspector)', border: '1px solid var(--line-subtle)',
              color: 'var(--ink-primary)', fontSize: 13, fontWeight: 500, cursor: 'pointer',
            }}
          >
            <span>Sürüm notları</span>
            {notlarAcik ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {notlarAcik && (
            <div style={{
              marginTop: 6, background: 'var(--surface-inspector)',
              borderRadius: 'var(--radius-panel)', border: '1px solid var(--line-subtle)', padding: '14px 16px',
            }}>
              {degisiklikler.map((s) => (
                <div key={s.surum} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-mono)' }}>v{s.surum}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{s.tarih}</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {s.notlar.map((n, i) => (
                      <li key={i} style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 3 }}>{n}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Açılır Teknik Bilgiler */}
      {appInfo && (
        <div>
          <button
            type="button"
            onClick={() => setTeknikAcik((v) => !v)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px', borderRadius: 'var(--radius-panel)',
              background: 'var(--surface-inspector)', border: '1px solid var(--line-subtle)',
              color: 'var(--ink-secondary)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer',
            }}
          >
            <span>Teknik ve klasör bilgileri</span>
            {teknikAcik ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {teknikAcik && (
            <div style={{
              marginTop: 6, background: 'var(--surface-inspector)',
              borderRadius: 'var(--radius-panel)', border: '1px solid var(--line-subtle)', overflow: 'hidden',
            }}>
              <AyarSatiri label="Şema sürümü">
                <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)', fontFamily: 'var(--font-mono)' }}>{appInfo.schema_version}</span>
              </AyarSatiri>
              <AyarSatiri label="Veri klasörü">
                <span className="selectable" style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{appInfo.data_dir}</span>
              </AyarSatiri>
              <AyarSatiri label="Yapılandırma klasörü" son>
                <span className="selectable" style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{appInfo.config_dir}</span>
              </AyarSatiri>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Ana Ayarlar bileşeni (7 bölüm) ──────────────────────────────────────────

const SEKMELER = [
  { id: 'genel',     label: 'Genel',               Icon: SlidersHorizontal },
  { id: 'gorunum',   label: 'Görünüm',             Icon: Palette           },
  { id: 'kutuphane', label: 'Kitaplık',            Icon: FolderOpen        },
  { id: 'kaynaklar', label: 'Veri kaynakları',     Icon: Globe             },
  { id: 'sablonlar', label: 'Paylaşım şablonları', Icon: Share2            },
  { id: 'yapayzeka', label: 'Yapay zeka',          Icon: BrainCircuit      },
  { id: 'hakkinda',  label: 'Hakkında',            Icon: Info              },
] as const;

type SekmeId = typeof SEKMELER[number]['id'];

export default function Settings() {
  const [aktif, setAktif] = useState<SekmeId>('genel');
  const { ayarlarKapat } = useGorunumStore();

  const sekmeIcerik: Record<SekmeId, React.ReactNode> = {
    genel:     <GenelSekme />,
    gorunum:   <GorunumStudyosu />,
    kutuphane: <KutuphaneSekme />,
    kaynaklar: <VeriKaynaklariSekme />,
    sablonlar: <PaylasimSablonlariSekme />,
    yapayzeka: <YapayZekaSekme />,
    hakkinda:  <HakkindaSekme />,
  };

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', background: 'var(--surface-bg)' }}>
      <nav style={{
        width: 204,
        flexShrink: 0,
        background: 'var(--surface-elevated)',
        borderRight: '1px solid var(--line-subtle)',
        display: 'flex',
        flexDirection: 'column',
        padding: '14px 8px',
        gap: 2,
      }}>
        {SEKMELER.map(({ id, label, Icon }) => {
          const isActive = aktif === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setAktif(id)}
              style={{
                width: '100%',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '8px 11px',
                border: 'none',
                borderRadius: 'var(--radius-control)',
                background: isActive ? 'var(--surface-active)' : 'transparent',
                color: isActive ? 'var(--brand-accent)' : 'var(--ink-secondary)',
                fontSize: 13,
                fontWeight: isActive ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              <Icon size={15} strokeWidth={1.6} />
              <span>{label}</span>
            </button>
          );
        })}

        <div style={{ flex: 1 }} />
        <button
          type="button"
          onClick={ayarlarKapat}
          style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            margin: '0 4px 4px', padding: '7px 10px',
            background: 'transparent', color: 'var(--ink-secondary)',
            border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
            fontSize: 12.5, cursor: 'pointer',
          }}
        >
          <ArrowLeft size={13} />
          Kitaplığa dön
        </button>
      </nav>

      <div style={{ flex: 1, overflowY: 'auto', padding: '26px 34px' }}>
        {sekmeIcerik[aktif]}
      </div>
    </div>
  );
}
