use anyhow::Result;
use reqwest::blocking::Client;
use scraper::{Html, Selector};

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
    parser::{extract_json_ld, extract_meta_tags},
    saglik::{self, decode_tr, get_tr},
    MetadataPlugin,
};

const BASE: &str = "https://www.kitapyurdu.com";
const KAYNAK: &str = "kitapyurdu_meta";

const URUN_SELEKTORLERI: &[&str] = &[
    ".ky-product", // 2026 tasarımı
    ".product-cr",
    ".product-item",
    "div[data-product-id]",
    ".product-grid > div",
    ".product-card",
    ".item.product",
];

const BASLIK_SELEKTORLERI: &[&str] = &[
    ".ky-product-title", // 2026 tasarımı
    ".name span",
    ".name a",
    ".product-name",
    ".title",
    "h3",
    "h2",
];

pub struct KitapyurduMeta;

impl MetadataPlugin for KitapyurduMeta {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 10 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        if let Some(isbn) = sorgu.isbn13.as_deref().or(sorgu.isbn.as_deref()) {
            let clean: String = isbn.chars().filter(|c| c.is_ascii_digit()).collect();
            if clean.len() == 10 || clean.len() == 13 {
                if let Ok(Some(m)) = self.ara_metin(&clean, sorgu, http) {
                    return Ok(Some(m));
                }
            }
        }

        let mut terim = sorgu.baslik.clone();
        if let Some(ref y) = sorgu.yazar {
            if !y.trim().is_empty() {
                terim.push(' ');
                terim.push_str(y.trim());
            }
        }
        self.ara_metin(&terim, sorgu, http)
    }
}

impl KitapyurduMeta {
    fn ara_metin(
        &self,
        terim: &str,
        sorgu: &AramaParametreleri,
        http: &Client,
    ) -> Result<Option<KitapMeta>> {
        if terim.trim().len() < 3 {
            return Ok(None);
        }

        let url = format!(
            "{BASE}/index.php?route=product/search&filter_name={}",
            urlencoding_query(terim)
        );
        let resp = match get_tr(http, &url) {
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

        let html = decode_tr(&resp.bytes()?);
        let doc = Html::parse_document(&html);

        // En iyi aday linkini benzerlik skoruna göre seç (ilk 10 ürün)
        let mut en_iyi_link: Option<String> = None;
        let mut en_yuksek_skor: f64 = -1.0;

        'sel: for sel_str in URUN_SELEKTORLERI {
            let Ok(urun_sel) = Selector::parse(sel_str) else { continue; };
            let urunler: Vec<_> = doc.select(&urun_sel).collect();
            if urunler.is_empty() {
                continue;
            }
            let a_sel = Selector::parse("a[href]").unwrap();
            let yazar_sel = Selector::parse(".ky-product-author, .author").unwrap();

            for urun in urunler.iter().take(10) {
                let Some(link_el) = urun.select(&a_sel).next() else { continue; };
                let Some(href) = link_el.value().attr("href") else { continue; };
                let link = normalize_url(href);
                if !link.contains("/kitap/") {
                    continue;
                }

                let mut baslik_txt = String::new();
                for bsel_str in BASLIK_SELEKTORLERI {
                    if let Ok(bsel) = Selector::parse(bsel_str) {
                        if let Some(el) = urun.select(&bsel).next() {
                            let t = metin_duzelt(&el.text().collect::<String>());
                            if !t.is_empty() {
                                baslik_txt = t;
                                break;
                            }
                        }
                    }
                }
                if baslik_txt.len() < 3 {
                    baslik_txt = metin_duzelt(&link_el.text().collect::<String>());
                }
                if baslik_txt.len() < 3 {
                    continue;
                }

                let yazar_txt = urun
                    .select(&yazar_sel)
                    .next()
                    .map(|el| metin_duzelt(&el.text().collect::<String>()))
                    .unwrap_or_default();

                let mut skor = benzerlik_orani(terim, &baslik_txt);
                if !yazar_txt.is_empty() {
                    let tam = format!("{baslik_txt} {yazar_txt}");
                    skor = skor.max(benzerlik_orani(terim, &tam));
                }

                if skor > en_yuksek_skor {
                    en_yuksek_skor = skor;
                    en_iyi_link = Some(link);
                }
            }
            if en_iyi_link.is_some() {
                break 'sel;
            }
        }

        let Some(urun_url) = en_iyi_link else {
            return Ok(None);
        };

        let meta = self.detay_getir(&urun_url, http)?;
        let Some(meta) = meta else {
            return Ok(None);
        };
        if !sonucu_kontrol_et(sorgu, &meta) {
            return Ok(None);
        }
        saglik::kaynak_basarili(KAYNAK);
        Ok(Some(meta))
    }

