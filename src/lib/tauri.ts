import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Kitap, KitapDetay } from '../types/kitap';

export type { KitapDetay } from '../types/kitap';

// ─── Tip tanımları ───────────────────────────────────────────────────────────

export interface KitapFiltre {
  arama?:      string;
  tur?:        string;
  dil?:        string;
  okundu?:     boolean;
  favori?:     boolean;
  dosya_turu?: string;
}

export interface ScanResult {
  yeni:       number;
  guncellenen: number;
  silinen:    number;
  toplam:     number;
}

export interface LibraryChangedPayload {
  olay:       string;
  dosya_yolu: string;
}

export interface ScanProgressPayload {
  tarama_yuzde:  number;
  mevcut_klasor: string;
  bulunan_sayi?: number;
  asama?:        string;
}

// ─── Rust → TS veri dönüşümü ─────────────────────────────────────────────────

// Rust snake_case → TS camelCase köprüsü
function kitapSatirToKitap(row: Record<string, unknown>): Kitap {
  return {
    id:           row.id as number,
    baslik:       (row.baslik as string) ?? '',
    yazar:        (row.yazar as string[]) ?? [],
    dosyaTuru:    (row.dosya_turu as 'epub' | 'pdf' | 'basili') ?? 'epub',
    kapakDosya:   (() => { const p = row.kapak_dosya as string | null; return p ? convertFileSrc(p) : null; })(),
    sirtRengi:    (row.sirt_rengi as string | null) ?? null,
    yayinevi:     (row.yayinevi as string | null) ?? null,
    yayin_tarihi: (row.yayin_tarihi as string | null) ?? null,
    sayfa_sayisi: (row.sayfa_sayisi as number | null) ?? null,
    dil:          (row.dil as string | null) ?? null,
    tur:          (row.tur as string[]) ?? [],
    puan:         (row.puan as number | null) ?? null,
    okundu:       Boolean(row.okundu),
    favori:       Boolean(row.favori),
    kaynak:      (row.kaynak       as string | null) ?? null,
    dosyaYolu:   (row.dosya_yolu   as string | null) ?? null,
    eslemeGrubu: (row.esleme_grubu as string | null) ?? null,
    isbn:        (row.isbn         as string | null) ?? null,
  };
}

// ─── Kitap komutları ─────────────────────────────────────────────────────────

export async function getKitaplar(params?: {
  filtre?:   KitapFiltre;
  siralama?: string;
  limit?:    number;
  offset?:   number;
}): Promise<Kitap[]> {
  const rows = await invoke<Record<string, unknown>[]>('get_kitaplar', {
    filtre:   params?.filtre   ?? null,
    siralama: params?.siralama ?? null,
    limit:    params?.limit    ?? null,
    offset:   params?.offset   ?? null,
  });
  return rows.map(kitapSatirToKitap);
}

export async function getKitapSayisi(filtre?: KitapFiltre): Promise<number> {
  return invoke<number>('get_kitap_sayisi', { filtre: filtre ?? null });
}

export async function getKitapDetay(id: number): Promise<KitapDetay> {
  const row = await invoke<Record<string, unknown>>('get_kitap_detay', { id });
  return {
    ...kitapSatirToKitap(row),
    aciklama:     (row.aciklama     as string | null) ?? null,
    isbn:         (row.isbn         as string | null) ?? null,
    isbn13:       (row.isbn13       as string | null) ?? null,
    cevirmen:     (row.cevirmen     as string | null) ?? null,
    ozgun_ad:     (row.ozgun_ad    as string | null) ?? null,
    seri:         (row.seri        as string | null) ?? null,
    seri_no:      (row.seri_no     as number | null) ?? null,
    oy_sayisi:    (row.oy_sayisi   as number | null) ?? null,
    notlar:       (row.notlar      as string | null) ?? null,
    kaynak_url:   (row.kaynak_url  as string | null) ?? null,
  };
}

export async function notlarGuncelle(id: number, notlar: string): Promise<void> {
  return invoke('kitap_notlar_guncelle', { id, notlar });
}

export async function kitapOkunduGuncelle(id: number, okundu: boolean): Promise<void> {
  return invoke('kitap_okundu_guncelle', { id, okundu });
}

