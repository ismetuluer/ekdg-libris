use std::path::Path;
use anyhow::Result;

use crate::{epub, pdf};
use super::{CoverPlugin, KitapArama};

/// Birincil kapak kaynağı: EPUB gömülü kapak görseli veya PDF ilk sayfası.
pub struct DosyadanKapak;

impl CoverPlugin for DosyadanKapak {
    fn ad(&self)      -> &str { "cover_file" }
    fn oncelik(&self) -> u32  { 5 }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        _http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>> {
        let Some(ref yol_str) = meta.dosya_yolu else {
            return Ok(None);
        };
        let path = Path::new(yol_str);
        if !path.exists() {
            return Ok(None);
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();

        match ext.as_str() {
            "epub" => Ok(epub::epub_meta_oku(path)?.kapak),
            "pdf"  => pdf::pdf_kapak_cikar(path),
            _      => Ok(None),
        }
    }
}