    pub fn detay_getir(&self, urun_url: &str, http: &Client) -> Result<Option<KitapMeta>> {
        let resp = match get_tr(http, urun_url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            return Ok(None);
        }

        let html = decode_tr(&resp.bytes()?);
        let doc = Html::parse_document(&html);

        let mut meta = KitapMeta {
            kaynak_adi: Some("Kitapyurdu".to_owned()),
            kaynak_url: Some(urun_url.to_owned()),
            ..Default::default()
        };

        extract_json_ld(&doc, &mut meta);
        extract_meta_tags(&doc, &mut meta);

        // 2026 + eski başlık
        if let Some(h1) = ilk_metin(&doc, "h1.ky-pd-title, h1.pr_header__heading, h1.product_page-book-name") {
            meta.baslik = h1;
        }
        if let Some(temiz) = baslik_teknik_temizle(&meta.baslik) {
            meta.baslik = temiz;
        }

        // Yazar ve çevirmenler (eski + 2026 tasarım)
        let mut yazarlar: Vec<String> = Vec::new();
        let mut cevirmenler: Vec<String> = Vec::new();
        let mut yayinevi_yeni: Option<String> = None;

        if let Ok(sel) = Selector::parse(".pr_producers__manufacturer") {
            let lbl_sel = Selector::parse(".pr_producers__label").unwrap();
            let lnk_sel = Selector::parse(".pr_producers__link").unwrap();
            for span in doc.select(&sel) {
                let role = span
                    .select(&lbl_sel)
                    .next()
                    .map(|e| e.text().collect::<String>())
                    .unwrap_or_default();
                let hedef = if role.contains("Çevir") { &mut cevirmenler } else { &mut yazarlar };
                for lnk in span.select(&lnk_sel) {
                    let isim = metin_duzelt(&lnk.text().collect::<String>());
                    if !isim.is_empty() && !hedef.contains(&isim) {
                        hedef.push(isim);
                    }
                }
            }
        }

        if let Ok(sel) = Selector::parse(".ky-pd-heading__authors a[href]") {
            for a in doc.select(&sel) {
                let isim = metin_duzelt(&a.text().collect::<String>());
                let href = a.value().attr("href").unwrap_or("");
                if isim.is_empty() { continue; }
                if href.contains("/yayinevi/") && yayinevi_yeni.is_none() {
                    yayinevi_yeni = Some(isim);
                } else if href.contains("/yazar/") && !yazarlar.contains(&isim) {
                    yazarlar.push(isim);
                }
            }
        }

        // Özellik çiftleri (2026 .ky-pd-attributes__item + eski .attributes tr)
        let mut ozellikler: Vec<(String, String)> = Vec::new();
        if let Ok(sel) = Selector::parse(".ky-pd-attributes__item") {
            let l_sel = Selector::parse(".ky-pd-attributes__label").unwrap();
            let v_sel = Selector::parse(".ky-pd-attributes__value").unwrap();
            for item in doc.select(&sel) {
                if let (Some(l), Some(v)) = (item.select(&l_sel).next(), item.select(&v_sel).next()) {
                    let k = metin_duzelt(&l.text().collect::<String>()).trim_end_matches(':').trim().to_owned();
                    let val = metin_duzelt(&v.text().collect::<String>());
                    if !k.is_empty() && !val.is_empty() {
                        ozellikler.push((k, val));
                    }
                }
            }
        }
        if let Ok(sel) = Selector::parse(".attributes tr, table.product_page-table tr") {
            let td_sel = Selector::parse("td").unwrap();
            for row in doc.select(&sel) {
                let cols: Vec<String> = row
                    .select(&td_sel)
                    .map(|c| metin_duzelt(&c.text().collect::<String>()))
                    .collect();
                if cols.len() >= 2 {
                    let k = cols[0].trim_end_matches(':').trim().to_owned();
                    if !k.is_empty() && !cols[1].is_empty() {
                        ozellikler.push((k, cols[1].clone()));
                    }
                }
            }
        }

        let mut yardimci_yazarlar: Vec<String> = Vec::new();
        for (k, val) in &ozellikler {
            if k.contains("Çevirmen") {
                if !cevirmenler.contains(val) { cevirmenler.push(val.clone()); }
            } else if k.contains("Derleyici") || k.contains("Editör") || k.contains("Hazırlayan") {
                if !yardimci_yazarlar.contains(val) { yardimci_yazarlar.push(val.clone()); }
            } else if k == "Yazar" {
                if !yazarlar.contains(val) { yazarlar.push(val.clone()); }
            } else if k.contains("Sayfa Sayısı") {
                let digits: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                if let Ok(n) = digits.parse::<i64>() {
                    if n > 0 { meta.sayfa_sayisi = Some(n); }
                }
            } else if k.contains("Yayın Tarihi") || k.contains("Yayın Yılı") {
                meta.yayin_tarihi = Some(val.clone());
            } else if k.contains("ISBN") {
                let clean: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                if clean.len() == 13 {
                    meta.isbn13 = Some(clean.clone());
                    meta.isbn = Some(clean);
                } else if clean.len() == 10 {
                    meta.isbn = Some(clean);
                }
            } else if k.contains("Orijinal Adı") {
                meta.ozgun_ad = Some(val.clone());
            } else if k.contains("Dil") && meta.dil.is_none() {
                meta.dil = Some(val.clone());
            }
        }

        if yazarlar.is_empty() {
            yazarlar = yardimci_yazarlar;
        }
        if !yazarlar.is_empty() {
            meta.yazar = Some(yazarlar);
        }
        if !cevirmenler.is_empty() {
            meta.cevirmen = Some(cevirmenler.join(", "));
        }

        if let Some(desc) = ilk_metin(&doc, ".ky-pd-about__description, .info__text, .product_page-book-description, #product-description") {
            meta.aciklama = Some(desc);
        }

        if let Some(pub_str) = ilk_metin(&doc, ".pr_producers__publisher .pr_producers__link, .product_page-publisher a")
            .or(yayinevi_yeni)
        {
            meta.yayinevi = turkce_baslik(&pub_str).or(Some(pub_str));
        }

        if meta.isbn.is_none() {
            if let Some(found) = isbn_bul(&html) {
                meta.isbn13 = Some(found.clone());
                meta.isbn = Some(found);
            }
        }

        let turler_ham = coklu_metin(&doc, ".product_page-book-categories a, .category-name a, .ky-pd-categories a");
        if !turler_ham.is_empty() {
            let turler = tur_cevir_ve_filtrele(turler_ham);
            if !turler.is_empty() {
                meta.tur = Some(turler);
            }
        }

        if let Some(img_url) = kapak_url_bul(&doc) {
            meta.kapak_url = Some(img_url);
        }

        if meta.baslik.is_empty() {
            Ok(None)
        } else {
            Ok(Some(meta))
        }
    }
}