export async function kitapFavoriGuncelle(id: number, favori: boolean): Promise<void> {
  return invoke('kitap_favori_guncelle', { id, favori });
}

export async function getKapakUrl(kapakDosya: string): Promise<string> {
  return invoke<string>('get_kapak_url', { kapakDosya });
}

export async function kitapSil(id: number): Promise<void> {
  return invoke('kitap_sil', { id });
}

export async function kitapAc(dosyaYolu: string): Promise<void> {
  return invoke('kitap_ac', { dosyaYolu });
}

export interface KitapGuncelleInput {
  id:           number;
  baslik:       string;
  yazar:        string[];
  yayinevi:     string | null;
  cevirmen:     string | null;
  yayin_tarihi: string | null;
  sayfa_sayisi: number | null;
  dil:          string | null;
  tur:          string[];
  seri:         string | null;
  seri_no:      number | null;
  isbn:         string | null;
  isbn13:       string | null;
  ozgun_ad:     string | null;
  aciklama:     string | null;
  notlar:       string | null;
}

export async function kitapGuncelle(veri: KitapGuncelleInput): Promise<void> {
  return invoke('kitap_guncelle', { veri });
}

export interface TopluGuncelleInput {
  ids:       number[];
  yayinevi?: string | null;
  seri?:     string | null;
  dil?:      string | null;
  tur_ekle?: string | null;
  okundu?:   boolean | null;
  favori?:   boolean | null;
}

export async function kitapTopluGuncelle(veri: TopluGuncelleInput): Promise<number> {
  return invoke<number>('kitap_toplu_guncelle', { veri });
}

export interface FiltreSayisi {
  ad:   string;
  sayi: number;
}

export interface FiltreSecenekleri {
  turler:        FiltreSayisi[];
  diller:        FiltreSayisi[];
  dosya_turleri: FiltreSayisi[];
}

export async function getFiltreSecenekleri(): Promise<FiltreSecenekleri> {
  return invoke<FiltreSecenekleri>('get_filtre_secenekleri');
}

export async function sirtRenkleriniHesapla(maksimum?: number): Promise<number> {
  return invoke<number>('sirt_renklerini_hesapla', { maksimum: maksimum ?? 250 });
}

// ─── Harici tema ve eklenti komutları ────────────────────────────────────────

export interface HariciTema {
  id:       string;
  ad:       string;
  yazar:    string | null;
  versiyon: string | null;
  css:      string;
}

export interface HariciEklentiManifest {
  id:       string;
  ad:       string;
  versiyon: string;
  yazar:    string | null;
  aciklama: string | null;
  giris:    string;
  kod:      string | null;
}

export async function getHariciTemalar(): Promise<HariciTema[]> {
  return invoke<HariciTema[]>('get_harici_temalar');
}

export async function getHariciEklentiler(): Promise<HariciEklentiManifest[]> {
  return invoke<HariciEklentiManifest[]>('get_harici_eklentiler');
}

export async function temaKlasoruAc(): Promise<void> {
  return invoke('tema_klasoru_ac');
}

export async function eklentiKlasoruAc(): Promise<void> {
  return invoke('eklenti_klasoru_ac');
}

// ─── Kapak indirme komutları ─────────────────────────────────────────────────

export interface KapakProgress {
  tamamlanan: number;
  toplam:     number;
  son_baslik: string;
  bitti?:     boolean;
}

export type KapakProgressPayload = KapakProgress;

export interface TekliSonuc {
  basarili:  number;
  basarisiz: number;
}

export async function kapakYenile(id: number): Promise<string> {
  return invoke<string>('kapak_yenile', { id });
}

export async function topluKapakIndir(ids: number[]): Promise<TekliSonuc> {
  return invoke<TekliSonuc>('toplu_kapak_indir', { ids });
}

export function onKapakProgress(cb: (payload: KapakProgress) => void) {
  return listen<KapakProgress>('kapak-progress', (e) => cb(e.payload));
}

// ─── Meta veri komutları ──────────────────────────────────────────────────────

export interface MetaProgress {
  tamamlanan: number;
  toplam:     number;
  son_baslik: string;
  bitti?:     boolean;
}

export type MetaProgressPayload = MetaProgress;

export async function metaYenile(id: number): Promise<void> {
  return invoke('meta_yenile', { id });
}

