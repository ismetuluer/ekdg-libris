use anyhow::Result;
use reqwest::blocking::Client;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::{
    metin::{
        benzerlik::{benzerlik_orani, sonucu_kontrol_et},
        temizleme::{isbn_bul, metin_duzelt},
        tur_cevirisi::tur_cevir_ve_filtrele,
        turkce::{baslik_teknik_temizle, turkce_baslik},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::{extract_h1_baslik, extract_json_ld, extract_meta_tags, extract_tanim_listesi},
    saglik::{self, get_tr},
    MetadataPlugin,
};

const BASE: &str = "https://www.bkmkitap.com";
const KAYNAK: &str = "bkm";

pub struct BkmKitap;

impl MetadataPlugin for BkmKitap {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 50 }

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

        let search_url = format!("{BASE}/arama?q={}", urlencoding_query(&terim));
        let resp = match get_tr(http, &search_url) {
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

        let Some(link) = arama_linki_bul(&doc, &terim) else {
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

impl BkmKitap {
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
            kaynak_adi: Some("BKM Kitap".to_owned()),
            kaynak_url: Some(link.to_owned()),
            ..Default::default()
        };

        extract_json_ld(&doc, &mut meta);
        extract_meta_tags(&doc, &mut meta);
        extract_h1_baslik(&doc, &mut meta);
        extract_tanim_listesi(&doc, &mut meta);

        if let Some(t) = baslik_teknik_temizle(&meta.baslik) {
            meta.baslik = t;
        }

        if meta.yayinevi.is_none() {
            if let Ok(sel) = Selector::parse("#brand-title") {
                if let Some(el) = doc.select(&sel).next() {
                    let t = metin_duzelt(&el.text().collect::<String>());
                    if !t.is_empty() {
                        meta.yayinevi = turkce_baslik(&t).or(Some(t));
                    }
                }
            }
        }

        if let Ok(sel) = Selector::parse(".book-info-box") {
            let t_sel = Selector::parse(".book-info-title").unwrap();
            let d_sel = Selector::parse(".book-info-desc").unwrap();
            for box_el in doc.select(&sel) {
                if let (Some(t), Some(d)) = (box_el.select(&t_sel).next(), box_el.select(&d_sel).next()) {
                    let key = metin_duzelt(&t.text().collect::<String>());
                    let val = metin_duzelt(&d.text().collect::<String>());
                    if key.contains("Sayfa Sayısı") && meta.sayfa_sayisi.is_none() {
                        let digits: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                        if let Ok(n) = digits.parse::<i64>() {
                            if n > 0 { meta.sayfa_sayisi = Some(n); }
                        }
                    } else if key.contains("Basım Yılı") && meta.yayin_tarihi.is_none() {
                        meta.yayin_tarihi = Some(val);
                    } else if key.contains("ISBN") && meta.isbn.is_none() {
                        let clean: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                        if clean.len() == 13 {
                            meta.isbn13 = Some(clean.clone());
                            meta.isbn = Some(clean);
                        } else if clean.len() == 10 {
                            meta.isbn = Some(clean);
                        }
                    } else if key.contains("Türü") && meta.tur.is_none() {
                        let turler = tur_cevir_ve_filtrele(vec![val]);
                        if !turler.is_empty() {
                            meta.tur = Some(turler);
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

        if meta.baslik.is_empty() {
            Ok(None)
        } else {
            Ok(Some(meta))
        }
    }
}

fn arama_linki_bul(doc: &Html, terim: &str) -> Option<String> {
    let mut adaylar: Vec<(f64, String)> = Vec::new();
    if let Ok(sel) = Selector::parse("script[type='application/ld+json']") {
        for sc in doc.select(&sel) {
            let raw = sc.text().collect::<String>();
            let Ok(js) = serde_json::from_str::<Value>(raw.trim()) else { continue; };
            let mut nodes: Vec<&Value> = Vec::new();
            if let Some(g) = js.get("@graph").and_then(|v| v.as_array()) {
                nodes.extend(g.iter());
            } else if let Some(arr) = js.as_array() {
                nodes.extend(arr.iter());
            } else {
                nodes.push(&js);
            }
            for node in nodes {
                if node.get("@type").and_then(|v| v.as_str()) != Some("ItemList") {
                    continue;
                }
                let Some(elems) = node.get("itemListElement").and_then(|v| v.as_array()) else {
                    continue;
                };
                for elem in elems {
                    let item = elem.get("item").filter(|v| v.is_object()).unwrap_or(elem);
                    let Some(url_raw) = item
                        .get("url")
                        .or_else(|| elem.get("url"))
                        .and_then(|v| v.as_str())
                    else {
                        continue;
                    };
                    let url = if url_raw.starts_with("http") {
                        url_raw.to_owned()
                    } else {
                        format!("{BASE}/{}", url_raw.trim_start_matches('/'))
                    };
                    let baslik = item.get("name").and_then(|v| v.as_str()).unwrap_or("");
                    let yazar = match item.get("author") {
                        Some(Value::Object(o)) => o.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        Some(Value::String(s)) => s.as_str(),
                        _ => "",
                    };
                    let mut skor = benzerlik_orani(terim, baslik);
                    if !yazar.is_empty() {
                        skor = skor.max(benzerlik_orani(terim, &format!("{baslik} {yazar}")));
                    }
                    adaylar.push((skor, url));
                }
            }
        }
    }

    adaylar.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    adaylar.into_iter().next().map(|(_, u)| u)
}
