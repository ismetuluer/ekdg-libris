use anyhow::Result;
use serde_json::Value;

use crate::plugins::metadata::{
    kitapyurdu::urlencoding_query,
    saglik::get_en,
};
use super::{CoverPlugin, KitapArama};

pub struct GoodreadsCover;

impl CoverPlugin for GoodreadsCover {
    fn ad(&self)      -> &str { "cover_goodreads" }
    fn oncelik(&self) -> u32  { 30 }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>> {
        let terim = meta
            .isbn13
            .as_deref()
            .or(meta.isbn.as_deref())
            .map(str::to_owned)
            .unwrap_or_else(|| {
                let mut s = meta.baslik.clone();
                if let Some(ref y) = meta.yazar {
                    if !y.trim().is_empty() {
                        s.push(' ');
                        s.push_str(y.trim());
                    }
                }
                s
            });

        if terim.trim().len() < 2 {
            return Ok(None);
        }

        let url = format!(
            "https://www.goodreads.com/book/auto_complete?format=json&q={}",
            urlencoding_query(&terim)
        );
        let resp = get_en(http, &url)?;
        if !resp.status().is_success() {
            return Ok(None);
        }

        let items: Vec<Value> = match resp.json() {
            Ok(v) => v,
            Err(_) => return Ok(None),
        };
        let Some(img_raw) = items
            .first()
            .and_then(|v| v.get("imageUrl"))
            .and_then(|v| v.as_str())
        else {
            return Ok(None);
        };

        if !img_raw.starts_with("http") || img_raw.contains("nophoto") {
            return Ok(None);
        }

        let buyuk = img_raw
            .replace("._SY75_", "")
            .replace("._SX50_", "")
            .replace("._SX98_", "");

        let img = get_en(http, &buyuk)?;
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