export async function topluMetaIndir(ids: number[]): Promise<TekliSonuc> {
  return invoke<TekliSonuc>('toplu_meta_indir', { ids });
}

export function onMetaProgress(cb: (payload: MetaProgress) => void) {
  return listen<MetaProgress>('meta-progress', (e) => cb(e.payload));
}

export function onMetaGuncellendi(cb: (id: number) => void) {
  return listen<number>('meta-guncellendi', (e) => cb(e.payload));
}

// ─── Ayar komutları ──────────────────────────────────────────────────────────

export async function getSetting(key: string): Promise<string | null> {
  return invoke<string | null>('get_setting', { key });
}

export async function setSetting(key: string, value: string): Promise<void> {
  return invoke('set_setting', { key, value });
}

export async function getAllSettings(): Promise<Record<string, string>> {
  return invoke<Record<string, string>>('get_all_settings');
}

export async function getDataDir(): Promise<string> {
  return invoke<string>('get_data_dir');
}

export async function setDataDir(newPath: string): Promise<string> {
  return invoke<string>('set_data_dir', { newPath });
}

// ─── Plug-in komutları ───────────────────────────────────────────────────────

export interface PluginDurum {
  ad:       string;
  tur:      'metadata' | 'cover';
  aktif:    boolean;
  oncelik:  number;
  aciklama: string;
}

export async function getPluginListesi(): Promise<PluginDurum[]> {
  return invoke<PluginDurum[]>('get_plugin_listesi');
}

export async function pluginGuncelle(ad: string, aktif: boolean, oncelik: number): Promise<void> {
  return invoke('plugin_guncelle', { ad, aktif, oncelik });
}

// ─── Sistem fontları ─────────────────────────────────────────────────────────

export async function getSistemFontlari(): Promise<string[]> {
  return invoke<string[]>('get_sistem_fontlari');
}

// ─── EPUB editör kuralları ───────────────────────────────────────────────────

export async function getEpubEditorKurallari(): Promise<[string, string][]> {
  return invoke<[string, string][]>('get_epub_editor_kurallari');
}

export async function epubEditorKuralEkle(cssParca: string, duzenleyici: string): Promise<void> {
  return invoke('epub_editor_kural_ekle', { cssParca, duzenleyici });
}

export async function epubEditorKuralSil(cssParca: string): Promise<void> {
  return invoke('epub_editor_kural_sil', { cssParca });
}

// ─── Kaynak kuralları ────────────────────────────────────────────────────────

export async function getKaynakKurallari(): Promise<[string, string][]> {
  return invoke<[string, string][]>('get_kaynak_kurallari');
}

export async function kaynakKuralEkle(parca: string, kaynak: string): Promise<void> {
  return invoke('kaynak_kural_ekle', { parca, kaynak });
}

export async function kaynakKuralSil(parca: string): Promise<void> {
  return invoke('kaynak_kural_sil', { parca });
}

// ─── Uygulama bilgisi ────────────────────────────────────────────────────────

export interface AppInfo {
  surum:          string;
  schema_version: number;
  data_dir:       string;
  config_dir:     string;
  portable?:      boolean;
}

export interface SurumNotu {
  surum:  string;
  tarih:  string;
  notlar: string[];
}

export async function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>('get_app_info');
}

export async function getChangelog(): Promise<SurumNotu[]> {
  return invoke<SurumNotu[]>('get_changelog');
}

// ─── Kütüphane komutları ─────────────────────────────────────────────────────

export async function scanLibrary(): Promise<ScanResult> {
  return invoke<ScanResult>('scan_library');
}

export async function addLibraryFolder(path: string): Promise<void> {
  return invoke('add_library_folder', { path });
}

export async function removeLibraryFolder(path: string): Promise<void> {
  return invoke('remove_library_folder', { path });
}

export async function getLibraryFolders(): Promise<string[]> {
  return invoke<string[]>('get_library_folders');
}

// ─── Event dinleyicileri ─────────────────────────────────────────────────────

export function onLibraryChanged(cb: (payload: LibraryChangedPayload) => void) {
  return listen<LibraryChangedPayload>('library-changed', (e) => cb(e.payload));
}

