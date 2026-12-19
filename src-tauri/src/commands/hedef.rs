use std::{collections::HashMap, fs, path::Path};

use rusqlite::params;
use serde::Serialize;

use crate::{calibre::{self, CalibreAktarimSonucu}, db};

#[derive(Debug, Clone, Serialize)]
pub struct OkunanOzet {
    pub id:            i64,
    pub baslik:        String,
    pub yazar:         String,
    pub okunma_tarihi: Option<String>,
    pub sayfa_sayisi:  Option<i64>,
    pub puan:          Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OkumaHedefiVerisi {
    pub yil:           i32,
    pub hedef_kitap:   i64,
    pub okunan_yil:    i64,
    pub toplam_okunan: i64,
    pub okunan_sayfa:  i64,
    pub aylik_dagilim: Vec<i64>, // 12 ay
    pub son_okunanlar: Vec<OkunanOzet>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GoodreadsAktarimSonucu {
    pub eklenen:    u32,
    pub guncellenen: u32,
}

#[tauri::command]
pub fn get_okuma_hedefi(yil: i32) -> Result<OkumaHedefiVerisi, String> {
    let yil_onek = format!("{yil}-");

    db::with_conn(|conn| {
        let hedef_kitap: i64 = conn
            .query_row(
                "SELECT hedef_kitap FROM okuma_hedefleri WHERE yil = ?1",
                params![yil],
                |r| r.get(0),
            )
            .unwrap_or(24);

        let toplam_okunan: i64 = conn
            .query_row("SELECT COUNT(*) FROM kitaplar WHERE okundu = 1", [], |r| r.get(0))
            .unwrap_or(0);

        let mut stmt = conn.prepare(
            "SELECT id, baslik, yazar, okunma_tarihi, guncelleme_tarihi, sayfa_sayisi, puan
             FROM kitaplar
             WHERE okundu = 1
             ORDER BY COALESCE(okunma_tarihi, guncelleme_tarihi, eklenme_tarihi) DESC",
        )?;

        let mut aylik = vec![0i64; 12];
        let mut okunan_yil = 0i64;
        let mut okunan_sayfa = 0i64;
        let mut son_okunanlar = Vec::new();

        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<i64>>(5)?,
                r.get::<_, Option<f64>>(6)?,
            ))
        })?;

        for row in rows.flatten() {
            let (id, baslik, yazar_raw, okunma_tarihi, guncelleme, sayfa, puan) = row;
            let tarih = okunma_tarihi.clone().or(guncelleme);
            let bu_yil = tarih.as_deref().map(|t| t.starts_with(&yil_onek)).unwrap_or(false);
            if bu_yil {
                okunan_yil += 1;
                if let Some(s) = sayfa {
                    if s > 0 && s < 20_000 {
                        okunan_sayfa += s;
                    }
                }
                if let Some(ay_str) = tarih.as_deref().and_then(|t| t.get(5..7)) {
                    if let Ok(ay) = ay_str.parse::<usize>() {
                        if (1..=12).contains(&ay) {
                            aylik[ay - 1] += 1;
                        }
                    }
                }
            }
            if son_okunanlar.len() < 24 && (bu_yil || okunma_tarihi.is_none()) {
                let yazar = yazar_raw
                    .as_deref()
                    .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
                    .map(|v| v.join(", "))
                    .unwrap_or_default();
                son_okunanlar.push(OkunanOzet {
                    id,
                    baslik,
                    yazar,
                    okunma_tarihi: tarih.and_then(|t| t.get(0..10).map(|s| s.to_owned())),
                    sayfa_sayisi: sayfa,
                    puan,
                });
            }
        }

