use anyhow::Result;
use scraper::{Html, Selector};

use crate::plugins::metadata::{
    kitapyurdu::urlencoding_query,
    saglik::get_tr,
};
use super::{CoverPlugin, KitapArama};

pub struct AmazonTrCover;

impl CoverPlugin for AmazonTrCover {
    fn ad(&self)      -> &str { "cover_amazon_tr" }
    fn oncelik(&self) -> u32  { 50 }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>> {
        let mut terim = meta.baslik.clone();
        if let Some(ref y) = meta.yazar {
            if !y.trim().is_empty() {
                terim.push(' ');
                terim.push_str(y.trim());
            }
        }
        if terim.trim().len() < 3 {
            return Ok(None);
        }

        let url = format!("https://www.amazon.com.tr/s?k={}", urlencoding_query(&terim));
        let resp = get_tr(http, &url)?;
        if !resp.status().is_success() {
            return Ok(None);
        }
        let html = resp.text()?;
        if html.contains("Robot Check") || html.contains("Enter the characters") {
            return Ok(None);
        }

        let doc = Html::parse_document(&html);
        let Ok(sel) = Selector::parse("div[data-component-type='s-search-result'] img.s-image") else {
            return Ok(None);
        };
        let Some(img_el) = doc.select(&sel).next() else {
            return Ok(None);
        };
        let Some(src) = img_el.value().attr("src") else {
            return Ok(None);
        };
        if !src.starts_with("http") {
            return Ok(None);
        }

        // Amazon küçük boyut ekini daha büyük kapağa çevir
        let buyuk = src
            .replace("_AC_UY218_", "_AC_SL1000_")
            .replace("_AC_UL320_", "_AC_SL1000_");

        let img = get_tr(http, &buyuk)?;
        if !img.status().is_success() {
            return Ok(None);
        }
        let bytes = img.bytes()?.to_vec();
        if bytes.len() < 1024 {
            return Ok(None);
        }
        Ok(Some(bytes))
    }
}
