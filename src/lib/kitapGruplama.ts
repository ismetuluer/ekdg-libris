import type { Kitap } from '../types/kitap';

export interface KitapGrubu {
  ana:      Kitap;
  surumler: Kitap[];
  bicimler: ('epub' | 'pdf' | 'basili')[];
}

export interface EslemeOnerisi {
  anahtar:  string;
  baslik:   string;
  yazar:    string;
  kitaplar: Kitap[];
}

function norm(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .toLocaleLowerCase('tr-TR')
    // Kesme işaretlerini boşluğa çevirmeden sil: "Tom Bombadil’in" == "Tom Bombadilin"
    .replace(/['’‘`´]/g, '')
    // Türkçe ve aksanlı karakterleri karşılaştırma için sadeleştir
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const YAYINEVI_EKLERI = /\b(yayinlari|yayincilik|yayinevi|yayin|kitabevi|kitap|kultur|basim|dagitim|nesriyat|edebiyat)\b/g;

/**
 * Yayınevi adını karşılaştırma için sadeleştirir ("Metis Yayınları" == "Metis Yayıncılık" -> "metis",
 * "İthaki" == "İthaki Yayınları" -> "ithaki"). Farklı yayınevleri ayrı kalır.
 */
function normYayinevi(s: string | null | undefined): string {
  const temel = norm(s);
  if (!temel) return '';
  const kok = temel.replace(YAYINEVI_EKLERI, ' ').replace(/\s+/g, ' ').trim();
  return kok || temel;
}

function normIsbn(s: string | null | undefined): string {
  if (!s) return '';
  const rakamlar = s.replace(/[^0-9xX]/g, '').toUpperCase();
  return rakamlar.length === 10 || rakamlar.length === 13 ? rakamlar : '';
}

/**
 * Tarih dizgesinden 4 haneli yılı güvenle çıkarır ("05.10.2018" -> "2018", "2021-03-01" -> "2021").
 */
export function yilCikar(tarih: string | null | undefined): string | null {
  if (!tarih) return null;
  const m = tarih.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return m ? m[1] : null;
}

/**
 * Gruplama karşılaştırması için başlıktaki teknik etiketleri ([CS], (PDF)) ve
 * varsa başındaki "Yazar - " veya "Yazar -Seri 07-" önekini temizler.
 */
function temizHamBaslik(kitap: Kitap): string {
  let s = kitap.baslik || '';
  s = s.replace(/\[[^\]]*\]/g, ' ');
  s = s.replace(/\((?:pdf|epub|cs|clear\s*scan|ocr|ham|storytel|\d{4})\)/gi, ' ');
  s = s.replace(/\b(?:cs|clear\s*scan|ocr|okunmad[ıi])\b/gi, ' ');

  // Başlıkta yazar adı önek olarak geçiyorsa ("Yazar - Kitap", "Yazar -Seri 07- Kitap") ayır
  const yazarNorm = norm(kitap.yazar[0]);
  const tireParcalar = s.split(/\s*[-–—]\s*/).map((p) => p.trim()).filter(Boolean);
  if (tireParcalar.length >= 2) {
    const sol = norm(tireParcalar[0]);
    if (yazarNorm && (sol === yazarNorm || sol.includes(yazarNorm) || yazarNorm.includes(sol))) {
      s = tireParcalar.slice(1).join(' - ');
    }
  }
  return s.trim();
}

function temizBaslikNorm(kitap: Kitap): string {
  return norm(temizHamBaslik(kitap));
}

/**
 * Alt başlık (": ...") ve seri öneki ("Yüzüklerin Efendisi #1 ...", "Kostas Haritos 07 - ...")
 * soyulmuş çekirdek başlığı döndürür.
 */
function cekirdekBaslikNorm(kitap: Kitap): string {
  let s = temizHamBaslik(kitap);

  // "Seri Adı #1 Kitap Adı" -> "Kitap Adı"
  const diyezMatch = s.match(/^.+?#\s*\d+(?:\.\d+)?\s*[-–—:]?\s*(.+)$/);
  if (diyezMatch && diyezMatch[1].trim().length >= 3) {
    s = diyezMatch[1].trim();
  }

  // "Seri Adı 07 - Kitap Adı" -> "Kitap Adı"
  const seriNoMatch = s.match(/^.+?\b\d{1,2}(?:\.\d+)?\s*[-–—]\s*(.+)$/);
  if (seriNoMatch && seriNoMatch[1].trim().length >= 3) {
    s = seriNoMatch[1].trim();
  }

  // "Ana Başlık: Alt Başlık" -> "Ana Başlık"
  const ikiNokta = s.indexOf(':');
  if (ikiNokta >= 4) {
    s = s.slice(0, ikiNokta).trim();
  }

  // "Başlangıca Dönüş - Sondeyiş" ile "Başlangıca Dönüş: Sondeyiş" eşleşmesi için
  // tek tireyle ayrılmış kısa ek alt başlıkları koruyup karşılaştırmada ikisini de deneriz
  return norm(s);
}

function sayiImleriCikar(s: string): string[] {
  return (s.match(/\b\d+\b/g) ?? []).map((n) => String(parseInt(n, 10)));
}

function sayilarCakisiyorMu(a: string, b: string): boolean {
  const sa = sayiImleriCikar(a);
  const sb = sayiImleriCikar(b);
  if (sa.length === 0 || sb.length === 0) return false;
  return sa.join(',') !== sb.join(',');
}

function ayniKitapMi(a: Kitap, b: Kitap): boolean {
  const ya = norm(a.yazar[0]);
  const yb = norm(b.yazar[0]);
  if (!ya || ya !== yb) return false;

  const yaya = normYayinevi(a.yayinevi);
  const yayb = normYayinevi(b.yayinevi);
  // Farklı yayınevleri kesinlikle ayrı kitap kalır; yayınevi birinde eksikse otomatik birleştirme yapma (öneriye bırak)
  if (!yaya || !yayb || yaya !== yayb) return false;

  const ba = temizBaslikNorm(a);
  const bb = temizBaslikNorm(b);
  if (!ba || !bb) return false;

  // 1. Temiz başlık birebir tutuyorsa ("Tom Bombadilin" == "Tom Bombadil’in", "Tengri Bir..." == "Tengri-Bir...")
  if (ba === bb) return true;

  // 2. Seri öneki (#1, 07-) veya alt başlık (:) soyulmuş çekirdek başlık birebir tutuyorsa
  const ca = cekirdekBaslikNorm(a);
  const cb = cekirdekBaslikNorm(b);
  if (ca && cb && ca.length >= 4 && ca === cb && !sayilarCakisiyorMu(ca, cb)) {
    return true;
  }

  // 3. Aynı ISBN + başlık kapsama kontrolü ("'li Çiftçi Giles" vs "Ham'li Çiftçi Giles",
  // "Başlangıca Dönüş Sondeyiş" vs "Başlangıca Dönüş: Sondeyiş").
  // Yanlış ISBN atanmış alakasız kitaplar (Hobbit vs Kayıp Öyküler) başlık kapsamadığı için ASLA birleşmez.
  const isbna = normIsbn(a.isbn);
  const isbnb = normIsbn(b.isbn);
  if (isbna && isbna === isbnb) {
    const kisa = ca.length <= cb.length ? ca : cb;
    const uzun = ca.length <= cb.length ? cb : ca;
    if (kisa.length >= 6 && (uzun.includes(kisa) || ba.includes(bb) || bb.includes(ba))) {
      if (!sayilarCakisiyorMu(ca, cb)) return true;
    }
  }

  return false;
}

export function dosyaAdiCikar(yol: string | null | undefined): string | null {
  if (!yol) return null;
  const parcalar = yol.split(/[\\/]/);
  return parcalar[parcalar.length - 1] || yol;
}

function baslikTemizlikSkoru(k: Kitap): number {
  let skor = 0;
  if (k.baslik.includes(' - ') || k.baslik.includes('#') || /^['’]/.test(k.baslik)) skor += 2;
  if (/\[CS\]|\(CS\)/i.test(k.baslik)) skor += 2;
  return skor;
}

function anaKitapSec(liste: Kitap[]): Kitap {
  const oncelik = (t: Kitap['dosyaTuru']) => (t === 'epub' ? 0 : t === 'pdf' ? 1 : 2);
  return [...liste].sort((a, b) => {
    const f = oncelik(a.dosyaTuru) - oncelik(b.dosyaTuru);
    if (f !== 0) return f;
    const temiz = baslikTemizlikSkoru(a) - baslikTemizlikSkoru(b);
    if (temiz !== 0) return temiz;
    const ka = a.kapakDosya ? 0 : 1;
    const kb = b.kapakDosya ? 0 : 1;
    return ka - kb;
  })[0];
}

function ciftReddedildiMi(a: number, b: number, redSet: Set<string>): boolean {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return redSet.has(`${lo}:${hi}`);
}

/**
 * Aynı kitap, aynı yazar ve aynı yayınevine sahip EPUB/PDF/Matbu kayıtlarını
 * veya kullanıcının elle eşlediği kayıtları tek kitap altında birleştirir.
 * Farklı yayınevleri ayrı kitap kalır; yayınevi birinde eksikse öneri üretir.
 */
export function kitaplariGrupla(
  kitaplar: Kitap[],
  redler: [number, number][] = [],
): {
  gruplar: KitapGrubu[];
  oneriler: EslemeOnerisi[];
  idToGrup: Map<number, KitapGrubu>;
} {
  const redSet = new Set(redler.map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`));
  const n = kitaplar.length;
  const parent = Array.from({ length: n }, (_, i) => i);

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) parent[rb] = ra;
      else parent[ra] = rb;
    }
  };

  // 1. Elle eşlenmiş gruplar
  const manualMap = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const g = kitaplar[i].eslemeGrubu;
    if (!g) continue;
    const prev = manualMap.get(g);
    if (prev !== undefined) union(prev, i);
    else manualMap.set(g, i);
  }

  // 2. Aynı yazar + aynı yayınevi kovaları içinde akıllı eşleştirme
  const kovaIndeks = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = kitaplar[i];
    if (k.eslemeGrubu) continue;
    const y = norm(k.yazar[0]);
    const yay = normYayinevi(k.yayinevi);
    if (!y || !yay) continue;
    const anahtar = `${y}|${yay}`;
    let liste = kovaIndeks.get(anahtar);
    if (!liste) {
      liste = [];
      kovaIndeks.set(anahtar, liste);
    }
    liste.push(i);
  }

  for (const indeksler of kovaIndeks.values()) {
    if (indeksler.length < 2) continue;
    for (let a = 0; a < indeksler.length; a++) {
      for (let b = a + 1; b < indeksler.length; b++) {
        const ia = indeksler[a];
        const ib = indeksler[b];
        if (find(ia) === find(ib)) continue;
        if (ciftReddedildiMi(kitaplar[ia].id, kitaplar[ib].id, redSet)) continue;
        if (ayniKitapMi(kitaplar[ia], kitaplar[ib])) {
          union(ia, ib);
        }
      }
    }
  }

  const grupMap = new Map<number, Kitap[]>();
  const sira: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!grupMap.has(r)) {
      grupMap.set(r, []);
      sira.push(r);
    }
    grupMap.get(r)!.push(kitaplar[i]);
  }

  const gruplar: KitapGrubu[] = [];
  const idToGrup = new Map<number, KitapGrubu>();

  for (const kok of sira) {
    const surumler = grupMap.get(kok)!;
    const ana = anaKitapSec(surumler);
    const bicimSet = new Set<'epub' | 'pdf' | 'basili'>();
    for (const s of surumler) bicimSet.add(s.dosyaTuru);
    const bicimler = Array.from(bicimSet).sort((a, b) => {
      const o = { epub: 0, pdf: 1, basili: 2 };
      return o[a] - o[b];
    });
    // Birleşen sürümlerdeki tüm eksik meta alanlarını birleştir (EPUB+PDF arasında veri kaybı olmaz)
    const birlesikTur = Array.from(new Set(surumler.flatMap((s) => s.tur)));
    const zenginAna: Kitap = {
      ...ana,
      kapakDosya: ana.kapakDosya ?? surumler.find((s) => s.kapakDosya)?.kapakDosya ?? null,
      sirtRengi: ana.sirtRengi ?? surumler.find((s) => s.sirtRengi)?.sirtRengi ?? null,
      sayfa_sayisi: ana.sayfa_sayisi ?? surumler.find((s) => s.sayfa_sayisi)?.sayfa_sayisi ?? null,
      puan: ana.puan ?? surumler.find((s) => s.puan != null)?.puan ?? null,
      yayinevi: ana.yayinevi ?? surumler.find((s) => s.yayinevi)?.yayinevi ?? null,
      yayin_tarihi: ana.yayin_tarihi ?? surumler.find((s) => s.yayin_tarihi)?.yayin_tarihi ?? null,
      dil: ana.dil ?? surumler.find((s) => s.dil)?.dil ?? null,
      isbn: ana.isbn ?? surumler.find((s) => s.isbn)?.isbn ?? null,
      kaynak: ana.kaynak ?? surumler.find((s) => s.kaynak)?.kaynak ?? null,
      tur: birlesikTur.length > 0 ? birlesikTur : ana.tur,
      okundu: surumler.some((s) => s.okundu),
      favori: surumler.some((s) => s.favori),
    };
    const grup: KitapGrubu = { ana: zenginAna, surumler, bicimler };
    gruplar.push(grup);
    for (const s of surumler) {
      idToGrup.set(s.id, grup);
    }
  }

  // Olası aynı kitap önerileri: çekirdek başlık ve yazar tutuyor ama en az birinde yayınevi eksik
  const adayMap = new Map<string, Kitap[]>();
  for (const k of kitaplar) {
    const b = cekirdekBaslikNorm(k);
    const y = norm(k.yazar[0]);
    if (!b || !y) continue;
    const key = `${b}|${y}`;
    if (!adayMap.has(key)) adayMap.set(key, []);
    adayMap.get(key)!.push(k);
  }

  const oneriler: EslemeOnerisi[] = [];
  for (const [key, liste] of adayMap) {
    if (liste.length < 2) continue;
    const benzersizGruplar = new Set(liste.map((k) => idToGrup.get(k.id)));
    if (benzersizGruplar.size < 2) continue;

    const bilinenYayinevleri = new Set(liste.map((k) => normYayinevi(k.yayinevi)).filter(Boolean));
    if (bilinenYayinevleri.size > 1) continue;

    const yayineviEksikVar = liste.some((k) => !normYayinevi(k.yayinevi));
    if (!yayineviEksikVar) continue;

    let aktifCiftVar = false;
    for (let i = 0; i < liste.length; i++) {
      for (let j = i + 1; j < liste.length; j++) {
        if (!ciftReddedildiMi(liste[i].id, liste[j].id, redSet)) {
          aktifCiftVar = true;
          break;
        }
      }
      if (aktifCiftVar) break;
    }
    if (!aktifCiftVar) continue;

    oneriler.push({
      anahtar: key,
      baslik: liste[0].baslik,
      yazar: liste[0].yazar[0] ?? '',
      kitaplar: liste,
    });
  }

  return { gruplar, oneriler, idToGrup };
}