        Ok(OkumaHedefiVerisi {
            yil,
            hedef_kitap,
            okunan_yil,
            toplam_okunan,
            okunan_sayfa,
            aylik_dagilim: aylik,
            son_okunanlar,
        })
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn okuma_hedefi_kaydet(yil: i32, hedef_kitap: i64) -> Result<(), String> {
    let guvenli = hedef_kitap.clamp(1, 5000);
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO okuma_hedefleri (yil, hedef_kitap, guncelleme_tarihi)
             VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(yil) DO UPDATE SET hedef_kitap = excluded.hedef_kitap, guncelleme_tarihi = datetime('now')",
            params![yil, guvenli],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── Goodreads CSV İçe Aktarma (RFC 4180 uyumlu ayrıştırıcı) ─────────────────

fn csv_satirlari_ayristir(icerik: &str) -> Vec<Vec<String>> {
    let temiz = icerik.trim_start_matches('\u{feff}');
    let mut satirlar = Vec::new();
    let mut satir = Vec::new();
    let mut hucre = String::new();
    let mut tirnak = false;
    let mut chars = temiz.chars().peekable();

    while let Some(c) = chars.next() {
        if tirnak {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    hucre.push('"');
                } else {
                    tirnak = false;
                }
            } else {
                hucre.push(c);
            }
        } else {
            match c {
                '"' => tirnak = true,
                ',' => {
                    satir.push(hucre.trim().to_owned());
                    hucre.clear();
                }
                '\r' => {}
                '\n' => {
                    satir.push(hucre.trim().to_owned());
                    hucre.clear();
                    if satir.iter().any(|s| !s.is_empty()) {
                        satirlar.push(std::mem::take(&mut satir));
                    } else {
                        satir.clear();
                    }
                }
                _ => hucre.push(c),
            }
        }
    }
    if !hucre.is_empty() || !satir.is_empty() {
        satir.push(hucre.trim().to_owned());
        satirlar.push(satir);
    }
    satirlar
}

fn goodreads_isbn_temizle(raw: &str) -> Option<String> {
    let d: String = raw.chars().filter(|c| c.is_ascii_digit() || *c == 'X' || *c == 'x').collect();
    if d.len() == 10 || d.len() == 13 { Some(d.to_uppercase()) } else { None }
}

fn goodreads_tarih_temizle(raw: &str) -> Option<String> {
    let s = raw.trim().replace('/', "-");
    let ilk10: String = s.chars().take(10).collect();
    if ilk10.chars().count() == 10 && ilk10.chars().take(4).all(|c| c.is_ascii_digit()) {
        Some(ilk10)
    } else {
        None
    }
}