fn kapak_url_bul(doc: &Html) -> Option<String> {
    for sel_str in &[
        ".ky-pd-cover img",
        ".pr_images__preview img",
        ".product_page-image img",
        "#js-book-cover",
    ] {
        if let Ok(sel) = Selector::parse(sel_str) {
            if let Some(el) = doc.select(&sel).next() {
                if let Some(src) = el.value().attr("src").or_else(|| el.value().attr("data-src")) {
                    if src.starts_with("http") {
                        return Some(src.replace("type=1", "type=2").replace("type=0", "type=2"));
                    }
                }
            }
        }
    }
    None
}

fn ilk_metin(doc: &Html, sel_str: &str) -> Option<String> {
    let sel = Selector::parse(sel_str).ok()?;
    let el = doc.select(&sel).next()?;
    let t = metin_duzelt(&el.text().collect::<String>());
    if t.is_empty() { None } else { Some(t) }
}

fn coklu_metin(doc: &Html, sel_str: &str) -> Vec<String> {
    let Ok(sel) = Selector::parse(sel_str) else { return Vec::new(); };
    doc.select(&sel)
        .map(|el| metin_duzelt(&el.text().collect::<String>()))
        .filter(|s| !s.is_empty())
        .collect()
}

pub(crate) fn normalize_url(url: &str) -> String {
    let cleaned = if url.contains("/kitap/") {
        url.split('?').next().unwrap_or(url)
    } else {
        url
    };
    if cleaned.starts_with("http") {
        cleaned.to_owned()
    } else if cleaned.starts_with('/') {
        format!("{BASE}{cleaned}")
    } else {
        format!("{BASE}/{cleaned}")
    }
}

pub(crate) fn urlencoding_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}
