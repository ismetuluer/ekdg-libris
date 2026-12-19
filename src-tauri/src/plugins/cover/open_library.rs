use anyhow::Result;

use crate::plugins::metadata::saglik::get_en;
use super::{CoverPlugin, KitapArama};

pub struct OpenLibraryCover;

impl CoverPlugin for OpenLibraryCover {
    fn ad(&self)      -> &str { "cover_open_library" }
    fn oncelik(&self) -> u32  { 40 }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>> {
        let Some(isbn_raw) = meta.isbn13.as_deref().or(meta.isbn.as_deref()) else {
            return Ok(None);
        };
        let clean: String = isbn_raw.chars().filter(|c| c.is_ascii_digit()).collect();
        if clean.len() != 10 && clean.len() != 13 {
            return Ok(None);
        }

        let url = format!("https://covers.openlibrary.org/b/isbn/{clean}-L.jpg?default=false");
        let resp = get_en(http, &url)?;
        if !resp.status().is_success() {
            return Ok(None);
        }
        let bytes = resp.bytes()?.to_vec();
        if bytes.len() < 1024 {
            return Ok(None);
        }
        Ok(Some(bytes))
    }
}
