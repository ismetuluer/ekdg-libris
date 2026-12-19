pub mod amazon_tr;
pub mod dosyadan;
pub mod goodreads;
pub mod google_books;
pub mod kitapyurdu;
pub mod open_library;

use std::collections::HashMap;
use anyhow::Result;
use crate::db;

// ─── Ortak meta veri yapısı ──────────────────────────────────────────────────

pub struct KitapArama {
    pub baslik:     String,
    pub yazar:      Option<String>,
    pub isbn:       Option<String>,
    pub isbn13:     Option<String>,
    pub dosya_yolu: Option<String>,
}

// ─── Plug-in trait ───────────────────────────────────────────────────────────

pub trait CoverPlugin: Send + Sync {
    fn ad(&self)       -> &str;
    fn oncelik(&self)  -> u32;
    fn aktif(&self)    -> bool { true }

    fn kapak_indir(
        &self,
        meta: &KitapArama,
        http: &reqwest::blocking::Client,
    ) -> Result<Option<Vec<u8>>>;
}

fn kapak_plugin_durumlari_al() -> HashMap<String, (bool, u32)> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT plugin_adi, aktif, oncelik FROM plugin_durumu WHERE tur = 'cover'",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)? != 0,
                    r.get::<_, u32>(2)?,
                ))
            })?
            .filter_map(|r| r.ok())
            .map(|(ad, aktif, oncelik)| (ad, (aktif, oncelik)))
            .collect();
        Ok(rows)
    })
    .unwrap_or_default()
}

// ─── Cascade: ilk başarılı plug-ini döner ────────────────────────────────────

pub fn kapak_indir_cascade(
    meta: &KitapArama,
    http: &reqwest::blocking::Client,
) -> Option<Vec<u8>> {
    let durumlar = kapak_plugin_durumlari_al();
    let mut plugins: Vec<(u32, Box<dyn CoverPlugin>)> = vec![
        Box::new(kitapyurdu::Kitapyurdu) as Box<dyn CoverPlugin>,
        Box::new(google_books::GoogleBooks),
        Box::new(goodreads::GoodreadsCover),
        Box::new(open_library::OpenLibraryCover),
        Box::new(amazon_tr::AmazonTrCover),
        Box::new(dosyadan::DosyadanKapak),
    ]
    .into_iter()
    .filter_map(|p| {
        let (aktif, oncelik) = durumlar
            .get(p.ad())
            .copied()
            .unwrap_or((p.aktif(), p.oncelik()));
        if aktif { Some((oncelik, p)) } else { None }
    })
    .collect();
    plugins.sort_by_key(|(oncelik, _)| *oncelik);

    for (_, plugin) in &plugins {
        match plugin.kapak_indir(meta, http) {
            Ok(Some(bytes)) => {
                log::info!("{}: kapak bulundu ({} bytes)", plugin.ad(), bytes.len());
                return Some(bytes);
            }
            Ok(None) => log::debug!("{}: kapak yok", plugin.ad()),
            Err(e)   => log::warn!("{}: hata — {e}", plugin.ad()),
        }
    }
    None
}
