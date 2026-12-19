use scraper::{Html, Selector};
use serde_json::Value;

use crate::{
    metin::{
        temizleme::{aciklama_duzelt, metin_duzelt},
        turkce::{turkce_baslik, turkce_kucult},
    },
    model::KitapMeta,
    plugins::metadata::saglik::PUAN_MIN_OY_SAYISI,
};

/// `<script id="__NEXT_DATA__">` içeriğini JSON olarak ayrıştırır.
pub fn next_data_json(doc: &Html) -> Option<Value> {
    let sel = Selector::parse("script#__NEXT_DATA__").ok()?;
    let script = doc.select(&sel).next()?;
    let raw = script.text().collect::<String>();
    serde_json::from_str(&raw).ok()
}

/// Sayfadaki tüm `application/ld+json` bloklarından Book/Product alanlarını doldurur.
pub fn extract_json_ld(doc: &Html, meta: &mut KitapMeta) {
    let Ok(sel) = Selector::parse("script[type='application/ld+json']") else {
        return;
    };
    for script in doc.select(&sel) {
        let raw = script.text().collect::<String>();
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        json_ld_dugum_isle(&val, meta);
    }
}

fn json_ld_dugum_isle(val: &Value, meta: &mut KitapMeta) {
    if let Some(arr) = val.as_array() {
        for item in arr {
            json_ld_dugum_isle(item, meta);
        }
        return;
    }
    let Some(obj) = val.as_object() else {
        return;
    };
    if let Some(graph) = obj.get("@graph").and_then(|v| v.as_array()) {
        for item in graph {
            json_ld_dugum_isle(item, meta);
        }
    }
    if let Some(main_entity) = obj.get("mainEntity") {
        json_ld_dugum_isle(main_entity, meta);
    }

    let is_kitap = match obj.get("@type") {
        Some(Value::String(t)) => matches!(t.as_str(), "Book" | "Product" | "ProductModel"),
        Some(Value::Array(arr)) => arr.iter().any(|t| {
            t.as_str()
                .map(|s| matches!(s, "Book" | "Product" | "ProductModel"))
                .unwrap_or(false)
        }),
        _ => false,
    };

    if is_kitap {
        kitap_alanlarini_doldur(val, meta);
    }
}

fn kitap_alanlarini_doldur(item: &Value, meta: &mut KitapMeta) {
    if meta.baslik.is_empty() {
        if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
            let t = metin_duzelt(name);
            if !t.is_empty() {
                meta.baslik = t;
            }
        }
    }

    if meta.aciklama.is_none() {
        if let Some(desc) = item.get("description").and_then(|v| v.as_str()) {
            if let Some(d) = aciklama_duzelt(desc) {
                if d.chars().count() > 20 {
                    meta.aciklama = Some(d);
                }
            }
        }
    }

    if meta.isbn.is_none() && meta.isbn13.is_none() {
        let isbn_raw = item
            .get("isbn")
            .or_else(|| item.get("gtin13"))
            .or_else(|| item.get("sku"))
            .and_then(|v| v.as_str().map(str::to_owned).or_else(|| v.as_i64().map(|n| n.to_string())));
        if let Some(raw) = isbn_raw {
            let clean: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
            if clean.len() == 13 {
                meta.isbn13 = Some(clean.clone());
                meta.isbn = Some(clean);
            } else if clean.len() == 10 {
                meta.isbn = Some(clean);
            }
        }
    }

    if meta.sayfa_sayisi.is_none() {
        if let Some(p) = item.get("numberOfPages") {
            let sayi = p
                .as_i64()
                .or_else(|| p.as_str().and_then(|s| s.trim().parse::<i64>().ok()));
            if let Some(n) = sayi {
                if n > 0 {
                    meta.sayfa_sayisi = Some(n);
                }
            }
        }
    }

    if let Some(agg) = item.get("aggregateRating") {
        let rc = agg.get("ratingCount").and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(|s| s.replace(['.', ','], "").parse::<i64>().ok()))
        });
        let rv = agg.get("ratingValue").and_then(|v| {
            v.as_f64()
                .or_else(|| v.as_str().and_then(|s| s.trim().replace(',', ".").parse::<f64>().ok()))
        });
        let best = agg.get("bestRating").and_then(|v| {
            v.as_f64()
                .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
        });

        if let Some(count) = rc {
            if count > 0 && meta.oy_sayisi.is_none() {
                meta.oy_sayisi = Some(count);
            }
            if count >= PUAN_MIN_OY_SAYISI && meta.puan.is_none() {
                if let Some(mut val) = rv {
                    if best == Some(10.0) || val > 5.0 {
                        val = (val / 2.0 * 10.0).round() / 10.0;
                    }
                    if val > 0.0 && val <= 5.0 {
                        meta.puan = Some(val);
                    }
                }
            }
        }
    }

    if meta.yazar.is_none() {
        let yazarlar = kisi_listesi(item.get("author"));
        if !yazarlar.is_empty() {
            meta.yazar = Some(yazarlar);
        }
    }

    if meta.cevirmen.is_none() {
        let cevirmenler = kisi_listesi(item.get("translator"));
        if !cevirmenler.is_empty() {
            meta.cevirmen = Some(cevirmenler.join(", "));
        }
    }

    if meta.yayin_tarihi.is_none() {
        if let Some(dt) = item.get("datePublished").and_then(|v| v.as_str()) {
            let t = metin_duzelt(dt);
            if !t.is_empty() {
                meta.yayin_tarihi = Some(t);
            }
        }
    }

    if meta.yayinevi.is_none() {
        let pub_val = item.get("publisher").or_else(|| item.get("brand"));
        let pub_name = match pub_val {
            Some(Value::String(s)) => Some(s.as_str()),
            Some(Value::Object(o)) => o.get("name").and_then(|v| v.as_str()),
            _ => None,
        };
        if let Some(name) = pub_name {
            let temiz = metin_duzelt(name);
            if !temiz.is_empty() {
                meta.yayinevi = turkce_baslik(&temiz).or(Some(temiz));
            }
        }
    }

    if meta.kapak_url.is_none() {
        let img = match item.get("image") {
            Some(Value::String(s)) => Some(s.as_str()),
            Some(Value::Array(arr)) => arr.first().and_then(|v| v.as_str()),
            Some(Value::Object(o)) => o.get("url").and_then(|v| v.as_str()),
            _ => None,
        };
        if let Some(url) = img {
            if url.starts_with("http") {
                meta.kapak_url = Some(url.to_owned());
            }
        }
    }
}

