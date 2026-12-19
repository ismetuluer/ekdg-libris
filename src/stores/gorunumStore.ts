import { create } from 'zustand';
import {
  type GorunumTipi,
  type KutuphaneGorunum,
  type SutunAyari,
  VARSAYILAN_SUTUNLAR,
} from '../types/gorunum';
import { getSetting, setSetting, isTauri } from '../lib/tauri';
import {
  temaUygula,
  tumTemalariYukle,
  type TemaTanimi,
  YERLESIK_TEMALAR,
  type PaletAyarlari,
  VARSAYILAN_PALET,
} from '../theme/themeEngine';

const LS_KEY = 'ekdg_gorunum_ayarlari_v3';

export type RozetPozisyonu = 'sol-ust' | 'sag-ust' | 'sol-alt' | 'sag-alt';
export type RenkModu = 'light' | 'dark' | 'sistem';
export type SirtEtiketModu = 'baslik' | 'baslik-yazar' | 'yazar';
export type AcilisGorunumu = 'son' | 'karisik-raf' | 'sirtlar' | 'kapak-duvari' | 'liste';
export type VarsayilanOkuyucu = 'yerlesik' | 'sistem';
export type CiftTiklamaEylemi = 'detay' | 'ac';

interface GorunumState {
  aktifGorunum:         GorunumTipi;
  oncekiGorunum:        KutuphaneGorunum;
  sutunlar:             SutunAyari[];
  siralamaAnahtar:      string;
  siralamaYon:          'asc' | 'desc';
  kartGenislik:         number;
  rozetPozisyonu:       RozetPozisyonu;
  sirtEtiketModu:       SirtEtiketModu;
  birlesikMod:          boolean;
  acilisGorunumu:       AcilisGorunumu;
  varsayilanOkuyucu:    VarsayilanOkuyucu;
  ciftTiklamaEylemi:    CiftTiklamaEylemi;
  incelemePaneliGoster: boolean;
  silmeOnayiIste:       boolean;
  animasyonlarAktif:    boolean;
  temaId:               string;
  renkModu:             RenkModu;
  palet:                PaletAyarlari;
  temalar:              TemaTanimi[];
  sidebarDar:           boolean;
}

interface GorunumStore extends GorunumState {
  gorunumDegistir:            (tip: GorunumTipi) => void;
  ayarlarKapat:               () => void;
  sutunGuncelle:              (id: string, degisiklik: Partial<SutunAyari>) => void;
  sutunlariSifirla:           () => void;
  siralamaGuncelle:           (anahtar: string) => void;
  siralamaAyarla:             (anahtar: string, yon?: 'asc' | 'desc') => void;
  kartGenislikGuncelle:       (n: number) => void;
  rozetPozisyonuGuncelle:     (poz: RozetPozisyonu) => void;
  sirtEtiketModuSec:          (mod: SirtEtiketModu) => void;
  birlesikModSec:             (birlesik: boolean) => void;
  acilisGorunumuSec:          (mod: AcilisGorunumu) => void;
  varsayilanOkuyucuSec:       (mod: VarsayilanOkuyucu) => void;
  ciftTiklamaEylemiSec:       (mod: CiftTiklamaEylemi) => void;
  incelemePaneliGosterSec:    (goster: boolean) => void;
  silmeOnayiIsteSec:          (iste: boolean) => void;
  animasyonlarAktifSec:       (aktif: boolean) => void;
  temaSec:                    (temaId: string) => void;
  renkModuSec:                (mod: RenkModu) => void;
  paletGuncelle:              (palet: PaletAyarlari) => void;
  temalariYenile:             () => Promise<void>;
  sidebarToggle:              () => void;
  ayarlariYukle:              () => Promise<void>;
}

const KUTUPHANE_TIPLERI: readonly string[] = ['karisik-raf', 'sirtlar', 'kapak-duvari', 'liste'];

function kutuphaneGorunumuMu(tip: string): tip is KutuphaneGorunum {
  return KUTUPHANE_TIPLERI.includes(tip);
}

