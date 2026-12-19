use std::collections::HashSet;

use crate::{
    metin::turkce::turkce_kucult,
    model::{AramaParametreleri, KitapMeta},
    settings,
};

/// Türkçe normalizasyonlu karakter benzerliği (0.0–1.0).
pub fn benzerlik_orani(a: &str, b: &str) -> f64 {
    let a = turkce_kucult(a);
    let b = turkce_kucult(b);
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    strsim::normalized_levenshtein(&a, &b)
}

/// Kesişim / aranan kelime sayısı oranı (0.0–1.0).
pub fn kelime_kumesi_orani(aranan: &str, bulunan: &str) -> f64 {
    if aranan.is_empty() || bulunan.is_empty() {
        return 0.0;
    }
    let a_set = kelimeler(aranan);
    let b_set = kelimeler(bulunan);
    if a_set.is_empty() {
        return 0.0;
    }
    let kesisim = a_set.intersection(&b_set).count() as f64;
    kesisim / a_set.len() as f64
}

/// Karakter benzerliği ve kelime kümesi oranını ağırlıklı ortalamayla birleştirir (0.0–1.0).
pub fn eslesme_skoru(aranan: &str, bulunan_tam: &str) -> f64 {
    let seq = benzerlik_orani(aranan, bulunan_tam);
    let kume = kelime_kumesi_orani(aranan, bulunan_tam);
    0.4 * seq + 0.6 * kume
}

/// Plug-in sonucunun sorguya yeterince benzeyip benzemediğini kontrol eder.
pub fn sonucu_kontrol_et(sorgu: &AramaParametreleri, sonuc: &KitapMeta) -> bool {
    // 1. ISBN eşleşmesi -> doğrudan güvenilir
    let sorgu_isbnler = [sorgu.isbn13.as_deref(), sorgu.isbn.as_deref()];
    let sonuc_isbnler = [sonuc.isbn13.as_deref(), sonuc.isbn.as_deref()];
    for s_opt in sorgu_isbnler.iter().flatten() {
        let s: String = s_opt.chars().filter(|c| c.is_ascii_digit()).collect();
        if s.len() < 10 {
            continue;
        }
        for r_opt in sonuc_isbnler.iter().flatten() {
            let r: String = r_opt.chars().filter(|c| c.is_ascii_digit()).collect();
            if s == r {
                return true;
            }
        }
    }

    let aranan_baslik = turkce_kucult(&sorgu.baslik);
    let bulunan_baslik = turkce_kucult(&sonuc.baslik);
    if aranan_baslik.is_empty() || bulunan_baslik.is_empty() {
        return false;
    }

    // 2. Doğrudan içerme kısa yolu (en az 4 karakterli başlıklarda)
    if aranan_baslik.chars().count() >= 4
        && bulunan_baslik.chars().count() >= 4
        && (bulunan_baslik.contains(&aranan_baslik) || aranan_baslik.contains(&bulunan_baslik))
    {
        return yazar_uyumlu_mu(sorgu, sonuc);
    }

    // 3. Ayarlardan eşikler
    let esik_benzerlik = settings::get_setting("benzerlik_orani")
        .ok()
        .flatten()
        .and_then(|v| v.parse::<f64>().ok())
        .filter(|&v| v > 0.0 && v <= 1.0)
        .unwrap_or(0.35);

    let esik_kelime = settings::get_setting("kelime_eslesme_orani")
        .ok()
        .flatten()
        .and_then(|v| v.parse::<f64>().ok())
        .filter(|&v| v > 0.0 && v <= 1.0)
        .unwrap_or(0.65);

    let mut bulunan_tam = sonuc.baslik.clone();
    if let Some(ref yazarlar) = sonuc.yazar {
        if !yazarlar.is_empty() {
            bulunan_tam.push(' ');
            bulunan_tam.push_str(&yazarlar.join(" "));
        }
    }

    let mut aranan_tam = sorgu.baslik.clone();
    if let Some(ref y) = sorgu.yazar {
        aranan_tam.push(' ');
        aranan_tam.push_str(y);
    }

    let baslik_uyumlu = benzerlik_orani(&sorgu.baslik, &sonuc.baslik) >= esik_benzerlik
        || kelime_kumesi_orani(&sorgu.baslik, &sonuc.baslik) >= esik_kelime
        || benzerlik_orani(&aranan_tam, &bulunan_tam) >= esik_benzerlik
        || kelime_kumesi_orani(&aranan_tam, &bulunan_tam) >= esik_kelime;

    if !baslik_uyumlu {
        return false;
    }

    yazar_uyumlu_mu(sorgu, sonuc)
}

fn yazar_uyumlu_mu(sorgu: &AramaParametreleri, sonuc: &KitapMeta) -> bool {
    if let (Some(ref sorgu_yazar), Some(ref yazarlar)) = (&sorgu.yazar, &sonuc.yazar) {
        if !sorgu_yazar.trim().is_empty() && !yazarlar.is_empty() {
            let en_iyi = yazarlar
                .iter()
                .map(|y| eslesme_skoru(sorgu_yazar, y))
                .fold(0.0f64, f64::max);
            if en_iyi < 0.25 {
                return false;
            }
        }
    }
    true
}

fn kelimeler(s: &str) -> HashSet<String> {
    turkce_kucult(s)
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .map(str::to_owned)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turkce_benzerlik_testi() {
        assert!(eslesme_skoru("Suç ve Ceza", "SUÇ VE CEZA") > 0.99);
        assert!(kelime_kumesi_orani("İnce Memed", "İnce Memed 1 - Yaşar Kemal") > 0.99);
    }

    #[test]
    fn sonuc_kontrol_isbn_ve_baslik() {
        let sorgu = AramaParametreleri {
            baslik: "Suç ve Ceza".into(),
            yazar: Some("Dostoyevski".into()),
            isbn: None,
            isbn13: None,
            dil: None,
        };
        let iyi = KitapMeta {
            baslik: "Suç ve Ceza".into(),
            yazar: Some(vec!["Fyodor Mihayloviç Dostoyevski".into()]),
            ..Default::default()
        };
        let kotu = KitapMeta {
            baslik: "Yüzüklerin Efendisi".into(),
            yazar: Some(vec!["J. R. R. Tolkien".into()]),
            ..Default::default()
        };
        assert!(sonucu_kontrol_et(&sorgu, &iyi));
        assert!(!sonucu_kontrol_et(&sorgu, &kotu));
    }
}
