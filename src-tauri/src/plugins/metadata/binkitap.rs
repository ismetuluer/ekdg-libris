use std::sync::OnceLock;
use anyhow::Result;
use regex::Regex;
use reqwest::blocking::Client;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::{
    metin::{
        benzerlik::sonucu_kontrol_et,
        temizleme::{aciklama_duzelt, metin_duzelt},
        tur_cevirisi::tur_cevir_ve_filtrele,
        turkce::{baslik_teknik_temizle, turkce_baslik},
    },
    model::{AramaParametreleri, KitapMeta},
};
use super::{
    kitapyurdu::urlencoding_query,
    parser::{extract_json_ld, extract_meta_tags, next_data_json},
    saglik::{self, get_tr, PUAN_MIN_OY_SAYISI},
    MetadataPlugin,
};

const BASE: &str = "https://1000kitap.com";
const KAYNAK: &str = "binkitap";

const YAZAR_OLMAYAN_ROLLER: &[&str] = &[
    "editör", "editor", "kapak tasarım", "kapak tasarımı", "grafik tasarım",
    "grafik", "iç tasarım", "sayfa tasarım", "mizanpaj", "redaktör",
    "redaksiyon", "prova", "düzelti", "baskı", "yayın koordinatör",
    "koordinatör", "uygulama", "fotoğraf", "illustrasyon", "illüstrasyon",
    "resimleyen", "çeviri editör", "çeviri redaksiyon", "tasarımcı",
    "tasarım", "kapak", "dizgi", "son okuma",
];

const YAZAR_SAYILAN_ROLLER: &[&str] = &["derleyici", "hazırlayan"];

pub struct BinKitap;

impl MetadataPlugin for BinKitap {
    fn ad(&self) -> &str { KAYNAK }
    fn oncelik(&self) -> u32 { 25 }

    fn ara(&self, sorgu: &AramaParametreleri, http: &Client) -> Result<Option<KitapMeta>> {
        let mut terim = sorgu.baslik.clone();
        if let Some(ref y) = sorgu.yazar {
            if !y.trim().is_empty() {
                terim.push(' ');
                terim.push_str(y.trim());
            }
        }
        if terim.trim().len() < 3 {
            return Ok(None);
        }

        let url = format!("{BASE}/ara?q={}&bolum=kitaplar", urlencoding_query(&terim));
        let resp = match get_tr(http, &url) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if resp.status().as_u16() == 403 {
            saglik::kaynak_hatali(KAYNAK);
            return Ok(None);
        }
        let html = resp.text()?;
        if html.to_lowercase().contains("blocked") && html.len() < 3000 {
            saglik::kaynak_hatali(KAYNAK);
            return Ok(None);
        }

        let doc = Html::parse_document(&html);
        static RE_KITAP_LINK: OnceLock<Regex> = OnceLock::new();
        let re_link = RE_KITAP_LINK.get_or_init(|| Regex::new(r"/kitap/[\w-]+-{1,2}\d+/?$").unwrap());

        let mut hedef_link: Option<String> = None;
        if let Ok(a_sel) = Selector::parse("a[href]") {
            for a in doc.select(&a_sel) {
                if let Some(href) = a.value().attr("href") {
                    if re_link.is_match(href) {
                        hedef_link = Some(if href.starts_with("http") {
                            href.to_owned()
                        } else {
                            format!("{BASE}{href}")
                        });
                        break;
                    }
                }
            }
        }

        if hedef_link.is_none() {
            for sel_str in &[
                ".kn-content-item a[href*='/kitap/']",
                "article a[href*='/kitap/']",
                "a.book-card[href*='/kitap/']",
            ] {
                if let Ok(sel) = Selector::parse(sel_str) {
                    if let Some(a) = doc.select(&sel).next() {
                        if let Some(href) = a.value().attr("href") {
                            hedef_link = Some(if href.starts_with("http") {
                                href.to_owned()
                            } else {
                                format!("{BASE}{href}")
                            });
                            break;
                        }
                    }
                }
            }
        }

        let Some(link) = hedef_link else {
            return Ok(None);
        };

        let Some(meta) = self.detay_getir(&link, http)? else {
            return Ok(None);
        };
        if !sonucu_kontrol_et(sorgu, &meta) {
            return Ok(None);
        }
        saglik::kaynak_basarili(KAYNAK);
        Ok(Some(meta))
    }
}

