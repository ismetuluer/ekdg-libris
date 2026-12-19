export type GorunumTipi =
  | 'karisik-raf'
  | 'sirtlar'
  | 'kapak-duvari'
  | 'liste'
  | 'ayarlar'
  | 'eklentiler'
  | `modul:${string}`;

export type KutuphaneGorunum = 'karisik-raf' | 'sirtlar' | 'kapak-duvari' | 'liste';

export interface SutunAyari {
  id:              string;
  baslik:          string;
  genislik:        number;
  gorunur:         boolean;
  siralamaAnahtar: string | null;
}

export const VARSAYILAN_SUTUNLAR: SutunAyari[] = [
  { id: 'kapak',        baslik: '',         genislik: 48,  gorunur: true,  siralamaAnahtar: null },
  { id: 'baslik',       baslik: 'Başlık',   genislik: 280, gorunur: true,  siralamaAnahtar: 'baslik' },
  { id: 'yazar',        baslik: 'Yazar',    genislik: 180, gorunur: true,  siralamaAnahtar: 'yazar' },
  { id: 'yayinevi',     baslik: 'Yayınevi', genislik: 145, gorunur: true,  siralamaAnahtar: 'yayinevi' },
  { id: 'yayin_tarihi', baslik: 'Yıl',      genislik: 68,  gorunur: true,  siralamaAnahtar: 'yayin_tarihi' },
  { id: 'sayfa_sayisi', baslik: 'Sayfa',    genislik: 72,  gorunur: true,  siralamaAnahtar: 'sayfa_sayisi' },
  { id: 'dil',          baslik: 'Dil',      genislik: 64,  gorunur: false, siralamaAnahtar: 'dil' },
  { id: 'tur',          baslik: 'Tür',      genislik: 165, gorunur: true,  siralamaAnahtar: null },
  { id: 'puan',         baslik: 'Puan',     genislik: 74,  gorunur: true,  siralamaAnahtar: 'puan' },
  { id: 'dosya_turu',   baslik: 'Biçim',    genislik: 68,  gorunur: true,  siralamaAnahtar: 'dosya_turu' },
  { id: 'kaynak',       baslik: 'Kaynak',   genislik: 100, gorunur: false, siralamaAnahtar: null },
  { id: 'okundu',       baslik: 'Durum',    genislik: 68,  gorunur: true,  siralamaAnahtar: 'okundu' },
];