export function onScanProgress(cb: (payload: ScanProgressPayload) => void) {
  return listen<ScanProgressPayload>('scan-progress', (e) => cb(e.payload));
}

export function onKapakGuncellendi(cb: (id: number) => void) {
  return listen<number>('kapak-guncellendi', (e) => cb(e.payload));
}

export async function islemDurdur(tur: 'kapak' | 'meta' | 'tumu'): Promise<void> {
  return invoke('islem_durdur', { tur });
}

export async function bozukKayitlariOnar(): Promise<number> {
  return invoke<number>('bozuk_kayitlari_onar_cmd');
}

export async function eksikIsleriDevamEttir(): Promise<void> {
  return invoke('eksik_isleri_devam_ettir');
}

export async function dosyalariEkle(yollar: string[]): Promise<ScanResult> {
  return invoke<ScanResult>('dosyalari_ekle', { yollar });
}

// ─── Çoklu biçim birleştirme ─────────────────────────────────────────────────

export async function kitaplariBirlestir(ids: number[]): Promise<string> {
  return invoke<string>('kitaplari_birlestir', { ids });
}

export async function kitapGruptanAyir(id: number): Promise<void> {
  return invoke('kitap_gruptan_ayir', { id });
}

export async function eslemeReddet(kitapA: number, kitapB: number): Promise<void> {
  return invoke('esleme_reddet', { kitapA, kitapB });
}

export async function getEslemeRedleri(): Promise<[number, number][]> {
  return invoke<[number, number][]>('get_esleme_redleri');
}

// ─── Tür çevirisi ve yasaklı tür yönetimi ────────────────────────────────────

export async function getTurCevirileri(): Promise<[string, string][]> {
  return invoke<[string, string][]>('get_tur_cevirileri');
}

export async function turCevirisiEkle(ingilizce: string, turkce: string): Promise<void> {
  return invoke('tur_cevirisi_ekle', { ingilizce, turkce });
}

export async function turCevirisiSil(ingilizce: string): Promise<void> {
  return invoke('tur_cevirisi_sil', { ingilizce });
}

export async function getYasakliTurler(): Promise<string[]> {
  return invoke<string[]>('get_yasakli_turler');
}

export async function yasakliTurEkle(tur: string): Promise<void> {
  return invoke('yasakli_tur_ekle', { tur });
}

export async function yasakliTurSil(tur: string): Promise<void> {
  return invoke('yasakli_tur_sil', { tur });
}

export interface SozlukGirisi {
  ingilizce: string;
  turkce:    string;
  kullanici: boolean;
}

export interface EksikTur {
  tur:  string;
  sayi: number;
}

export interface TurSozluguPaketi {
  sozluk:               SozlukGirisi[];
  eksik_turler:         EksikTur[];
  yasaklilar:           string[];
  kullanici_yasaklilar: string[];
}

export async function getTumTurSozlugu(): Promise<TurSozluguPaketi> {
  return invoke<TurSozluguPaketi>('get_tum_tur_sozlugu');
}

export async function turCevirisiKaydetVeUygula(ingilizce: string, turkce: string): Promise<number> {
  return invoke<number>('tur_cevirisi_kaydet_ve_uygula', { ingilizce, turkce });
}

// ─── Yapay zeka API servisi ──────────────────────────────────────────────────

export async function aiTamamla(prompt: string, system?: string): Promise<string> {
  return invoke<string>('ai_tamamla', { prompt, system: system ?? null });
}

export async function aiTestBaglanti(): Promise<string> {
  return invoke<string>('ai_test_baglanti');
}

// ─── Manuel / Matbu kitap ekleme ve dosyadan/dosyaya meta ────────────────────

export interface YeniKitapGirdi {
  baslik:        string;
  yazar?:        string[];
  dosya_turu:    'basili' | 'epub' | 'pdf';
  dosya_yolu?:   string | null;
  yayinevi?:     string | null;
  cevirmen?:     string | null;
  yayin_tarihi?: string | null;
  sayfa_sayisi?: number | null;
  dil?:          string | null;
  tur?:          string[];
  seri?:         string | null;
  seri_no?:      number | null;
  isbn?:         string | null;
  puan?:         number | null;
  aciklama?:     string | null;
  kapak_url?:    string | null;
}

