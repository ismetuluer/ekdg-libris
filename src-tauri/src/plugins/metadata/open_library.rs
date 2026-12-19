use anyhow::Result;
use reqwest::blocking::Client;
use serde_json::Value;

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::metin_duzelt,
        tur_cevirisi::tur_cevir_ve_filtrele,
        turkce::turkce_baslik,
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    saglik::{self, get_en},
    MetadataPlugin,
};

const KAYNAK: &str = "open_library";

pub struct OpenLibrary;

impl MetadataPlugin for OpenLibrary {
    fn ad(&self)      -> &str { KAYNAK }
    fn oncelik(&self) -> u32  { 30 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        // ISBN ile dene
        let isbn = sorgu.isbn13.as_deref().or(sorgu.isbn.as_deref());
        if let Some(isbn) = isbn {
            let clean: String = isbn.chars().filter(|c| c.is_ascii_digit()).collect();
            if clean.len() == 10 || clean.len() == 13 {
                if let Ok(Some(m)) = self.isbn_ile(&clean, http) {
                    saglik::kaynak_basarili(KAYNAK);
                    return Ok(Some(m));
                }
            }
        }
        // Başlık + yazar ile dene
        let res = self.baslik_ile(sorgu, http);
        if let Ok(Some(_)) = &res {
            saglik::kaynak_basarili(KAYNAK);
        }
        res
    }
}

impl OpenLibrary {
    fn isbn_ile(&self, isbn: &str, http: &Client) -> Result<Option<KitapMeta>> {
        let url = format!(
            "https://openlibrary.org/api/books?bibkeys=ISBN:{isbn}&format=json&jscmd=data"
        );
        let resp = match get_en(http, &url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() { return Ok(None); }

        let json: Value = resp.json()?;
        let anahtar = format!("ISBN:{isbn}");
        let Some(kitap) = json.get(&anahtar) else { return Ok(None); };

        let mut meta = self.kitabi_isle(kitap);
        if isbn.len() == 13 {
            meta.isbn13 = Some(isbn.to_owned());
        }
        meta.isbn = Some(isbn.to_owned());
        Ok(Some(meta))
    }

    fn baslik_ile(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        let mut url = format!(
            "https://openlibrary.org/search.json?title={}&limit=1",
            urlencoding_query(&sorgu.baslik)
        );
        if let Some(ref y) = sorgu.yazar {
            if !y.trim().is_empty() {
                url.push_str("&author=");
                url.push_str(&urlencoding_query(y.trim()));
            }
        }

        let resp = match get_en(http, &url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() { return Ok(None); }

        let json: Value = resp.json()?;
        let Some(doc) = json.get("docs").and_then(|d| d.as_array()).and_then(|a| a.first()) else {
            return Ok(None);
        };

        let baslik = metin_duzelt(doc.get("title").and_then(|v| v.as_str()).unwrap_or(""));
        let yazar = doc.get("author_name").and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(metin_duzelt)).filter(|s| !s.is_empty()).collect::<Vec<_>>());

        let isbns: Vec<String> = doc.get("isbn").and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        let isbn   = isbns.iter().find(|s| s.len() == 10).cloned();
        let isbn13 = isbns.iter().find(|s| s.len() == 13).cloned();

        let ham_turler: Vec<String> = doc.get("subject").and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).take(8).collect())
            .unwrap_or_default();
        let turler = tur_cevir_ve_filtrele(ham_turler);

        let kapak_url = doc.get("cover_i").and_then(|v| v.as_i64())
            .map(|id| format!("https://covers.openlibrary.org/b/id/{id}-L.jpg"));

        let meta = KitapMeta {
            baslik,
            yazar,
            isbn,
            isbn13,
            yayinevi: doc.get("publisher").and_then(|v| v.as_array())
                .and_then(|a| a.first()).and_then(|v| v.as_str())
                .and_then(turkce_baslik),
            yayin_tarihi: doc.get("first_publish_year")
                .and_then(|v| v.as_i64()).map(|y| y.to_string()),
            sayfa_sayisi: doc.get("number_of_pages_median").and_then(|v| v.as_i64()),
            dil: doc.get("language").and_then(|v| v.as_array())
                .and_then(|a| a.first()).and_then(|v| v.as_str()).map(str::to_string),
            tur: if turler.is_empty() { None } else { Some(turler) },
            kapak_url,
            kaynak_adi: Some("Open Library".to_string()),
            kaynak_url: doc.get("key").and_then(|v| v.as_str())
                .map(|k| format!("https://openlibrary.org{k}")),
            ..Default::default()
        };

        if !sonucu_kontrol_et(sorgu, &meta) { return Ok(None); }
        Ok(Some(meta))
    }

    fn kitabi_isle(&self, kitap: &Value) -> KitapMeta {
        let baslik = metin_duzelt(kitap.get("title").and_then(|v| v.as_str()).unwrap_or(""));
        let yazar = kitap.get("authors").and_then(|v| v.as_array())
            .map(|a| a.iter()
                .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(metin_duzelt))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>());

        let ham_turler: Vec<String> = kitap.get("subjects").and_then(|v| v.as_array())
            .map(|a| a.iter()
                .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(str::to_string))
                .take(8).collect())
            .unwrap_or_default();
        let turler = tur_cevir_ve_filtrele(ham_turler);

        KitapMeta {
            baslik,
            yazar,
            yayinevi: kitap.get("publishers").and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|v| v.get("name")).and_then(|n| n.as_str())
                .and_then(turkce_baslik),
            yayin_tarihi: kitap.get("publish_date").and_then(|v| v.as_str()).map(metin_duzelt),
            sayfa_sayisi: kitap.get("number_of_pages").and_then(|v| v.as_i64()),
            dil: kitap.get("languages").and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|v| v.get("name")).and_then(|n| n.as_str()).map(str::to_string),
            tur: if turler.is_empty() { None } else { Some(turler) },
            kapak_url: kitap.get("cover").and_then(|v| v.get("large"))
                .and_then(|v| v.as_str()).map(str::to_string),
            kaynak_adi: Some("Open Library".to_string()),
            kaynak_url: kitap.get("url").and_then(|v| v.as_str()).map(str::to_string),
            ..Default::default()
        }
    }
}
