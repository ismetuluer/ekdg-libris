use anyhow::Result;
use reqwest::blocking::Client;
use scraper::{Html, Selector};

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::{aciklama_duzelt, isbn_bul, metin_duzelt},
        turkce::{baslik_teknik_temizle, turkce_baslik},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::{extract_json_ld, extract_meta_tags},
    saglik::{self, get_tr},
    MetadataPlugin,
};

const BASE: &str = "https://www.amazon.com.tr";
const KAYNAK: &str = "amazon_tr";

pub struct AmazonTr;

impl MetadataPlugin for AmazonTr {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 40 }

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

        let url = format!("{BASE}/s?k={}", urlencoding_query(&terim));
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
        if captcha_engeli_mi(&html) {
            saglik::kaynak_hatali(KAYNAK);
            log::warn!("amazon_tr: bot/CAPTCHA engeli");
            return Ok(None);
        }

        let doc = Html::parse_document(&html);
        let mut hedef_link: Option<String> = None;
        for sel_str in &[
            "div[data-cy='title-recipe'] a",
            "div[data-component-type='s-search-result'] h2 a",
            ".s-result-item h2 a",
            ".a-size-mini a.a-link-normal",
        ] {
            if let Ok(sel) = Selector::parse(sel_str) {
                for a in doc.select(&sel) {
                    if let Some(href) = a.value().attr("href") {
                        let full = if href.starts_with("http") {
                            href.to_owned()
                        } else {
                            format!("{BASE}{href}")
                        };
                        if full.contains("/dp/") || full.contains("/gp/product/") {
                            hedef_link = Some(full);
                            break;
                        }
                    }
                }
                if hedef_link.is_some() {
                    break;
                }
            }
        }

        let Some(link) = hedef_link else {
            return Ok(None);
        };

        std::thread::sleep(std::time::Duration::from_millis(800));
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

impl AmazonTr {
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
        if captcha_engeli_mi(&html) {
            log::warn!("amazon_tr: detay sayfasında bot/CAPTCHA engeli");
            return Ok(None);
        }

        let doc = Html::parse_document(&html);
        let mut meta = KitapMeta {
            kaynak_adi: Some("Amazon TR".to_owned()),
            kaynak_url: Some(link.to_owned()),
            ..Default::default()
        };

        extract_json_ld(&doc, &mut meta);
        extract_meta_tags(&doc, &mut meta);

        if meta.baslik.is_empty() {
            for sel_str in &[
                "#productTitle",
                "span.a-size-large.product-title-word-break",
                "h1#title span",
            ] {
                if let Ok(sel) = Selector::parse(sel_str) {
                    if let Some(el) = doc.select(&sel).next() {
                        let t = metin_duzelt(&el.text().collect::<String>());
                        if !t.is_empty() {
                            meta.baslik = baslik_teknik_temizle(&t).unwrap_or(t);
                            break;
                        }
                    }
                }
            }
        }
        if meta.baslik.is_empty() {
            return Ok(None);
        }

        if meta.yazar.is_none() {
            let mut authors = Vec::new();
            let mut cevirmenler = Vec::new();
            if let Ok(sel) = Selector::parse("#bylineInfo .author") {
                let a_sel = Selector::parse("a").unwrap();
                let r_sel = Selector::parse(".contribution").unwrap();
                for span in doc.select(&sel) {
                    if let Some(a) = span.select(&a_sel).next() {
                        let name = metin_duzelt(&a.text().collect::<String>());
                        if name.is_empty() { continue; }
                        let role = span
                            .select(&r_sel)
                            .next()
                            .map(|e| e.text().collect::<String>())
                            .unwrap_or_default();
                        if role.contains("Çevirmen") {
                            cevirmenler.push(name);
                        } else if !authors.contains(&name) {
                            authors.push(name);
                        }
                    }
                }
            }
            if !authors.is_empty() {
                meta.yazar = Some(authors);
            }
            if !cevirmenler.is_empty() && meta.cevirmen.is_none() {
                meta.cevirmen = Some(cevirmenler.join(", "));
            }
        }

        if meta.aciklama.is_none() {
            for sel_str in &[
                "#bookDescription_feature_div .a-expander-content",
                "#productDescription p",
                "#editorialReviews_feature_div .a-expander-content",
            ] {
                if let Ok(sel) = Selector::parse(sel_str) {
                    if let Some(el) = doc.select(&sel).next() {
                        if let Some(d) = aciklama_duzelt(&el.text().collect::<String>()) {
                            if d.chars().count() > 20 {
                                meta.aciklama = Some(d);
                                break;
                            }
                        }
                    }
                }
            }
        }

        if let Ok(sel) = Selector::parse("#detailBullets_feature_div li, #productDetailsTable .content li") {
            for li in doc.select(&sel) {
                let text = li
                    .text()
                    .collect::<String>()
                    .replace(['\u{200e}', '\u{200f}'], "");
                if let Some((k, v)) = text.split_once(':') {
                    let val = metin_duzelt(v);
                    if meta.yayinevi.is_none()
                        && (k.contains("Yayınevi") || k.contains("Yayıncı") || k.contains("Publisher"))
                    {
                        let temiz = val.split([';', '(']).next().unwrap_or(&val).trim();
                        if !temiz.is_empty() {
                            meta.yayinevi = turkce_baslik(temiz).or_else(|| Some(temiz.to_owned()));
                        }
                    } else if meta.sayfa_sayisi.is_none()
                        && (k.contains("Sayfa sayısı") || k.contains("Baskı Uzunluğu") || k.contains("Print length"))
                    {
                        let digits: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                        if let Ok(n) = digits.parse::<i64>() {
                            if n > 0 { meta.sayfa_sayisi = Some(n); }
                        }
                    } else if meta.isbn13.is_none() && k.contains("ISBN-13") {
                        let clean: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                        if clean.len() == 13 {
                            meta.isbn13 = Some(clean.clone());
                            if meta.isbn.is_none() { meta.isbn = Some(clean); }
                        }
                    }
                }
            }
        }

        if meta.kapak_url.is_none() {
            for sel_str in &["#landingImage", "#imgBlkFront", "#ebooksImgBlkFront"] {
                if let Ok(sel) = Selector::parse(sel_str) {
                    if let Some(el) = doc.select(&sel).next() {
                        if let Some(src) = el
                            .value()
                            .attr("data-old-hires")
                            .filter(|s| s.starts_with("http"))
                            .or_else(|| el.value().attr("src").filter(|s| s.starts_with("http")))
                        {
                            meta.kapak_url = Some(src.to_owned());
                            break;
                        }
                    }
                }
            }
        }

        if meta.isbn.is_none() {
            if let Some(found) = isbn_bul(&html) {
                meta.isbn13 = Some(found.clone());
                meta.isbn = Some(found);
            }
        }

        Ok(Some(meta))
    }
}

fn captcha_engeli_mi(html: &str) -> bool {
    html.contains("Robot Check")
        || html.contains("Enter the characters")
        || html.contains("Alışverişe devam etmek için")
        || html.contains("Alışverişe Devam Et")
}
