use std::sync::OnceLock;
use anyhow::Result;
use regex::Regex;
use reqwest::blocking::Client;
use scraper::{Html, Selector};

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::{aciklama_duzelt, metin_duzelt},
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

const BASE: &str = "https://www.idefix.com";
const KAYNAK: &str = "idefix";

const SELECTORS: &[&str] = &[
    ".product-item-link",
    "div[data-test-id='product-card'] a",
    ".cart-product-box a",
    "a[href*='-p-']",
];

pub struct Idefix;

impl MetadataPlugin for Idefix {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 60 }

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

        let url = format!("{BASE}/arama?q={}", urlencoding_query(&terim));
        let resp = match get_tr(http, &url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            saglik::kaynak_hatali(KAYNAK);
            return Ok(None);
        }
        let html = resp.text()?;
        let doc = Html::parse_document(&html);

        let mut hedef_link: Option<String> = None;
        for sel_str in SELECTORS {
            if let Ok(sel) = Selector::parse(sel_str) {
                if let Some(a) = doc.select(&sel).next() {
                    if let Some(href) = a.value().attr("href") {
                        hedef_link = Some(if href.starts_with("http") {
                            href.to_owned()
                        } else {
                            format!("{BASE}{href}")
                        });
                        break;
                    }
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

impl Idefix {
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
            kaynak_adi: Some("İdefix".to_owned()),
            kaynak_url: Some(link.to_owned()),
            ..Default::default()
        };

        if let Some(is_kitap) = parse_idefix_next_data(&doc, &html, &mut meta) {
            if !is_kitap {
                return Ok(None);
            }
        }
        if let Some(t) = baslik_teknik_temizle(&meta.baslik) {
            meta.baslik = t;
        }
        extract_json_ld(&doc, &mut meta);
        extract_meta_tags(&doc, &mut meta);

        if meta.baslik.is_empty() {
            Ok(None)
        } else {
            Ok(Some(meta))
        }
    }
}

/// `Some(false)` -> ürün kitap değil (dışla), `Some(true)` -> kitap olarak dolduruldu, `None` -> __NEXT_DATA__ yok.
fn parse_idefix_next_data(doc: &Html, html: &str, meta: &mut KitapMeta) -> Option<bool> {
    let jd = next_data_json(doc)?;
    let product = jd.pointer("/props/pageProps/productDetail")?;
    if !product.is_object() {
        return None;
    }

    let is_book = product.get("isBook").and_then(|v| v.as_bool()).unwrap_or(false)
        || product
            .get("properties")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter().any(|p| {
                    p.get("text")
                        .and_then(|t| t.as_str())
                        .map(|s| s.contains("Kitap Formatı"))
                        .unwrap_or(false)
                })
            })
            .unwrap_or(false);

    if !is_book {
        return Some(false);
    }

    if let Some(t) = product.get("title").and_then(|v| v.as_str()) {
        meta.baslik = metin_duzelt(t);
    }
    if let Some(y) = product.get("authorName").and_then(|v| v.as_str()) {
        let temiz = metin_duzelt(y);
        if !temiz.is_empty() {
            meta.yazar = Some(vec![temiz]);
        }
    }
    if let Some(b) = product.get("brandName").and_then(|v| v.as_str()) {
        let temiz = metin_duzelt(b);
        if !temiz.is_empty() {
            meta.yayinevi = turkce_baslik(&temiz).or(Some(temiz));
        }
    }
    if let Some(d) = product.get("description").and_then(|v| v.as_str()) {
        meta.aciklama = aciklama_duzelt(d);
    }
    if let Some(bc) = product.get("barcode").and_then(|v| v.as_str()) {
        let clean: String = bc.chars().filter(|c| c.is_ascii_digit()).collect();
        if clean.len() == 13 {
            meta.isbn13 = Some(clean.clone());
            meta.isbn = Some(clean);
        } else if clean.len() == 10 {
            meta.isbn = Some(clean);
        }
    }

    static RE_SAYFA: OnceLock<Regex> = OnceLock::new();
    let re = RE_SAYFA.get_or_init(|| Regex::new(r"(?i)Sayfa Sayısı\s*[:.]?\s*(\d+)").unwrap());
    if let Some(caps) = re.captures(html) {
        if let Ok(n) = caps[1].parse::<i64>() {
            if n > 0 { meta.sayfa_sayisi = Some(n); }
        }
    }

    Some(true)
}