export interface InternetMetaSonuc {
  baslik:        string;
  yazar?:        string[] | null;
  isbn?:         string | null;
  isbn13?:       string | null;
  yayinevi?:     string | null;
  cevirmen?:     string | null;
  yayin_tarihi?: string | null;
  sayfa_sayisi?: number | null;
  dil?:          string | null;
  tur?:          string[] | null;
  seri?:         string | null;
  seri_no?:      number | null;
  puan?:         number | null;
  oy_sayisi?:    number | null;
  aciklama?:     string | null;
  kapak_url?:    string | null;
}

export async function kitapEkleManuel(veri: YeniKitapGirdi): Promise<number> {
  return invoke<number>('kitap_ekle_manuel', { veri });
}

export async function internettenMetaAra(params: {
  baslik: string;
  yazar?: string;
  isbn?:  string;
}): Promise<InternetMetaSonuc | null> {
  return invoke<InternetMetaSonuc | null>('internetten_meta_ara', {
    baslik: params.baslik,
    yazar:  params.yazar ?? null,
    isbn:   params.isbn  ?? null,
  });
}

export async function kapakDosyadanAl(id: number): Promise<string> {
  return invoke<string>('kapak_dosyadan_al', { id });
}

export interface KapakAdayi {
  kaynak: string;
  url:    string;
  baslik: string;
}

export async function kapakYereldenAyarla(id: number, gorselYolu: string): Promise<string> {
  return invoke<string>('kapak_yerelden_ayarla', { id, gorselYolu });
}

export async function kapakUrldenAyarla(id: number, url: string): Promise<string> {
  return invoke<string>('kapak_urlden_ayarla', { id, url });
}

export async function kapakAdaylariAra(id: number, sorguOverride?: string): Promise<KapakAdayi[]> {
  return invoke<KapakAdayi[]>('kapak_adaylari_ara', { id, sorguOverride: sorguOverride ?? null });
}

// ─── Eksik Meta Raporu ve CSV Meta Paylaşımı ─────────────────────────────────

export interface EksikMetaKaydi {
  id:          number;
  baslik:      string;
  yazar:       string[];
  dosya_turu:  string;
  dosya_yolu:  string | null;
  kapak_dosya: string | null;
  eksikler:    string[];
}

export interface EksikMetaRaporu {
  toplam_kitap:  number;
  eksiksiz_sayi: number;
  eksik_kitap:   number;
  kapaksiz:      number;
  aciklamasiz:   number;
  yayinevsiz:    number;
  tursuz:        number;
  sayfasiz:      number;
  isbnsiz:       number;
  kayitlar:      EksikMetaKaydi[];
}

export async function getEksikMetaRaporu(): Promise<EksikMetaRaporu> {
  const rapor = await invoke<EksikMetaRaporu>('get_eksik_meta_raporu');
  return {
    ...rapor,
    kayitlar: rapor.kayitlar.map((k) => ({
      ...k,
      kapak_dosya: k.kapak_dosya ? convertFileSrc(k.kapak_dosya) : null,
    })),
  };
}

export interface MetaCsvAktarimSonucu {
  toplam_satir:      number;
  eslesen_kitap:     number;
  guncellenen_kitap: number;
  eslesmeyen_satir:  number;
}

export async function metaCsvDisaAktar(kayitYolu: string): Promise<number> {
  return invoke<number>('meta_csv_disa_aktar', { kayitYolu });
}

export async function metaCsvIceAktar(csvYol: string, sadeceBoslariDoldur = true): Promise<MetaCsvAktarimSonucu> {
  return invoke<MetaCsvAktarimSonucu>('meta_csv_ice_aktar', { csvYol, sadeceBoslariDoldur });
}

// ─── v2: Sanal Kitaplıklar, Gezgin, Tam Metin Arama, EPUB Okuyucu, Wi-Fi Sunucu ───

export interface SanalKitaplik {
  id:          number;
  ad:          string;
  filtre_json: string;
}

export async function getSanalKitapliklar(): Promise<SanalKitaplik[]> {
  return invoke<SanalKitaplik[]>('get_sanal_kitapliklar');
}

export async function sanalKitaplikKaydet(ad: string, filtreJson: string): Promise<SanalKitaplik> {
  return invoke<SanalKitaplik>('sanal_kitaplik_kaydet', { ad, filtreJson });
}