const VARSAYILAN: GorunumState = {
  aktifGorunum:         'karisik-raf',
  oncekiGorunum:        'karisik-raf',
  sutunlar:             VARSAYILAN_SUTUNLAR,
  siralamaAnahtar:      'tarih',
  siralamaYon:          'desc',
  kartGenislik:         148,
  rozetPozisyonu:       'sol-ust',
  sirtEtiketModu:       'baslik',
  birlesikMod:          true,
  acilisGorunumu:       'son',
  varsayilanOkuyucu:    'yerlesik',
  ciftTiklamaEylemi:    'detay',
  incelemePaneliGoster: true,
  silmeOnayiIste:       true,
  animasyonlarAktif:    true,
  temaId:               'arsiv',
  renkModu:             'sistem',
  palet:                VARSAYILAN_PALET,
  temalar:              YERLESIK_TEMALAR,
  sidebarDar:           false,
};

function animasyonDurumuUygula(aktif: boolean) {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.reducedMotion = aktif ? 'false' : 'true';
  }
}

function durumYukle(json: string | null): Partial<GorunumState> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as Partial<GorunumState>;
    const aktifHam = String(parsed.aktifGorunum ?? '');
    if (aktifHam === 'buyuk-grid' || aktifHam === 'kucuk-grid') {
      parsed.aktifGorunum = 'kapak-duvari';
    } else if (!kutuphaneGorunumuMu(aktifHam)) {
      parsed.aktifGorunum = 'karisik-raf';
    }
    const oncekiHam = String(parsed.oncekiGorunum ?? '');
    parsed.oncekiGorunum = kutuphaneGorunumuMu(oncekiHam) ? oncekiHam : 'karisik-raf';

    if (parsed.sutunlar && Array.isArray(parsed.sutunlar)) {
      const stored = new Map(parsed.sutunlar.map((s) => [s.id, s]));
      parsed.sutunlar = VARSAYILAN_SUTUNLAR.map((v) =>
        stored.has(v.id) ? { ...v, ...stored.get(v.id) } : v,
      );
    }
    return parsed;
  } catch {
    return {};
  }
}

async function kaydet(state: GorunumState) {
  const aktif = kutuphaneGorunumuMu(state.aktifGorunum) ? state.aktifGorunum : state.oncekiGorunum;
  const json = JSON.stringify({
    aktifGorunum:    aktif,
    oncekiGorunum:   state.oncekiGorunum,
    sutunlar:        state.sutunlar,
    siralamaAnahtar: state.siralamaAnahtar,
    siralamaYon:     state.siralamaYon,
    kartGenislik:    state.kartGenislik,
    rozetPozisyonu:  state.rozetPozisyonu,
    sirtEtiketModu:  state.sirtEtiketModu,
    birlesikMod:     state.birlesikMod,
    sidebarDar:      state.sidebarDar,
  });
  if (isTauri()) {
    await setSetting('gorunum_ayarlari', json).catch(() => {});
  } else {
    try { localStorage.setItem(LS_KEY, json); } catch {}
  }
}

