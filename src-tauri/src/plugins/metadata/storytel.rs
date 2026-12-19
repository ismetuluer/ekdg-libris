use std::sync::OnceLock;
use anyhow::Result;
use regex::Regex;
use reqwest::blocking::Client;
use scraper::{Html, Selector};

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::{aciklama_duzelt, metin_duzelt},
        tur_cevirisi::tur_cevir_ve_filtrele,
        turkce::{baslik_teknik_temizle, turkce_baslik},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::{extract_json_ld, extract_meta_tags, next_data_json},
    saglik::{self, get_tr},
    MetadataPlugin,
};

const BASE: &str = "https://www.storytel.com";
const KAYNAK: &str = "storytel";

pub struct Storytel;

impl MetadataPlugin for Storytel {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 70 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        let mut terim = sorgu.baslik.clone();
        if let Some(ref y) = sorgu.yazar {
            if !y.trim().is_empty() {
                terim.push(' ');
                terim.push_str(y.trim());
            }
        }
        if terim.trim().len() < 3 {
            return Ok(None);
        }

        let url = format!("{BASE}/tr/search-{}", urlencoding_query(&terim));
        let resp = match get_tr(http, &url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            return Ok(None);
        }
        let html = resp.text()?;
        let doc = Html::parse_document(&html);

        let mut hedef_link: Option<String> = None;
        if let Ok(sel) = Selector::parse("a[href*='/books/']") {
            if let Some(a) = doc.select(&sel).next() {
                if let Some(href) = a.value().attr("href") {
                    hedef_link = Some(if href.starts_with("http") {
                        href.to_owned()
                    } else {
                        format!("{BASE}{href}")
                    });
                }
            }
        }

        let Some(link) = hedef_link else {
            return Ok(None);
        };

        let Some(meta) = self.detay_getir(&link, http)? else {
            return Ok(None);
        };
        if !sonucu_kontrol_et(sorgu, &meta) {
            return Ok(None);
        }
        saglik::kaynak_basarili(KAYNAK);
        Ok(Some(meta))
    }
}

impl Storytel {
    pub fn detay_getir(&self, link: &str, http: &Client) -> Result<Option<KitapMeta>> {
        let resp = match get_tr(http, link) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            return Ok(None);
        }
        let html = resp.text()?;
        let doc = Html::parse_document(&html);

        let mut meta = KitapMeta {
            kaynak_adi: Some("Storytel".to_owned()),
            kaynak_url: Some(link.to_owned()),
            ..Default::default()
        };

        let parsed = parse_storytel_next_data(&doc, &mut meta);
        if !parsed || meta.aciklama.is_none() {
            extract_json_ld(&doc, &mut meta);
            extract_meta_tags(&doc, &mut meta);

            static RE_EBOOK_SUFFIX: OnceLock<Regex> = OnceLock::new();
            let re_suf = RE_EBOOK_SUFFIX
                .get_or_init(|| Regex::new(r"\s-\s(?:E-Kitap|Sesli Kitap).*$").unwrap());
            meta.baslik = metin_duzelt(&re_suf.replace(&meta.baslik, ""));

            let text_content = doc.root_element().text().collect::<Vec<_>>().join("\n");
            if meta.yazar.is_none() {
                static RE_YAZAN: OnceLock<Regex> = OnceLock::new();
                if let Some(caps) = RE_YAZAN.get_or_init(|| Regex::new(r"Yazan\s+([^\n]+)").unwrap()).captures(&text_content) {
                    let y = metin_duzelt(&caps[1]);
                    if !y.is_empty() { meta.yazar = Some(vec![y]); }
                }
            }
            if meta.yayinevi.is_none() {
                static RE_YAY: OnceLock<Regex> = OnceLock::new();
                if let Some(caps) = RE_YAY.get_or_init(|| Regex::new(r"Yayınevi\s+([^\n]+)").unwrap()).captures(&text_content) {
                    let y = metin_duzelt(&caps[1]);
                    if !y.is_empty() { meta.yayinevi = turkce_baslik(&y).or(Some(y)); }
                }
            }
            if meta.isbn.is_none() {
                static RE_ISBN: OnceLock<Regex> = OnceLock::new();
                if let Some(caps) = RE_ISBN.get_or_init(|| Regex::new(r"\(E-Kitap\):\s*(\d{13})").unwrap()).captures(&text_content) {
                    let i = caps[1].to_owned();
                    meta.isbn13 = Some(i.clone());
                    meta.isbn = Some(i);
                }
            }
        }

        if let Some(t) = baslik_teknik_temizle(&meta.baslik) {
            meta.baslik = t;
        }

        if meta.baslik.is_empty() {
            Ok(None)
        } else {
            Ok(Some(meta))
        }
    }
}

fn parse_storytel_next_data(doc: &Html, meta: &mut KitapMeta) -> bool {
    let Some(jd) = next_data_json(doc) else { return false; };
    let Some(book) = jd.pointer("/props/pageProps/book") else { return false; };
    if !book.is_object() { return false; }

    if let Some(t) = book.get("title").and_then(|v| v.as_str()) {
        meta.baslik = metin_duzelt(t);
    }
    if let Some(d) = book.get("description").and_then(|v| v.as_str()) {
        meta.aciklama = aciklama_duzelt(d);
    }
    if let Some(arr) = book.get("authors").and_then(|v| v.as_array()) {
        let names: Vec<String> = arr
            .iter()
            .filter_map(|a| a.get("name").and_then(|n| n.as_str()).map(metin_duzelt))
            .filter(|s| !s.is_empty())
            .collect();
        if !names.is_empty() {
            meta.yazar = Some(names);
        }
    }
    if let Some(p) = book.pointer("/publisher/name").and_then(|v| v.as_str()) {
        let temiz = metin_duzelt(p);
        if !temiz.is_empty() {
            meta.yayinevi = turkce_baslik(&temiz).or(Some(temiz));
        }
    }
    if let Some(c) = book.pointer("/category/name").and_then(|v| v.as_str()) {
        let turler = tur_cevir_ve_filtrele(vec![c.to_owned()]);
        if !turler.is_empty() {
            meta.tur = Some(turler);
        }
    }
    if let Some(img) = book.pointer("/cover/url").and_then(|v| v.as_str()) {
        if img.starts_with("http") {
            meta.kapak_url = Some(img.to_owned());
        }
    }
    if let Some(formats) = book.get("formats").and_then(|v| v.as_array()) {
        let target = formats
            .iter()
            .find(|f| f.get("format").and_then(|v| v.as_str()) == Some("ebook"))
            .or_else(|| {
                formats
                    .iter()
                    .find(|f| f.get("format").and_then(|v| v.as_str()) == Some("audiobook"))
            });
        if let Some(t) = target {
            if let Some(isbn) = t.get("isbn").and_then(|v| v.as_str()) {
                let clean: String = isbn.chars().filter(|c| c.is_ascii_digit()).collect();
                if clean.len() == 13 {
                    meta.isbn13 = Some(clean.clone());
                    meta.isbn = Some(clean);
                } else if clean.len() == 10 {
                    meta.isbn = Some(clean);
                }
            }
            if let Some(rd) = t.get("releaseDate").and_then(|v| v.as_str()) {
                meta.yayin_tarihi = Some(rd.split('T').next().unwrap_or(rd).to_owned());
            }
        }
    }

    true
}