export async function sanalKitaplikSil(id: number): Promise<void> {
  return invoke('sanal_kitaplik_sil', { id });
}

export interface GezginOge {
  ad:      string;
  sayi:    number;
  not_var: boolean;
}

export interface GezginAgaci {
  yazarlar:    GezginOge[];
  seriler:     GezginOge[];
  yayinevleri: GezginOge[];
  turler:      GezginOge[];
}

export async function getGezginAgaci(): Promise<GezginAgaci> {
  return invoke<GezginAgaci>('get_gezgin_agaci');
}

export async function varlikNotuAl(tur: string, ad: string): Promise<string> {
  return invoke<string>('varlik_notu_al', { tur, ad });
}

export async function varlikNotuKaydet(tur: string, ad: string, notMetni: string): Promise<void> {
  return invoke('varlik_notu_kaydet', { tur, ad, notMetni });
}

export interface IcerikAramaSonucu {
  kitap_id:    number;
  baslik:      string;
  yazar:       string[];
  dosya_turu:  string;
  kapak_dosya: string | null;
  konum:       string;
  alinti:      string;
  bolum_no:    number | null;
}

export async function kitapIciAra(sorgu: string, maksSonuc?: number): Promise<IcerikAramaSonucu[]> {
  const rows = await invoke<IcerikAramaSonucu[]>('kitap_ici_ara', {
    sorgu,
    maksSonuc: maksSonuc ?? null,
  });
  return rows.map((r) => ({
    ...r,
    kapak_dosya: r.kapak_dosya ? convertFileSrc(r.kapak_dosya) : null,
  }));
}

export interface EpubBolumOzet {
  indeks: number;
  baslik: string;
}

export interface EpubKitapBilgi {
  kitap_id:      number;
  baslik:        string;
  yazar:         string[];
  bolumler:      EpubBolumOzet[];
  toplam_bolum:  number;
  kayitli_bolum: number;
  kayitli_oran:  number;
}

export async function epubAc(kitapId: number): Promise<EpubKitapBilgi> {
  return invoke<EpubKitapBilgi>('epub_ac', { kitapId });
}

export async function epubBolumOku(kitapId: number, bolumIndeks: number): Promise<string> {
  return invoke<string>('epub_bolum_oku', { kitapId, bolumIndeks });
}

export async function okumaKonumuKaydet(kitapId: number, bolumIndeks: number, kaydirmaOrani: number): Promise<void> {
  return invoke('okuma_konumu_kaydet', { kitapId, bolumIndeks, kaydirmaOrani });
}

export interface SunucuDurum {
  calisiyor: boolean;
  port:      number;
  lan_ip:    string;
  web_url:   string;
  opds_url:  string;
  pin_aktif: boolean;
}

export async function sunucuDurum(): Promise<SunucuDurum> {
  return invoke<SunucuDurum>('sunucu_durum');
}

export async function sunucuBaslat(port: number, pin?: string): Promise<SunucuDurum> {
  return invoke<SunucuDurum>('sunucu_baslat', { port, pin: pin ?? null });
}

export async function sunucuDurdur(): Promise<SunucuDurum> {
  return invoke<SunucuDurum>('sunucu_durdur');
}

export async function metaDosyadanAl(id: number): Promise<void> {
  return invoke('meta_dosyadan_al', { id });
}

export async function metaDosyayaYaz(id: number): Promise<string> {
  return invoke<string>('meta_dosyaya_yaz', { id });
}

// ─── İstatistikler ve Paylaşım Stüdyosu ──────────────────────────────────────

export interface SayimOge {
  ad:   string;
  sayi: number;
}

export interface VitrinKitap {
  id:           number;
  baslik:       string;
  yazar:        string;
  puan:         number | null;
  sayfa_sayisi: number | null;
  kapak_dosya:  string | null;
  sirt_rengi:   string | null;
}

