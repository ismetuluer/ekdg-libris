use std::sync::OnceLock;
use regex::Regex;
use scraper::Html;

use crate::metin::turkce::turkce_kucult;

const GURULTU_KELIMELERI: &[&str] = &[
    "yayınları", "yayınevi", "yayıncılık", "yayın", "kitabevi", "kitaplığı",
    "can yayınları", "can yayın", "remzi kitabevi", "remzi yayınları",
    "bilgi yayınevi", "bilgi yayınları", "dost kitabevi", "dost yayınları",
    "nesin yayınevi", "nesin vakfı", "nesin yayınları", "say yayınları",
    "oda yayınları", "cem yayınevi", "cem yayınları", "imge kitabevi",
    "sel yayıncılık", "sel yayınları", "iletişim yayınları", "metis yayınları",
    "ayrıntı yayınları", "kırmızı kedi", "doğan kitap", "iş bankası",
    "türkiye iş bankası", "yapı kredi", "kültür yayınları", "kredi yayınları",
    "yky yayınları", "martı yayınları", "pegasus yayınları", "ithaki yayınları",
    "altın kitaplar", "ötüken neşriyat", "yky", "timaş", "goa", "aprıl",
    "bütün eserleri", "toplu eserler", "seçme eserler", "tüm eserleri",
    "bütün öyküleri", "toplu öyküler", "tüm öyküleri", "bütün öyküler",
    "toplu şiirler", "bütün şiirleri", "tüm şiirleri", "bütün şiirler",
    "toplu masallar", "bütün masallar", "tüm masallar",
    "toplu oyunlar", "bütün oyunları",
    "modern klasikler", "hasan ali yücel", "dünya klasikleri",
    "türk klasikleri", "klasikler", "serisi", "dizisi",
    "cilt", "baskı", "türkçesi", "çeviri",
    "bls", "pdf", "epub", "okunmadı", "tam metin",
];

fn html_varlik_coz(metin: &str) -> String {
    metin
        .replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("\u{00A0}", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&rsquo;", "’")
        .replace("&lsquo;", "‘")
        .replace("&rdquo;", "”")
        .replace("&ldquo;", "“")
        .replace("&ndash;", "–")
        .replace("&mdash;", "—")
        .replace("&hellip;", "...")
}

/// HTML etiketlerini soyar, varlıkları çözer ve tek satıra sıkıştırır.
pub fn metin_duzelt(metin: &str) -> String {
    if metin.is_empty() {
        return String::new();
    }
    let temiz = if metin.contains('<') && metin.contains('>') {
        let frag = Html::parse_fragment(metin);
        frag.root_element()
            .text()
            .collect::<Vec<_>>()
            .join(" ")
    } else {
        metin.to_owned()
    };
    let cozulu = html_varlik_coz(&temiz);
    cozulu.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// HTML etiketlerini soyar ama satır sonlarını korur.
pub fn aciklama_duzelt(metin: &str) -> Option<String> {
    if metin.trim().is_empty() {
        return None;
    }
    let temiz = if metin.contains('<') && metin.contains('>') {
        // Blok etiketlerden sonra satır sonu bırak
        let bloklu = metin
            .replace("<br>", "\n")
            .replace("<br/>", "\n")
            .replace("<br />", "\n")
            .replace("</p>", "\n")
            .replace("</div>", "\n")
            .replace("</li>", "\n");
        let frag = Html::parse_fragment(&bloklu);
        frag.root_element().text().collect::<String>()
    } else {
        metin.to_owned()
    };
    let cozulu = html_varlik_coz(&temiz);
    let satirlar: Vec<String> = cozulu
        .lines()
        .map(|ln| ln.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|ln| !ln.is_empty())
        .collect();
    if satirlar.is_empty() {
        None
    } else {
        Some(satirlar.join("\n"))
    }
}

/// Ham metinden ilk ISBN-13 (978/979...) örüntüsünü çeker.
pub fn isbn_bul(text: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"97[89][\d-]{10,14}").unwrap());
    re.find(text).map(|m| {
        m.as_str()
            .chars()
            .filter(|c| c.is_ascii_digit())
            .collect::<String>()
    }).filter(|s| s.len() == 13)
}

