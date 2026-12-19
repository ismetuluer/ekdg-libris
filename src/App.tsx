import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Plus, Loader2, FolderOpen, RefreshCw, BookPlus, CheckCircle2, AlertTriangle, ExternalLink, X } from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import EkdgLogo from './components/Logo/EkdgLogo';
import Sidebar from './components/Sidebar';
import ShelfView from './components/ShelfView';
import GridView from './components/GridView';
import ListView from './components/ListView';
import ViewToolbar from './components/ViewToolbar';
import Inspector from './components/Inspector';
import Settings from './components/Settings';
import ThemesPluginsView from './components/ThemesPlugins';
import BookDetail from './components/BookDetail';
import ContextMenu, { type MenuAction } from './components/ContextMenu';
import KitapEkleModal from './components/KitapEkleModal';
import KapakSeciciModal from './components/KapakSeciciModal';
import EpubOkuyucu from './components/EpubOkuyucu';
import UpdateButton from './components/UpdateButton';
import LiquidSearch from './components/LiquidSearch';
import StatusBar, { type CanliDurum } from './components/StatusBar';
import { useKitapStore } from './stores/kitapStore';
import { useGorunumStore } from './stores/gorunumStore';
import { fontUygula } from './theme/themeEngine';
import { moduleRegistry } from './sdk/registry';
import { yerlesikModulleriKaydet, cihazModulleriniGuncelle } from './modules/builtins';
import { kitaplariGrupla } from './lib/kitapGruplama';
import type { Kitap } from './types/kitap';
import {
  isTauri,
  getSetting,
  onLibraryChanged,
  onScanProgress,
  onKapakProgress,
  onMetaProgress,
  onKapakGuncellendi,
  onMetaGuncellendi,
  addLibraryFolder,
  getLibraryFolders,
  getEslemeRedleri,
  bozukKayitlariOnar,
  eksikIsleriDevamEttir,
  dosyalariEkle,
  cihazlariTara,
  dosyaKlasorundeGoster,
  kapakYenile,
  kapakDosyadanAl,
  metaYenile,
  metaDosyadanAl,
  metaDosyayaYaz,
  paylasimSablonUret,
  metinPanoyaKopyala,
  guncellemeKontrolEt,
  guncellemeIndirVeKur,
  guncellemeBaslangicDurumu,
  onGuncellemeIlerleme,
  type GuncellemeBilgisi,
  type GuncellemeIlerleme,
  type BaslangicGuncellemeDurumu,
} from './lib/tauri';

interface CtxMenuState { x: number; y: number; kitap: Kitap }

