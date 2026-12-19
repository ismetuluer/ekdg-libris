use anyhow::Result;
use reqwest::blocking::Client;
use scraper::{Html, Selector};

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::metin_duzelt,
        turkce::{baslik_teknik_temizle, yazar_adi_formatla},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::extract_meta_tags,
    saglik::{self, decode_tr, get_tr},
    MetadataPlugin,
};

const BASE: &str = "https://www.martiyayinlari.com";
const KAYNAK: &str = "marti";

pub struct MartiYayinlari;

impl MetadataPlugin for MartiYayinlari {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 80 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        if sorgu.baslik.trim().len() < 3 {
            return Ok(None);
        }

        let url = format!("{BASE}/?s={}", urlencoding_query(&sorgu.baslik));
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
        let html = decode_tr(&resp.bytes()?);
        let doc = Html::parse_document(&html);

        let mut hedef_link: Option<String> = None;
        for sel_str in &[".product_item a[href]", "h5 a[href]", "article a[href]"] {
            if let Ok(sel) = Selector::parse(sel_str) {
                if let Some(a) = doc.select(&sel).next() {
                    if let Some(href) = a.value().attr("href") {
                        if href.contains("martiyayinlari.com") || href.starts_with('/') {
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

impl MartiYayinlari {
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
        let html = decode_tr(&resp.bytes()?);
        let doc = Html::parse_document(&html);

        let mut meta = KitapMeta {
            kaynak_adi: Some("Martı Yayınları".to_owned()),
            kaynak_url: Some(link.to_owned()),
            ..Default::default()
        };

        extract_meta_tags(&doc, &mut meta);

        if let Ok(sel) = Selector::parse("h2.color_dark") {
            if let Some(h2) = doc.select(&sel).next() {
                let ham = metin_duzelt(&h2.text().collect::<String>());
                if !ham.is_empty() {
                    meta.baslik = baslik_teknik_temizle(&ham).unwrap_or(ham);
                }
            }
        }

        if let Ok(sel) = Selector::parse("table.description_table tr") {
            let td_sel = Selector::parse("td").unwrap();
            for row in doc.select(&sel) {
                let cols: Vec<String> = row
                    .select(&td_sel)
                    .map(|c| metin_duzelt(&c.text().collect::<String>()))
                    .collect();
                if cols.len() < 2 { continue; }
                let label = cols[0].to_lowercase();
                let value = &cols[1];
                if label.contains("yazar") {
                    if let Some(y) = yazar_adi_formatla(value) {
                        meta.yazar = Some(vec![y]);
                    }
                } else if label.contains("yayınevi") {
                    meta.yayinevi = Some("Martı Yayınları".to_owned());
                } else if label.contains("barkod") {
                    let clean: String = value.chars().filter(|c| c.is_ascii_digit()).collect();
                    if clean.len() == 13 {
                        meta.isbn13 = Some(clean.clone());
                        meta.isbn = Some(clean);
                    } else if clean.len() == 10 {
                        meta.isbn = Some(clean);
                    }
                }
            }
        }

        if let Ok(sel) = Selector::parse("table.table_type_3 tr") {
            let td_sel = Selector::parse("td").unwrap();
            for row in doc.select(&sel) {
                let cols: Vec<String> = row
                    .select(&td_sel)
                    .map(|c| metin_duzelt(&c.text().collect::<String>()))
                    .collect();
                if cols.len() >= 2 && cols[0].to_lowercase().contains("sayfa") {
                    let digits: String = cols[1].chars().filter(|c| c.is_ascii_digit()).collect();
                    if let Ok(n) = digits.parse::<i64>() {
                        if n > 0 { meta.sayfa_sayisi = Some(n); }
                    }
                }
            }
        }

        if let Ok(sel) = Selector::parse("#tabDetaylar p") {
            let lines: Vec<String> = doc
                .select(&sel)
                .map(|p| metin_duzelt(&p.text().collect::<String>()).replace('Â', ""))
                .filter(|ln| {
                    !ln.is_empty()
                        && !ln.contains("Kitap Tanıtım Yazısı")
                        && !ln.contains("KİTABIN ÖZELLİKLERİ")
                })
                .collect();
            if !lines.is_empty() {
                meta.aciklama = Some(lines.join("\n"));
            }
        }

        if meta.baslik.is_empty() {
            Ok(None)
        } else {
            Ok(Some(meta))
        }
    }
}
