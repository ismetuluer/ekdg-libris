use std::sync::OnceLock;
use regex::Regex;

/// I/İ ve ı/i sorununu çözerek Türkçe kurallarla küçük harfe çevirir.
pub fn turkce_kucult(metin: &str) -> String {
    if metin.is_empty() {
        return String::new();
    }
    metin.replace('I', "ı").replace('İ', "i").to_lowercase()
}

/// Her kelimenin ilk harfini Türkçe kurallarla büyütür.
pub fn turkce_baslik_yap(metin: &str) -> Option<String> {
    if metin.trim().is_empty() {
        return None;
    }
    let kucuk = turkce_kucult(metin);
    let kelimeler: Vec<String> = kucuk
        .split_whitespace()
        .map(|kelime| {
            let mut chars = kelime.chars();
            match chars.next() {
                None => String::new(),
                Some('i') => format!("İ{}", chars.as_str()),
                Some('ı') => format!("I{}", chars.as_str()),
                Some(c) => format!("{}{}", c.to_uppercase(), chars.as_str()),
            }
        })
        .collect();
    if kelimeler.is_empty() {
        None
    } else {
        Some(kelimeler.join(" "))
    }
}

fn re_parantez() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)\s*\((?:Karton Kapak|Ciltli|İnce Kapak|Cep Boy|Büyük Boy|Ciltli Kapak|Bez Ciltli|Bez Cilt|Sert Kapak|Özel Baskı|Tam Metin|Kutulu|Tek Baskı|Baskı Yok)\)",
        )
        .unwrap()
    })
}

fn re_tire() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)\s*[-–—]\s*(?:Karton Kapak|Ciltli|İnce Kapak|Cep Boy|Büyük Boy|Ciltli Kapak|Bez Ciltli|Bez Cilt|Sert Kapak|Özel Baskı|Tam Metin|Kutulu|Tek Baskı|Baskı Yok)\b",
        )
        .unwrap()
    })
}

/// Başlıktan baskı/kapak teknik eklerini temizler.
pub fn baslik_teknik_temizle(baslik: &str) -> Option<String> {
    if baslik.trim().is_empty() {
        return None;
    }
    let s = re_parantez().replace_all(baslik, "");
    let s = re_tire().replace_all(&s, "");
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_owned())
    }
}

/// Teknik detayları temizler ve Türkçe başlık yazımı uygular.
pub fn turkce_baslik(metin: &str) -> Option<String> {
    let temiz = baslik_teknik_temizle(metin)?;
    turkce_baslik_yap(&temiz)
}

/// "A.r. Torre" -> "A. R. Torre"
pub fn yazar_adi_formatla(isim: &str) -> Option<String> {
    if isim.trim().is_empty() {
        return None;
    }
    static RE_LOWER: OnceLock<Regex> = OnceLock::new();
    static RE_UPPER: OnceLock<Regex> = OnceLock::new();
    let re_l = RE_LOWER.get_or_init(|| Regex::new(r"\.([a-z])\b").unwrap());
    let re_u = RE_UPPER.get_or_init(|| Regex::new(r"\.([A-Z])").unwrap());

    let s = re_l.replace_all(isim, |caps: &regex::Captures| {
        format!(". {}", caps[1].to_uppercase())
    });
    let s = re_u.replace_all(&s, ". $1");
    let sonuc = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if sonuc.is_empty() {
        None
    } else {
        Some(sonuc)
    }
}

/// Farklı kaynak ve EPUB etiketlerinden gelen dil kodlarını tek standart Türkçe ada dönüştürür.
/// Örn: "TÜRKÇE", "tr-TR", "tr", "tur", "Turkish" -> "Türkçe"
pub fn dil_normallestir(raw: &str) -> Option<String> {
    let temiz = turkce_kucult(raw.trim()).replace('_', "-");
    let temel = temiz.split('-').next().unwrap_or("").trim();
    if temel.is_empty() || temel == "und" || temel == "unknown" || temel == "bilinmiyor" {
        return None;
    }
    let standart = match temel {
        "tr" | "tur" | "turkish" | "türkçe" | "turkce" => "Türkçe",
        "en" | "eng" | "english" | "ingilizce" => "İngilizce",
        "de" | "deu" | "ger" | "german" | "deutsch" | "almanca" => "Almanca",
        "fr" | "fra" | "fre" | "french" | "français" | "francais" | "fransızca" | "fransizca" => "Fransızca",
        "es" | "spa" | "spanish" | "español" | "espanol" | "ispanyolca" => "İspanyolca",
        "it" | "ita" | "italian" | "italiano" | "italyanca" => "İtalyanca",
        "ru" | "rus" | "russian" | "rusça" | "rusca" => "Rusça",
        "ar" | "ara" | "arabic" | "arapça" | "arapca" => "Arapça",
        "fa" | "fas" | "per" | "persian" | "farsça" | "farsca" => "Farsça",
        "ja" | "jpn" | "japanese" | "japonca" => "Japonca",
        "zh" | "zho" | "chi" | "chinese" | "çince" | "cince" => "Çince",
        "pt" | "por" | "portuguese" | "portekizce" => "Portekizce",
        "el" | "ell" | "gre" | "greek" | "yunanca" => "Yunanca",
        "nl" | "nld" | "dut" | "dutch" | "felemenkçe" => "Felemenkçe",
        "pl" | "pol" | "polish" | "lehçe" => "Lehçe",
        "sv" | "swe" | "swedish" | "isveççe" => "İsveççe",
        "ko" | "kor" | "korean" | "korece" => "Korece",
        "la" | "lat" | "latin" | "latince" => "Latince",
        _ => return turkce_baslik_yap(raw.trim()),
    };
    Some(standart.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turkce_kucult_ve_baslik() {
        assert_eq!(turkce_kucult("İSTANBUL IŞIK"), "istanbul ışık");
        assert_eq!(
            turkce_baslik_yap("İSTANBUL IŞIK").as_deref(),
            Some("İstanbul Işık")
        );
    }

    #[test]
    fn teknik_temizleme() {
        assert_eq!(
            baslik_teknik_temizle("Suç ve Ceza (Ciltli)").as_deref(),
            Some("Suç ve Ceza")
        );
        assert_eq!(
            baslik_teknik_temizle("Dune - Karton Kapak").as_deref(),
            Some("Dune")
        );
    }

    #[test]
    fn dil_normallestirme() {
        assert_eq!(dil_normallestir("TÜRKÇE").as_deref(), Some("Türkçe"));
        assert_eq!(dil_normallestir("tr-TR").as_deref(), Some("Türkçe"));
        assert_eq!(dil_normallestir("tr").as_deref(), Some("Türkçe"));
        assert_eq!(dil_normallestir("Turkish").as_deref(), Some("Türkçe"));
        assert_eq!(dil_normallestir("en-US").as_deref(), Some("İngilizce"));
    }

    #[test]
    fn yazar_formatlama() {
        assert_eq!(yazar_adi_formatla("A.r. Torre").as_deref(), Some("A. R. Torre"));
        assert_eq!(yazar_adi_formatla("J.R.R. Tolkien").as_deref(), Some("J. R. R. Tolkien"));
    }
}
