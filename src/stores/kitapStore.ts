import { create } from 'zustand';
import type { Kitap, KitapDetay } from '../types/kitap';
import {
  getKitaplar,
  getKitapSayisi,
  getKitapDetay,
  getFiltreSecenekleri,
  kitapOkunduGuncelle,
  kitapFavoriGuncelle,
  kitapSil,
  kitapGuncelle,
  kitapTopluGuncelle,
  kitapAc,
  notlarGuncelle as notlarGuncelleApi,
  scanLibrary,
  sirtRenkleriniHesapla,
  isTauri,
  type FiltreSecenekleri,
  type KitapFiltre,
  type KitapGuncelleInput,
  type TopluGuncelleInput,
  type ScanResult,
} from '../lib/tauri';
import { ornekKitaplar } from '../data/ornekKitaplar';
import { useGorunumStore } from './gorunumStore';

interface KitapStore {
  kitaplar:          Kitap[];
  yukleniyor:        boolean;
  hata:              string | null;
  toplamSayi:        number;
  genelToplamSayi:   number;
  aktifFiltre:       KitapFiltre;
  filtreSecenekleri: FiltreSecenekleri | null;
  aramaMetni:        string;
  scanSonucu:        ScanResult | null;
  taramaYuzde:       number;

  // Sağ inceleme paneli + çoklu seçim
  seciliIdler:       number[];
  incelemeKitap:     KitapDetay | null;
  incelemeYukleniyor: boolean;

  // Çift tıklama tam editoryal sayfa
  tamDetayKitap:     KitapDetay | null;

  // Yerleşik EPUB okuyucu ve meta kopyala/yapıştır panosu
  epubOkuyucu:       { kitapId: number; bolum?: number } | null;
  kopyalananMeta:    KitapDetay | null;

  kitaplariYukle:      () => Promise<void>;
  tekKitapYenile:      (id: number) => Promise<void>;
  filtreSecenekYukle:  () => Promise<void>;
  filtreGuncelle:      (f: Partial<KitapFiltre>) => void;
  filtreTemizle:       () => void;
  sanalFiltreUygula:   (filtre: KitapFiltre, arama: string) => void;
  aramaGuncelle:       (metin: string) => void;
  okunduToggle:        (id: number) => Promise<void>;
  favoriToggle:        (id: number) => Promise<void>;
  kitapSilAction:      (id: number) => Promise<void>;
  kitapGuncelleAction: (veri: KitapGuncelleInput) => Promise<void>;
  topluGuncelleAction: (veri: TopluGuncelleInput) => Promise<number>;
  taramaBaslat:        () => Promise<void>;
  taramaYuzdeSet:      (yuzde: number) => void;

  kitapSec:            (id: number, multi?: boolean) => Promise<void>;
  kitapAralikSec:      (hedefId: number, gorunenIdler: number[]) => void;
  cokluSecSet:         (idler: number[]) => void;
  secimiTemizle:       () => void;
  tamDetayAc:          (id: number) => Promise<void>;
  tamDetayKapat:       () => void;
  epubOkuyucuAc:       (kitapId: number, bolum?: number) => void;
  epubOkuyucuKapat:    () => void;
  kitabiOku:           (kitap: Pick<Kitap, 'id' | 'dosyaYolu' | 'dosyaTuru'>, zorlaSistem?: boolean) => Promise<void>;
  kitapCiftTikla:      (kitap: Kitap) => Promise<void>;
  metaPanoyaKopyala:   (id: number) => Promise<boolean>;
  metaPanodanYapistir: (hedefId: number) => Promise<boolean>;
  notlarGuncelle:      (id: number, notlar: string) => Promise<void>;
  sirtRenkleriBaslat:  () => Promise<void>;
}

function filtreUygula(mevcut: KitapFiltre, yeni: Partial<KitapFiltre>): KitapFiltre {
  const sonuc = { ...mevcut };
  for (const key of Object.keys(yeni) as (keyof KitapFiltre)[]) {
    if (yeni[key] === undefined) {
      delete sonuc[key];
    } else {
      (sonuc as Record<string, unknown>)[key] = yeni[key];
    }
  }
  return sonuc;
}

function ornekDetayYap(k: Kitap): KitapDetay {
  return {
    ...k,
    aciklama: 'Örnek kitap açıklaması.',
    isbn: null,
    isbn13: null,
    cevirmen: null,
    ozgun_ad: null,
    seri: null,
    seri_no: null,
    oy_sayisi: null,
    notlar: null,
    kaynak_url: null,
  };
}

