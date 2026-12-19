use std::{
    fs,
    path::{Path, PathBuf},
};

use anyhow::{anyhow, Context, Result};
use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use uuid::Uuid;

use crate::{app_dirs, commands::kitap::kapak_baskin_renk, db, scanner};

#[derive(Debug, Clone, Serialize)]
pub struct CalibreAktarimSonucu {
    pub eklenen: u32,
    pub atlanan: u32,
}

fn dosya_adi_guvenli(s: &str) -> String {
    let temiz: String = s
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let kisa: String = temiz.trim().chars().take(72).collect();
    if kisa.is_empty() { "Bilinmeyen".to_owned() } else { kisa }
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Calibre klasöründeki `metadata.db` veritabanını salt okunur okuyup
/// kitapları, yazarları, yayınevlerini, türleri, açıklamaları ve kapakları içeri aktarır.
pub fn calibre_ice_aktar(calibre_klasor: &Path) -> Result<CalibreAktarimSonucu> {
    let db_path = calibre_klasor.join("metadata.db");
    if !db_path.exists() {
        return Err(anyhow!("Seçilen klasörde Calibre metadata.db bulunamadı."));
    }

    let cal = Connection::open_with_flags(&db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("Calibre veritabanı açılamadı: {}", db_path.display()))?;

    let covers_dir = app_dirs::get_covers_dir()?;
    let mut eklenen = 0u32;
    let mut atlanan = 0u32;

    let mut stmt = cal.prepare(
        "SELECT b.id, b.title, b.path, b.pubdate, b.isbn,
                (SELECT GROUP_CONCAT(a.name, '||')
                   FROM books_authors_link bal JOIN authors a ON a.id = bal.author
                  WHERE bal.book = b.id),
                (SELECT p.name
                   FROM books_publishers_link bpl JOIN publishers p ON p.id = bpl.publisher
                  WHERE bpl.book = b.id LIMIT 1),
                (SELECT GROUP_CONCAT(t.name, '||')
                   FROM books_tags_link btl JOIN tags t ON t.id = btl.tag
                  WHERE btl.book = b.id),
                (SELECT r.rating
                   FROM books_ratings_link brl JOIN ratings r ON r.id = brl.rating
                  WHERE brl.book = b.id LIMIT 1),
                (SELECT c.text FROM comments c WHERE c.book = b.id LIMIT 1),
                (SELECT d.name || '.' || LOWER(d.format)
                   FROM data d WHERE d.book = b.id
                  ORDER BY CASE LOWER(d.format) WHEN 'epub' THEN 0 WHEN 'pdf' THEN 1 ELSE 2 END
                  LIMIT 1),
                (SELECT LOWER(d.format)
                   FROM data d WHERE d.book = b.id
                  ORDER BY CASE LOWER(d.format) WHEN 'epub' THEN 0 WHEN 'pdf' THEN 1 ELSE 2 END
                  LIMIT 1)
         FROM books b",
    )?;

    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, Option<String>>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, Option<String>>(5)?,
            r.get::<_, Option<String>>(6)?,
            r.get::<_, Option<String>>(7)?,
            r.get::<_, Option<i64>>(8)?,
            r.get::<_, Option<String>>(9)?,
            r.get::<_, Option<String>>(10)?,
            r.get::<_, Option<String>>(11)?,
        ))
    })?;

    for row in rows.flatten() {
        let (baslik, rel_path, pubdate, isbn, yazarlar_raw, yayinevi, turler_raw,
             rating_10, aciklama_html, dosya_ad, format_raw) = row;

        let kitap_klasor = calibre_klasor.join(&rel_path);
        let dosya_yolu = dosya_ad
            .map(|ad| kitap_klasor.join(ad))
            .filter(|p| p.exists())
            .map(|p| p.to_string_lossy().into_owned());

        let dosya_turu = match format_raw.as_deref() {
            Some("epub") => "epub",
            Some("pdf")  => "pdf",
            _ => if dosya_yolu.is_some() { "epub" } else { "basili" },
        };

        // Aynı dosya yolu veya dosyasız aynı başlık zaten varsa atla
        let var_mi: bool = if let Some(ref yol) = dosya_yolu {
            db::with_conn(|conn| {
                let c: i64 = conn
                    .query_row("SELECT COUNT(*) FROM kitaplar WHERE dosya_yolu = ?1", params![yol], |r| r.get(0))
                    .unwrap_or(0);
                Ok(c > 0)
            })
            .unwrap_or(false)
        } else {
            db::with_conn(|conn| {
                let c: i64 = conn
                    .query_row(
                        "SELECT COUNT(*) FROM kitaplar WHERE dosya_yolu IS NULL AND LOWER(baslik) = LOWER(?1)",
                        params![baslik.trim()],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                Ok(c > 0)
            })
            .unwrap_or(false)
        };
        if var_mi {
            atlanan += 1;
            continue;
        }

        // Kapak kopyala
        let mut kapak_dosya: Option<String> = None;
        let mut sirt_rengi: Option<String> = None;
        let cal_kapak = kitap_klasor.join("cover.jpg");
        if cal_kapak.exists() {
            let yeni_ad = format!("{}.jpg", Uuid::new_v4());
            let hedef = covers_dir.join(&yeni_ad);
            if fs::copy(&cal_kapak, &hedef).is_ok() {
                sirt_rengi = kapak_baskin_renk(&hedef);
                kapak_dosya = Some(yeni_ad);
            }
        }

        let yazar_json = yazarlar_raw.and_then(|s| {
            let v: Vec<String> = s.split("||").map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect();
            if v.is_empty() { None } else { serde_json::to_string(&v).ok() }
        });
        let tur_json = turler_raw.and_then(|s| {
            let ham: Vec<String> = s.split("||").map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect();
            let v = crate::metin::tur_cevirisi::tur_cevir_ve_filtrele(ham);
            if v.is_empty() { None } else { serde_json::to_string(&v).ok() }
        });

        let yayin_tarihi = pubdate.and_then(|d| {
            let yil = d.trim().get(0..4)?;
            if yil == "0101" { None } else { Some(yil.to_owned()) }
        });

        // Calibre puanları 0..10 (2'şerli adım) -> 0..5 ölçeği
        let puan = rating_10.filter(|&r| r > 0).map(|r| (r as f64) / 2.0);
        let aciklama = aciklama_html.and_then(|h| crate::metin::temizleme::aciklama_duzelt(&h));
        let dosya_hash = dosya_yolu
            .as_deref()
            .and_then(|y| scanner::compute_hash(Path::new(y)).ok());

        let degisen = db::with_conn(|conn| {
            let n = conn.execute(
                "INSERT OR IGNORE INTO kitaplar
                 (dosya_yolu, dosya_turu, dosya_hash, baslik, yazar, isbn, yayinevi,
                  yayin_tarihi, tur, puan, aciklama, kapak_dosya, sirt_rengi, kaynak_adi)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,'Calibre')",
                params![
                    dosya_yolu, dosya_turu, dosya_hash, baslik.trim(), yazar_json,
                    isbn.filter(|s| !s.trim().is_empty()), yayinevi, yayin_tarihi,
                    tur_json, puan, aciklama, kapak_dosya, sirt_rengi
                ],
            )?;
            Ok(n)
        })?;
        if degisen > 0 {
            eklenen += 1;
        } else {
            atlanan += 1;
        }
    }

    Ok(CalibreAktarimSonucu { eklenen, atlanan })
}

