use std::collections::HashMap;
use std::sync::OnceLock;
use regex::Regex;

use crate::db;

/// Yerleşik yasaklı türler (scraper sonuçlarından dışlanır).
pub const YASAKLI_TURLER: &[&str] = &[
    "audiobook", "audible", "sesli kitap", "audio", "cd", "kaset",
    "ebooks", "bookclub", "book club",
];

/// 18 karakterden uzun olsa bile filtrelenmeyen tür istisnaları.
const UZUN_TUR_ISTISNALARI: &[&str] = &[
    "historical fiction", "science fiction", "artificial intelligence",
    "tarihsel kurgu", "bilim kurgu", "yapay zeka", "büyülü gerçeklik",
    "merak uyandırıcı", "kişisel gelişim", "nobel ödüllü", "genç yetişkin",
    "hayatta kalma", "medya uyarlaması", "şehir kültürü",
    "kendine yeterlilik", "bilim teknoloji", "zamanda yolculuk",
    "yeniden yorumlama", "amatör dedektif",
];

/// Güncel bottan taşınan 150+ girişli tür çeviri sözlüğü (düz Türkçe metin).
pub const TUR_CEVIRI: &[(&str, &str)] = &[
    ("MagicalRealism", "Büyülü Gerçeklik"),
    ("Magical Realism", "Büyülü Gerçeklik"),
    ("Magic", "Büyü"),
    ("ShortStories", "Kısa Öyküler"),
    ("Short Stories", "Kısa Öyküler"),
    ("Historical Fiction", "Tarihsel Kurgu"),
    ("HistoricalFiction", "Tarihsel Kurgu"),
    ("Science Fiction", "Bilim Kurgu"),
    ("ScienceFiction", "Bilim Kurgu"),
    ("Sci-Fi", "Bilim Kurgu"),
    ("Graphic Novels", "Grafik Roman"),
    ("GraphicNovels", "Grafik Roman"),
    ("Graphic Novel", "Grafik Roman"),
    ("Young Adult", "Genç Yetişkin"),
    ("YoungAdult", "Genç Yetişkin"),
    ("YA", "Genç Yetişkin"),
    ("Self Help", "Kişisel Gelişim"),
    ("SelfHelp", "Kişisel Gelişim"),
    ("Self-Help", "Kişisel Gelişim"),
    ("Nonfiction", "Kurgu Dışı"),
    ("Non-Fiction", "Kurgu Dışı"),
    ("Fiction", "Kurmaca"),
    ("Novels", "Roman"),
    ("Novel", "Roman"),
    ("Economics", "Ekonomi"),
    ("Politics", "Politika"),
    ("History", "Tarih"),
    ("Business", "İş Dünyası"),
    ("Literature", "Edebi Roman"),
    ("Art", "Sanat"),
    ("Mystery", "Gizem"),
    ("Thriller", "Gerilim"),
    ("Crime", "Polisiye"),
    ("Suspense", "Merak Uyandırıcı"),
    ("Fantasy", "Fantastik"),
    ("SpaceOpera", "Uzay Operası"),
    ("Space Opera", "Uzay Operası"),
    ("Romance", "Aşk"),
    ("Love", "Aşk"),
    ("Psychology", "Psikoloji"),
    ("Addiction", "Bağımlılık"),
    ("Health", "Sağlık"),
    ("Horror", "Korku"),
    ("Technology", "Teknoloji"),
    ("Asia", "Uzak Doğu"),
    ("Classics", "Klasikler"),
    ("Classic", "Klasikler"),
    ("Adventure", "Macera"),
    ("Race", "Irksal"),
    ("Adult", "Yetişkin"),
    ("Survival", "Hayatta Kalma"),
    ("NobelPrize", "Nobel Ödüllü"),
    ("Nobel Prize", "Nobel Ödüllü"),
    ("TrueCrime", "Gerçek Suç"),
    ("True Crime", "Gerçek Suç"),
    ("Feminism", "Feminizm"),
    ("MiddleEast", "Orta Doğu"),
    ("Middle East", "Orta Doğu"),
    ("Poetry", "Şiir"),
    ("Philosophy", "Felsefe"),
    ("Parenting", "Ebeveynlik"),
    ("Education", "Eğitim"),
    ("Detective", "Dedektiflik"),
    ("Mythology", "Mitoloji"),
    ("Autobiography", "Otobiyografi"),
    ("Biography", "Biyografi"),
    ("Music", "Müzik"),
    ("Criticism", "Eleştiri"),
    ("MediaTieIn", "Medya Uyarlaması"),
    ("Espionage", "Casusluk"),
    ("War", "Savaş"),
    ("Erotica", "Erotik"),
    ("Smut", "Müstehcen"),
    ("Dark", "Karanlık"),
    ("Essays", "Deneme"),
    ("Historical", "Tarihsel"),
    ("Contemporary", "Çağdaş"),
    ("Friendship", "Dostluk"),
    ("Memoir", "Anı"),
    ("HugoAwards", "Hugo Ödüllü"),
    ("Aliens", "Uzaylılar"),
    ("Science", "Bilim"),
    ("Sociology", "Sosyoloji"),
    ("Religion", "Din"),
    ("Academic", "Akademik"),
    ("Family", "Aile"),
    ("Theory", "Kuram"),
    ("Finance", "Finans"),
    ("Cities", "Şehir Kültürü"),
    ("Prehistory", "Tarih Öncesi"),
    ("ChickLit", "Pembe Roman"),
    ("Childrens", "Çocuk"),
    ("Children", "Çocuk"),
    ("Comics", "Çizgi Roman"),
    ("Comic", "Çizgi Roman"),
    ("Manga", "Manga"),
    ("Spirituality", "Spiritüel"),
    ("Spirutuality", "Spiritüel"),
    ("Sports", "Spor"),
    ("Sport", "Spor"),
    ("Travel", "Gezi"),
    ("Anthologies", "Antoloji"),
    ("Diary", "Günlük"),
    ("Animals", "Hayvanlar"),
    ("Aviation", "Havacılık"),
    ("ArtificialIntelligence", "Yapay Zeka"),
    ("Artificial Intelligence", "Yapay Zeka"),
    ("Equality", "Eşitlik"),
    ("Drugs", "Uyuşturucu"),
    ("FamilyDrama", "Aile Draması"),
    ("FamilyLife", "Aile Hayatı"),
    ("Football", "Futbol"),
    ("Soccer", "Futbol"),
    ("Justice", "Adalet"),
    ("Legal", "Hukuk"),
    ("Law", "Hukuk"),
    ("Medical", "Medikal"),
    ("Meditation", "Meditasyon"),
    ("Pornography", "Pornografi"),
    ("Relationships", "İlişkiler"),
    ("Renaissance", "Rönesans"),
    ("Sexuality", "Cinsellik"),
    ("SerialKiller", "Seri Katil"),
    ("SelfEsteem", "Özgüven"),
    ("SelfReliance", "Kendine Yeterlilik"),
    ("Singularity", "Tekillik"),
    ("Sleuth", "Amatör Dedektif"),
    ("Social", "Sosyal"),
    ("Space", "Uzay"),
    ("Stem", "Bilim Teknoloji"),
    ("Surreal", "Sürreal"),
    ("Teaching", "Öğretim"),
    ("Womens", "Kadın"),
    ("Vampire", "Vampir"),
    ("Zombie", "Zombi"),
    ("Wildlife", "Vahşi Yaşam"),
    ("Testbooks", "Soru Bankası"),
    ("Transport", "Ulaşım"),
    ("Tsars", "Çarlık"),
    ("Urban", "Şehir Yaşamı"),
    ("Wholesome", "İyi Hissettiren"),
    ("Cozy", "İyi Hissettiren"),
    ("Witchcraft", "Büyücülük"),
    ("TimeTravel", "Zamanda Yolculuk"),
    ("Time Travel", "Zamanda Yolculuk"),
    ("Retellings", "Yeniden Yorumlama"),
    ("Gothic", "Gotik"),
    ("Dystopia", "Distopya"),
    ("Dystopian", "Distopya"),
    ("Utopia", "Ütopya"),
    ("Occult", "Ezoterik"),
    ("Turkish", "Yerli Edebiyat"),
    ("Comedy", "Komedi"),
    ("Satire", "Hiciv"),
    ("Humor", "Mizah"),
    ("Drama", "Drama"),
    ("Cooking", "Yemek"),
    ("School", "Okul"),
    ("Westerns", "Vahşi Batı"),
    ("ArtHistory", "Sanat Tarihi"),
    ("Art History", "Sanat Tarihi"),
    ("Reference", "Referans"),
    ("Biology", "Biyoloji"),
    ("Chemistry", "Kimya"),
    ("Geology", "Jeoloji"),
    ("Meteorology", "Meteoroloji"),
    ("Astronomy", "Astronomi"),
    ("Astrophysics", "Astrofizik"),
    ("Oceanography", "Oşinografi"),
    ("Mathematics", "Matematik"),
    ("Maths", "Matematik"),
    ("Statistics", "İstatistik"),
    ("Engineering", "Mühendislik"),
    ("Robotics", "Robotik"),
    ("Aerospace", "Havacılık"),
    ("Medicine", "Tıp"),
    ("Anatomy", "Anatomi"),
    ("Genetics", "Genetik"),
    ("Neuroscience", "Nörobilim"),
    ("Microbiology", "Mikrobiyoloji"),
    ("Ecology", "Ekoloji"),
    ("Logic", "Mantık"),
    ("Archaeology", "Arkeoloji"),
    ("Genomics", "Genomik"),
];