fn kisi_listesi(val: Option<&Value>) -> Vec<String> {
    let mut sonuc = Vec::new();
    match val {
        Some(Value::String(s)) => {
            let t = metin_duzelt(s);
            if !t.is_empty() {
                sonuc.push(t);
            }
        }
        Some(Value::Object(o)) => {
            if let Some(n) = o.get("name").and_then(|v| v.as_str()) {
                let t = metin_duzelt(n);
                if !t.is_empty() {
                    sonuc.push(t);
                }
            }
        }
        Some(Value::Array(arr)) => {
            for item in arr {
                let ad = match item {
                    Value::String(s) => Some(s.as_str()),
                    Value::Object(o) => o.get("name").and_then(|v| v.as_str()),
                    _ => None,
                };
                if let Some(n) = ad {
                    let t = metin_duzelt(n);
                    if !t.is_empty() && !sonuc.contains(&t) {
                        sonuc.push(t);
                    }
                }
            }
        }
        _ => {}
    }
    sonuc
}

/// OpenGraph ve standart meta etiketlerinden eksik alanları tamamlar.
pub fn extract_meta_tags(doc: &Html, meta: &mut KitapMeta) {
    let meta_icerik = |sel_str: &str| -> Option<String> {
        let sel = Selector::parse(sel_str).ok()?;
        let el = doc.select(&sel).next()?;
        let val = el.value().attr("content")?.trim();
        if val.is_empty() {
            None
        } else {
            Some(metin_duzelt(val))
        }
    };

    if meta.baslik.is_empty() {
        if let Some(t) = meta_icerik("meta[property='og:title']") {
            meta.baslik = t;
        }
    }

    if meta.aciklama.is_none() {
        let gecerli = |d: Option<String>| -> Option<String> {
            let desc = d?;
            let gecersiz = desc.contains("okunma,")
                || desc.contains("beğeni,")
                || desc.chars().count() < 40
                || !desc.contains(' ')
                || (desc.matches('|').count() >= 2 && desc.matches(':').count() >= 2);
            if gecersiz { None } else { Some(desc) }
        };
        meta.aciklama = gecerli(meta_icerik("meta[property='og:description']"))
            .or_else(|| gecerli(meta_icerik("meta[name='description']")));
    }

    if meta.isbn.is_none() {
        if let Some(raw) = meta_icerik("meta[property='book:isbn']")
            .or_else(|| meta_icerik("meta[name='citation_isbn']"))
        {
            let clean: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
            if clean.len() == 13 {
                meta.isbn13 = Some(clean.clone());
                meta.isbn = Some(clean);
            } else if clean.len() == 10 {
                meta.isbn = Some(clean);
            }
        }
    }

    if meta.kapak_url.is_none() {
        if let Some(img) = meta_icerik("meta[property='og:image']") {
            if img.starts_with("http") {
                meta.kapak_url = Some(img);
            }
        }
    }
}