export default function App() {
  const {
    kitaplar, yukleniyor, hata, toplamSayi, genelToplamSayi, aktifFiltre,
    aramaMetni, kitaplariYukle, tekKitapYenile, filtreSecenekYukle, filtreGuncelle, filtreTemizle, aramaGuncelle,
    taramaBaslat, taramaYuzdeSet, sirtRenkleriBaslat,
    okunduToggle, favoriToggle, kitapSilAction, kitapSec,
    seciliIdler, secimiTemizle,
    tamDetayKitap, tamDetayAc, tamDetayKapat,
    epubOkuyucu, epubOkuyucuKapat, kitabiOku,
    kopyalananMeta, metaPanoyaKopyala, metaPanodanYapistir,
  } = useKitapStore();

  const {
    aktifGorunum, oncekiGorunum, gorunumDegistir, kartGenislik, kartGenislikGuncelle,
    birlesikMod, incelemePaneliGoster, silmeOnayiIste, ayarlariYukle,
  } = useGorunumStore();

  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null);
  const [kitapEkleAcik, setKitapEkleAcik] = useState(false);
  const [kapakSecKitap, setKapakSecKitap] = useState<Kitap | null>(null);
  const [surukleniyor, setSurukleniyor] = useState(false);
  const [toastMesaj, setToastMesaj] = useState<string | null>(null);
  const [eslemeRedleri, setEslemeRedleri] = useState<[number, number][]>([]);
  const [canliDurum, setCanliDurum] = useState<CanliDurum>({ tarama: null, kapak: null, meta: null });
  const [updateInfo, setUpdateInfo] = useState<GuncellemeBilgisi | null>(null);
  const [updateProgress, setUpdateProgress] = useState<GuncellemeIlerleme | null>(null);
  const [updating, setUpdating] = useState(false);
  const [startupUpdateNotice, setStartupUpdateNotice] = useState<BaslangicGuncellemeDurumu | null>(null);
  const aramaRef = useRef<HTMLInputElement>(null);

  const toast = (mesaj: string) => {
    setToastMesaj(mesaj);
    setTimeout(() => setToastMesaj(null), 2200);
  };

  const redleriYukle = useCallback(() => {
    if (!isTauri()) return;
    getEslemeRedleri().then(setEslemeRedleri).catch(() => {});
  }, []);

  // Yerleşik modüller, dinamik USB cihaz algılama, harici eklentiler, tema ve font ayarları
  useEffect(() => {
    yerlesikModulleriKaydet();
    moduleRegistry.loadExternalPlugins();

    let cihazTimer: number | undefined;
    if (isTauri()) {
      const cihazKontrol = () => {
        cihazlariTara().then(cihazModulleriniGuncelle).catch(() => {});
      };
      cihazKontrol();
      cihazTimer = window.setInterval(cihazKontrol, 5000);
    }

    ayarlariYukle().then(async () => {
      if (!isTauri()) return;
      const [fontUI, fontBoyut] = await Promise.all([
        getSetting('font_ui').catch(() => null),
        getSetting('font_boyut').catch(() => null),
      ]);
      fontUygula(fontUI, fontBoyut ? Number(fontBoyut) : null);
    });

    return () => {
      if (cihazTimer) window.clearInterval(cihazTimer);
    };
  }, []);

  // Cinegy stili optik kenar parlaklığı (.lg-specular) fare izleyici
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest('.lg-specular') as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Başlangıç güncelleme durumu ("v1.x.x kuruldu") + arka planda sessiz sürüm denetimi
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    onGuncellemeIlerleme((p) => setUpdateProgress(p))
      .then((fn) => { unlisten = fn; })
      .catch(() => {});

    guncellemeBaslangicDurumu()
      .then((st) => {
        if (st.just_installed_version || st.failed_reason) {
          setStartupUpdateNotice(st);
        }
      })
      .catch(() => {});

    const timer = window.setTimeout(() => {
      getSetting('otomatik_guncelleme_kontrol')
        .then((val) => {
          if (val === 'false') return;
          guncellemeKontrolEt()
            .then((info) => {
              if (info.has_update) setUpdateInfo(info);
            })
            .catch(() => {});
        })
        .catch(() => {});
    }, 1800);

    return () => {
      window.clearTimeout(timer);
      if (unlisten) unlisten();
    };
  }, []);

  const guncellemeBaslat = async () => {
    if (!updateInfo || updating) return;
    if (!updateInfo.can_self_update) {
      openUrl(updateInfo.release_url).catch(() => {});
      return;
    }
    setUpdating(true);
    setUpdateProgress({ stage: 'downloading', percent: 0, downloaded_mb: 0, total_mb: 0 });
    try {
      await guncellemeIndirVeKur(updateInfo);
    } catch (e) {
      setUpdating(false);
      setUpdateProgress(null);
      toast(`Güncelleme başarısız: ${e}`);
    }
  };

  // Ctrl+F arama ve Ctrl+A arayüz seçim koruması
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        aramaRef.current?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        const el = document.activeElement as HTMLElement | null;
        const secilebilir =
          el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.isContentEditable ||
            Boolean(el.closest('.selectable')));
        if (!secilebilir) {
          e.preventDefault();
          window.getSelection()?.removeAllRanges();
          const tumIdler = useKitapStore.getState().kitaplar.map((k) => k.id);
          if (tumIdler.length > 0) {
            useKitapStore.getState().cokluSecSet(tumIdler);
          }
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const st = useGorunumStore.getState();
      if (st.aktifGorunum === 'kapak-duvari') {
        const adim = e.deltaY < 0 ? 12 : -12;
        const yeni = Math.max(96, Math.min(240, st.kartGenislik + adim));
        st.kartGenislikGuncelle(yeni);
      }
    };
    const onCtx = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const metinAlani =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest('.selectable')));
      if (!metinAlani) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', h);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('contextmenu', onCtx);
    return () => {
      window.removeEventListener('keydown', h);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onCtx);
    };
  }, []);

  // Arama debounce
  useEffect(() => {
    const timer = setTimeout(() => kitaplariYukle(), 240);
    return () => clearTimeout(timer);
  }, [aramaMetni]);

  // İlk yükleme + eski Untitled kayıt onarımı + canlı Tauri event dinleyicileri
  useEffect(() => {
    if (isTauri()) {
      redleriYukle();
      getLibraryFolders()
        .then(async (klasorler) => {
          await bozukKayitlariOnar().catch(() => 0);
          await kitaplariYukle();
          if (klasorler.length > 0) {
            await filtreSecenekYukle();
            sirtRenkleriBaslat();
            eksikIsleriDevamEttir().catch(() => {});
          }
        })
        .catch(() => kitaplariYukle());

      let degisimTimer: number | null = null;
      const u1 = onLibraryChanged(() => {
        getSetting('canli_izleme_aktif')
          .then((v) => {
            if (v === 'false') return;
            if (degisimTimer) window.clearTimeout(degisimTimer);
            degisimTimer = window.setTimeout(() => {
              taramaBaslat();
            }, 1500);
          })
          .catch(() => {});
      });
      const u2 = onScanProgress((p) => {
        taramaYuzdeSet(p.tarama_yuzde);
        setCanliDurum((s) => ({ ...s, tarama: p.tarama_yuzde >= 100 ? null : p }));
        if (p.tarama_yuzde >= 100) {
          kitaplariYukle();
          filtreSecenekYukle();
        }
      });
      const u3 = onKapakProgress((p) => {
        setCanliDurum((s) => ({ ...s, kapak: p.bitti ? null : p }));
        if (p.bitti) {
          kitaplariYukle();
        }
      });
      const u4 = onMetaProgress((p) => {
        setCanliDurum((s) => ({ ...s, meta: p.bitti ? null : p }));
        if (p.bitti) {
          kitaplariYukle();
          filtreSecenekYukle();
        }
      });
      const u5 = onKapakGuncellendi((id) => { tekKitapYenile(id); });
      const u6 = onMetaGuncellendi((id) => { tekKitapYenile(id); });

      // Pencereye sürükle-bırak ile EPUB/PDF ekleme
      let unlistenDrop: (() => void) | null = null;
      import('@tauri-apps/api/webview')
        .then(({ getCurrentWebview }) =>
          getCurrentWebview().onDragDropEvent(async (ev) => {
            if (ev.payload.type === 'enter' || ev.payload.type === 'over') {
              setSurukleniyor(true);
            } else if (ev.payload.type === 'leave') {
              setSurukleniyor(false);
            } else if (ev.payload.type === 'drop') {
              setSurukleniyor(false);
              const paths = ev.payload.paths;
              if (paths && paths.length > 0) {
                try {
                  const res = await dosyalariEkle(paths);
                  if (res.yeni > 0) {
                    await kitaplariYukle();
                    await filtreSecenekYukle();
                    toast(`${res.yeni} yeni kitap eklendi`);
                  } else {
                    toast('Bırakılan dosyalar zaten kitaplıkta veya desteklenmiyor');
                  }
                } catch (e) {
                  toast(`Eklenemedi: ${e}`);
                }
              }
            }
          }),
        )
        .then((fn) => { unlistenDrop = fn; })
        .catch(() => {});

      return () => {
        if (degisimTimer) window.clearTimeout(degisimTimer);
        if (unlistenDrop) unlistenDrop();
        u1.then((fn) => fn());
        u2.then((fn) => fn());
        u3.then((fn) => fn());
        u4.then((fn) => fn());
        u5.then((fn) => fn());
        u6.then((fn) => fn());
      };
    } else {
      kitaplariYukle();
    }
  }, []);

  // Çoklu biçim birleştirme ve olası eşleme önerileri
  const { gruplar, oneriler, idToGrup } = useMemo(
    () => kitaplariGrupla(kitaplar, eslemeRedleri),
    [kitaplar, eslemeRedleri],
  );

  const gosterilenKitaplar = useMemo(
    () => (birlesikMod ? gruplar.map((g) => g.ana) : kitaplar),
    [birlesikMod, gruplar, kitaplar],
  );

  const bicimHaritasi = useMemo(() => {
    const map = new Map<number, ('epub' | 'pdf' | 'basili')[]>();
    if (birlesikMod) {
      for (const g of gruplar) {
        map.set(g.ana.id, g.bicimler);
      }
    }
    return map;
  }, [birlesikMod, gruplar]);

  const klasorEkle = async () => {
    if (!isTauri()) {
      toast('Klasör ekleme yalnızca masaüstü uygulamasında çalışır');
      return;
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const secilen = await open({ directory: true, multiple: false });
    if (secilen && typeof secilen === 'string') {
      await addLibraryFolder(secilen);
      toast('Klasör eklendi, taranıyor…');
      await taramaBaslat();
    }
  };

  const handleContextMenuAction = async (action: MenuAction, kitap: Kitap) => {
    switch (action) {
      case 'okundu':
        await okunduToggle(kitap.id);
        break;
      case 'favori':
        await favoriToggle(kitap.id);
        break;
      case 'duzenle':
        await tamDetayAc(kitap.id);
        break;
      case 'sil': {
        const onay = silmeOnayiIste
          ? window.confirm(`"${kitap.baslik}" katalogdan kaldırılsın mı?\nKaynak dosyaya dokunulmayacak.`)
          : true;
        if (onay) {
          await kitapSilAction(kitap.id);
          toast('Katalogdan kaldırıldı');
        }
        break;
      }
      case 'oku':
        await kitabiOku(kitap).catch((e) => toast(`Dosya açılamadı: ${e}`));
        break;
      case 'sistemleAc':
        await kitabiOku(kitap, true).catch((e) => toast(`Dosya açılamadı: ${e}`));
        break;
      case 'klasorAc':
        if (isTauri()) {
          dosyaKlasorundeGoster(kitap.id).catch((e) => toast(`Klasör açılamadı: ${e}`));
        }
        break;
      case 'metaKopyala': {
        const ok = await metaPanoyaKopyala(kitap.id);
        if (ok) toast(`"${kitap.baslik}" meta verisi kopyalandı`);
        break;
      }
      case 'metaYapistir':
        try {
          const ok = await metaPanodanYapistir(kitap.id);
          if (ok) toast('Kopyalanan meta veri yapıştırıldı');
        } catch (e) {
          toast(`Yapıştırılamadı: ${e}`);
        }
        break;
      case 'metaYenile':
        if (isTauri()) {
          toast('Meta veri aranıyor…');
          metaYenile(kitap.id)
            .then(() => { kitaplariYukle(); toast('Meta veri güncellendi'); })
            .catch((e) => toast(`Meta bulunamadı: ${e}`));
        }
        break;
      case 'paylasTelegram':
      case 'paylasForumHtml':
      case 'paylasForumBbcode':
        if (isTauri()) {
          const bicim = action === 'paylasTelegram'
            ? 'telegram'
            : action === 'paylasForumHtml'
              ? 'forum_html'
              : 'forum_bbcode';
          const etiket = action === 'paylasTelegram'
            ? 'Telegram kartı kopyalandı'
            : action === 'paylasForumHtml'
              ? 'Forum HTML kopyalandı'
              : 'Forum BBCode kopyalandı';
          paylasimSablonUret(kitap.id, bicim)
            .then((metin) => metinPanoyaKopyala(metin))
            .then(() => toast(etiket))
            .catch((e) => toast(`Kopyalanamadı: ${e}`));
        }
        break;
      case 'kapakSec':
        setKapakSecKitap(kitap);
        break;
      case 'kapakIndir':
        if (isTauri()) {
          toast('Kapak aranıyor…');
          kapakYenile(kitap.id)
            .then(() => { kitaplariYukle(); toast('Kapak güncellendi'); })
            .catch((e) => toast(`Kapak bulunamadı: ${e}`));
        }
        break;
      case 'kapakDosyadan':
        if (isTauri()) {
          kapakDosyadanAl(kitap.id)
            .then(() => { kitaplariYukle(); toast('Kapak dosyadan alındı'); })
            .catch((e) => toast(`Kapak alınamadı: ${e}`));
        }
        break;
      case 'metaDosyadan':
        if (isTauri()) {
          metaDosyadanAl(kitap.id)
            .then(() => { kitaplariYukle(); toast('Meta veri dosyadan okundu'); })
            .catch((e) => toast(`Meta okunamadı: ${e}`));
        }
        break;
      case 'dosyayaYaz':
        if (isTauri()) {
          const onay = window.confirm(`"${kitap.baslik}" meta verileri kaynak dosyaya yazılsın mı?`);
          if (onay) {
            metaDosyayaYaz(kitap.id)
              .then((msg) => toast(msg))
              .catch((e) => toast(`Yazılamadı: ${e}`));
          }
        }
        break;
    }
  };

  const kutuphaneGorunumuMu =
    aktifGorunum === 'karisik-raf' ||
    aktifGorunum === 'sirtlar' ||
    aktifGorunum === 'kapak-duvari' ||
    aktifGorunum === 'liste';

  const aktifModulView = aktifGorunum.startsWith('modul:')
    ? moduleRegistry.getView(aktifGorunum.slice('modul:'.length))
    : undefined;

  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column',
        height: '100vh', overflow: 'hidden',
        background: 'var(--surface-bg)', color: 'var(--ink-primary)',
      }}
      onClick={() => ctxMenu && setCtxMenu(null)}
    >
      {/* Üst Başlık Çubuğu */}
      <header style={{
        height: 48, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 16px', gap: 14,
        borderBottom: '1px solid var(--line-subtle)',
        background: 'var(--surface-bg)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0 }}>
          <EkdgLogo size={26} />
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--ink-muted)' }}>
              EKDG
            </span>
            <span className="display-font" style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.015em' }}>
              Libris
            </span>
          </div>
        </div>

        {/* Sıvı Genişleyen Arama Kapsülü (Cinegy LiquidSearch ilhamlı) */}
        <LiquidSearch
          inputRef={aramaRef}
          value={aramaMetni}
          onChange={aramaGuncelle}
          kitaplar={gosterilenKitaplar}
          onKitapSec={(id) => {
            if (!kutuphaneGorunumuMu) gorunumDegistir(oncekiGorunum);
            kitapSec(id, false);
          }}
          onTurSec={(tur) => {
            if (!kutuphaneGorunumuMu) gorunumDegistir(oncekiGorunum);
            filtreGuncelle({ tur });
          }}
        />

        {/* Sağ Araçlar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <UpdateButton
            info={updateInfo}
            progress={updateProgress}
            updating={updating}
            onStartUpdate={guncellemeBaslat}
          />
          <button
            type="button"
            disabled={yukleniyor}
            onClick={() => taramaBaslat()}
            title="Kütüphane klasörlerini tara"
            className="lg-specular"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 11px', fontSize: 12.5, fontWeight: 500,
              background: 'transparent', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
              cursor: yukleniyor ? 'wait' : 'pointer',
              opacity: yukleniyor ? 0.65 : 1,
            }}
          >
            <RefreshCw size={13} strokeWidth={1.6} className={yukleniyor ? 'ekdg-spin' : ''} />
            {yukleniyor ? 'Taranıyor…' : 'Tara'}
          </button>

          <button
            type="button"
            onClick={() => setKitapEkleAcik(true)}
            title="Elle veya matbu kitap ekle"
            className="lg-specular"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 11px', fontSize: 12.5, fontWeight: 500,
              background: 'transparent', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
              cursor: 'pointer',
            }}
          >
            <BookPlus size={13} strokeWidth={1.6} /> Kitap ekle
          </button>

          <button
            type="button"
            onClick={klasorEkle}
            className="lg-specular"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', fontSize: 12.5, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            <Plus size={14} strokeWidth={1.8} /> Klasör ekle
          </button>
        </div>
      </header>

      {/* Güncelleme Sonrası Başlangıç Bildirimi */}
      {startupUpdateNotice && (
        <div
          className="interrupt-popover"
          style={{
            padding: '8px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: 12.5,
            background: startupUpdateNotice.failed_reason
              ? 'color-mix(in srgb, var(--status-danger) 12%, var(--surface-elevated))'
              : 'color-mix(in srgb, var(--status-ok) 12%, var(--surface-elevated))',
            borderBottom: `1px solid ${startupUpdateNotice.failed_reason ? 'var(--status-danger)' : 'var(--status-ok)'}`,
            color: 'var(--ink-primary)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {startupUpdateNotice.failed_reason ? (
              <AlertTriangle size={15} color="var(--status-danger)" />
            ) : (
              <CheckCircle2 size={15} color="var(--status-ok)" />
            )}
            {startupUpdateNotice.failed_reason ? (
              <span>Güncelleme tamamlanamadı: {startupUpdateNotice.failed_reason}</span>
            ) : (
              <span>
                EKDG Libris v{startupUpdateNotice.just_installed_version} başarıyla kuruldu.
              </span>
            )}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {!startupUpdateNotice.failed_reason && (
              <button
                type="button"
                onClick={() => openUrl(startupUpdateNotice.release_url).catch(() => {})}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  padding: '3px 9px', fontSize: 11.5, fontWeight: 500,
                  background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                  cursor: 'pointer',
                }}
              >
                Sürüm notları <ExternalLink size={11} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setStartupUpdateNotice(null)}
              aria-label="Kapat"
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--ink-muted)', display: 'inline-flex', padding: 2,
              }}
            >
              <X size={14} />
            </button>
          </span>
        </div>
      )}

      {/* Ana Çalışma Alanı */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <Sidebar />

        <main style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {aktifGorunum === 'ayarlar' ? (
            <Settings />
          ) : aktifGorunum === 'eklentiler' ? (
            <ThemesPluginsView />
          ) : aktifModulView ? (
            aktifModulView.render()
          ) : yukleniyor && kitaplar.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
              <Loader2 size={28} strokeWidth={1.6} color="var(--brand-accent)" className="ekdg-spin" />
              <div style={{ color: 'var(--ink-primary)', fontSize: 14, fontWeight: 500 }}>
                {canliDurum.tarama?.asama || 'Kitaplık taranıyor…'}
              </div>
              {canliDurum.tarama && (
                <div className="tabular" style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                  %{canliDurum.tarama.tarama_yuzde}
                  {canliDurum.tarama.bulunan_sayi ? ` · ${canliDurum.tarama.bulunan_sayi} dosya bulundu` : ''}
                </div>
              )}
            </div>
          ) : kitaplar.length === 0 && !yukleniyor && genelToplamSayi === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14, padding: 24 }}>
              <FolderOpen size={40} color="var(--ink-muted)" strokeWidth={1.3} />
              <div className="display-font" style={{ fontSize: 18, fontWeight: 600 }}>Kitaplık boş</div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                {hata ? `Hata: ${hata}` : 'Başlamak için kitap klasörü ekle veya EPUB/PDF dosyalarını pencereye sürükle.'}
              </div>
              <button
                type="button"
                onClick={klasorEkle}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 18px', fontSize: 13, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <FolderOpen size={15} strokeWidth={1.6} /> Klasör ekle
              </button>
            </div>
          ) : (
            <>
              <ViewToolbar
                oneriler={oneriler}
                onOneriDegisti={redleriYukle}
                onKapakSec={(k) => setKapakSecKitap(k)}
                onToast={toast}
              />
              <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {kitaplar.length === 0 && !yukleniyor ? (
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, padding: 24, textAlign: 'center' }}>
                    <BookPlus size={36} color="var(--ink-muted)" strokeWidth={1.3} />
                    <div className="display-font" style={{ fontSize: 17, fontWeight: 600 }}>
                      {aktifFiltre.dosya_turu === 'basili'
                        ? 'Henüz matbu kitap eklenmedi'
                        : 'Bu filtreye uyan kitap bulunamadı'}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-muted)', maxWidth: 380 }}>
                      {aktifFiltre.dosya_turu === 'basili'
                        ? 'Fiziksel kitaplarını Kitap ekle penceresinden kataloğuna ekleyebilirsin.'
                        : 'Arama kelimesini veya seçili filtreleri temizleyerek tüm kitaplarını yeniden görebilirsin.'}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      {aktifFiltre.dosya_turu === 'basili' && (
                        <button
                          type="button"
                          onClick={() => setKitapEkleAcik(true)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 7,
                            padding: '7px 15px', fontSize: 12.5, fontWeight: 500,
                            background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                            border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                          }}
                        >
                          <BookPlus size={14} /> Matbu kitap ekle
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          filtreTemizle();
                          aramaGuncelle('');
                        }}
                        style={{
                          padding: '7px 15px', fontSize: 12.5, fontWeight: 500,
                          background: 'transparent', color: 'var(--ink-primary)',
                          border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        Filtreyi temizle
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                {aktifGorunum === 'karisik-raf' && (
                  <ShelfView
                    kitaplar={gosterilenKitaplar}
                    mod="karisik"
                    bicimHaritasi={bicimHaritasi}
                    onContextMenu={(e, k) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kitap: k }); }}
                  />
                )}
                {aktifGorunum === 'sirtlar' && (
                  <ShelfView
                    kitaplar={gosterilenKitaplar}
                    mod="sirtlar"
                    bicimHaritasi={bicimHaritasi}
                    onContextMenu={(e, k) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kitap: k }); }}
                  />
                )}
                {aktifGorunum === 'kapak-duvari' && (
                  <GridView
                    kitaplar={gosterilenKitaplar}
                    bicimHaritasi={bicimHaritasi}
                    minKartGenislik={kartGenislik}
                    onContextMenu={(e, k) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kitap: k }); }}
                  />
                )}
                {aktifGorunum === 'liste' && (
                  <ListView
                    kitaplar={gosterilenKitaplar}
                    bicimHaritasi={bicimHaritasi}
                    onContextMenu={(e, k) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kitap: k }); }}
                  />
                )}
                  </>
                )}
              </div>
            </>
          )}
        </main>

        {kutuphaneGorunumuMu && incelemePaneliGoster && (
          <Inspector
            onToast={toast}
            idToGrup={idToGrup}
            onKapakSec={(k) => setKapakSecKitap(k)}
          />
        )}
      </div>

      {/* Canlı Alt Durum Çubuğu, Zoom Çubuğu ve İşlem Merkezi */}
      <StatusBar
        gosterilenSayi={gosterilenKitaplar.length}
        toplamDosya={toplamSayi}
        birlesikMod={birlesikMod}
        seciliSayi={seciliIdler.length}
        onSecimTemizle={secimiTemizle}
        zoomGoster={aktifGorunum === 'kapak-duvari'}
        kartGenislik={kartGenislik}
        onKartGenislik={kartGenislikGuncelle}
        durum={canliDurum}
        onDurduruldu={(tur) => toast(tur === 'kapak' ? 'Kapak indirme durduruldu' : 'Meta güncelleme durduruldu')}
      />

      {/* Sürükle-Bırak Katmanı */}
      {surukleniyor && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 200, pointerEvents: 'none',
          background: 'rgba(15, 13, 11, 0.56)', backdropFilter: 'blur(3px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            padding: '28px 42px',
            background: 'var(--surface-inspector)',
            border: '2px dashed var(--brand-accent)',
            borderRadius: 'var(--radius-panel)',
            textAlign: 'center',
            boxShadow: '0 20px 56px rgba(0,0,0,0.36)',
          }}>
            <BookPlus size={36} color="var(--brand-accent)" style={{ marginBottom: 8 }} />
            <div className="display-font" style={{ fontSize: 18, fontWeight: 600 }}>
              Kitapları buraya bırak
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
              EPUB, PDF dosyaları veya kitap klasörleri kataloğa eklenir
            </div>
          </div>
        </div>
      )}

      {/* Bildirim Şeridi */}
      {toastMesaj && (
        <div style={{
          position: 'fixed', bottom: 42, left: '50%', transform: 'translateX(-50%)',
          background: 'var(--ink-primary)', color: 'var(--surface-bg)',
          padding: '8px 18px', borderRadius: 'var(--radius-control)',
          fontSize: 12.5, fontWeight: 500, zIndex: 9999,
          boxShadow: '0 8px 24px rgba(0,0,0,0.28)', pointerEvents: 'none',
        }}>
          {toastMesaj}
        </div>
      )}

      {/* Bağlam Menüsü */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          kitap={ctxMenu.kitap}
          kopyalananMetaAd={kopyalananMeta?.baslik ?? null}
          onKapat={() => setCtxMenu(null)}
          onAction={handleContextMenuAction}
        />
      )}

      {/* Yerleşik EPUB Okuyucu */}
      {epubOkuyucu && (
        <EpubOkuyucu
          kitapId={epubOkuyucu.kitapId}
          baslangicBolum={epubOkuyucu.bolum}
          onKapat={epubOkuyucuKapat}
        />
      )}

      {/* Çift Tıklama: Ayrıntılı Kitap Kartı */}
      {tamDetayKitap && (
        <BookDetail
          kitap={tamDetayKitap}
          grup={idToGrup.get(tamDetayKitap.id)}
          onKapat={tamDetayKapat}
          onKapakSec={(k) => setKapakSecKitap(k)}
          onToast={toast}
        />
      )}

      {/* Görsel Kapak Seçici */}
      {kapakSecKitap && (
        <KapakSeciciModal
          kitapId={kapakSecKitap.id}
          kitapBaslik={kapakSecKitap.baslik}
          kitapYazar={kapakSecKitap.yazar.join(', ')}
          dosyaVar={Boolean(kapakSecKitap.dosyaYolu)}
          onKapat={() => setKapakSecKitap(null)}
          onGuncellendi={() => tekKitapYenile(kapakSecKitap.id)}
          onToast={toast}
        />
      )}

      {/* Elle / Matbu Kitap Ekleme */}
      {kitapEkleAcik && (
        <KitapEkleModal
          onKapat={() => setKitapEkleAcik(false)}
          onToast={toast}
        />
      )}
    </div>
  );
}
