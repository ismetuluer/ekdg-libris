use std::path::Path;

use anyhow::{Context, Result};
use epub::doc::EpubDoc;

use crate::db;

// ─── Veri tipi ───────────────────────────────────────────────────────────────

#[derive(Debug, Default)]
pub struct EpubMeta {
    pub baslik:       Option<String>,
    pub yazar:        Option<String>,
    pub isbn:         Option<String>,
    pub dil:          Option<String>,
    pub yayinevi:     Option<String>,
    pub yayin_tarihi: Option<String>,
    pub aciklama:     Option<String>,
    pub kapak:        Option<Vec<u8>>,
    pub duzenleyici:  Option<String>,
}

// ─── Sabit düzenleyici kuralları ─────────────────────────────────────────────

const EPUB_EDITOR_RULES: &[(&str, &str)] = &[
    ("mrdn",           "Igor Mardin"),
    ("mark",           "Mark Watney"),
    ("BetterCallSaul", "Saul Goodman"),
];

// ─── Ana okuyucu ─────────────────────────────────────────────────────────────

pub fn epub_meta_oku(path: &Path) -> Result<EpubMeta> {
    let mut doc = EpubDoc::new(path)
        .with_context(|| format!("EPUB açılamadı: {}", path.display()))?;

    // mdata() → Option<&MetadataItem>, değer .value alanında
    let mval = |key: &str| -> Option<String> {
        doc.mdata(key).map(|item| item.value.trim().to_owned()).filter(|s| !s.is_empty())
    };

    let baslik       = mval("title");
    let yazar        = mval("creator");
    let dil          = mval("language");
    let yayinevi     = mval("publisher");
    let yayin_tarihi = mval("date");
    let aciklama     = mval("description");

    // ISBN: tüm identifier değerlerini dene
    let isbn = doc.metadata.iter()
        .filter(|item| item.property == "identifier")
        .find_map(|item| parse_isbn(&item.value));

    // Kapak: get_cover() → Option<(Vec<u8>, String)>
    let kapak = doc.get_cover().map(|(bytes, _)| bytes);

    // Arşiv içindeki CSS dosya adlarını topla (SPEC 14.1)
    let css_yollari: Vec<String> = doc
        .resources
        .values()
        .filter(|res| {
            res.mime.contains("css")
                || res
                    .path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("css"))
                    .unwrap_or(false)
        })
        .map(|res| res.path.to_string_lossy().into_owned())
        .collect();

    let dosya_adi = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let duzenleyici = epub_duzenleyici_tespit_css(&css_yollari)
        .or_else(|| epub_duzenleyici_tespit(dosya_adi));

    Ok(EpubMeta { baslik, yazar, isbn, dil, yayinevi, yayin_tarihi, aciklama, kapak, duzenleyici })
}

// ─── Düzenleyici tespiti ─────────────────────────────────────────────────────

fn kullanici_editor_kurallari() -> Vec<(String, String)> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT css_parca, duzenleyici FROM epub_editor_kurallari ORDER BY css_parca",
        )?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .unwrap_or_default()
}

pub fn epub_duzenleyici_tespit_css(css_yollari: &[String]) -> Option<String> {
    let kullanici = kullanici_editor_kurallari();
    for yol in css_yollari {
        let yol_kucuk = yol.to_lowercase();
        for (parcacik, ad) in &kullanici {
            if !parcacik.is_empty() && yol_kucuk.contains(&parcacik.to_lowercase()) {
                return Some(ad.clone());
            }
        }
        for (parcacik, ad) in EPUB_EDITOR_RULES {
            if yol_kucuk.contains(&parcacik.to_lowercase()) {
                return Some((*ad).to_string());
            }
        }
    }
    None
}

pub fn epub_duzenleyici_tespit(dosya_adi: &str) -> Option<String> {
    let kucuk = dosya_adi.to_lowercase();
    for (parcacik, ad) in kullanici_editor_kurallari() {
        if !parcacik.is_empty() && kucuk.contains(&parcacik.to_lowercase()) {
            return Some(ad);
        }
    }
    for (parcacik, ad) in EPUB_EDITOR_RULES {
        if kucuk.contains(&parcacik.to_lowercase()) {
            return Some((*ad).to_string());
        }
    }
    None
}

// ─── ISBN parse ──────────────────────────────────────────────────────────────

fn parse_isbn(s: &str) -> Option<String> {
    // "urn:isbn:..." prefix temizle
    let s = if let Some(rest) = s.to_lowercase().strip_prefix("urn:isbn:") {
        rest.to_owned()
    } else {
        s.to_owned()
    };
    let digits: String = s.chars()
        .filter(|c| c.is_ascii_digit() || *c == 'X' || *c == 'x')
        .collect();
    if digits.len() == 10 || digits.len() == 13 {
        Some(digits.to_uppercase())
    } else {
        None
    }
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn isbn_parse_urn() {
        assert_eq!(parse_isbn("urn:isbn:9780306406157"), Some("9780306406157".to_owned()));
    }

    #[test]
    fn isbn_parse_plain() {
        assert_eq!(parse_isbn("9780306406157"), Some("9780306406157".to_owned()));
        assert_eq!(parse_isbn("geçersiz"), None);
    }

    #[test]
    fn editor_detection() {
        assert_eq!(epub_duzenleyici_tespit("kitap_mrdn_v2.epub"), Some("Igor Mardin".to_owned()));
        assert_eq!(epub_duzenleyici_tespit("normal.epub"), None);
    }
}
