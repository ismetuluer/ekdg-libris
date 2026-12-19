use anyhow::Result;
use serde_json::Value;

use super::{CoverPlugin, KitapArama};

pub struct GoogleBooks;

impl CoverPlugin for GoogleBooks {
    fn ad(&self)      -> &str { "google_books" }
    fn oncelik(&self) -> u32  { 20 }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>> {
        // ─── 1. Sorgu oluştur ────────────────────────────────────────────
        let sorgu = meta.isbn13.as_deref()
            .or(meta.isbn.as_deref())
            .map(|isbn| format!("isbn:{isbn}"))
            .unwrap_or_else(|| {
                let mut q = format!("intitle:{}", meta.baslik);
                if let Some(ref y) = meta.yazar { q.push_str(&format!(" inauthor:{y}")); }
                q
            });

        // ─── 2. Volumes API isteği ──────────────────────────────────────
        let resp = http
            .get("https://www.googleapis.com/books/v1/volumes")
            .query(&[("q", &sorgu), ("maxResults", &"1".to_owned())])
            .send()?;

        if resp.status().as_u16() == 429 {
            log::warn!("Google Books: rate limit");
            return Ok(None);
        }
        if !resp.status().is_success() {
            return Ok(None);
        }

        let json: Value = resp.json()?;

        // ─── 3. Kapak URL'ini çıkar ─────────────────────────────────────
        let image_links = json
            .pointer("/items/0/volumeInfo/imageLinks");

        let Some(links) = image_links else { return Ok(None); };

        let raw_url = ["extraLarge", "large", "medium", "thumbnail"]
            .iter()
            .find_map(|k| links.get(*k).and_then(|v| v.as_str()));

        let Some(raw_url) = raw_url else { return Ok(None); };

        // zoom=1 → zoom=3, edge=curl kaldır, http → https
        let url = raw_url
            .replace("zoom=1", "zoom=3")
            .replace("&edge=curl", "")
            .replace("http://", "https://");

        // ─── 4. Kapak görselini indir ────────────────────────────────────
        let img = http.get(&url).send()?;
        if !img.status().is_success() { return Ok(None); }
        let bytes = img.bytes()?.to_vec();
        if bytes.len() < 1024 { return Ok(None); }
        Ok(Some(bytes))
    }
}
