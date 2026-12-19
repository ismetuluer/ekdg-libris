use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use anyhow::Result;
use chrono::{DateTime, Utc};
use reqwest::blocking::Client;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::{aciklama_duzelt, isbn_bul, metin_duzelt},
        tur_cevirisi::tur_cevir_ve_filtrele,
        turkce::{baslik_teknik_temizle, turkce_baslik},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::{extract_json_ld, next_data_json},
    saglik::{self, get_en, PUAN_MIN_OY_SAYISI},
    MetadataPlugin,
};

const BASE: &str = "https://www.goodreads.com";
const KAYNAK: &str = "goodreads";
const WAF_BEKLEME: Duration = Duration::from_secs(600);

fn waf_bitis() -> &'static Mutex<Option<Instant>> {
    static LOCK: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(None))
}

fn waf_beklemede_mi() -> bool {
    if let Ok(guard) = waf_bitis().lock() {
        if let Some(bitis) = *guard {
            return Instant::now() < bitis;
        }
    }
    false
}

fn waf_isaretle() {
    if let Ok(mut guard) = waf_bitis().lock() {
        *guard = Some(Instant::now() + WAF_BEKLEME);
    }
}

pub struct Goodreads;

impl MetadataPlugin for Goodreads {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 20 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        // Çoklu arama stratejisi: Başlık+Yazar -> Başlık -> ISBN
        let mut terimler: Vec<(String, bool)> = Vec::new();
        if let Some(ref y) = sorgu.yazar {
            if !sorgu.baslik.is_empty() && !y.trim().is_empty() {
                terimler.push((format!("{} {}", sorgu.baslik, y.trim()), false));
            }
        }
        if !sorgu.baslik.is_empty() {
            terimler.push((sorgu.baslik.clone(), false));
        }
        if let Some(isbn) = sorgu.isbn13.as_deref().or(sorgu.isbn.as_deref()) {
            let clean: String = isbn.chars().filter(|c| c.is_ascii_digit()).collect();
            if clean.len() == 10 || clean.len() == 13 {
                terimler.push((clean, true));
            }
        }

        for (terim, is_isbn) in terimler {
            if terim.trim().len() < 2 {
                continue;
            }
            if let Ok(Some(meta)) = self.tek_strateji_ara(&terim, is_isbn, sorgu, http) {
                return Ok(Some(meta));
            }
        }
        Ok(None)
    }
}

impl Goodreads {
    /// Goodreads WAF'sız `/book/auto_complete` JSON uç noktası + tek denemelik detay sayfası.
    fn tek_strateji_ara(
        &self,
        terim: &str,
        is_isbn: bool,
        sorgu: &AramaParametreleri,
        http: &Client,
    ) -> Result<Option<KitapMeta>> {
        let ac_url = format!(
            "{BASE}/book/auto_complete?format=json&q={}",
            urlencoding_query(terim)
        );
        let resp = match get_en(http, &ac_url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            return Ok(None);
        }

        let items: Vec<Value> = match resp.json() {
            Ok(v) => v,
            Err(_) => return Ok(None),
        };
        let Some(ilk) = items.first() else {
            return Ok(None);
        };

        let mut meta = auto_complete_to_meta(ilk);
        if !is_isbn && !meta.baslik.is_empty() && !sonucu_kontrol_et(sorgu, &meta) {
            return Ok(None);
        }

        // Detay sayfasını çekerek tür, seri, açıklama ve özgün ad zenginleştir
        if let Some(link) = meta.kaynak_url.clone() {
            if let Some(doc) = sayfa_getir(&link, http) {
                apollo_state_doldur(&doc, &mut meta);
                html_fallback_doldur(&doc, &mut meta);
            }
        }

        if meta.puan.is_none()
            && meta.oy_sayisi.is_none()
            && meta.tur.is_none()
            && meta.aciklama.is_none()
        {
            return Ok(None);
        }

        saglik::kaynak_basarili(KAYNAK);
        Ok(Some(meta))
    }