/// Kirli og:title başlıklarını sayfadaki daha temiz `<h1>` ile değiştirir.
pub fn extract_h1_baslik(doc: &Html, meta: &mut KitapMeta) {
    let Ok(sel) = Selector::parse("h1") else { return; };
    let Some(h1) = doc.select(&sel).next() else { return; };
    let h1_text = metin_duzelt(&h1.text().collect::<String>());
    let len = h1_text.chars().count();
    if len <= 2 || len >= 200 {
        return;
    }
    if meta.baslik.is_empty() {
        meta.baslik = h1_text;
        return;
    }
    let mevcut_kucuk = turkce_kucult(&meta.baslik);
    let h1_kucuk = turkce_kucult(&h1_text);
    if mevcut_kucuk.starts_with(&h1_kucuk)
        && (h1_text.len() as f64) < (meta.baslik.len() as f64) * 0.85
    {
        meta.baslik = h1_text;
    }
}

/// Tablo (`tr > td/th`) ve `dt/dd` yapısal künye alanlarından eksik bilgileri doldurur.
pub fn extract_tanim_listesi(doc: &Html, meta: &mut KitapMeta) {
    let mut ciftler: Vec<(String, String)> = Vec::new();

    if let Ok(row_sel) = Selector::parse("table tr") {
        if let Ok(cell_sel) = Selector::parse("td, th") {
            for row in doc.select(&row_sel) {
                let cells: Vec<String> = row
                    .select(&cell_sel)
                    .map(|c| metin_duzelt(&c.text().collect::<String>()))
                    .collect();
                if cells.len() == 2 && !cells[0].is_empty() && !cells[1].is_empty() {
                    ciftler.push((cells[0].clone(), cells[1].clone()));
                }
            }
        }
    }

    if let Ok(li_sel) = Selector::parse("li") {
        if let (Ok(lbl_sel), Ok(val_sel)) = (Selector::parse(".label"), Selector::parse(".value")) {
            for li in doc.select(&li_sel) {
                if let (Some(l), Some(v)) = (li.select(&lbl_sel).next(), li.select(&val_sel).next()) {
                    let k = metin_duzelt(&l.text().collect::<String>());
                    let val = metin_duzelt(&v.text().collect::<String>());
                    if !k.is_empty() && !val.is_empty() {
                        ciftler.push((k, val));
                    }
                }
            }
        }
    }

    for (k, val) in ciftler {
        let anahtar = turkce_kucult(&k).trim_end_matches(':').trim().to_owned();
        let anahtar_en = k.trim().to_lowercase().trim_end_matches(':').trim().to_owned();
        match anahtar.as_str() {
            "yazar" | "yazarlar" if meta.yazar.is_none() => {
                meta.yazar = Some(vec![val]);
            }
            "çevirmen" | "çevirmenler" | "çeviren" | "çevirenler" if meta.cevirmen.is_none() => {
                meta.cevirmen = Some(val);
            }
            "yayınevi" | "yayıncı" if meta.yayinevi.is_none() => {
                meta.yayinevi = turkce_baslik(&val).or(Some(val));
            }
            "orijinal adı" | "orijinal eser adı" if meta.ozgun_ad.is_none() => {
                meta.ozgun_ad = Some(val);
            }
            "sayfa sayısı" | "sayfa" if meta.sayfa_sayisi.is_none() => {
                let digits: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                if let Ok(n) = digits.parse::<i64>() {
                    if n > 0 { meta.sayfa_sayisi = Some(n); }
                }
            }
            "basım tarihi" | "yayın tarihi" | "basım yılı" if meta.yayin_tarihi.is_none() => {
                meta.yayin_tarihi = Some(val);
            }
            "barkod" | "barkod no" if meta.isbn.is_none() => {
                let clean: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                if clean.len() == 13 {
                    meta.isbn13 = Some(clean.clone());
                    meta.isbn = Some(clean);
                } else if clean.len() == 10 {
                    meta.isbn = Some(clean);
                }
            }
            _ => {
                if matches!(anahtar_en.as_str(), "isbn" | "isbn no" | "isbn 13" | "isbn13" | "isbn 10" | "isbn10")
                    && meta.isbn.is_none()
                {
                    let clean: String = val.chars().filter(|c| c.is_ascii_digit()).collect();
                    if clean.len() == 13 {
                        meta.isbn13 = Some(clean.clone());
                        meta.isbn = Some(clean);
                    } else if clean.len() == 10 {
                        meta.isbn = Some(clean);
                    }
                }
            }
        }
    }
}
