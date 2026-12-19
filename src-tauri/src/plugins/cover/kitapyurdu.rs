use anyhow::Result;
use scraper::{Html, Selector};

use crate::plugins::metadata::{
    kitapyurdu::urlencoding_query,
    saglik::{decode_tr, get_tr},
};
use super::{CoverPlugin, KitapArama};

pub struct Kitapyurdu;

impl CoverPlugin for Kitapyurdu {
    fn ad(&self)      -> &str { "kitapyurdu" }
    fn oncelik(&self) -> u32  { 10 }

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
        let url = format!(
            "https://www.kitapyurdu.com/index.php?route=product/search&filter_name={}",
            urlencoding_query(&terim)
        );
        let resp = get_tr(http, &url)?;
        if !resp.status().is_success() { return Ok(None); }

        let html = decode_tr(&resp.bytes()?);
        let doc  = Html::parse_document(&html);

        let selectors = [
            ".ky-product img",
            ".ky-product-book-image img",
            ".product-cr .cover img",
            ".product-cr img",
            ".product-image img",
        ];

        let img_url = selectors.iter().find_map(|sel| {
            let selector = Selector::parse(sel).ok()?;
            let el = doc.select(&selector).next()?;
            let src = el.value().attr("data-src")
                .or_else(|| el.value().attr("src"))?;
            if src.starts_with("http") { Some(src.to_owned()) } else { None }
        });

        let Some(img_url) = img_url else { return Ok(None); };

        let img_url = img_url
            .replace("type=1", "type=2")
            .replace("type=0", "type=2");

        let img = get_tr(http, &img_url)?;
        if !img.status().is_success() { return Ok(None); }
        let bytes = img.bytes()?.to_vec();
        if bytes.len() < 1024 { return Ok(None); }
        Ok(Some(bytes))
    }
}