    pub fn detay_getir(&self, url: &str, http: &Client) -> Result<Option<KitapMeta>> {
        let Some(doc) = sayfa_getir(url, http) else {
            return Ok(None);
        };
        let mut meta = KitapMeta {
            kaynak_adi: Some("Goodreads".to_owned()),
            kaynak_url: Some(url.to_owned()),
            ..Default::default()
        };
        apollo_state_doldur(&doc, &mut meta);
        html_fallback_doldur(&doc, &mut meta);
        if meta.baslik.is_empty() && meta.puan.is_none() {
            return Ok(None);
        }
        saglik::kaynak_basarili(KAYNAK);
        Ok(Some(meta))
    }
}

fn auto_complete_to_meta(item: &Value) -> KitapMeta {
    let mut meta = KitapMeta {
        kaynak_adi: Some("Goodreads".to_owned()),
        ..Default::default()
    };
    if let Some(bu) = item.get("bookUrl").and_then(|v| v.as_str()) {
        let temiz_url = bu.split('?').next().unwrap_or(bu);
        meta.kaynak_url = Some(if temiz_url.starts_with("http") {
            temiz_url.to_owned()
        } else {
            format!("{BASE}{temiz_url}")
        });
    }
    let raw_baslik = item
        .get("bookTitleBare")
        .or_else(|| item.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let temiz_baslik = metin_duzelt(raw_baslik);
    meta.baslik = baslik_teknik_temizle(&temiz_baslik).unwrap_or(temiz_baslik);

    if let Some(yazar) = item.pointer("/author/name").and_then(|v| v.as_str()) {
        let y = metin_duzelt(yazar);
        if !y.is_empty() {
            meta.yazar = Some(vec![y]);
        }
    }
    if let Some(pages) = item.get("numPages").and_then(|v| v.as_i64()) {
        if pages > 0 {
            meta.sayfa_sayisi = Some(pages);
        }
    }
    let oy = item.get("ratingsCount").and_then(|v| v.as_i64()).unwrap_or(0);
    if oy > 0 {
        meta.oy_sayisi = Some(oy);
    }
    let puan = item
        .get("avgRating")
        .and_then(|v| v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok())))
        .unwrap_or(0.0);
    if puan > 0.0 && puan <= 5.0 && oy >= PUAN_MIN_OY_SAYISI {
        meta.puan = Some((puan * 100.0).round() / 100.0);
    }
    if let Some(img) = item.get("imageUrl").and_then(|v| v.as_str()) {
        if img.starts_with("http") && !img.contains("nophoto") {
            // Küçük thumbnail'i büyük kapağa çevir
            let buyuk = img
                .replace("._SY75_", "")
                .replace("._SX50_", "")
                .replace("._SX98_", "");
            meta.kapak_url = Some(buyuk);
        }
    }
    meta
}

fn waf_engelli_mi(doc: &Html, html_ham: &str) -> bool {
    let lower = html_ham.to_lowercase();
    if lower.contains("verify that you're not a robot")
        || lower.contains("javascript is disabled")
        || lower.contains("token.awswaf.com")
    {
        return true;
    }
    if let Ok(sel) = Selector::parse("#challenge-container") {
        if doc.select(&sel).next().is_some() {
            return true;
        }
    }
    false
}

fn sayfa_getir(url: &str, http: &Client) -> Option<Html> {
    if waf_beklemede_mi() {
        log::debug!("goodreads: WAF bekleme süresinde, sayfa isteği atlandı");
        return None;
    }
    let resp = get_en(http, url).ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let html_str = resp.text().ok()?;
    let doc = Html::parse_document(&html_str);
    if waf_engelli_mi(&doc, &html_str) {
        waf_isaretle();
        log::warn!("goodreads: AWS WAF algılandı — 10 dk yalnızca auto_complete kullanılacak");
        return None;
    }
    Some(doc)
}

