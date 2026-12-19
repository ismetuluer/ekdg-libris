use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::Path;

use base64::Engine;
use regex::Regex;
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::{app_dirs, db};

// ─── 1. Sanal Kitaplıklar ve Kayıtlı Aramalar ────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SanalKitaplik {
    pub id:          i64,
    pub ad:          String,
    pub filtre_json: String,
}

#[tauri::command]
pub fn get_sanal_kitapliklar() -> Result<Vec<SanalKitaplik>, String> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, ad, filtre_json FROM sanal_kitapliklar ORDER BY ad COLLATE NOCASE ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(SanalKitaplik {
                    id:          r.get(0)?,
                    ad:          r.get(1)?,
                    filtre_json: r.get(2)?,
                })
            })?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sanal_kitaplik_kaydet(ad: String, filtre_json: String) -> Result<SanalKitaplik, String> {
    let temiz = ad.trim().to_owned();
    if temiz.is_empty() {
        return Err("Sanal kitaplık adı boş olamaz".to_owned());
    }
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO sanal_kitapliklar (ad, filtre_json) VALUES (?1, ?2)
             ON CONFLICT(ad) DO UPDATE SET filtre_json = excluded.filtre_json",
            params![temiz, filtre_json],
        )?;
        let id: i64 = conn.query_row(
            "SELECT id FROM sanal_kitapliklar WHERE ad = ?1",
            params![temiz],
            |r| r.get(0),
        )?;
        Ok(SanalKitaplik { id, ad: temiz, filtre_json })
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sanal_kitaplik_sil(id: i64) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute("DELETE FROM sanal_kitapliklar WHERE id = ?1", params![id])?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── 2. Yazar, Seri, Yayınevi, Tür Gezgini ve Özel Notlar ───────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GezginOge {
    pub ad:      String,
    pub sayi:    u32,
    pub not_var: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GezginAgaci {
    pub yazarlar:    Vec<GezginOge>,
    pub seriler:     Vec<GezginOge>,
    pub yayinevleri: Vec<GezginOge>,
    pub turler:      Vec<GezginOge>,
}

fn json_vektor(raw: Option<String>) -> Vec<String> {
    let Some(s) = raw else { return Vec::new(); };
    let t = s.trim();
    if t.is_empty() {
        return Vec::new();
    }
    if let Ok(v) = serde_json::from_str::<Vec<String>>(t) {
        return v.into_iter().map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect();
    }
    t.split(|c| c == ',' || c == ';')
        .map(|x| x.trim().to_owned())
        .filter(|x| !x.is_empty())
        .collect()
}

#[tauri::command]
pub fn get_gezgin_agaci() -> Result<GezginAgaci, String> {
    db::with_conn(|conn| {
        let mut not_set: HashSet<(String, String)> = HashSet::new();
        if let Ok(mut nstmt) = conn.prepare("SELECT tur, ad FROM varlik_notlari WHERE TRIM(not_metni) != ''") {
            let nrows = nstmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                .filter_map(|r| r.ok());
            for (t, a) in nrows {
                not_set.insert((t, a));
            }
        }

        let mut yazar_map: HashMap<String, u32> = HashMap::new();
        let mut seri_map: HashMap<String, u32> = HashMap::new();
        let mut yay_map: HashMap<String, u32> = HashMap::new();
        let mut tur_map: HashMap<String, u32> = HashMap::new();

        let mut stmt = conn.prepare("SELECT yazar, seri, yayinevi, tur FROM kitaplar")?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, Option<String>>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?;

        for row in rows.flatten() {
            let (y_raw, s_raw, yay_raw, t_raw) = row;
            for y in json_vektor(y_raw) {
                *yazar_map.entry(y).or_insert(0) += 1;
            }
            if let Some(s) = s_raw.map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()) {
                *seri_map.entry(s).or_insert(0) += 1;
            }
            if let Some(yay) = yay_raw.map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()) {
                *yay_map.entry(yay).or_insert(0) += 1;
            }
            for t in json_vektor(t_raw) {
                *tur_map.entry(t).or_insert(0) += 1;
            }
        }

        let sirala = |map: HashMap<String, u32>, tur_kod: &str| -> Vec<GezginOge> {
            let mut v: Vec<GezginOge> = map
                .into_iter()
                .map(|(ad, sayi)| {
                    let not_var = not_set.contains(&(tur_kod.to_owned(), ad.clone()));
                    GezginOge { ad, sayi, not_var }
                })
                .collect();
            v.sort_by(|a, b| b.sayi.cmp(&a.sayi).then_with(|| a.ad.cmp(&b.ad)));
            v
        };

        Ok(GezginAgaci {
            yazarlar:    sirala(yazar_map, "yazar"),
            seriler:     sirala(seri_map, "seri"),
            yayinevleri: sirala(yay_map, "yayinevi"),
            turler:      sirala(tur_map, "tur"),
        })
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn varlik_notu_al(tur: String, ad: String) -> Result<String, String> {
    db::with_conn(|conn| {
        let not: Option<String> = conn
            .query_row(
                "SELECT not_metni FROM varlik_notlari WHERE tur = ?1 AND ad = ?2",
                params![tur, ad],
                |r| r.get(0),
            )
            .ok();
        Ok(not.unwrap_or_default())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn varlik_notu_kaydet(tur: String, ad: String, not_metni: String) -> Result<(), String> {
    db::with_conn(|conn| {
        if not_metni.trim().is_empty() {
            conn.execute(
                "DELETE FROM varlik_notlari WHERE tur = ?1 AND ad = ?2",
                params![tur, ad],
            )?;
        } else {
            conn.execute(
                "INSERT INTO varlik_notlari (tur, ad, not_metni, guncelleme_tarihi)
                 VALUES (?1, ?2, ?3, datetime('now'))
                 ON CONFLICT(tur, ad) DO UPDATE SET
                    not_metni = excluded.not_metni,
                    guncelleme_tarihi = datetime('now')",
                params![tur, ad, not_metni.trim()],
            )?;
        }
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── 3. Kitap İçi Tam Metin Arama (EPUB + PDF) ──────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IcerikAramaSonucu {
    pub kitap_id:    i64,
    pub baslik:      String,
    pub yazar:       Vec<String>,
    pub dosya_turu:  String,
    pub kapak_dosya: Option<String>,
    pub konum:       String,
    pub alinti:      String,
    pub bolum_no:    Option<usize>,
}

fn alinti_cikar(metin: &str, aranan_kucuk: &str) -> Option<String> {
    let kucuk = crate::metin::turkce::turkce_kucult(metin);
    let byte_idx = kucuk.find(aranan_kucuk)?;
    let hedef_char_idx = kucuk[..byte_idx].chars().count();
    let chars: Vec<char> = metin.chars().collect();
    let bas = hedef_char_idx.saturating_sub(75);
    let son = (hedef_char_idx + aranan_kucuk.chars().count() + 105).min(chars.len());
    let parca: String = chars[bas..son].iter().collect();
    let temiz = parca.split_whitespace().collect::<Vec<_>>().join(" ");
    let on = if bas > 0 { "…" } else { "" };
    let arka = if son < chars.len() { "…" } else { "" };
    Some(format!("{on}{temiz}{arka}"))
}

fn html_duz_metin(html: &str) -> String {
    let frag = scraper::Html::parse_fragment(html);
    frag.root_element().text().collect::<Vec<_>>().join(" ")
}

#[tauri::command]
pub async fn kitap_ici_ara(
    sorgu: String,
    maks_sonuc: Option<usize>,
) -> Result<Vec<IcerikAramaSonucu>, String> {
    let aranan = sorgu.trim().to_owned();
    if aranan.chars().count() < 2 {
        return Err("En az 2 karakter girin".to_owned());
    }
    let limit = maks_sonuc.unwrap_or(60).clamp(1, 200);
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;

    let adaylar: Vec<(i64, String, Vec<String>, String, String, Option<String>)> =
        db::with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, baslik, yazar, dosya_turu, dosya_yolu, kapak_dosya
                 FROM kitaplar
                 WHERE dosya_yolu IS NOT NULL AND dosya_turu IN ('epub', 'pdf')
                 ORDER BY baslik COLLATE NOCASE ASC",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    let kapak_raw: Option<String> = r.get(5)?;
                    let kapak_dosya = kapak_raw.map(|f| {
                        let p = Path::new(&f);
                        if p.is_absolute() { f } else { covers_dir.join(&f).to_string_lossy().into_owned() }
                    });
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        json_vektor(r.get(2)?),
                        r.get::<_, String>(3)?,
                        r.get::<_, String>(4)?,
                        kapak_dosya,
                    ))
                })?
                .filter_map(|r| r.ok())
                .collect();
            Ok(rows)
        })
        .map_err(|e| e.to_string())?;

    let aranan_kucuk = crate::metin::turkce::turkce_kucult(&aranan);

    tokio::task::spawn_blocking(move || -> Vec<IcerikAramaSonucu> {
        let mut sonuclar: Vec<IcerikAramaSonucu> = Vec::new();

        for (id, baslik, yazar, dosya_turu, yol, kapak_dosya) in adaylar {
            if sonuclar.len() >= limit {
                break;
            }
            let p = Path::new(&yol);
            if !p.exists() {
                continue;
            }

            if dosya_turu == "epub" {
                let Ok(file) = std::fs::File::open(p) else { continue };
                let Ok(mut zip) = zip::ZipArchive::new(file) else { continue };
                let mut bolum_sayaci = 0usize;
                for i in 0..zip.len() {
                    let Ok(mut entry) = zip.by_index(i) else { continue };
                    let ad = entry.name().to_lowercase();
                    if !(ad.ends_with(".xhtml") || ad.ends_with(".html") || ad.ends_with(".htm")) {
                        continue;
                    }
                    bolum_sayaci += 1;
                    if entry.size() > 3 * 1024 * 1024 {
                        continue;
                    }
                    let mut raw = String::new();
                    if entry.read_to_string(&mut raw).is_err() {
                        continue;
                    }
                    let metin = html_duz_metin(&raw);
                    if let Some(alinti) = alinti_cikar(&metin, &aranan_kucuk) {
                        sonuclar.push(IcerikAramaSonucu {
                            kitap_id: id,
                            baslik: baslik.clone(),
                            yazar: yazar.clone(),
                            dosya_turu: dosya_turu.clone(),
                            kapak_dosya: kapak_dosya.clone(),
                            konum: format!("Bölüm {bolum_sayaci}"),
                            alinti,
                            bolum_no: Some(bolum_sayaci.saturating_sub(1)),
                        });
                        break;
                    }
                }
            } else if dosya_turu == "pdf" {
                // Büyük PDF'lerde ilk 80 sayfayı hızlı tara
                let Ok(doc) = lopdf::Document::load(p) else { continue };
                let pages = doc.get_pages();
                for (&sayfa_no, _) in pages.iter().take(80) {
                    if let Ok(txt) = doc.extract_text(&[sayfa_no]) {
                        if let Some(alinti) = alinti_cikar(&txt, &aranan_kucuk) {
                            sonuclar.push(IcerikAramaSonucu {
                                kitap_id: id,
                                baslik: baslik.clone(),
                                yazar: yazar.clone(),
                                dosya_turu: dosya_turu.clone(),
                                kapak_dosya: kapak_dosya.clone(),
                                konum: format!("Sayfa {sayfa_no}"),
                                alinti,
                                bolum_no: None,
                            });
                            break;
                        }
                    }
                }
            }
        }
        sonuclar
    })
    .await
    .map_err(|e| e.to_string())
}

// ─── 4. Hafif Yerleşik EPUB Okuyucu ──────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpubBolumOzet {
    pub indeks: usize,
    pub baslik: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpubKitapBilgi {
    pub kitap_id:       i64,
    pub baslik:         String,
    pub yazar:          Vec<String>,
    pub bolumler:       Vec<EpubBolumOzet>,
    pub toplam_bolum:   usize,
    pub kayitli_bolum:  usize,
    pub kayitli_oran:   f64,
}

fn kitap_epub_yolu(kitap_id: i64) -> Result<(String, Vec<String>, String), String> {
    db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, yazar, dosya_yolu, dosya_turu FROM kitaplar WHERE id = ?1",
            params![kitap_id],
            |r| {
                let baslik: String = r.get(0)?;
                let yazar = json_vektor(r.get(1)?);
                let yol: Option<String> = r.get(2)?;
                let tur: Option<String> = r.get(3)?;
                Ok((baslik, yazar, yol, tur))
            },
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())
    .and_then(|(b, y, yol, tur)| {
        if tur.as_deref() != Some("epub") {
            return Err("Yerleşik okuyucu EPUB dosyalarını destekler".to_owned());
        }
        let Some(p) = yol else {
            return Err("Dosya yolu bulunamadı".to_owned());
        };
        if !Path::new(&p).exists() {
            return Err("EPUB dosyası diskte bulunamadı".to_owned());
        }
        Ok((b, y, p))
    })
}

fn toc_haritasi_topla(noktalar: &[epub::doc::NavPoint], harita: &mut HashMap<String, String>) {
    for np in noktalar {
        let yol = np.content.to_string_lossy().replace('\\', "/");
        let temiz = yol.split('#').next().unwrap_or("").trim_start_matches('/').to_owned();
        if !temiz.is_empty() && !np.label.trim().is_empty() {
            harita.entry(temiz.clone()).or_insert_with(|| np.label.trim().to_owned());
            if let Some(dosya_adi) = temiz.rsplit('/').next() {
                harita.entry(dosya_adi.to_owned()).or_insert_with(|| np.label.trim().to_owned());
            }
        }
        if !np.children.is_empty() {
            toc_haritasi_topla(&np.children, harita);
        }
    }
}

#[tauri::command]
pub async fn epub_ac(kitap_id: i64) -> Result<EpubKitapBilgi, String> {
    let (baslik, yazar, yol) = kitap_epub_yolu(kitap_id)?;
    let (kayitli_bolum, kayitli_oran) = db::with_conn(|conn| {
        let row = conn
            .query_row(
                "SELECT bolum_indeks, kaydirma_orani FROM okuma_konumu WHERE kitap_id = ?1",
                params![kitap_id],
                |r| Ok((r.get::<_, i64>(0)? as usize, r.get::<_, f64>(1)?)),
            )
            .unwrap_or((0, 0.0));
        Ok(row)
    })
    .unwrap_or((0, 0.0));

    let bolumler = tokio::task::spawn_blocking(move || -> Result<Vec<EpubBolumOzet>, String> {
        let doc = epub::doc::EpubDoc::new(&yol).map_err(|e| format!("EPUB açılamadı: {e}"))?;
        let mut toc_map: HashMap<String, String> = HashMap::new();
        toc_haritasi_topla(&doc.toc, &mut toc_map);

        let mut liste: Vec<EpubBolumOzet> = Vec::new();
        for (idx, item) in doc.spine.iter().enumerate() {
            let mut ad = format!("Bölüm {}", idx + 1);
            if let Some(res) = doc.resources.get(&item.idref) {
                let path_str = res.path.to_string_lossy().replace('\\', "/");
                let dosya_adi = path_str.rsplit('/').next().unwrap_or("");
                if let Some(t) = toc_map.get(&path_str).or_else(|| toc_map.get(dosya_adi)) {
                    ad = t.clone();
                }
            }
            liste.push(EpubBolumOzet { indeks: idx, baslik: ad });
        }
        Ok(liste)
    })
    .await
    .map_err(|e| e.to_string())??;

    let toplam_bolum = bolumler.len();
    Ok(EpubKitapBilgi {
        kitap_id,
        baslik,
        yazar,
        bolumler,
        toplam_bolum,
        kayitli_bolum: kayitli_bolum.min(toplam_bolum.saturating_sub(1)),
        kayitli_oran,
    })
}

fn bolum_html_temizle(html: &str) -> String {
    let mut s = html.to_owned();
    // Script, style, iframe, link ve XML üst bildirimlerini soy
    for pat in [
        r"(?is)<script[^>]*>.*?</script>",
        r"(?is)<style[^>]*>.*?</style>",
        r"(?is)<iframe[^>]*>.*?</iframe>",
        r"(?is)<head[^>]*>.*?</head>",
        r"(?is)<\?xml[^>]*\?>",
        r"(?is)<!DOCTYPE[^>]*>",
    ] {
        if let Ok(re) = Regex::new(pat) {
            s = re.replace_all(&s, "").into_owned();
        }
    }
    // <body> içeriğini al (varsa)
    if let Ok(re_body) = Regex::new(r"(?is)<body[^>]*>(.*)</body>") {
        if let Some(cap) = re_body.captures(&s) {
            s = cap[1].to_owned();
        }
    }
    // Inline olay işleyicilerini temizle (on*="")
    if let Ok(re_on) = Regex::new(r#"(?i)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')"#) {
        s = re_on.replace_all(&s, "").into_owned();
    }
    s
}

#[tauri::command]
pub async fn epub_bolum_oku(kitap_id: i64, bolum_indeks: usize) -> Result<String, String> {
    let (_, _, yol) = kitap_epub_yolu(kitap_id)?;

    tokio::task::spawn_blocking(move || -> Result<String, String> {
        let mut doc = epub::doc::EpubDoc::new(&yol).map_err(|e| format!("EPUB açılamadı: {e}"))?;
        if !doc.set_current_chapter(bolum_indeks) {
            return Err("Bölüm bulunamadı".to_owned());
        }
        let bolum_klasor = doc
            .get_current_path()
            .and_then(|p| p.parent().map(|pp| pp.to_path_buf()))
            .unwrap_or_default();

        let (ham_html, _) = doc
            .get_current_str()
            .ok_or_else(|| "Bölüm içeriği okunamadı".to_owned())?;

        let mut temiz = bolum_html_temizle(&ham_html);

        // Gömülü görselleri data URI olarak yerleştir
        if let Ok(re_img) = Regex::new(r#"(?i)(src|xlink:href)\s*=\s*["']([^"']+)["']"#) {
            let eslesmeler: Vec<(String, String, String)> = re_img
                .captures_iter(&temiz)
                .map(|c| (c[0].to_owned(), c[1].to_owned(), c[2].to_owned()))
                .collect();

            for (tam, attr, hedef) in eslesmeler {
                if hedef.starts_with("http") || hedef.starts_with("data:") {
                    continue;
                }
                let dosya_adi = hedef.rsplit('/').next().unwrap_or(&hedef);
                let goreli = bolum_klasor.join(&hedef);
                let bytes_ve_mime = doc
                    .get_resource_by_path(&goreli)
                    .or_else(|| doc.get_resource_by_path(&hedef))
                    .or_else(|| {
                        let eslesen_yol = doc.resources.values().find_map(|r| {
                            let p = r.path.to_string_lossy();
                            if p.ends_with(dosya_adi) { Some(r.path.clone()) } else { None }
                        })?;
                        doc.get_resource_by_path(&eslesen_yol)
                    });

                if let Some(bytes) = bytes_ve_mime {
                    let mime = if dosya_adi.ends_with(".png") {
                        "image/png"
                    } else if dosya_adi.ends_with(".gif") {
                        "image/gif"
                    } else if dosya_adi.ends_with(".webp") {
                        "image/webp"
                    } else if dosya_adi.ends_with(".svg") {
                        "image/svg+xml"
                    } else {
                        "image/jpeg"
                    };
                    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                    let yeni = format!("{attr}=\"data:{mime};base64,{b64}\"");
                    temiz = temiz.replacen(&tam, &yeni, 1);
                }
            }
        }

        Ok(temiz)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn okuma_konumu_kaydet(kitap_id: i64, bolum_indeks: usize, kaydirma_orani: f64) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO okuma_konumu (kitap_id, bolum_indeks, kaydirma_orani, guncelleme_tarihi)
             VALUES (?1, ?2, ?3, datetime('now'))
             ON CONFLICT(kitap_id) DO UPDATE SET
                bolum_indeks = excluded.bolum_indeks,
                kaydirma_orani = excluded.kaydirma_orani,
                guncelleme_tarihi = datetime('now')",
            params![kitap_id, bolum_indeks as i64, kaydirma_orani.clamp(0.0, 1.0)],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alinti_cikar_turkce_ve_sinir() {
        let metin = "Uzun bir kış gecesinde İstanbul sokakları sessizdi ve kar yağıyordu.";
        let sonuc = alinti_cikar(metin, "istanbul").unwrap();
        assert!(sonuc.contains("İstanbul"));
    }

    #[test]
    fn html_temizleme_script_atar() {
        let raw = "<html><head><style>p{color:red}</style></head><body><script>alert(1)</script><p onclick=\"x()\">Merhaba</p></body></html>";
        let temiz = bolum_html_temizle(raw);
        assert!(!temiz.contains("script"));
        assert!(!temiz.contains("onclick"));
        assert!(temiz.contains("Merhaba"));
    }
}