impl BinKitap {
    pub fn detay_getir(&self, link: &str, http: &Client) -> Result<Option<KitapMeta>> {
        let resp = match get_tr(http, link) {
            Ok(r) => r,
            Err(e) => {
                saglik::kaynak_hatali(KAYNAK);
                return Err(e);
            }
        };
        if !resp.status().is_success() {
            return Ok(None);
        }
        let html = resp.text()?;
        let doc = Html::parse_document(&html);

        if let Some(meta) = parse_next_data(&doc, link) {
            return Ok(Some(meta));
        }
        Ok(parse_ssr_html(&doc, link))
    }
}

fn parse_next_data(doc: &Html, link: &str) -> Option<KitapMeta> {
    let jd = next_data_json(doc)?;
    let sonuc = jd.pointer("/props/pageProps/response/_sonuc")?;
    let kitap = sonuc.get("kitap")?;
    if !kitap.is_object() {
        return None;
    }

    let mut meta = KitapMeta {
        kaynak_adi: Some("1000Kitap".to_owned()),
        kaynak_url: Some(link.to_owned()),
        ..Default::default()
    };

    if let Some(adi) = kitap.get("adi").and_then(|v| v.as_str()) {
        let t = metin_duzelt(adi);
        meta.baslik = baslik_teknik_temizle(&t).unwrap_or(t);
    }
    if meta.baslik.is_empty() {
        return None;
    }

    if let Some(isbn) = kitap.get("isbn").and_then(|v| v.as_str()) {
        let clean: String = isbn.chars().filter(|c| c.is_ascii_digit()).collect();
        if clean.len() == 13 {
            meta.isbn13 = Some(clean.clone());
            meta.isbn = Some(clean);
        } else if clean.len() == 10 {
            meta.isbn = Some(clean);
        }
    }

    if let Some(img) = kitap.get("resim").and_then(|v| v.as_str()) {
        if img.starts_with("http") {
            meta.kapak_url = Some(img.to_owned());
        }
    }

    // Yazar / çevirmen rol filtrelemesi
    if let Some(arr) = kitap.get("yazarlar").and_then(|v| v.as_array()) {
        let (yazarlar, cevirmenler) = yazar_filtrele(arr);
        if !yazarlar.is_empty() {
            meta.yazar = Some(yazarlar);
        }
        if !cevirmenler.is_empty() {
            meta.cevirmen = Some(cevirmenler.join(", "));
        }
    }

    // Puan (10 ölçeği gelirse 5'e indirge)
    if let Some(oy) = kitap.get("oySayisi").and_then(|v| v.as_i64()) {
        if oy >= PUAN_MIN_OY_SAYISI {
            meta.oy_sayisi = Some(oy);
            if let Some(raw_p) = kitap.get("puan").and_then(|v| {
                v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()))
            }) {
                let mut val = raw_p;
                if val > 5.0 {
                    val = (val / 2.0 * 10.0).round() / 10.0;
                }
                if val > 0.0 && val <= 5.0 {
                    meta.puan = Some(val);
                }
            }
        }
    }

    // Liste / gönderiler: açıklama, baskı bilgileri, türler
    let gonderiler = sonuc
        .get("liste")
        .or_else(|| sonuc.get("gonderiler"))
        .and_then(|v| v.as_array());

    if let Some(liste) = gonderiler {
        for g in liste {
            if g.get("renderTuru").and_then(|v| v.as_str()) != Some("kitapHakkinda") {
                continue;
            }
            if let Some(bilgi) = g.get("bilgi").and_then(|v| v.as_str()) {
                if bilgi.len() >= 5 {
                    meta.aciklama = aciklama_duzelt(bilgi);
                }
            }
            if let Some(baski) = g.pointer("/hakkinda/baskiBilgileri") {
                if let Some(y) = baski.get("yayinevi").and_then(|v| v.as_str()) {
                    let t = metin_duzelt(y);
                    if !t.is_empty() {
                        meta.yayinevi = turkce_baslik(&t).or(Some(t));
                    }
                }
                if let Some(s) = baski.get("sayfaSayisi").and_then(|v| {
                    v.as_i64().or_else(|| v.as_str().and_then(|x| x.parse::<i64>().ok()))
                }) {
                    if s > 0 { meta.sayfa_sayisi = Some(s); }
                }
                let tarih = baski
                    .get("baskiYazi")
                    .or_else(|| baski.get("baskiYili"))
                    .and_then(|v| v.as_str().map(str::to_owned).or_else(|| v.as_i64().map(|n| n.to_string())));
                if let Some(t) = tarih {
                    if t != "0" && !t.trim().is_empty() {
                        meta.yayin_tarihi = Some(metin_duzelt(&t));
                    }
                }
                if let Some(orig) = baski.get("orijinalAdi").and_then(|v| v.as_str()) {
                    let t = metin_duzelt(orig);
                    if !t.is_empty() { meta.ozgun_ad = Some(t); }
                }
            }
            if let Some(tags) = g
                .pointer("/hakkinda/tags")
                .or_else(|| g.pointer("/hakkinda/turler"))
                .or_else(|| g.pointer("/hakkinda/kidDizi"))
                .and_then(|v| v.as_array())
            {
                let ham: Vec<String> = tags
                    .iter()
                    .filter_map(|t| {
                        t.get("adi")
                            .or_else(|| t.get("ad"))
                            .and_then(|v| v.as_str())
                            .map(metin_duzelt)
                    })
                    .filter(|s| !s.is_empty())
                    .collect();
                let turler = tur_cevir_ve_filtrele(ham);
                if !turler.is_empty() {
                    meta.tur = Some(turler);
                }
            }
            break;
        }
    }

    extract_meta_tags(doc, &mut meta);
    Some(meta)
}