fn apollo_state_doldur(doc: &Html, meta: &mut KitapMeta) {
    let Some(next_data) = next_data_json(doc) else { return; };
    let Some(apollo) = next_data.pointer("/props/pageProps/apolloState").and_then(|v| v.as_object()) else {
        return;
    };

    let Some((_, book_data)) = apollo.iter().find(|(_, v)| {
        v.get("__typename").and_then(|t| t.as_str()) == Some("Book")
            && (v.get("details").is_some() || v.get("bookSeries").is_some() || v.get("title").is_some())
    }) else {
        return;
    };

    if meta.baslik.is_empty() {
        if let Some(t) = book_data.get("title").and_then(|v| v.as_str()) {
            let temiz = metin_duzelt(t);
            if !temiz.is_empty() {
                meta.baslik = baslik_teknik_temizle(&temiz).unwrap_or(temiz);
            }
        }
    }

    if let Some(desc) = book_data.get("description").and_then(|v| v.as_str()) {
        if let Some(d) = aciklama_duzelt(desc) {
            if d.chars().count() > 20 {
                meta.aciklama = Some(d);
            }
        }
    }

    if let Some(img) = book_data.get("imageUrl").and_then(|v| v.as_str()) {
        if img.starts_with("http") && !img.contains("nophoto") {
            meta.kapak_url = Some(img.to_owned());
        }
    }

    // Work istatistikleri ve özgün ad
    let mut stats = book_data.get("stats");
    if let Some(work_ref) = book_data.pointer("/work/__ref").and_then(|v| v.as_str()) {
        if let Some(wd) = apollo.get(work_ref) {
            if wd.get("stats").is_some() {
                stats = wd.get("stats");
            }
            let orig = wd
                .get("titleComplete")
                .or_else(|| wd.get("originalTitle"))
                .or_else(|| wd.get("title"))
                .and_then(|v| v.as_str());
            if let Some(o) = orig {
                let temiz = metin_duzelt(o);
                if !temiz.is_empty() && temiz != meta.baslik {
                    meta.ozgun_ad = Some(temiz);
                }
            }
        }
    }

    if let Some(st) = stats {
        if let Some(rc) = st.get("ratingsCount").and_then(|v| v.as_i64()) {
            if rc > 0 {
                meta.oy_sayisi = Some(rc);
            }
            if rc >= PUAN_MIN_OY_SAYISI {
                if let Some(avg) = st.get("averageRating").and_then(|v| v.as_f64()) {
                    if avg > 0.0 && avg <= 5.0 {
                        meta.puan = Some((avg * 100.0).round() / 100.0);
                    }
                }
            }
        }
    }

    // Türler
    let mut raw_genres: Vec<String> = book_data
        .get("bookGenres")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|bg| bg.pointer("/genre/name").and_then(|n| n.as_str()).map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();

    if raw_genres.is_empty() {
        raw_genres = apollo
            .values()
            .filter(|v| v.get("__typename").and_then(|t| t.as_str()) == Some("Genre"))
            .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(str::to_owned))
            .collect();
    }

    if !raw_genres.is_empty() {
        let turler = tur_cevir_ve_filtrele(raw_genres);
        if !turler.is_empty() {
            meta.tur = Some(turler);
        }
    }

    // Seri
    if let Some(si) = book_data.get("bookSeries").and_then(|v| v.as_array()).and_then(|a| a.first()) {
        let pos = si.get("userPosition").and_then(|v| v.as_str()).unwrap_or("");
        if let Some(s_ref) = si.pointer("/series/__ref").and_then(|v| v.as_str()) {
            if let Some(title) = apollo.get(s_ref).and_then(|s| s.get("title")).and_then(|t| t.as_str()) {
                meta.seri = Some(metin_duzelt(title));
                meta.seri_no = pos.trim().parse::<f64>().ok();
            }
        }
    }

    // Detaylar
    if let Some(details) = book_data.get("details") {
        if meta.yayinevi.is_none() {
            if let Some(p) = details.get("publisher").and_then(|v| v.as_str()) {
                let temiz = metin_duzelt(p);
                if !temiz.is_empty() {
                    meta.yayinevi = turkce_baslik(&temiz).or(Some(temiz));
                }
            }
        }
        if meta.sayfa_sayisi.is_none() {
            if let Some(n) = details.get("numPages").and_then(|v| v.as_i64()) {
                if n > 0 { meta.sayfa_sayisi = Some(n); }
            }
        }
        if meta.isbn13.is_none() {
            if let Some(i13) = details.get("isbn13").and_then(|v| v.as_str()) {
                let clean: String = i13.chars().filter(|c| c.is_ascii_digit()).collect();
                if clean.len() == 13 {
                    meta.isbn13 = Some(clean.clone());
                    if meta.isbn.is_none() { meta.isbn = Some(clean); }
                }
            }
        }
        if meta.yayin_tarihi.is_none() {
            if let Some(ms) = details.get("publicationTime").and_then(|v| v.as_i64()) {
                if let Some(dt) = DateTime::<Utc>::from_timestamp_millis(ms) {
                    meta.yayin_tarihi = Some(dt.format("%Y-%m-%d").to_string());
                }
            }
        }
    }
}