/// Dosya adını veya kullanıcı metnini temiz arama terimine dönüştürür.
pub fn metni_temizle(metin: &str, manuel_mod: bool) -> String {
    static RE_ISBN_STR: OnceLock<Regex> = OnceLock::new();
    static RE_YIL: OnceLock<Regex> = OnceLock::new();
    static RE_KM: OnceLock<Regex> = OnceLock::new();
    static RE_TEKNIK: OnceLock<Regex> = OnceLock::new();
    static RE_PAR: OnceLock<Regex> = OnceLock::new();
    static RE_KOSELI: OnceLock<Regex> = OnceLock::new();
    static RE_SUSLU: OnceLock<Regex> = OnceLock::new();
    static RE_GENEL_EKLER: OnceLock<Regex> = OnceLock::new();
    static RE_SON_SAYI: OnceLock<Regex> = OnceLock::new();
    static RE_BOSLUK_TIRE: OnceLock<Regex> = OnceLock::new();
    static RE_GURULTU: OnceLock<Vec<Regex>> = OnceLock::new();

    let saf: String = metin.chars().filter(|c| c.is_ascii_digit()).collect();
    let re_isbn = RE_ISBN_STR.get_or_init(|| Regex::new(r"(?i)^[\d\-\sX]+$").unwrap());
    if (saf.len() == 10 || saf.len() == 13) && re_isbn.is_match(metin.trim()) {
        return saf;
    }

    let mut temiz = turkce_kucult(metin);

    if !manuel_mod {
        temiz = temiz.replace(".pdf", "").replace(".epub", "");
    }

    let re_km = RE_KM.get_or_init(|| Regex::new(r"-km$").unwrap());
    temiz = re_km.replace_all(&temiz, "").into_owned();

    temiz = temiz.replace("_okunmadı", "").replace("_okunmadi", "");

    let re_par = RE_PAR.get_or_init(|| Regex::new(r"\(.*?\)").unwrap());
    let re_koseli = RE_KOSELI.get_or_init(|| Regex::new(r"\[.*?\]").unwrap());
    let re_suslu = RE_SUSLU.get_or_init(|| Regex::new(r"\{.*?\}").unwrap());
    temiz = re_par.replace_all(&temiz, "").into_owned();
    temiz = re_koseli.replace_all(&temiz, "").into_owned();
    temiz = re_suslu.replace_all(&temiz, "").into_owned();
    temiz = temiz.replace('_', " ");

    if !manuel_mod {
        let re_yil = RE_YIL.get_or_init(|| Regex::new(r"\b(19|20)\d{2}\b").unwrap());
        temiz = re_yil.replace_all(&temiz, "").into_owned();
    }

    let re_teknik = RE_TEKNIK
        .get_or_init(|| Regex::new(r"(?:^|[\s\-])(?:cs|ham|bls)(?:$|[\s\-])").unwrap());
    temiz = re_teknik.replace_all(&temiz, " ").into_owned();

    let gurultuler = RE_GURULTU.get_or_init(|| {
        GURULTU_KELIMELERI
            .iter()
            .map(|k| Regex::new(&format!(r"\b{}(\s+\d+)?\b", regex::escape(k))).unwrap())
            .collect()
    });
    for re in gurultuler {
        temiz = re.replace_all(&temiz, "").into_owned();
    }

    let re_genel = RE_GENEL_EKLER.get_or_init(|| {
        Regex::new(r"\b\w+\s+(yayınları|yayınevi|yayıncılık|yayın|kitabevi|edebiyat)\b").unwrap()
    });
    temiz = re_genel.replace_all(&temiz, "").into_owned();

    if !manuel_mod {
        let parcalar: Vec<&str> = temiz.split('-').collect();
        if parcalar.len() >= 3 {
            let birlesik = format!("{} {}", parcalar[0], parcalar[parcalar.len() - 1]);
            temiz = birlesik.split_whitespace().collect::<Vec<_>>().join(" ");
        } else {
            temiz = temiz.replace('-', " ");
        }
        let re_son = RE_SON_SAYI.get_or_init(|| Regex::new(r"\s+\d+$").unwrap());
        temiz = re_son.replace_all(&temiz, "").into_owned();
    } else {
        let re_bt = RE_BOSLUK_TIRE.get_or_init(|| Regex::new(r"\s+-\s+").unwrap());
        temiz = re_bt.replace_all(&temiz, " ").into_owned();
    }

    temiz.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dosya_adi_temizleme() {
        assert_eq!(
            metni_temizle("Fyodor Dostoyevski - Suç ve Ceza [Storytel] (Can Yayınları) 2021_cs_.epub", false),
            "fyodor dostoyevski suç ve ceza"
        );
        assert_eq!(metni_temizle("978-975-458-902-3", false), "9789754589023");
    }

    #[test]
    fn html_temizleme() {
        assert_eq!(metin_duzelt("<b>Merhaba &amp; Dünya</b>"), "Merhaba & Dünya");
        assert_eq!(
            aciklama_duzelt("<p>Birinci satır</p><p>İkinci satır</p>").as_deref(),
            Some("Birinci satır\nİkinci satır")
        );
    }

    #[test]
    fn isbn_yakalama() {
        assert_eq!(isbn_bul("Barkod: 978-975-07-1938-7"), Some("9789750719387".to_owned()));
    }
}