export interface KutuphaneIstatistikleri {
  toplam_kitap:        number;
  okunan_kitap:        number;
  favori_kitap:        number;
  kapakli_kitap:       number;
  meta_tam_kitap:      number;
  toplam_sayfa:        number;
  okunan_sayfa:        number;
  ortalama_puan:       number | null;
  bicim_dagilimi:      SayimOge[];
  tur_dagilimi:        SayimOge[];
  yazar_dagilimi:      SayimOge[];
  yayinevi_dagilimi:   SayimOge[];
  dil_dagilimi:        SayimOge[];
  puan_histogrami:     SayimOge[];
  yil_dagilimi:        SayimOge[];
  en_yuksek_puanlilar: VitrinKitap[];
  en_kalin_kitaplar:   VitrinKitap[];
}

export async function getKutuphaneIstatistikleri(): Promise<KutuphaneIstatistikleri> {
  const res = await invoke<KutuphaneIstatistikleri>('get_kutuphane_istatistikleri');
  const cevir = (v: VitrinKitap[]): VitrinKitap[] =>
    v.map((k) => ({ ...k, kapak_dosya: k.kapak_dosya ? convertFileSrc(k.kapak_dosya) : null }));
  return {
    ...res,
    en_yuksek_puanlilar: cevir(res.en_yuksek_puanlilar),
    en_kalin_kitaplar: cevir(res.en_kalin_kitaplar),
  };
}

export async function paylasimSablonUret(
  id: number,
  bicim: 'telegram' | 'forum_html' | 'forum_bbcode',
): Promise<string> {
  return invoke<string>('paylasim_sablon_uret', { id, bicim });
}

export async function metinPanoyaKopyala(metin: string): Promise<void> {
  return invoke('metin_panoya_kopyala', { metin });
}

export async function dosyaKlasorundeGoster(id: number): Promise<void> {
  return invoke('dosya_klasorunde_goster', { id });
}

// ─── Kobo ve Kindle Cihaz Köprüsü ────────────────────────────────────────────

export interface BagliCihaz {
  tip:           'kobo' | 'kindle';
  surucu:        string;
  ad:            string;
  kitap_sayisi:  number;
  sqlite_mevcut: boolean;
  alinti_mevcut: boolean;
}

export interface CihazKitabi {
  ad:         string;
  dosya_yolu: string;
  uzanti:     string;
  boyut:      number;
}

export interface KoboOkumaKaydi {
  baslik:   string;
  yazar:    string;
  yuzde:    number;
  okuma_dk: number;
  durum:    string;
}

export interface AlintiKaydi {
  kitap:   string;
  yazar:   string;
  metin:   string;
  not_ek?: string | null;
  tarih?:  string | null;
}

export interface KoboVeriPaketi {
  okuma:     KoboOkumaKaydi[];
  alintilar: AlintiKaydi[];
}

export async function cihazlariTara(): Promise<BagliCihaz[]> {
  return invoke<BagliCihaz[]>('cihazlari_tara');
}

export async function cihazKitaplariListele(surucu: string, tip: 'kobo' | 'kindle'): Promise<CihazKitabi[]> {
  return invoke<CihazKitabi[]>('cihaz_kitaplari_listele', { surucu, tip });
}

export async function cihazaKitapGonder(surucu: string, tip: 'kobo' | 'kindle', kitapIds: number[]): Promise<number> {
  return invoke<number>('cihaza_kitap_gonder', { surucu, tip, kitapIds });
}

export async function cihazdanKitapAl(kaynakYol: string, hedefKlasor: string): Promise<string> {
  return invoke<string>('cihazdan_kitap_al', { kaynakYol, hedefKlasor });
}

export async function koboVerileriAl(surucu: string): Promise<KoboVeriPaketi> {
  return invoke<KoboVeriPaketi>('kobo_verileri_al', { surucu });
}

export async function kindleAlintilariAl(surucu: string): Promise<AlintiKaydi[]> {
  return invoke<AlintiKaydi[]>('kindle_alintilari_al', { surucu });
}

export async function kindleEpostaGonder(kitapId: number): Promise<string> {
  return invoke<string>('kindle_eposta_gonder_cmd', { kitapId });
}

// ─── Güncelleme kontrolü ve kendi kendine güncelleme ─────────────────────────

export interface GuncellemeBilgisi {
  current_version: string;
  latest_version:  string;
  has_update:      boolean;
  release_url:     string;
  release_notes:   string;
  asset_url:       string;
  asset_name:      string;
  asset_size:      number;
  sha256_url:      string | null;
  can_self_update: boolean;
}