#[tauri::command]
pub async fn goodreads_csv_ice_aktar(csv_yol: String) -> Result<GoodreadsAktarimSonucu, String> {
    tokio::task::spawn_blocking(move || -> Result<GoodreadsAktarimSonucu, String> {
        let icerik = fs::read_to_string(&csv_yol).map_err(|e| format!("CSV okunamadı: {e}"))?;
        let satirlar = csv_satirlari_ayristir(&icerik);
        if satirlar.len() < 2 {
            return Err("CSV dosyasında aktarılacak kayıt bulunamadı".to_owned());
        }

        let basliklar: HashMap<String, usize> = satirlar[0]
            .iter()
            .enumerate()
            .map(|(i, h)| (h.trim().to_lowercase(), i))
            .collect();

        let al = |row: &[String], col: &str| -> String {
            basliklar
                .get(col)
                .and_then(|&i| row.get(i))
                .cloned()
                .unwrap_or_default()
        };

        let mut eklenen = 0u32;
        let mut guncellenen = 0u32;

        db::with_conn(|conn| {
            for row in &satirlar[1..] {
                let title = al(row, "title");
                if title.trim().is_empty() {
                    continue;
                }
                let author = al(row, "author");
                let isbn13 = goodreads_isbn_temizle(&al(row, "isbn13"));
                let isbn = goodreads_isbn_temizle(&al(row, "isbn"));
                let publisher = {
                    let p = al(row, "publisher");
                    if p.is_empty() { None } else { Some(p) }
                };
                let pages = al(row, "number of pages").parse::<i64>().ok().filter(|&n| n > 0);
                let year = {
                    let y = al(row, "year published");
                    let oy = al(row, "original publication year");
                    if !y.is_empty() { Some(y) } else if !oy.is_empty() { Some(oy) } else { None }
                };
                let avg_rating = al(row, "average rating").parse::<f64>().ok().filter(|&r| r > 0.0);
                let shelf = al(row, "exclusive shelf").to_lowercase();
                let okundu = shelf == "read";
                let date_read = goodreads_tarih_temizle(&al(row, "date read"));
                let shelves = al(row, "bookshelves");
                let ham_turler: Vec<String> = shelves
                    .split(',')
                    .map(|s| s.trim().replace('-', " "))
                    .filter(|s| !s.is_empty() && s != "to read" && s != "currently reading" && s != "read")
                    .collect();
                let tur_vec = crate::metin::tur_cevirisi::tur_cevir_ve_filtrele(ham_turler);
                let tur_json = if tur_vec.is_empty() { None } else { serde_json::to_string(&tur_vec).ok() };
                let yazar_json = if author.trim().is_empty() {
                    None
                } else {
                    serde_json::to_string(&vec![author.trim().to_owned()]).ok()
                };

                // Önce mevcut kitapla başlık veya ISBN üzerinden eşleşmeyi dene
                let mevcut_id: Option<i64> = conn
                    .query_row(
                        "SELECT id FROM kitaplar
                         WHERE LOWER(TRIM(baslik)) = LOWER(TRIM(?1))
                            OR (?2 IS NOT NULL AND (isbn13 = ?2 OR isbn = ?2))
                         LIMIT 1",
                        params![title, isbn13.as_deref().or(isbn.as_deref())],
                        |r| r.get(0),
                    )
                    .ok();

                if let Some(id) = mevcut_id {
                    conn.execute(
                        "UPDATE kitaplar SET
                            okundu = CASE WHEN ?1 = 1 THEN 1 ELSE okundu END,
                            okunma_tarihi = COALESCE(?2, okunma_tarihi),
                            puan = COALESCE(puan, ?3),
                            sayfa_sayisi = COALESCE(sayfa_sayisi, ?4),
                            yayinevi = COALESCE(yayinevi, ?5),
                            yayin_tarihi = COALESCE(yayin_tarihi, ?6),
                            isbn13 = COALESCE(isbn13, ?7),
                            guncelleme_tarihi = datetime('now')
                         WHERE id = ?8",
                        params![okundu as i32, date_read, avg_rating, pages, publisher, year, isbn13, id],
                    )?;
                    guncellenen += 1;
                } else {
                    conn.execute(
                        "INSERT INTO kitaplar
                         (dosya_turu, baslik, yazar, isbn, isbn13, yayinevi, yayin_tarihi,
                          sayfa_sayisi, tur, puan, okundu, okunma_tarihi, kaynak_adi)
                         VALUES ('basili', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'Goodreads')",
                        params![
                            title.trim(), yazar_json, isbn, isbn13, publisher, year,
                            pages, tur_json, avg_rating, okundu as i32, date_read
                        ],
                    )?;
                    eklenen += 1;
                }
            }
            Ok(())
        })
        .map_err(|e| e.to_string())?;

        Ok(GoodreadsAktarimSonucu { eklenen, guncellenen })
    })
    .await
    .map_err(|e| e.to_string())?
}

// ─── Calibre Tauri komutları ─────────────────────────────────────────────────

#[tauri::command]
pub async fn calibre_kutuphane_ice_aktar(calibre_klasor: String) -> Result<CalibreAktarimSonucu, String> {
    tokio::task::spawn_blocking(move || calibre::calibre_ice_aktar(Path::new(&calibre_klasor)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn calibre_kutuphane_disa_aktar(hedef_klasor: String) -> Result<CalibreAktarimSonucu, String> {
    tokio::task::spawn_blocking(move || calibre::calibre_disa_aktar(Path::new(&hedef_klasor)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn goodreads_csv_parse_testi() {
        let csv = "Book Id,Title,Author,ISBN,ISBN13,My Rating,Average Rating,Publisher,Number of Pages,Year Published,Date Read,Exclusive Shelf,Bookshelves\n\
1,\"Suç ve Ceza\",\"Fyodor Dostoyevski\",=\"\"\"975458902X\"\"\",=\"\"\"9789754589023\"\"\",5,4.27,\"İş Bankası, Kültür\",687,1866,2026/03/14,read,\"klasik, rus-edebiyati\"\n";
        let rows = csv_satirlari_ayristir(csv);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[1][1], "Suç ve Ceza");
        assert_eq!(rows[1][7], "İş Bankası, Kültür");
        assert_eq!(goodreads_isbn_temizle(&rows[1][4]).as_deref(), Some("9789754589023"));
        assert_eq!(goodreads_tarih_temizle(&rows[1][10]).as_deref(), Some("2026-03-14"));
    }
}
