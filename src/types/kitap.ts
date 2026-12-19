export interface Kitap {
  id:           number;
  baslik:       string;
  yazar:        string[];
  dosyaTuru:    'epub' | 'pdf' | 'basili';
  kapakDosya:   string | null;
  sirtRengi:    string | null;
  yayinevi:     string | null;
  yayin_tarihi: string | null;
  sayfa_sayisi: number | null;
  dil:          string | null;
  tur:          string[];
  puan:         number | null;
  okundu:       boolean;
  favori:       boolean;
  kaynak:       string | null;
  dosyaYolu:    string | null;
  eslemeGrubu?: string | null;
  isbn?:        string | null;
}

export interface KitapDetay extends Kitap {
  aciklama:   string | null;
  isbn:       string | null;
  isbn13:     string | null;
  cevirmen:   string | null;
  ozgun_ad:   string | null;
  seri:       string | null;
  seri_no:    number | null;
  oy_sayisi:  number | null;
  notlar:     string | null;
  kaynak_url: string | null;
}
