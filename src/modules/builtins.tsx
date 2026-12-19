import { moduleRegistry } from '../sdk/registry';
import StatsHub from '../components/StatsHub';
import ShareStudio from '../components/ShareStudio';
import DeviceBridge from '../components/DeviceBridge';
import OkumaHedefi from '../components/OkumaHedefi';
import GezginPaneli from '../components/GezginPaneli';
import IcerikArama from '../components/IcerikArama';
import YerelSunucu from '../components/YerelSunucu';
import { useKitapStore } from '../stores/kitapStore';
import type { BagliCihaz } from '../lib/tauri';

export function yerlesikModulleriKaydet() {
  // HMR veya yeniden bağlanmada eski sabit cihaz kayıtlarını temizle, güncel yerleşik modülleri kaydet
  moduleRegistry.unregister('ekdg.kobo');
  moduleRegistry.unregister('ekdg.kindle');

  moduleRegistry.register({
    id: 'ekdg.gezgin',
    ad: 'Gezgin',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'Yazar, seri, yayınevi ve tür gezgini ile kişisel notlar.',
    yerlesik: true,
    sidebarItems: [
      { id: 'gezgin', label: 'Gezgin', grup: 'moduller', icon: 'compass' },
    ],
    views: [
      {
        id: 'gezgin',
        baslik: 'Gezgin',
        render: () => <GezginPaneli />,
      },
    ],
  });

  moduleRegistry.register({
    id: 'ekdg.icerik_arama',
    ad: 'Kitap içi arama',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'EPUB bölümleri ve PDF sayfaları içinde tam metin arama.',
    yerlesik: true,
    sidebarItems: [
      { id: 'icerik-arama', label: 'Kitap içi arama', grup: 'moduller', icon: 'search' },
    ],
    views: [
      {
        id: 'icerik-arama',
        baslik: 'Kitap içi arama',
        render: () => (
          <IcerikArama
            onEpubAc={(kitapId, bolum) => useKitapStore.getState().epubOkuyucuAc(kitapId, bolum)}
          />
        ),
      },
    ],
  });

  moduleRegistry.register({
    id: 'ekdg.hedef',
    ad: 'Okuma hedefi',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'Yıllık okuma hedefi ve Goodreads CSV içe aktarma.',
    yerlesik: true,
    sidebarItems: [
      { id: 'hedef', label: 'Okuma hedefi', grup: 'moduller', icon: 'star' },
    ],
    views: [
      {
        id: 'hedef',
        baslik: 'Okuma hedefi',
        render: () => <OkumaHedefi />,
      },
    ],
  });

  moduleRegistry.register({
    id: 'ekdg.istatistik',
    ad: 'İstatistik',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'Koleksiyon ve okuma dağılımları.',
    yerlesik: true,
    sidebarItems: [
      { id: 'istatistik', label: 'İstatistik', grup: 'moduller', icon: 'stats' },
    ],
    views: [
      {
        id: 'istatistik',
        baslik: 'İstatistik',
        render: () => <StatsHub />,
      },
    ],
  });

  moduleRegistry.register({
    id: 'ekdg.paylasim',
    ad: 'Paylaşım şablonları',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'Telegram, forum HTML ve BBCode paylaşım kartları.',
    yerlesik: true,
    sidebarItems: [
      { id: 'paylasim', label: 'Paylaşım', grup: 'moduller', icon: 'share' },
    ],
    views: [
      {
        id: 'paylasim',
        baslik: 'Paylaşım',
        render: () => <ShareStudio />,
      },
    ],
  });

  moduleRegistry.register({
    id: 'ekdg.yerel_ag',
    ad: 'Yerel ağ sunucusu',
    versiyon: '1.0.0',
    yazar: 'EKDG Libris',
    aciklama: 'Ev ağından telefon ve e-okuyucular için web katalog ve OPDS sunucusu.',
    yerlesik: true,
    sidebarItems: [
      { id: 'yerel-ag', label: 'Yerel ağ', grup: 'moduller', icon: 'wifi' },
    ],
    views: [
      {
        id: 'yerel-ag',
        baslik: 'Yerel ağ sunucusu',
        render: () => <YerelSunucu />,
      },
    ],
  });
}

/**
 * Cihaz modülleri yan menüde sabit durmaz:
 * Yalnızca USB ile takılı olan Kobo veya Kindle algılandığında menüye canlı eklenir.
 */
export function cihazModulleriniGuncelle(bagliCihazlar: BagliCihaz[]) {
  const koboVar = bagliCihazlar.find((c) => c.tip === 'kobo');
  const kindleVar = bagliCihazlar.find((c) => c.tip === 'kindle');

  if (koboVar) {
    moduleRegistry.register({
      id: 'ekdg.kobo',
      ad: koboVar.ad,
      versiyon: '1.0.0',
      yazar: 'EKDG Libris',
      aciklama: 'Bağlı Kobo cihazı',
      yerlesik: true,
      sidebarItems: [
        { id: 'kobo', label: koboVar.ad, grup: 'moduller', icon: 'device', bagli: true },
      ],
      views: [
        { id: 'kobo', baslik: koboVar.ad, render: () => <DeviceBridge tip="kobo" /> },
      ],
    });
  } else {
    moduleRegistry.unregister('ekdg.kobo');
  }

  if (kindleVar) {
    moduleRegistry.register({
      id: 'ekdg.kindle',
      ad: kindleVar.ad,
      versiyon: '1.0.0',
      yazar: 'EKDG Libris',
      aciklama: 'Bağlı Kindle cihazı',
      yerlesik: true,
      sidebarItems: [
        { id: 'kindle', label: kindleVar.ad, grup: 'moduller', icon: 'device', bagli: true },
      ],
      views: [
        { id: 'kindle', baslik: kindleVar.ad, render: () => <DeviceBridge tip="kindle" /> },
      ],
    });
  } else {
    moduleRegistry.unregister('ekdg.kindle');
  }
}