fn html_fallback_doldur(doc: &Html, meta: &mut KitapMeta) {
    extract_json_ld(doc, meta);

    if meta.tur.is_none() {
        for sel_str in &[
            "div[data-testid='genresList'] a",
            ".BookPageMetadataSection__genres .Button__labelItem",
            ".bookPageGenreLink",
        ] {
            if let Ok(sel) = Selector::parse(sel_str) {
                let ham: Vec<String> = doc
                    .select(&sel)
                    .map(|el| metin_duzelt(&el.text().collect::<String>()))
                    .filter(|s| !s.is_empty() && s.len() < 40)
                    .take(10)
                    .collect();
                if !ham.is_empty() {
                    let turler = tur_cevir_ve_filtrele(ham);
                    if !turler.is_empty() {
                        meta.tur = Some(turler);
                        break;
                    }
                }
            }
        }
    }

    if meta.puan.is_none() {
        for sel_str in &[
            "div.RatingStatistics__rating",
            "[itemprop='ratingValue']",
            "span[data-testid='averageRating']",
        ] {
            if let Ok(sel) = Selector::parse(sel_str) {
                if let Some(el) = doc.select(&sel).next() {
                    let txt = el.text().collect::<String>().trim().replace(',', ".");
                    if let Ok(p) = txt.parse::<f64>() {
                        if p > 0.0 && p <= 5.0 {
                            meta.puan = Some(p);
                            break;
                        }
                    }
                }
            }
        }
    }

    if meta.oy_sayisi.is_none() {
        for sel_str in &["span[data-testid='ratingsCount']", "meta[itemprop='ratingCount']"] {
            if let Ok(sel) = Selector::parse(sel_str) {
                if let Some(el) = doc.select(&sel).next() {
                    let raw = el
                        .value()
                        .attr("content")
                        .map(str::to_owned)
                        .unwrap_or_else(|| el.text().collect::<String>());
                    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
                    if let Ok(n) = digits.parse::<i64>() {
                        if n > 0 {
                            meta.oy_sayisi = Some(n);
                            if n < PUAN_MIN_OY_SAYISI {
                                meta.puan = None;
                            }
                            break;
                        }
                    }
                }
            }
        }
    }

    if meta.aciklama.is_none() {
        for sel_str in &["div[data-testid='description'] span", "div#description span"] {
            if let Ok(sel) = Selector::parse(sel_str) {
                let txt = doc
                    .select(&sel)
                    .map(|e| e.text().collect::<String>())
                    .collect::<Vec<_>>()
                    .join("\n");
                if let Some(d) = aciklama_duzelt(&txt) {
                    if d.chars().count() > 20 {
                        meta.aciklama = Some(d);
                        break;
                    }
                }
            }
        }
    }

    if meta.isbn.is_none() {
        let html_str = doc.html();
        if let Some(found) = isbn_bul(&html_str) {
            meta.isbn13 = Some(found.clone());
            meta.isbn = Some(found);
        }
    }
}