fn parse_ssr_html(doc: &Html, link: &str) -> Option<KitapMeta> {
    let mut meta = KitapMeta {
        kaynak_adi: Some("1000Kitap".to_owned()),
        kaynak_url: Some(link.to_owned()),
        ..Default::default()
    };
    extract_json_ld(doc, &mut meta);
    extract_meta_tags(doc, &mut meta);

    if let Ok(sel) = Selector::parse("div.profil-konular") {
        let strong_sel = Selector::parse("strong").unwrap();
        let a_sel = Selector::parse("a").unwrap();
        let mut adaylar: Vec<String> = Vec::new();
        for blok in doc.select(&sel) {
            let baslik = blok
                .select(&strong_sel)
                .next()
                .map(|e| e.text().collect::<String>().trim().to_lowercase())
                .unwrap_or_default();
            if baslik != "konular" && baslik != "eser türü" {
                continue;
            }
            for a in blok.select(&a_sel) {
                let ad = metin_duzelt(&a.text().collect::<String>());
                if !ad.is_empty() && !adaylar.contains(&ad) {
                    adaylar.push(ad);
                }
            }
        }
        if !adaylar.is_empty() {
            let turler = tur_cevir_ve_filtrele(adaylar);
            if !turler.is_empty() {
                meta.tur = Some(turler);
            }
        }
    }

    if let Ok(sel) = Selector::parse("div.baski-bilgileri > div") {
        for div in doc.select(&sel) {
            let txt = metin_duzelt(&div.text().collect::<String>());
            let low = txt.to_lowercase();
            if low.starts_with("basım tarihi:") && meta.yayin_tarihi.is_none() {
                if let Some((_, val)) = txt.split_once(':') {
                    let v = val.trim();
                    if !v.is_empty() { meta.yayin_tarihi = Some(v.to_owned()); }
                }
            } else if low.contains("sayfa") && meta.sayfa_sayisi.is_none() {
                if let Ok(re) = regex::Regex::new(r"(\d+)\s*sayfa") {
                    if let Some(cap) = re.captures(&low) {
                        if let Ok(n) = cap[1].parse::<i64>() {
                            if n > 0 && n < 20_000 { meta.sayfa_sayisi = Some(n); }
                        }
                    }
                }
            }
        }
    }

    if meta.baslik.is_empty() {
        if let Ok(h1_sel) = Selector::parse("h1") {
            if let Some(h1) = doc.select(&h1_sel).next() {
                meta.baslik = metin_duzelt(&h1.text().collect::<String>());
            }
        }
    }
    if let Some(t) = baslik_teknik_temizle(&meta.baslik) {
        meta.baslik = t;
    }

    if meta.baslik.is_empty() { None } else { Some(meta) }
}

fn yazar_filtrele(arr: &[Value]) -> (Vec<String>, Vec<String>) {
    let mut yazarlar = Vec::new();
    let mut cevirmenler = Vec::new();
    for y in arr {
        let ad = metin_duzelt(y.get("adi").and_then(|v| v.as_str()).unwrap_or(""));
        if ad.is_empty() { continue; }
        let rol = y
            .get("kitapYazarTurBaslik")
            .or_else(|| y.get("kitapYazarTur"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_lowercase();
        if rol.contains("çevirmen") || rol.contains("translator") {
            if !cevirmenler.contains(&ad) { cevirmenler.push(ad); }
        } else if YAZAR_SAYILAN_ROLLER.iter().any(|r| rol.contains(r)) {
            if !yazarlar.contains(&ad) { yazarlar.push(ad); }
        } else if YAZAR_OLMAYAN_ROLLER.iter().any(|r| rol.contains(r)) {
            continue;
        } else if !yazarlar.contains(&ad) {
            yazarlar.push(ad);
        }
    }
    (yazarlar, cevirmenler)
}
