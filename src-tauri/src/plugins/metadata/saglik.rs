use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use anyhow::Result;
use reqwest::blocking::{Client, Response};

pub const MAKS_ARDISIK_HATA: u32 = 5;
pub const DONDURMA_SURESI: Duration = Duration::from_secs(30 * 60);
pub const PUAN_MIN_OY_SAYISI: i64 = 10;

pub const UA_CHROME: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) \
    AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

#[derive(Default, Clone)]
struct KaynakSaglik {
    hata: u32,
    devre_disi_kadar: Option<Instant>,
}

fn saglik_haritasi() -> &'static Mutex<HashMap<String, KaynakSaglik>> {
    static MAP: OnceLock<Mutex<HashMap<String, KaynakSaglik>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Başarılı istekten sonra ardışık hata sayacını sıfırlar.
pub fn kaynak_basarili(kaynak: &str) {
    if let Ok(mut map) = saglik_haritasi().lock() {
        map.insert(
            kaynak.to_owned(),
            KaynakSaglik {
                hata: 0,
                devre_disi_kadar: None,
            },
        );
    }
}

/// Ardışık hata sayacını artırır; eşik aşılırsa kaynağı geçici olarak dondurur.
/// Kaynak zaten donmuşken gelen hatalar süreyi uzatmaz.
pub fn kaynak_hatali(kaynak: &str) {
    if let Ok(mut map) = saglik_haritasi().lock() {
        let simdi = Instant::now();
        let bilgi = map.entry(kaynak.to_owned()).or_default();
        if let Some(dd) = bilgi.devre_disi_kadar {
            if simdi < dd {
                return;
            }
            // Donma süresi dolmuş; yeni döneme başla
            bilgi.hata = 0;
            bilgi.devre_disi_kadar = None;
        }
        bilgi.hata += 1;
        if bilgi.hata >= MAKS_ARDISIK_HATA {
            bilgi.devre_disi_kadar = Some(simdi + DONDURMA_SURESI);
            log::warn!(
                "{kaynak}: {} ardışık hata — 30 dk devre dışı bırakıldı.",
                bilgi.hata
            );
        }
    }
}

/// Kaynağın şu an kullanılabilir olup olmadığını döner.
pub fn kaynak_aktif_mi(kaynak: &str) -> bool {
    if let Ok(map) = saglik_haritasi().lock() {
        if let Some(bilgi) = map.get(kaynak) {
            if let Some(dd) = bilgi.devre_disi_kadar {
                return Instant::now() >= dd;
            }
        }
    }
    true
}

/// Türkçe başlıklarla standart GET isteği.
pub fn get_tr(http: &Client, url: &str) -> Result<Response> {
    let resp = http
        .get(url)
        .header("User-Agent", UA_CHROME)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header("Accept-Language", "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7")
        .send()?;
    Ok(resp)
}

/// İngilizce başlıklarla standart GET isteği (Goodreads / Open Library).
pub fn get_en(http: &Client, url: &str) -> Result<Response> {
    let resp = http
        .get(url)
        .header("User-Agent", UA_CHROME)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()?;
    Ok(resp)
}

/// Önce UTF-8 dener, geçersizse ISO-8859-9 (Windows-1254) ile çözer.
pub fn decode_tr(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(s) => s.to_owned(),
        Err(_) => {
            let (cow, _, _) = encoding_rs::WINDOWS_1254.decode(bytes);
            cow.into_owned()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saglik_dondurma_ve_sifirlama() {
        let ad = "__test_kaynak__";
        kaynak_basarili(ad);
        assert!(kaynak_aktif_mi(ad));
        for _ in 0..MAKS_ARDISIK_HATA {
            kaynak_hatali(ad);
        }
        assert!(!kaynak_aktif_mi(ad));
        kaynak_basarili(ad);
        assert!(kaynak_aktif_mi(ad));
    }
}