fn normalize_anahtar(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .collect::<String>()
        .to_lowercase()
}

fn db_ozel_turler() -> HashMap<String, String> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT ingilizce, turkce FROM tur_cevirisi")?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .map(|(ing, tr)| (normalize_anahtar(&ing), tr))
            .collect();
        Ok(rows)
    })
    .unwrap_or_default()
}

fn db_yasakli_turler() -> Vec<String> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT tur FROM yasakli_turler")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .map(|t| t.to_lowercase())
            .collect();
        Ok(rows)
    })
    .unwrap_or_default()
}

fn yerlesik_sozluk() -> &'static HashMap<String, &'static str> {
    static MAP: OnceLock<HashMap<String, &'static str>> = OnceLock::new();
    MAP.get_or_init(|| {
        let mut m = HashMap::with_capacity(TUR_CEVIRI.len());
        for &(ing, tr) in TUR_CEVIRI {
            m.insert(normalize_anahtar(ing), tr);
        }
        m
    })
}

/// Ham tür listesini çevirir, yasaklıları eler, parantez içi eş anlamlıları ayırır.
/// Düz Türkçe metin olarak maksimum 5 benzersiz tür döner.
pub fn tur_cevir_ve_filtrele(turler: Vec<String>) -> Vec<String> {
    if turler.is_empty() {
        return Vec::new();
    }

    static RE_PARANTEZ: OnceLock<Regex> = OnceLock::new();
    let re_par = RE_PARANTEZ.get_or_init(|| Regex::new(r"^(.*?)\s*\(([^)]+)\)\s*$").unwrap());

    let yerlesik = yerlesik_sozluk();
    let ozel = db_ozel_turler();
    let db_yasakli = db_yasakli_turler();

    let mut sonuc: Vec<String> = Vec::new();

    for ham in turler {
        let raw = ham.trim();
        if raw.is_empty() {
            continue;
        }
        let raw_lower = raw.to_lowercase();
        if YASAKLI_TURLER.iter().any(|b| raw_lower.contains(b))
            || db_yasakli.iter().any(|b| !b.is_empty() && raw_lower.contains(b))
        {
            continue;
        }

        // Örn. "Hikaye (Öykü)" -> ["Hikaye", "Öykü"]
        let parcalar: Vec<String> = if let Some(caps) = re_par.captures(raw) {
            vec![caps[1].trim().to_owned(), caps[2].trim().to_owned()]
        } else {
            vec![raw.to_owned()]
        };

        for parca in parcalar {
            if parca.is_empty() {
                continue;
            }
            let anahtar = normalize_anahtar(&parca);
            if anahtar.is_empty() {
                continue;
            }

            // Kullanıcı sözlüğü yerleşiği ezer
            let cevrilmis = ozel
                .get(&anahtar)
                .cloned()
                .or_else(|| yerlesik.get(&anahtar).map(|s| (*s).to_owned()))
                .unwrap_or_else(|| parca.clone());

            let temiz = cevrilmis.trim().to_owned();
            if temiz.chars().count() < 2 {
                continue;
            }

            let temiz_lower = temiz.to_lowercase();
            let istisna = UZUN_TUR_ISTISNALARI
                .iter()
                .any(|e| temiz_lower.contains(e) || raw_lower.contains(e));
            if temiz.chars().count() > 20 && !istisna {
                continue;
            }

            if !sonuc.iter().any(|s| s.eq_ignore_ascii_case(&temiz)) {
                sonuc.push(temiz);
            }
            if sonuc.len() >= 5 {
                return sonuc;
            }
        }
    }

    sonuc
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn temel_ve_bilesik_tur_cevirisi() {
        let turler = tur_cevir_ve_filtrele(vec![
            "Science Fiction".into(),
            "Nonfiction".into(),
            "Historical Fiction".into(),
            "Audiobook".into(),
            "Hikaye (Öykü)".into(),
        ]);
        assert_eq!(
            turler,
            vec!["Bilim Kurgu", "Kurgu Dışı", "Tarihsel Kurgu", "Hikaye", "Öykü"]
        );
    }
}