/// EKDG Libris kataloğunu Calibre'nin doğrudan okuyabileceği
/// `Yazar/Kitap (ID)/` + `metadata.opf` + `cover.jpg` klasör yapısında dışa aktarır.
pub fn calibre_disa_aktar(hedef_klasor: &Path) -> Result<CalibreAktarimSonucu> {
    fs::create_dir_all(hedef_klasor)?;
    let covers_dir = app_dirs::get_covers_dir()?;

    let kitaplar: Vec<(i64, String, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>)> =
        db::with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, baslik, yazar, yayinevi, yayin_tarihi, dil, isbn, aciklama, kapak_dosya, dosya_yolu
                 FROM kitaplar",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((
                        r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?,
                        r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?,
                    ))
                })?
                .filter_map(|r| r.ok())
                .collect();
            Ok(rows)
        })?;

    let mut eklenen = 0u32;
    for (id, baslik, yazar_raw, yayinevi, yil, dil, isbn, aciklama, kapak_raw, dosya_yolu) in kitaplar {
        let yazarlar: Vec<String> = yazar_raw
            .as_deref()
            .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
            .unwrap_or_default();
        let ilk_yazar = yazarlar.first().map(|s| s.as_str()).unwrap_or("Bilinmeyen");

        let klasor = hedef_klasor
            .join(dosya_adi_guvenli(ilk_yazar))
            .join(format!("{} ({id})", dosya_adi_guvenli(&baslik)));
        fs::create_dir_all(&klasor)?;

        let mut opf = String::from(
            "<?xml version='1.0' encoding='utf-8'?>\n<package xmlns=\"http://www.idpf.org/2007/opf\" version=\"2.0\">\n  <metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:opf=\"http://www.idpf.org/2007/opf\">\n",
        );
        opf.push_str(&format!("    <dc:title>{}</dc:title>\n", xml_escape(&baslik)));
        for y in &yazarlar {
            opf.push_str(&format!("    <dc:creator opf:role=\"aut\">{}</dc:creator>\n", xml_escape(y)));
        }
        if let Some(ref pub_n) = yayinevi {
            opf.push_str(&format!("    <dc:publisher>{}</dc:publisher>\n", xml_escape(pub_n)));
        }
        if let Some(ref d) = yil {
            opf.push_str(&format!("    <dc:date>{}</dc:date>\n", xml_escape(d)));
        }
        if let Some(ref l) = dil {
            opf.push_str(&format!("    <dc:language>{}</dc:language>\n", xml_escape(l)));
        }
        if let Some(ref i) = isbn {
            opf.push_str(&format!("    <dc:identifier opf:scheme=\"ISBN\">{}</dc:identifier>\n", xml_escape(i)));
        }
        if let Some(ref desc) = aciklama {
            opf.push_str(&format!("    <dc:description>{}</dc:description>\n", xml_escape(desc)));
        }
        opf.push_str("  </metadata>\n</package>\n");
        fs::write(klasor.join("metadata.opf"), opf)?;

        if let Some(ref kd) = kapak_raw {
            let src = if Path::new(kd).is_absolute() { PathBuf::from(kd) } else { covers_dir.join(kd) };
            if src.exists() {
                let _ = fs::copy(&src, klasor.join("cover.jpg"));
            }
        }
        if let Some(ref dy) = dosya_yolu {
            let src = Path::new(dy);
            if src.exists() {
                if let Some(name) = src.file_name() {
                    let _ = fs::copy(src, klasor.join(name));
                }
            }
        }
        eklenen += 1;
    }

    Ok(CalibreAktarimSonucu { eklenen, atlanan: 0 })
}