export const useGorunumStore = create<GorunumStore>((set, get) => ({
  ...VARSAYILAN,

  gorunumDegistir: (aktifGorunum) => {
    const oncekiGorunum = kutuphaneGorunumuMu(aktifGorunum)
      ? aktifGorunum
      : get().oncekiGorunum;
    set({ aktifGorunum, oncekiGorunum });
    kaydet({ ...get(), aktifGorunum, oncekiGorunum });
  },

  ayarlarKapat: () => {
    const hedef = get().oncekiGorunum;
    set({ aktifGorunum: hedef });
    kaydet({ ...get(), aktifGorunum: hedef });
  },

  sutunGuncelle: (id, degisiklik) => {
    const sutunlar = get().sutunlar.map((s) =>
      s.id === id ? { ...s, ...degisiklik } : s,
    );
    set({ sutunlar });
    kaydet({ ...get(), sutunlar });
  },

  sutunlariSifirla: () => {
    const sutunlar = VARSAYILAN_SUTUNLAR;
    set({ sutunlar });
    kaydet({ ...get(), sutunlar });
  },

  siralamaGuncelle: (anahtar) => {
    const s = get();
    const siralamaYon: 'asc' | 'desc' =
      s.siralamaAnahtar === anahtar
        ? s.siralamaYon === 'asc' ? 'desc' : 'asc'
        : 'asc';
    set({ siralamaAnahtar: anahtar, siralamaYon });
    kaydet({ ...get(), siralamaAnahtar: anahtar, siralamaYon });
  },

  siralamaAyarla: (anahtar, yon) => {
    const siralamaYon = yon ?? get().siralamaYon;
    set({ siralamaAnahtar: anahtar, siralamaYon });
    kaydet({ ...get(), siralamaAnahtar: anahtar, siralamaYon });
  },

  kartGenislikGuncelle: (kartGenislik) => {
    set({ kartGenislik });
    kaydet({ ...get(), kartGenislik });
    if (isTauri()) setSetting('kart_genisligi', String(kartGenislik)).catch(() => {});
  },

  rozetPozisyonuGuncelle: (rozetPozisyonu) => {
    set({ rozetPozisyonu });
    kaydet({ ...get(), rozetPozisyonu });
    if (isTauri()) setSetting('rozet_pozisyonu', rozetPozisyonu).catch(() => {});
  },

  sirtEtiketModuSec: (sirtEtiketModu) => {
    set({ sirtEtiketModu });
    kaydet({ ...get(), sirtEtiketModu });
    if (isTauri()) setSetting('sirt_etiket_modu', sirtEtiketModu).catch(() => {});
  },

  birlesikModSec: (birlesikMod) => {
    set({ birlesikMod });
    kaydet({ ...get(), birlesikMod });
    if (isTauri()) setSetting('gorunum_birlesik', String(birlesikMod)).catch(() => {});
  },

  acilisGorunumuSec: (acilisGorunumu) => {
    set({ acilisGorunumu });
    if (isTauri()) setSetting('acilis_gorunumu', acilisGorunumu).catch(() => {});
  },

  varsayilanOkuyucuSec: (varsayilanOkuyucu) => {
    set({ varsayilanOkuyucu });
    if (isTauri()) setSetting('varsayilan_okuyucu', varsayilanOkuyucu).catch(() => {});
  },

  ciftTiklamaEylemiSec: (ciftTiklamaEylemi) => {
    set({ ciftTiklamaEylemi });
    if (isTauri()) setSetting('cift_tiklama_eylemi', ciftTiklamaEylemi).catch(() => {});
  },

  incelemePaneliGosterSec: (incelemePaneliGoster) => {
    set({ incelemePaneliGoster });
    if (isTauri()) setSetting('inceleme_paneli_goster', String(incelemePaneliGoster)).catch(() => {});
  },

  silmeOnayiIsteSec: (silmeOnayiIste) => {
    set({ silmeOnayiIste });
    if (isTauri()) setSetting('silme_onayi_iste', String(silmeOnayiIste)).catch(() => {});
  },

  animasyonlarAktifSec: (animasyonlarAktif) => {
    set({ animasyonlarAktif });
    animasyonDurumuUygula(animasyonlarAktif);
    if (isTauri()) setSetting('animasyonlar_aktif', String(animasyonlarAktif)).catch(() => {});
  },

  temaSec: (temaId) => {
    const { renkModu, palet } = get();
    set({ temaId });
    temaUygula(temaId, renkModu, palet);
    if (isTauri()) setSetting('tema_id', temaId).catch(() => {});
  },

  renkModuSec: (renkModu) => {
    const { temaId, palet } = get();
    set({ renkModu });
    temaUygula(temaId, renkModu, palet);
    if (isTauri()) setSetting('tema', renkModu).catch(() => {});
  },

  paletGuncelle: (palet) => {
    const { temaId, renkModu } = get();
    set({ palet });
    temaUygula(temaId, renkModu, palet);
    const json = JSON.stringify(palet);
    if (isTauri()) {
      setSetting('renk_paleti', json).catch(() => {});
    } else {
      try { localStorage.setItem('ekdg_palet_v1', json); } catch {}
    }
  },

  temalariYenile: async () => {
    const temalar = await tumTemalariYukle();
    set({ temalar });
    temaUygula(get().temaId, get().renkModu, get().palet);
  },

  sidebarToggle: () => {
    const sidebarDar = !get().sidebarDar;
    set({ sidebarDar });
    kaydet({ ...get(), sidebarDar });
  },

  ayarlariYukle: async () => {
    const temalar = await tumTemalariYukle();
    let json: string | null = null;
    let temaId = 'arsiv';
    let renkModu: RenkModu = 'sistem';
    let palet: PaletAyarlari = VARSAYILAN_PALET;

    if (isTauri()) {
      const [
        gJson, tId, tMod, rozet, genislik, sirtMod, birlesik, paletJson,
        acilisStr, okuyucuStr, ciftTikStr, incelemeStr, silOnayStr, animStr,
      ] = await Promise.all([
        getSetting('gorunum_ayarlari').catch(() => null),
        getSetting('tema_id').catch(() => null),
        getSetting('tema').catch(() => null),
        getSetting('rozet_pozisyonu').catch(() => null),
        getSetting('kart_genisligi').catch(() => null),
        getSetting('sirt_etiket_modu').catch(() => null),
        getSetting('gorunum_birlesik').catch(() => null),
        getSetting('renk_paleti').catch(() => null),
        getSetting('acilis_gorunumu').catch(() => null),
        getSetting('varsayilan_okuyucu').catch(() => null),
        getSetting('cift_tiklama_eylemi').catch(() => null),
        getSetting('inceleme_paneli_goster').catch(() => null),
        getSetting('silme_onayi_iste').catch(() => null),
        getSetting('animasyonlar_aktif').catch(() => null),
      ]);
      json = gJson;
      if (tId) temaId = tId;
      if (tMod === 'light' || tMod === 'dark' || tMod === 'sistem') renkModu = tMod;
      if (paletJson) {
        try { palet = { ...VARSAYILAN_PALET, ...JSON.parse(paletJson) }; } catch {}
      }
      const yuklu = durumYukle(json);
      if (rozet === 'sol-ust' || rozet === 'sag-ust' || rozet === 'sol-alt' || rozet === 'sag-alt') {
        yuklu.rozetPozisyonu = rozet;
      }
      if (!yuklu.kartGenislik && genislik && !Number.isNaN(Number(genislik))) {
        yuklu.kartGenislik = Number(genislik);
      }
      if (sirtMod === 'baslik' || sirtMod === 'baslik-yazar' || sirtMod === 'yazar') {
        yuklu.sirtEtiketModu = sirtMod;
      }
      if (birlesik === 'true' || birlesik === 'false') {
        yuklu.birlesikMod = birlesik === 'true';
      }
      const acilisGorunumu: AcilisGorunumu =
        acilisStr === 'karisik-raf' || acilisStr === 'sirtlar' || acilisStr === 'kapak-duvari' || acilisStr === 'liste'
          ? acilisStr
          : 'son';
      if (acilisGorunumu !== 'son') {
        yuklu.aktifGorunum = acilisGorunumu;
        yuklu.oncekiGorunum = acilisGorunumu;
      }
      const varsayilanOkuyucu: VarsayilanOkuyucu = okuyucuStr === 'sistem' ? 'sistem' : 'yerlesik';
      const ciftTiklamaEylemi: CiftTiklamaEylemi = ciftTikStr === 'ac' ? 'ac' : 'detay';
      const incelemePaneliGoster = incelemeStr !== 'false';
      const silmeOnayiIste = silOnayStr !== 'false';
      const animasyonlarAktif = animStr !== 'false';
      animasyonDurumuUygula(animasyonlarAktif);

      set({
        ...yuklu,
        acilisGorunumu,
        varsayilanOkuyucu,
        ciftTiklamaEylemi,
        incelemePaneliGoster,
        silmeOnayiIste,
        animasyonlarAktif,
        temalar,
        temaId,
        renkModu,
        palet,
      } as Partial<GorunumStore>);
    } else {
      try {
        json = localStorage.getItem(LS_KEY);
        const pj = localStorage.getItem('ekdg_palet_v1');
        if (pj) palet = { ...VARSAYILAN_PALET, ...JSON.parse(pj) };
      } catch {}
      const yuklu = durumYukle(json);
      animasyonDurumuUygula(true);
      set({ ...yuklu, temalar, temaId, renkModu, palet } as Partial<GorunumStore>);
    }

    temaUygula(temaId, renkModu, palet);
  },
}));