export interface GuncellemeIlerleme {
  stage:         'downloading' | 'verifying' | 'installing';
  percent:       number;
  downloaded_mb: number;
  total_mb:      number;
}

export interface BaslangicGuncellemeDurumu {
  current_version:        string;
  just_installed_version: string | null;
  release_url:            string;
  failed_reason:          string | null;
}

export async function guncellemeKontrolEt(): Promise<GuncellemeBilgisi> {
  return invoke<GuncellemeBilgisi>('guncelleme_kontrol_et');
}

export async function guncellemeIndirVeKur(info: GuncellemeBilgisi): Promise<void> {
  return invoke('guncelleme_indir_ve_kur', { info });
}

export async function guncellemeBaslangicDurumu(): Promise<BaslangicGuncellemeDurumu> {
  return invoke<BaslangicGuncellemeDurumu>('guncelleme_baslangic_durumu');
}

export function onGuncellemeIlerleme(cb: (payload: GuncellemeIlerleme) => void) {
  return listen<GuncellemeIlerleme>('update-progress', (e) => cb(e.payload));
}

// ─── Doğrudan URL ile meta veri çekme ────────────────────────────────────────

export async function metaUrldenCek(id: number, url: string): Promise<string> {
  return invoke<string>('meta_urlden_cek', { id, url });
}

// ─── Okuma hedefi, Goodreads CSV ve Calibre ──────────────────────────────────

export interface OkunanOzet {
  id:            number;
  baslik:        string;
  yazar:         string;
  okunma_tarihi: string | null;
  sayfa_sayisi:  number | null;
  puan:          number | null;
}

export interface OkumaHedefiVerisi {
  yil:           number;
  hedef_kitap:   number;
  okunan_yil:    number;
  toplam_okunan: number;
  okunan_sayfa:  number;
  aylik_dagilim: number[];
  son_okunanlar: OkunanOzet[];
}

export interface GoodreadsAktarimSonucu {
  eklenen:     number;
  guncellenen: number;
}

export interface CalibreAktarimSonucu {
  eklenen: number;
  atlanan: number;
}

export async function getOkumaHedefi(yil: number): Promise<OkumaHedefiVerisi> {
  return invoke<OkumaHedefiVerisi>('get_okuma_hedefi', { yil });
}

export async function okumaHedefiKaydet(yil: number, hedefKitap: number): Promise<void> {
  return invoke('okuma_hedefi_kaydet', { yil, hedefKitap });
}

export async function goodreadsCsvIceAktar(csvYol: string): Promise<GoodreadsAktarimSonucu> {
  return invoke<GoodreadsAktarimSonucu>('goodreads_csv_ice_aktar', { csvYol });
}

export async function calibreKutuphaneIceAktar(calibreKlasor: string): Promise<CalibreAktarimSonucu> {
  return invoke<CalibreAktarimSonucu>('calibre_kutuphane_ice_aktar', { calibreKlasor });
}

export async function calibreKutuphaneDisaAktar(hedefKlasor: string): Promise<CalibreAktarimSonucu> {
  return invoke<CalibreAktarimSonucu>('calibre_kutuphane_disa_aktar', { hedefKlasor });
}

// ─── Telegram komutları ──────────────────────────────────────────────────────

export async function telegramSablonUret(id: number): Promise<string> {
  return invoke<string>('telegram_sablon_uret', { id });
}

export async function telegramPanoyaKopyala(id: number): Promise<void> {
  return invoke('telegram_panoya_kopyala', { id });
}

// ─── Export komutları ────────────────────────────────────────────────────────

export interface ExportFiltre {
  arama?:      string;
  tur?:        string;
  dil?:        string;
  okundu?:     boolean;
  favori?:     boolean;
  dosya_turu?: string;
}

export async function exportKitapListesi(params: {
  format:       string;
  alanListesi:  string[];
  filtre?:      ExportFiltre;
  kayitYolu:    string;
}): Promise<number> {
  return invoke<number>('export_kitap_listesi', {
    format:      params.format,
    alanListesi: params.alanListesi,
    filtre:      params.filtre ?? null,
    kayitYolu:   params.kayitYolu,
  });
}

// ─── Tauri ortam tespiti ─────────────────────────────────────────────────────

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