export const useKitapStore = create<KitapStore>((set, get) => ({
  kitaplar:           [],
  yukleniyor:         false,
  hata:               null,
  toplamSayi:         0,
  genelToplamSayi:    0,
  aktifFiltre:        {},
  filtreSecenekleri:  null,
  aramaMetni:         '',
  scanSonucu:         null,
  taramaYuzde:        0,
  seciliIdler:        [],
  incelemeKitap:      null,
  incelemeYukleniyor: false,
  tamDetayKitap:      null,
  epubOkuyucu:        null,
  kopyalananMeta:     null,

  kitaplariYukle: async () => {
    set({ yukleniyor: true, hata: null });
    try {
      if (!isTauri()) {
        const { aramaMetni, aktifFiltre } = get();
        const ara = aramaMetni.toLowerCase();
        const filtrelenmis = ornekKitaplar.filter((k) => {
          if (ara && !k.baslik.toLowerCase().includes(ara) && !k.yazar.some((y) => y.toLowerCase().includes(ara))) return false;
          if (aktifFiltre.favori !== undefined && k.favori !== aktifFiltre.favori) return false;
          if (aktifFiltre.okundu !== undefined && k.okundu !== aktifFiltre.okundu) return false;
          if (aktifFiltre.dosya_turu && k.dosyaTuru !== aktifFiltre.dosya_turu) return false;
          if (aktifFiltre.tur && !k.tur.some((t) => t.toLowerCase().includes(aktifFiltre.tur!.toLowerCase()))) return false;
          return true;
        });
        set({ kitaplar: filtrelenmis, toplamSayi: filtrelenmis.length, genelToplamSayi: ornekKitaplar.length });
        if (get().seciliIdler.length === 0 && filtrelenmis.length > 0) {
          get().kitapSec(filtrelenmis[0].id, false);
        }
        return;
      }

      const { aktifFiltre, aramaMetni } = get();
      const { siralamaAnahtar, siralamaYon } = useGorunumStore.getState();
      const siralama = `${siralamaAnahtar}_${siralamaYon}`;
      const filtre: KitapFiltre = { ...aktifFiltre };
      if (aramaMetni) filtre.arama = aramaMetni;
      const hasFiltre = Object.keys(filtre).length > 0;
      const [kitaplar, toplamSayi, genelToplamSayi] = await Promise.all([
        getKitaplar({ filtre: hasFiltre ? filtre : undefined, siralama }),
        getKitapSayisi(hasFiltre ? filtre : undefined),
        hasFiltre ? getKitapSayisi(undefined) : Promise.resolve(null),
      ]);
      set({ kitaplar, toplamSayi, genelToplamSayi: genelToplamSayi ?? toplamSayi });

      // İlk yüklemede ilk kitabı inceleme paneline al
      const mevcutSecili = get().seciliIdler;
      if (mevcutSecili.length === 0 && kitaplar.length > 0) {
        get().kitapSec(kitaplar[0].id, false);
      }
    } catch (e) {
      set({ hata: String(e) });
    } finally {
      set({ yukleniyor: false });
    }
  },

  tekKitapYenile: async (id: number) => {
    if (!isTauri()) return;
    try {
      const detay = await getKitapDetay(id);
      set((s) => ({
        kitaplar: s.kitaplar.map((k) => (k.id === id ? { ...k, ...detay } : k)),
        incelemeKitap: s.incelemeKitap?.id === id ? detay : s.incelemeKitap,
        tamDetayKitap: s.tamDetayKitap?.id === id ? detay : s.tamDetayKitap,
      }));
    } catch {
      // Silinmiş veya henüz eklenmemiş olabilir
    }
  },

  filtreSecenekYukle: async () => {
    if (!isTauri()) return;
    try {
      const filtreSecenekleri = await getFiltreSecenekleri();
      set({ filtreSecenekleri });
    } catch {}
  },

  filtreGuncelle: (f) => {
    set((s) => ({ aktifFiltre: filtreUygula(s.aktifFiltre, f) }));
    get().kitaplariYukle();
  },

  filtreTemizle: () => {
    set({ aktifFiltre: {} });
    get().kitaplariYukle();
  },

  sanalFiltreUygula: (aktifFiltre, aramaMetni) => {
    set({ aktifFiltre, aramaMetni });
    get().kitaplariYukle();
  },

  aramaGuncelle: (aramaMetni) => set({ aramaMetni }),

  okunduToggle: async (id) => {
    const kitap = get().kitaplar.find((k) => k.id === id);
    if (!kitap) return;
    const yeni = !kitap.okundu;
    set((s) => ({
      kitaplar: s.kitaplar.map((k) => (k.id === id ? { ...k, okundu: yeni } : k)),
      incelemeKitap: s.incelemeKitap?.id === id ? { ...s.incelemeKitap, okundu: yeni } : s.incelemeKitap,
      tamDetayKitap: s.tamDetayKitap?.id === id ? { ...s.tamDetayKitap, okundu: yeni } : s.tamDetayKitap,
    }));
    if (isTauri()) await kitapOkunduGuncelle(id, yeni).catch(console.error);
  },

  favoriToggle: async (id) => {
    const kitap = get().kitaplar.find((k) => k.id === id);
    if (!kitap) return;
    const yeni = !kitap.favori;
    set((s) => ({
      kitaplar: s.kitaplar.map((k) => (k.id === id ? { ...k, favori: yeni } : k)),
      incelemeKitap: s.incelemeKitap?.id === id ? { ...s.incelemeKitap, favori: yeni } : s.incelemeKitap,
      tamDetayKitap: s.tamDetayKitap?.id === id ? { ...s.tamDetayKitap, favori: yeni } : s.tamDetayKitap,
    }));
    if (isTauri()) await kitapFavoriGuncelle(id, yeni).catch(console.error);
  },

  kitapSilAction: async (id) => {
    if (isTauri()) await kitapSil(id);
    set((s) => ({
      kitaplar: s.kitaplar.filter((k) => k.id !== id),
      toplamSayi: Math.max(0, s.toplamSayi - 1),
      seciliIdler: s.seciliIdler.filter((x) => x !== id),
      incelemeKitap: s.incelemeKitap?.id === id ? null : s.incelemeKitap,
      tamDetayKitap: s.tamDetayKitap?.id === id ? null : s.tamDetayKitap,
    }));
  },

  kitapGuncelleAction: async (veri) => {
    if (isTauri()) {
      await kitapGuncelle(veri);
      await get().kitaplariYukle();
      await get().filtreSecenekYukle();
      const detay = await getKitapDetay(veri.id);
      set((s) => ({
        incelemeKitap: s.incelemeKitap?.id === veri.id ? detay : s.incelemeKitap,
        tamDetayKitap: s.tamDetayKitap?.id === veri.id ? detay : s.tamDetayKitap,
      }));
    }
  },

  topluGuncelleAction: async (veri) => {
    if (!isTauri()) return veri.ids.length;
    const sayi = await kitapTopluGuncelle(veri);
    await get().kitaplariYukle();
    await get().filtreSecenekYukle();
    return sayi;
  },

  taramaBaslat: async () => {
    set({ yukleniyor: true, hata: null, taramaYuzde: 0 });
    try {
      if (!isTauri()) return;
      const sonuc = await scanLibrary();
      set({ scanSonucu: sonuc });
      await get().kitaplariYukle();
      await get().filtreSecenekYukle();
      get().sirtRenkleriBaslat();
    } catch (e) {
      set({ hata: String(e) });
    } finally {
      set({ yukleniyor: false, taramaYuzde: 0 });
    }
  },

  taramaYuzdeSet: (taramaYuzde) => set({ taramaYuzde }),

  kitapSec: async (id, multi = false) => {
    if (multi) {
      const mevcut = get().seciliIdler;
      const yeni = mevcut.includes(id)
        ? mevcut.filter((x) => x !== id)
        : [...mevcut, id];
      const finalIds = yeni.length > 0 ? yeni : [id];
      set({ seciliIdler: finalIds });
      if (finalIds.length === 1) {
        await get().kitapSec(finalIds[0], false);
      }
      return;
    }

    set({ seciliIdler: [id], incelemeYukleniyor: true });
    if (!isTauri()) {
      const k = get().kitaplar.find((x) => x.id === id);
      set({ incelemeKitap: k ? ornekDetayYap(k) : null, incelemeYukleniyor: false });
      return;
    }
    try {
      const detay = await getKitapDetay(id);
      set({ incelemeKitap: detay, incelemeYukleniyor: false });
    } catch (e) {
      console.error('Detay yüklenemedi:', e);
      set({ incelemeYukleniyor: false });
    }
  },

  cokluSecSet: (idler) => set({ seciliIdler: idler }),

  kitapAralikSec: (hedefId, gorunenIdler) => {
    const mevcut = get().seciliIdler;
    const basId = mevcut[mevcut.length - 1];
    const i1 = basId !== undefined ? gorunenIdler.indexOf(basId) : -1;
    const i2 = gorunenIdler.indexOf(hedefId);
    if (i1 === -1 || i2 === -1) {
      get().kitapSec(hedefId, false);
      return;
    }
    const lo = Math.min(i1, i2);
    const hi = Math.max(i1, i2);
    const aralik = gorunenIdler.slice(lo, hi + 1);
    const birlesik = Array.from(new Set([...mevcut, ...aralik]));
    set({ seciliIdler: birlesik });
  },

  secimiTemizle: () => {
    const ilk = get().kitaplar[0];
    if (ilk) {
      get().kitapSec(ilk.id, false);
    } else {
      set({ seciliIdler: [], incelemeKitap: null });
    }
  },

  tamDetayAc: async (id) => {
    if (!isTauri()) {
      const k = get().kitaplar.find((x) => x.id === id);
      if (k) set({ tamDetayKitap: ornekDetayYap(k) });
      return;
    }
    try {
      const detay = await getKitapDetay(id);
      set({ tamDetayKitap: detay, incelemeKitap: detay, seciliIdler: [id] });
    } catch (e) {
      console.error('Tam detay yüklenemedi:', e);
    }
  },

  tamDetayKapat: () => set({ tamDetayKitap: null }),

  epubOkuyucuAc: (kitapId, bolum) => set({ epubOkuyucu: { kitapId, bolum } }),

  epubOkuyucuKapat: () => set({ epubOkuyucu: null }),

  kitabiOku: async (kitap, zorlaSistem = false) => {
    if (!kitap.dosyaYolu) return;
    const tercih = useGorunumStore.getState().varsayilanOkuyucu;
    if (!zorlaSistem && kitap.dosyaTuru === 'epub' && tercih === 'yerlesik') {
      set({ epubOkuyucu: { kitapId: kitap.id } });
      return;
    }
    if (isTauri()) {
      await kitapAc(kitap.dosyaYolu);
    }
  },

  kitapCiftTikla: async (kitap) => {
    const eylem = useGorunumStore.getState().ciftTiklamaEylemi;
    if (eylem === 'ac' && kitap.dosyaYolu) {
      await get().kitabiOku(kitap);
      return;
    }
    await get().tamDetayAc(kitap.id);
  },

  metaPanoyaKopyala: async (id) => {
    if (!isTauri()) {
      const k = get().kitaplar.find((x) => x.id === id);
      if (!k) return false;
      set({ kopyalananMeta: ornekDetayYap(k) });
      return true;
    }
    try {
      const detay = await getKitapDetay(id);
      set({ kopyalananMeta: detay });
      return true;
    } catch {
      return false;
    }
  },

  metaPanodanYapistir: async (hedefId) => {
    const kaynak = get().kopyalananMeta;
    if (!kaynak || !isTauri()) return false;
    const hedef = await getKitapDetay(hedefId);
    await kitapGuncelle({
      id: hedefId,
      baslik: hedef.baslik,
      yazar: kaynak.yazar.length > 0 ? kaynak.yazar : hedef.yazar,
      yayinevi: kaynak.yayinevi ?? hedef.yayinevi,
      cevirmen: kaynak.cevirmen ?? hedef.cevirmen,
      yayin_tarihi: kaynak.yayin_tarihi ?? hedef.yayin_tarihi,
      sayfa_sayisi: kaynak.sayfa_sayisi ?? hedef.sayfa_sayisi,
      dil: kaynak.dil ?? hedef.dil,
      tur: kaynak.tur.length > 0 ? kaynak.tur : hedef.tur,
      seri: kaynak.seri ?? hedef.seri,
      seri_no: kaynak.seri_no ?? hedef.seri_no,
      isbn: hedef.isbn,
      isbn13: hedef.isbn13,
      ozgun_ad: hedef.ozgun_ad,
      aciklama: kaynak.aciklama ?? hedef.aciklama,
      notlar: hedef.notlar,
    });
    await get().tekKitapYenile(hedefId);
    await get().filtreSecenekYukle();
    return true;
  },

  notlarGuncelle: async (id, notlar) => {
    if (isTauri()) await notlarGuncelleApi(id, notlar);
    set((s) => ({
      incelemeKitap: s.incelemeKitap?.id === id ? { ...s.incelemeKitap, notlar } : s.incelemeKitap,
      tamDetayKitap: s.tamDetayKitap?.id === id ? { ...s.tamDetayKitap, notlar } : s.tamDetayKitap,
    }));
  },

  sirtRenkleriBaslat: async () => {
    if (!isTauri()) return;
    try {
      const hesaplanan = await sirtRenkleriniHesapla(300);
      if (hesaplanan > 0) {
        await get().kitaplariYukle();
      }
    } catch {}
  },
}));
