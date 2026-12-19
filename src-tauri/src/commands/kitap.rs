use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::{
    app_dirs,
    commands::kutuphane::shared_http_client,
    db,
    dosya_yazici::{self, DosyaMetaYazGirdi},
    epub,
    model::{AramaParametreleri, KitapMeta},
    pdf,
    plugins::metadata,
    scanner,
    settings,
};

// ─── Veri tipleri ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KitapSatir {
    pub id:           i64,
    pub baslik:       String,
    pub yazar:        Vec<String>,
    pub dosya_turu:   String,
    pub kapak_dosya:  Option<String>,
    pub sirt_rengi:   Option<String>,
    pub yayinevi:     Option<String>,
    pub yayin_tarihi: Option<String>,
    pub sayfa_sayisi: Option<i64>,
    pub dil:          Option<String>,
    pub tur:          Vec<String>,
    pub puan:         Option<f64>,
    pub okundu:       bool,
    pub favori:       bool,
    pub kaynak:       Option<String>,
    pub dosya_yolu:   Option<String>,
    pub esleme_grubu: Option<String>,
    pub isbn:         Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KitapDetay {
    #[serde(flatten)]
    pub temel:        KitapSatir,
    pub aciklama:     Option<String>,
    pub isbn13:       Option<String>,
    pub cevirmen:     Option<String>,
    pub ozgun_ad:     Option<String>,
    pub seri:         Option<String>,
    pub seri_no:      Option<f64>,
    pub oy_sayisi:    Option<i64>,
    pub notlar:       Option<String>,
    pub kaynak_url:   Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KitapFiltre {
    pub arama:      Option<String>,
    pub tur:        Option<String>,
    pub dil:        Option<String>,
    pub okundu:     Option<bool>,
    pub favori:     Option<bool>,
    pub dosya_turu: Option<String>,
}

// ─── Yardımcılar ─────────────────────────────────────────────────────────────

fn parse_json_vec(s: Option<String>) -> Vec<String> {
    match s {
        None => Vec::new(),
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Vec::new();
            }
            if let Ok(v) = serde_json::from_str::<Vec<String>>(trimmed) {
                return v;
            }
            // Eski taramalardan kalan düz metin yazar/tür kayıtlarına tolerans
            trimmed
                .split(|c| c == ';' || c == ',')
                .map(|t| t.trim().to_owned())
                .filter(|t| !t.is_empty())
                .collect()
        }
    }
}

/// Filtre koşullarını WHERE SQL + params vektörüne dönüştürür.
/// rusqlite parametrik bağlama için (String, owned) döner.
fn filtre_sql(filtre: &Option<KitapFiltre>) -> (String, Vec<String>) {
    let mut koşullar: Vec<String> = Vec::new();
    let mut degerler: Vec<String> = Vec::new();

    if let Some(f) = filtre {
        if let Some(ref ara) = f.arama {
            let temiz = ara.trim();
            if !temiz.is_empty() {
                // FTS5 tam metin indeksi + güvenli LIKE eşleşmesi (ISBN ve Türkçe karakterler dahil)
                let fts_terim: String = temiz
                    .split_whitespace()
                    .map(|w| {
                        let s: String = w.chars().filter(|c| c.is_alphanumeric()).collect();
                        if s.is_empty() { String::new() } else { format!("{s}*") }
                    })
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join(" ");
                if !fts_terim.is_empty() {
                    koşullar.push(
                        "(id IN (SELECT rowid FROM kitaplar_fts WHERE kitaplar_fts MATCH ?) OR baslik LIKE ? OR yazar LIKE ?)".to_owned(),
                    );
                    let pat = format!("%{temiz}%");
                    degerler.push(fts_terim);
                    degerler.push(pat.clone());
                    degerler.push(pat);
                } else {
                    koşullar.push("(baslik LIKE ? OR yazar LIKE ?)".to_owned());
                    let pat = format!("%{temiz}%");
                    degerler.push(pat.clone());
                    degerler.push(pat);
                }
            }
        }
        if let Some(ref t) = f.tur {
            koşullar.push("tur LIKE ?".to_owned());
            degerler.push(format!("%{t}%"));
        }
        if let Some(ref d) = f.dil {
            koşullar.push("dil = ?".to_owned());
            degerler.push(d.clone());
        }
        if let Some(ok) = f.okundu {
            koşullar.push("okundu = ?".to_owned());
            degerler.push((ok as i32).to_string());
        }
        if let Some(fav) = f.favori {
            koşullar.push("favori = ?".to_owned());
            degerler.push((fav as i32).to_string());
        }
        if let Some(ref dt) = f.dosya_turu {
            koşullar.push("dosya_turu = ?".to_owned());
            degerler.push(dt.clone());
        }
    }

    let where_clause = if koşullar.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", koşullar.join(" AND "))
    };

    (where_clause, degerler)
}

fn siralama_sql(siralama: &Option<String>) -> &'static str {
    match siralama.as_deref() {
        Some("baslik_asc")         => "ORDER BY baslik COLLATE NOCASE ASC",
        Some("baslik_desc")        => "ORDER BY baslik COLLATE NOCASE DESC",
        Some("yazar_asc")          => "ORDER BY yazar COLLATE NOCASE ASC",
        Some("yazar_desc")         => "ORDER BY yazar COLLATE NOCASE DESC",
        Some("yayinevi_asc")       => "ORDER BY yayinevi COLLATE NOCASE ASC",
        Some("yayinevi_desc")      => "ORDER BY yayinevi COLLATE NOCASE DESC",
        Some("yayin_tarihi_asc")   => "ORDER BY yayin_tarihi ASC NULLS LAST",
        Some("yayin_tarihi_desc")  => "ORDER BY yayin_tarihi DESC NULLS LAST",
        Some("sayfa_sayisi_asc")   => "ORDER BY sayfa_sayisi ASC NULLS LAST",
        Some("sayfa_sayisi_desc")  => "ORDER BY sayfa_sayisi DESC NULLS LAST",
        Some("dil_asc")            => "ORDER BY dil COLLATE NOCASE ASC NULLS LAST",
        Some("dil_desc")           => "ORDER BY dil COLLATE NOCASE DESC NULLS LAST",
        Some("puan_asc")           => "ORDER BY puan ASC NULLS LAST",
        Some("puan_desc")          => "ORDER BY puan DESC NULLS LAST",
        Some("dosya_turu_asc")     => "ORDER BY dosya_turu ASC",
        Some("dosya_turu_desc")    => "ORDER BY dosya_turu DESC",
        Some("okundu_asc")         => "ORDER BY okundu ASC",
        Some("okundu_desc")        => "ORDER BY okundu DESC",
        Some("tarih_asc")          => "ORDER BY eklenme_tarihi ASC",
        Some("tarih_desc")         => "ORDER BY eklenme_tarihi DESC",
        _                          => "ORDER BY eklenme_tarihi DESC",
    }
}

// ─── Tauri komutları ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_kitaplar(
    filtre:   Option<KitapFiltre>,
    siralama: Option<String>,
    limit:    Option<i64>,
    offset:   Option<i64>,
) -> Result<Vec<KitapSatir>, String> {
    // covers_dir önceden alınır; closure içinde referans olarak yakalanır
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;

    let (where_clause, degerler) = filtre_sql(&filtre);
    let order_clause = siralama_sql(&siralama);
    let limit_val  = limit.unwrap_or(500_000);
    let offset_val = offset.unwrap_or(0);

    let sql = format!(
        "SELECT id, baslik, yazar, dosya_turu, kapak_dosya, sirt_rengi,
                yayinevi, yayin_tarihi, sayfa_sayisi, dil, tur, puan, okundu, favori,
                kaynak_adi, dosya_yolu, esleme_grubu, isbn
         FROM kitaplar
         {where_clause}
         {order_clause}
         LIMIT {limit_val} OFFSET {offset_val}"
    );

    db::with_conn(|conn| {
        let mut stmt = conn.prepare(&sql).map_err(|e| anyhow::anyhow!(e))?;
        let rusqlite_params: Vec<rusqlite::types::Value> = degerler
            .iter()
            .map(|s| rusqlite::types::Value::Text(s.clone()))
            .collect();

        let rows = stmt
            .query_map(rusqlite::params_from_iter(rusqlite_params.iter()), |row| {
                // DB'de sadece dosya adı var → tam yola genişlet
                let kapak_raw: Option<String> = row.get(4)?;
                let kapak_dosya = kapak_raw.map(|f| {
                    let p = std::path::Path::new(&f);
                    if p.is_absolute() { f } else { covers_dir.join(&f).to_string_lossy().into_owned() }
                });

                Ok(KitapSatir {
                    id:           row.get(0)?,
                    baslik:       row.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    yazar:        parse_json_vec(row.get(2)?),
                    dosya_turu:   row.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    kapak_dosya,
                    sirt_rengi:   row.get(5)?,
                    yayinevi:     row.get(6)?,
                    yayin_tarihi: row.get(7)?,
                    sayfa_sayisi: row.get(8)?,
                    dil:          row.get(9)?,
                    tur:          parse_json_vec(row.get(10)?),
                    puan:         row.get(11)?,
                    okundu:       row.get::<_, i64>(12)? != 0,
                    favori:       row.get::<_, i64>(13)? != 0,
                    kaynak:       row.get(14)?,
                    dosya_yolu:   row.get(15)?,
                    esleme_grubu: row.get(16)?,
                    isbn:         row.get(17)?,
                })
            })
            .map_err(|e| anyhow::anyhow!(e))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_kitap_sayisi(filtre: Option<KitapFiltre>) -> Result<i64, String> {
    let (where_clause, degerler) = filtre_sql(&filtre);
    let sql = format!("SELECT COUNT(*) FROM kitaplar {where_clause}");

    db::with_conn(|conn| {
        let mut stmt = conn.prepare(&sql).map_err(|e| anyhow::anyhow!(e))?;
        let rusqlite_params: Vec<rusqlite::types::Value> = degerler
            .iter()
            .map(|s| rusqlite::types::Value::Text(s.clone()))
            .collect();
        let n: i64 = stmt
            .query_row(rusqlite::params_from_iter(rusqlite_params.iter()), |row| {
                row.get(0)
            })
            .map_err(|e| anyhow::anyhow!(e))?;
        Ok(n)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_kitap_detay(id: i64) -> Result<KitapDetay, String> {
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    db::with_conn(|conn| {
        let row = conn
            .query_row(
                "SELECT id, baslik, yazar, dosya_turu, kapak_dosya, sirt_rengi,
                        yayinevi, yayin_tarihi, sayfa_sayisi, dil, tur, puan, okundu, favori,
                        kaynak_adi, dosya_yolu, esleme_grubu,
                        aciklama, isbn, cevirmen, ozgun_ad, seri, seri_no, oy_sayisi,
                        notlar, kaynak_url, isbn13
                 FROM kitaplar WHERE id = ?1",
                params![id],
                |r| {
                    let kapak_raw: Option<String> = r.get(4)?;
                    let kapak_dosya = kapak_raw.map(|f| {
                        let p = std::path::Path::new(&f);
                        if p.is_absolute() { f } else { covers_dir.join(&f).to_string_lossy().into_owned() }
                    });
                    Ok(KitapDetay {
                        temel: KitapSatir {
                            id:           r.get(0)?,
                            baslik:       r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                            yazar:        parse_json_vec(r.get(2)?),
                            dosya_turu:   r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                            kapak_dosya,
                            sirt_rengi:   r.get(5)?,
                            yayinevi:     r.get(6)?,
                            yayin_tarihi: r.get(7)?,
                            sayfa_sayisi: r.get(8)?,
                            dil:          r.get(9)?,
                            tur:          parse_json_vec(r.get(10)?),
                            puan:         r.get(11)?,
                            okundu:       r.get::<_, i64>(12)? != 0,
                            favori:       r.get::<_, i64>(13)? != 0,
                            kaynak:       r.get(14)?,
                            dosya_yolu:   r.get(15)?,
                            esleme_grubu: r.get(16)?,
                            isbn:         r.get(18)?,
                        },
                        aciklama:     r.get(17)?,
                        cevirmen:     r.get(19)?,
                        ozgun_ad:     r.get(20)?,
                        seri:         r.get(21)?,
                        seri_no:      r.get(22)?,
                        oy_sayisi:    r.get(23)?,
                        notlar:       r.get(24)?,
                        kaynak_url:   r.get(25)?,
                        isbn13:       r.get(26)?,
                    })
                },
            )
            .map_err(|e| anyhow::anyhow!(e))?;
        Ok(row)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kitap_notlar_guncelle(id: i64, notlar: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET notlar = ?1, guncelleme_tarihi = datetime('now') WHERE id = ?2",
            params![notlar, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kitap_okundu_guncelle(id: i64, okundu: bool) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar
             SET okundu = ?1,
                 okunma_tarihi = CASE WHEN ?1 != 0 THEN COALESCE(okunma_tarihi, datetime('now')) ELSE NULL END,
                 guncelleme_tarihi = datetime('now')
             WHERE id = ?2",
            params![okundu as i32, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kitap_favori_guncelle(id: i64, favori: bool) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET favori = ?1, guncelleme_tarihi = datetime('now') WHERE id = ?2",
            params![favori as i32, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kitap_sil(id: i64) -> Result<(), String> {
    // Kapak dosya adını al
    let kapak_adi: Option<String> = db::with_conn(|conn| {
        conn.query_row(
            "SELECT kapak_dosya FROM kitaplar WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    // DB'den sil
    db::with_conn(|conn| {
        conn.execute("DELETE FROM kitaplar WHERE id = ?1", params![id])?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    // Kapak dosyasını sil (hata görmezden gel)
    if let Some(ref adi) = kapak_adi {
        if let Ok(covers_dir) = app_dirs::get_covers_dir() {
            let p = std::path::Path::new(adi);
            let tam = if p.is_absolute() { p.to_path_buf() } else { covers_dir.join(adi) };
            if tam.exists() {
                let _ = std::fs::remove_file(&tam);
            }
        }
    }

    Ok(())
}

#[tauri::command]
pub fn kitap_ac(dosya_yolu: String) -> Result<(), String> {
    std::process::Command::new("cmd")
        .args(["/C", "start", "", &dosya_yolu])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_kapak_url(kapak_dosya: String) -> Result<String, String> {
    // Mutlak yol → doğrudan döner
    let p = std::path::Path::new(&kapak_dosya);
    if p.is_absolute() {
        return Ok(format!("https://asset.localhost/{}", kapak_dosya.replace('\\', "/")));
    }

    // Göreli yol → data/covers/ altında
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    let tam_yol = covers_dir.join(&kapak_dosya);
    let yol_str = tam_yol.to_string_lossy().replace('\\', "/");
    Ok(format!("https://asset.localhost/{yol_str}"))
}

// ─── Düzenleme, Toplu Düzenleme, Filtreler ve Sırt Rengi ─────────────────────

#[derive(Debug, Clone, Deserialize)]
pub struct KitapGuncelleInput {
    pub id:           i64,
    pub baslik:       String,
    pub yazar:        Vec<String>,
    pub yayinevi:     Option<String>,
    pub cevirmen:     Option<String>,
    pub yayin_tarihi: Option<String>,
    pub sayfa_sayisi: Option<i64>,
    pub dil:          Option<String>,
    pub tur:          Vec<String>,
    pub seri:         Option<String>,
    pub seri_no:      Option<f64>,
    pub isbn:         Option<String>,
    pub isbn13:       Option<String>,
    pub ozgun_ad:     Option<String>,
    pub aciklama:     Option<String>,
    pub notlar:       Option<String>,
}

#[tauri::command]
pub fn kitap_guncelle(veri: KitapGuncelleInput) -> Result<(), String> {
    let yazar_json = serde_json::to_string(&veri.yazar).unwrap_or_else(|_| "[]".to_owned());
    let tur_json   = serde_json::to_string(&veri.tur).unwrap_or_else(|_| "[]".to_owned());

    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET
                baslik       = ?1,
                yazar        = ?2,
                yayinevi     = ?3,
                cevirmen     = ?4,
                yayin_tarihi = ?5,
                sayfa_sayisi = ?6,
                dil          = ?7,
                tur          = ?8,
                seri         = ?9,
                seri_no      = ?10,
                isbn         = ?11,
                isbn13       = ?12,
                ozgun_ad     = ?13,
                aciklama     = ?14,
                notlar       = ?15,
                meta_manuel  = 1,
                guncelleme_tarihi = datetime('now')
             WHERE id = ?16",
            params![
                veri.baslik.trim(),
                yazar_json,
                veri.yayinevi.filter(|s| !s.trim().is_empty()),
                veri.cevirmen.filter(|s| !s.trim().is_empty()),
                veri.yayin_tarihi.filter(|s| !s.trim().is_empty()),
                veri.sayfa_sayisi,
                veri.dil.filter(|s| !s.trim().is_empty()),
                tur_json,
                veri.seri.filter(|s| !s.trim().is_empty()),
                veri.seri_no,
                veri.isbn.filter(|s| !s.trim().is_empty()),
                veri.isbn13.filter(|s| !s.trim().is_empty()),
                veri.ozgun_ad.filter(|s| !s.trim().is_empty()),
                veri.aciklama.filter(|s| !s.trim().is_empty()),
                veri.notlar.filter(|s| !s.trim().is_empty()),
                veri.id,
            ],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Deserialize)]
pub struct TopluGuncelleInput {
    pub ids:      Vec<i64>,
    pub yayinevi: Option<String>,
    pub seri:     Option<String>,
    pub dil:      Option<String>,
    pub tur_ekle: Option<String>,
    pub okundu:   Option<bool>,
    pub favori:   Option<bool>,
}

#[tauri::command]
pub fn kitap_toplu_guncelle(veri: TopluGuncelleInput) -> Result<u32, String> {
    if veri.ids.is_empty() {
        return Ok(0);
    }
    let yayinevi = veri.yayinevi.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    let seri     = veri.seri.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    let dil      = veri.dil.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    let yeni_turler: Vec<String> = veri
        .tur_ekle
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .collect();

    db::with_conn(|conn| {
        let mut sayac = 0u32;
        for id in &veri.ids {
            if let Some(ref y) = yayinevi {
                conn.execute("UPDATE kitaplar SET yayinevi = ?1, meta_manuel = 1 WHERE id = ?2", params![y, id])?;
            }
            if let Some(ref s) = seri {
                conn.execute("UPDATE kitaplar SET seri = ?1, meta_manuel = 1 WHERE id = ?2", params![s, id])?;
            }
            if let Some(ref d) = dil {
                conn.execute("UPDATE kitaplar SET dil = ?1, meta_manuel = 1 WHERE id = ?2", params![d, id])?;
            }
            if let Some(ok) = veri.okundu {
                conn.execute(
                    "UPDATE kitaplar
                     SET okundu = ?1,
                         okunma_tarihi = CASE WHEN ?1 != 0 THEN COALESCE(okunma_tarihi, datetime('now')) ELSE NULL END
                     WHERE id = ?2",
                    params![ok as i32, id],
                )?;
            }
            if let Some(fav) = veri.favori {
                conn.execute("UPDATE kitaplar SET favori = ?1 WHERE id = ?2", params![fav as i32, id])?;
            }
            if !yeni_turler.is_empty() {
                let mevcut_raw: Option<String> = conn
                    .query_row("SELECT tur FROM kitaplar WHERE id = ?1", params![id], |r| r.get(0))
                    .ok()
                    .flatten();
                let mut turler = parse_json_vec(mevcut_raw);
                for t in &yeni_turler {
                    if !turler.iter().any(|m| m.eq_ignore_ascii_case(t)) {
                        turler.push(t.clone());
                    }
                }
                let json = serde_json::to_string(&turler).unwrap_or_else(|_| "[]".to_owned());
                conn.execute("UPDATE kitaplar SET tur = ?1, meta_manuel = 1 WHERE id = ?2", params![json, id])?;
            }
            conn.execute("UPDATE kitaplar SET guncelleme_tarihi = datetime('now') WHERE id = ?1", params![id])?;
            sayac += 1;
        }
        Ok(sayac)
    })
    .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize)]
pub struct FiltreSayisi {
    pub ad:   String,
    pub sayi: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct FiltreSecenekleri {
    pub turler:        Vec<FiltreSayisi>,
    pub diller:        Vec<FiltreSayisi>,
    pub dosya_turleri: Vec<FiltreSayisi>,
}

#[tauri::command]
pub fn get_filtre_secenekleri() -> Result<FiltreSecenekleri, String> {
    use std::collections::HashMap;
    db::with_conn(|conn| {
        let mut tur_map: HashMap<String, u32> = HashMap::new();
        let mut dil_map: HashMap<String, u32> = HashMap::new();
        let mut fmt_map: HashMap<String, u32> = HashMap::new();

        let mut stmt = conn.prepare("SELECT tur, dil, dosya_turu FROM kitaplar")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let turler = parse_json_vec(row.get(0)?);
            for t in turler {
                *tur_map.entry(t).or_insert(0) += 1;
            }
            if let Ok(Some(d)) = row.get::<_, Option<String>>(1) {
                let d_clean = d.trim().to_owned();
                if !d_clean.is_empty() {
                    *dil_map.entry(d_clean).or_insert(0) += 1;
                }
            }
            if let Ok(Some(f)) = row.get::<_, Option<String>>(2) {
                let f_clean = f.trim().to_lowercase();
                if !f_clean.is_empty() {
                    *fmt_map.entry(f_clean).or_insert(0) += 1;
                }
            }
        }

        let sirala = |m: HashMap<String, u32>, limit: usize| -> Vec<FiltreSayisi> {
            let mut v: Vec<FiltreSayisi> = m
                .into_iter()
                .map(|(ad, sayi)| FiltreSayisi { ad, sayi })
                .collect();
            v.sort_by(|a, b| b.sayi.cmp(&a.sayi).then_with(|| a.ad.cmp(&b.ad)));
            v.truncate(limit);
            v
        };

        Ok(FiltreSecenekleri {
            turler:        sirala(tur_map, 24),
            diller:        sirala(dil_map, 12),
            dosya_turleri: sirala(fmt_map, 6),
        })
    })
    .map_err(|e| e.to_string())
}

/// Bellekten okunan görselden zengin kitap sırtı rengi (#RRGGBB) çıkarır.
fn img_baskin_renk(img: &image::DynamicImage) -> Option<String> {
    let small = img.thumbnail(16, 16).to_rgb8();

    let mut r_sum: f64 = 0.0;
    let mut g_sum: f64 = 0.0;
    let mut b_sum: f64 = 0.0;
    let mut w_sum: f64 = 0.0;

    for px in small.pixels() {
        let r = px[0] as f64;
        let g = px[1] as f64;
        let b = px[2] as f64;
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        let sat = if max_c > 0.0 { (max_c - min_c) / max_c } else { 0.0 };
        let lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Aşırı beyaz/siyah parlamaları düşür, doygun cilt renklerine ağırlık ver
        let mut w = 0.35 + sat * 1.65;
        if lum > 235.0 || lum < 18.0 {
            w *= 0.2;
        }
        r_sum += r * w;
        g_sum += g * w;
        b_sum += b * w;
        w_sum += w;
    }

    if w_sum <= 0.0 {
        return None;
    }

    // Okunaklı bez cilt derinliği için çok açık renkleri hafifçe koyulaştır
    let mut r = r_sum / w_sum;
    let mut g = g_sum / w_sum;
    let mut b = b_sum / w_sum;
    let lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if lum > 155.0 {
        let factor = 140.0 / lum;
        r *= factor;
        g *= factor;
        b *= factor;
    }
    Some(format!(
        "#{:02X}{:02X}{:02X}",
        r.clamp(22.0, 210.0) as u8,
        g.clamp(22.0, 210.0) as u8,
        b.clamp(22.0, 210.0) as u8
    ))
}

/// Kapak görselinden zengin bir kitap sırtı rengi (#RRGGBB) çıkarır.
pub fn kapak_baskin_renk(path: &std::path::Path) -> Option<String> {
    let img = image::open(path).ok()?;
    img_baskin_renk(&img)
}

/// Ham kapak baytlarını en fazla 480x720 JPEG olarak küçültür, covers/ klasörüne yazar
/// ve baskın sırt rengini tek seferde döner (büyük kitaplıklarda WebView bellek tüketimini korur).
pub fn kapak_isle_ve_kaydet(bytes: &[u8]) -> (Option<String>, Option<String>) {
    let Ok(covers_dir) = app_dirs::get_covers_dir() else {
        return (None, None);
    };
    let dosya_adi = format!("{}.jpg", uuid::Uuid::new_v4());
    let hedef = covers_dir.join(&dosya_adi);

    if let Ok(img) = image::load_from_memory(bytes) {
        let kucuk = if img.width() > 480 || img.height() > 720 {
            img.thumbnail(480, 720)
        } else {
            img
        };
        let sirt = img_baskin_renk(&kucuk);
        let mut out = std::io::Cursor::new(Vec::new());
        if kucuk.to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).is_ok()
            && std::fs::write(&hedef, out.into_inner()).is_ok()
        {
            return (Some(dosya_adi), sirt);
        }
    }

    if std::fs::write(&hedef, bytes).is_ok() {
        let sirt = kapak_baskin_renk(&hedef);
        return (Some(dosya_adi), sirt);
    }
    (None, None)
}

/// Sırt rengi önbelleği boş olan kapaklı kitaplar için arka planda baskın renk üretir.
#[tauri::command]
pub async fn sirt_renklerini_hesapla(maksimum: Option<usize>) -> Result<u32, String> {
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    let limit = maksimum.unwrap_or(200) as i64;

    let adaylar: Vec<(i64, String)> = db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, kapak_dosya FROM kitaplar
             WHERE kapak_dosya IS NOT NULL AND (sirt_rengi IS NULL OR sirt_rengi = '')
             LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())?;

    if adaylar.is_empty() {
        return Ok(0);
    }

    let hesaplanan: Vec<(i64, String)> = tokio::task::spawn_blocking(move || {
        adaylar
            .into_iter()
            .filter_map(|(id, kapak)| {
                let p = std::path::Path::new(&kapak);
                let tam = if p.is_absolute() { p.to_path_buf() } else { covers_dir.join(&kapak) };
                kapak_baskin_renk(&tam).map(|hex| (id, hex))
            })
            .collect()
    })
    .await
    .map_err(|e| e.to_string())?;

    let sayi = hesaplanan.len() as u32;
    if !hesaplanan.is_empty() {
        db::with_conn(|conn| {
            for (id, hex) in hesaplanan {
                conn.execute(
                    "UPDATE kitaplar SET sirt_rengi = ?1 WHERE id = ?2",
                    params![hex, id],
                )?;
            }
            Ok(())
        })
        .map_err(|e| e.to_string())?;
    }

    Ok(sayi)
}

// ─── Çoklu biçim birleştirme ve red kararları ────────────────────────────────

#[tauri::command]
pub fn kitaplari_birlestir(ids: Vec<i64>) -> Result<String, String> {
    if ids.len() < 2 {
        return Err("Birleştirmek için en az iki kitap gerekir".to_owned());
    }
    let grup_id = format!("grp-{}", uuid::Uuid::new_v4());
    db::with_conn(|conn| {
        for id in &ids {
            conn.execute(
                "UPDATE kitaplar SET esleme_grubu = ?1, guncelleme_tarihi = datetime('now') WHERE id = ?2",
                params![grup_id, id],
            )?;
        }
        Ok(())
    })
    .map_err(|e| e.to_string())?;
    Ok(grup_id)
}

#[tauri::command]
pub fn kitap_gruptan_ayir(id: i64) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET esleme_grubu = NULL, guncelleme_tarihi = datetime('now') WHERE id = ?1",
            params![id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn esleme_reddet(kitap_a: i64, kitap_b: i64) -> Result<(), String> {
    let (a, b) = if kitap_a < kitap_b { (kitap_a, kitap_b) } else { (kitap_b, kitap_a) };
    db::with_conn(|conn| {
        conn.execute(
            "INSERT OR IGNORE INTO esleme_red (kitap_a, kitap_b) VALUES (?1, ?2)",
            params![a, b],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_esleme_redleri() -> Result<Vec<(i64, i64)>, String> {
    db::with_conn(|conn| {
        let rows = conn
            .prepare("SELECT kitap_a, kitap_b FROM esleme_red")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

// ─── Manuel / Matbu kitap ekleme ve dosyadan/dosyaya meta işlemleri ──────────

#[derive(Debug, Clone, Deserialize)]
pub struct YeniKitapGirdi {
    pub baslik:       String,
    pub yazar:        Option<Vec<String>>,
    pub dosya_turu:   String, // "basili" | "epub" | "pdf"
    pub dosya_yolu:   Option<String>,
    pub yayinevi:     Option<String>,
    pub cevirmen:     Option<String>,
    pub yayin_tarihi: Option<String>,
    pub sayfa_sayisi: Option<i64>,
    pub dil:          Option<String>,
    pub tur:          Option<Vec<String>>,
    pub seri:         Option<String>,
    pub seri_no:      Option<f64>,
    pub isbn:         Option<String>,
    pub puan:         Option<f64>,
    pub aciklama:     Option<String>,
    pub kapak_url:    Option<String>,
}

#[tauri::command]
pub async fn kitap_ekle_manuel(veri: YeniKitapGirdi) -> Result<i64, String> {
    let baslik = veri.baslik.trim().to_owned();
    if baslik.is_empty() {
        return Err("Kitap adı boş olamaz".to_owned());
    }

    let mut kapak_dosya: Option<String> = None;
    let mut sirt_rengi: Option<String> = None;

    // İsteğe bağlı uzak kapak URL'sini veya yerel kapak dosyasını kopyala
    if let Some(ref url) = veri.kapak_url {
        let u = url.trim().to_owned();
        let bytes: Option<Vec<u8>> = if u.starts_with("http://") || u.starts_with("https://") {
            let http = shared_http_client()?;
            tokio::task::spawn_blocking(move || -> Option<Vec<u8>> {
                let r = http.get(&u).send().ok()?;
                if !r.status().is_success() { return None; }
                r.bytes().ok().map(|b| b.to_vec())
            })
            .await
            .unwrap_or(None)
        } else if !u.is_empty() && std::path::Path::new(&u).is_file() {
            std::fs::read(&u).ok()
        } else {
            None
        };

        if let Some(data) = bytes {
            if let Ok(covers_dir) = app_dirs::get_covers_dir() {
                let ad = format!("{}.jpg", uuid::Uuid::new_v4());
                let tam = covers_dir.join(&ad);
                if std::fs::write(&tam, &data).is_ok() {
                    let tam_c = tam.clone();
                    sirt_rengi = tokio::task::spawn_blocking(move || kapak_baskin_renk(&tam_c))
                        .await
                        .ok()
                        .flatten();
                    kapak_dosya = Some(ad);
                }
            }
        }
    }

    // Dosya yolu verildiyse ve kapak henüz yoksa dosyadan çıkar
    let dosya_hash = veri
        .dosya_yolu
        .as_deref()
        .map(std::path::Path::new)
        .filter(|p| p.exists())
        .and_then(|p| scanner::compute_hash(p).ok());

    if kapak_dosya.is_none() {
        if let Some(ref yol) = veri.dosya_yolu {
            let p = std::path::PathBuf::from(yol);
            if p.exists() {
                let bytes = tokio::task::spawn_blocking(move || -> Option<Vec<u8>> {
                    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                    match ext.as_str() {
                        "epub" => epub::epub_meta_oku(&p).ok().and_then(|m| m.kapak),
                        "pdf"  => pdf::pdf_kapak_cikar(&p).ok().flatten(),
                        _      => None,
                    }
                })
                .await
                .unwrap_or(None);

                if let Some(data) = bytes {
                    if let Ok(covers_dir) = app_dirs::get_covers_dir() {
                        let ad = format!("{}.jpg", uuid::Uuid::new_v4());
                        let tam = covers_dir.join(&ad);
                        if std::fs::write(&tam, &data).is_ok() {
                            let tam_c = tam.clone();
                            sirt_rengi = tokio::task::spawn_blocking(move || kapak_baskin_renk(&tam_c))
                                .await
                                .ok()
                                .flatten();
                            kapak_dosya = Some(ad);
                        }
                    }
                }
            }
        }
    }

    let yazar_json = veri.yazar.filter(|v| !v.is_empty()).and_then(|v| serde_json::to_string(&v).ok());
    let tur_json = veri.tur.filter(|v| !v.is_empty()).and_then(|v| serde_json::to_string(&v).ok());
    let dosya_turu = match veri.dosya_turu.as_str() {
        "epub" | "pdf" | "basili" => veri.dosya_turu,
        _ => "basili".to_owned(),
    };

    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO kitaplar
             (dosya_yolu, dosya_turu, dosya_hash, baslik, yazar, yayinevi, cevirmen,
              yayin_tarihi, sayfa_sayisi, dil, tur, seri, seri_no, isbn, puan,
              aciklama, kapak_dosya, sirt_rengi, meta_manuel)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,1)",
            params![
                veri.dosya_yolu,
                dosya_turu,
                dosya_hash,
                baslik,
                yazar_json,
                veri.yayinevi,
                veri.cevirmen,
                veri.yayin_tarihi,
                veri.sayfa_sayisi,
                veri.dil,
                tur_json,
                veri.seri,
                veri.seri_no,
                veri.isbn,
                veri.puan,
                veri.aciklama,
                kapak_dosya,
                sirt_rengi,
            ],
        )?;
        Ok(conn.last_insert_rowid())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn internetten_meta_ara(
    baslik: String,
    yazar: Option<String>,
    isbn: Option<String>,
) -> Result<Option<KitapMeta>, String> {
    let http = shared_http_client()?;
    let sorgu = AramaParametreleri {
        baslik,
        yazar,
        isbn: isbn.clone(),
        isbn13: isbn,
        dil: None,
    };
    tokio::task::spawn_blocking(move || metadata::meta_cek(&sorgu, http))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn kapak_dosyadan_al(id: i64) -> Result<String, String> {
    let dosya_yolu: Option<String> = db::with_conn(|conn| {
        conn.query_row("SELECT dosya_yolu FROM kitaplar WHERE id = ?1", params![id], |r| r.get(0))
            .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    let Some(yol) = dosya_yolu else {
        return Err("Bu kitabın bağlı bir dosyası yok".to_owned());
    };
    let path = std::path::PathBuf::from(&yol);
    if !path.exists() {
        return Err("Kaynak dosya diskte bulunamadı".to_owned());
    }

    let bytes = tokio::task::spawn_blocking(move || -> Result<Option<Vec<u8>>, String> {
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        match ext.as_str() {
            "epub" => epub::epub_meta_oku(&path).map(|m| m.kapak).map_err(|e| e.to_string()),
            "pdf"  => pdf::pdf_kapak_cikar(&path).map_err(|e| e.to_string()),
            _      => Err("Desteklenmeyen dosya türü".to_owned()),
        }
    })
    .await
    .map_err(|e| e.to_string())??
    .ok_or_else(|| "Dosya içinde kapak bulunamadı".to_owned())?;

    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    let ad = format!("{}.jpg", uuid::Uuid::new_v4());
    let tam = covers_dir.join(&ad);
    std::fs::write(&tam, &bytes).map_err(|e| e.to_string())?;

    let tam_c = tam.clone();
    let sirt = tokio::task::spawn_blocking(move || kapak_baskin_renk(&tam_c))
        .await
        .ok()
        .flatten();

    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET kapak_dosya = ?1, sirt_rengi = ?2, guncelleme_tarihi = datetime('now') WHERE id = ?3",
            params![ad, sirt, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    Ok(tam.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn meta_dosyadan_al(id: i64) -> Result<(), String> {
    let dosya_yolu: Option<String> = db::with_conn(|conn| {
        conn.query_row("SELECT dosya_yolu FROM kitaplar WHERE id = ?1", params![id], |r| r.get(0))
            .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    let Some(yol) = dosya_yolu else {
        return Err("Bu kitabın bağlı bir dosyası yok".to_owned());
    };
    let path = std::path::PathBuf::from(&yol);
    if !path.exists() {
        return Err("Kaynak dosya diskte bulunamadı".to_owned());
    }

    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Başlıksız").to_owned();
    let (dosya_baslik, dosya_yazar) = scanner::dosya_adindan_baslik_yazar(&stem);

    if ext == "epub" {
        let m = tokio::task::spawn_blocking(move || epub::epub_meta_oku(&path))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;

        let baslik = m
            .baslik
            .filter(|b| !scanner::gecersiz_baslik_mi(b))
            .unwrap_or(dosya_baslik);
        let yazar_ham = m.yazar.filter(|y| !scanner::gecersiz_baslik_mi(y)).or(dosya_yazar);
        let yazar_json = yazar_ham.and_then(|y| {
            let v: Vec<String> = y.split(';').map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).collect();
            if v.is_empty() { None } else { serde_json::to_string(&v).ok() }
        });

        db::with_conn(|conn| {
            conn.execute(
                "UPDATE kitaplar SET
                    baslik       = ?1,
                    yazar        = COALESCE(?2, yazar),
                    isbn         = COALESCE(?3, isbn),
                    dil          = COALESCE(?4, dil),
                    yayinevi     = COALESCE(?5, yayinevi),
                    yayin_tarihi = COALESCE(?6, yayin_tarihi),
                    aciklama     = COALESCE(?7, aciklama),
                    cevirmen     = COALESCE(?8, cevirmen),
                    guncelleme_tarihi = datetime('now')
                 WHERE id = ?9",
                params![baslik, yazar_json, m.isbn, m.dil, m.yayinevi, m.yayin_tarihi, m.aciklama, m.duzenleyici, id],
            )?;
            Ok(())
        })
        .map_err(|e| e.to_string())?;
        Ok(())
    } else if ext == "pdf" {
        let m = tokio::task::spawn_blocking(move || pdf::pdf_meta_oku(&path))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;

        let baslik = m
            .baslik
            .filter(|b| !scanner::gecersiz_baslik_mi(b))
            .unwrap_or(dosya_baslik);
        let yazar_ham = m.yazar.filter(|y| !scanner::gecersiz_baslik_mi(y)).or(dosya_yazar);
        let yazar_json = yazar_ham.and_then(|y| {
            let v: Vec<String> = y.split(';').map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).collect();
            if v.is_empty() { None } else { serde_json::to_string(&v).ok() }
        });

        db::with_conn(|conn| {
            conn.execute(
                "UPDATE kitaplar SET
                    baslik       = ?1,
                    yazar        = COALESCE(?2, yazar),
                    yayin_tarihi = COALESCE(?3, yayin_tarihi),
                    sayfa_sayisi = COALESCE(?4, sayfa_sayisi),
                    aciklama     = COALESCE(?5, aciklama),
                    guncelleme_tarihi = datetime('now')
                 WHERE id = ?6",
                params![baslik, yazar_json, m.yayin_tarihi, m.sayfa_sayisi, m.konu, id],
            )?;
            Ok(())
        })
        .map_err(|e| e.to_string())?;
        Ok(())
    } else {
        Err("Desteklenmeyen dosya türü".to_owned())
    }
}

#[tauri::command]
pub async fn meta_dosyaya_yaz(id: i64) -> Result<String, String> {
    let detay = get_kitap_detay(id)?;
    let Some(yol) = detay.temel.dosya_yolu.clone() else {
        return Err("Matbu veya dosyasız kayda dosya yazımı yapılamaz".to_owned());
    };
    let path = std::path::PathBuf::from(&yol);
    if !path.exists() {
        return Err("Kaynak dosya diskte bulunamadı".to_owned());
    }

    let yedek_al = settings::get_setting("dosya_yaz_yedek_al")
        .ok()
        .flatten()
        .map(|v| v != "false")
        .unwrap_or(true);

    let kapak_bytes = detay
        .temel
        .kapak_dosya
        .as_deref()
        .and_then(|p| std::fs::read(p).ok());

    let girdi = DosyaMetaYazGirdi {
        baslik:       detay.temel.baslik,
        yazarlar:     detay.temel.yazar,
        yayinevi:     detay.temel.yayinevi,
        yayin_tarihi: detay.temel.yayin_tarihi,
        dil:          detay.temel.dil,
        isbn:         detay.isbn13.or(detay.temel.isbn),
        turler:       detay.temel.tur,
        aciklama:     detay.aciklama,
        kapak_bytes,
    };

    let path_c = path.clone();
    tokio::task::spawn_blocking(move || dosya_yazici::kitap_dosyaya_yaz(&path_c, &girdi, yedek_al))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;

    // Dosya hash'ini güncelle ki tarayıcı bunu harici değişiklik sanmasın
    if let Ok(yeni_hash) = scanner::compute_hash(&path) {
        let _ = db::with_conn(|conn| {
            conn.execute("UPDATE kitaplar SET dosya_hash = ?1 WHERE id = ?2", params![yeni_hash, id])?;
            Ok(())
        });
    }

    Ok(if yedek_al {
        "Meta veri dosyaya yazıldı (.bak yedeği oluşturuldu)".to_owned()
    } else {
        "Meta veri dosyaya yazıldı".to_owned()
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KapakAdayi {
    pub kaynak: String,
    pub url:    String,
    pub baslik: String,
}

/// Bilgisayardan seçilen yerel bir görseli (.jpg/.png/.webp) kitabın kapağı olarak kaydeder.
#[tauri::command]
pub async fn kapak_yerelden_ayarla(id: i64, gorsel_yolu: String) -> Result<String, String> {
    let bytes = tokio::task::spawn_blocking(move || std::fs::read(&gorsel_yolu))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Görsel okunamadı: {e}"))?;

    let (kapak_dosya, sirt_rengi) = tokio::task::spawn_blocking(move || kapak_isle_ve_kaydet(&bytes))
        .await
        .map_err(|e| e.to_string())?;

    let Some(ad) = kapak_dosya else {
        return Err("Görsel işlenemedi".to_owned());
    };

    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET kapak_dosya = ?1, sirt_rengi = COALESCE(?2, sirt_rengi), guncelleme_tarihi = datetime('now') WHERE id = ?3",
            params![ad, sirt_rengi, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    Ok(covers_dir.join(&ad).to_string_lossy().into_owned())
}

/// Kullanıcının kapak seçiciden seçtiği uzak kapak URL'sini indirip kaydeder.
#[tauri::command]
pub async fn kapak_urlden_ayarla(id: i64, url: String) -> Result<String, String> {
    let temiz = url.trim().to_owned();
    if !temiz.starts_with("http://") && !temiz.starts_with("https://") {
        return Err("Geçerli bir kapak bağlantısı gerekli".to_owned());
    }
    let http = shared_http_client()?;
    let bytes = tokio::task::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let resp = http.get(&temiz).send().map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("Kapak indirilemedi (HTTP {})", resp.status()));
        }
        let b = resp.bytes().map_err(|e| e.to_string())?.to_vec();
        if b.len() < 1024 {
            return Err("Geçersiz görsel boyutu".to_owned());
        }
        Ok(b)
    })
    .await
    .map_err(|e| e.to_string())??;

    let (kapak_dosya, sirt_rengi) = tokio::task::spawn_blocking(move || kapak_isle_ve_kaydet(&bytes))
        .await
        .map_err(|e| e.to_string())?;

    let Some(ad) = kapak_dosya else {
        return Err("Kapak kaydedilemedi".to_owned());
    };

    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET kapak_dosya = ?1, sirt_rengi = COALESCE(?2, sirt_rengi), guncelleme_tarihi = datetime('now') WHERE id = ?3",
            params![ad, sirt_rengi, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    Ok(covers_dir.join(&ad).to_string_lossy().into_owned())
}

/// Kitap için birden fazla çevrimiçi kaynaktan seçilebilir kapak adayları toplar.
#[tauri::command]
pub async fn kapak_adaylari_ara(id: i64, sorgu_override: Option<String>) -> Result<Vec<KapakAdayi>, String> {
    let (baslik, yazar, isbn, isbn13) = db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, yazar, isbn, isbn13 FROM kitaplar WHERE id = ?1",
            params![id],
            |r| Ok((
                r.get::<_, String>(0)?,
                parse_json_vec(r.get(1)?).into_iter().next(),
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            )),
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    let aranan = sorgu_override
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| match yazar {
            Some(ref y) => format!("{baslik} {y}"),
            None => baslik.clone(),
        });

    let http = shared_http_client()?;
    let adaylar = tokio::task::spawn_blocking(move || -> Vec<KapakAdayi> {
        let mut liste: Vec<KapakAdayi> = Vec::new();
        let mut gorulen: std::collections::HashSet<String> = std::collections::HashSet::new();

        // 1. Open Library ISBN kapağı
        if let Some(ref code) = isbn13.as_deref().or(isbn.as_deref()) {
            let temiz: String = code.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
            if temiz.len() == 10 || temiz.len() == 13 {
                let url = format!("https://covers.openlibrary.org/b/isbn/{temiz}-L.jpg?default=false");
                if http.head(&url).send().map(|r| r.status().is_success()).unwrap_or(false) {
                    gorulen.insert(url.clone());
                    liste.push(KapakAdayi { kaynak: "Open Library".to_owned(), url, baslik: baslik.clone() });
                }
            }
        }

        // 2. Kitapyurdu arama sonuçlarından ilk 6 kapak
        if let Ok(resp) = http
            .get("https://www.kitapyurdu.com/index.php")
            .query(&[("route", "product/search"), ("filter_name", aranan.as_str())])
            .send()
        {
            if resp.status().is_success() {
                if let Ok(html) = resp.text() {
                    let doc = scraper::Html::parse_document(&html);
                    if let Ok(sel) = scraper::Selector::parse("div.product-cr img, div.cover img") {
                        for img in doc.select(&sel).take(8) {
                            let raw = img.value().attr("data-src").or_else(|| img.value().attr("src"));
                            if let Some(u) = raw {
                                if !u.starts_with("http") || u.contains("spacer") || u.contains("no-image") {
                                    continue;
                                }
                                let buyuk = u.replace("wi:100", "wi:500").replace("wi:220", "wi:500");
                                if gorulen.insert(buyuk.clone()) {
                                    let alt = img.value().attr("alt").unwrap_or(&baslik).trim().to_owned();
                                    liste.push(KapakAdayi { kaynak: "Kitapyurdu".to_owned(), url: buyuk, baslik: alt });
                                    if liste.len() >= 6 { break; }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. Google Books (en fazla 6 aday)
        if let Ok(resp) = http
            .get("https://www.googleapis.com/books/v1/volumes")
            .query(&[("q", aranan.as_str()), ("maxResults", "6")])
            .send()
        {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>() {
                    if let Some(items) = json["items"].as_array() {
                        for item in items {
                            let info = &item["volumeInfo"];
                            let title = info["title"].as_str().unwrap_or(&baslik).to_owned();
                            if let Some(links) = info.get("imageLinks") {
                                let raw = ["extraLarge", "large", "medium", "thumbnail"]
                                    .iter()
                                    .find_map(|k| links.get(*k).and_then(|v| v.as_str()));
                                if let Some(u) = raw {
                                    let url = u
                                        .replace("zoom=1", "zoom=2")
                                        .replace("&edge=curl", "")
                                        .replace("http://", "https://");
                                    if gorulen.insert(url.clone()) {
                                        liste.push(KapakAdayi { kaynak: "Google Books".to_owned(), url, baslik: title });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        liste
    })
    .await
    .map_err(|e| e.to_string())?;

    Ok(adaylar)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EksikMetaKaydi {
    pub id:          i64,
    pub baslik:      String,
    pub yazar:       Vec<String>,
    pub dosya_turu:  String,
    pub dosya_yolu:  Option<String>,
    pub kapak_dosya: Option<String>,
    pub eksikler:    Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EksikMetaRaporu {
    pub toplam_kitap:  u32,
    pub eksiksiz_sayi: u32,
    pub eksik_kitap:   u32,
    pub kapaksiz:      u32,
    pub aciklamasiz:   u32,
    pub yayinevsiz:    u32,
    pub tursuz:        u32,
    pub sayfasiz:      u32,
    pub isbnsiz:       u32,
    pub kayitlar:      Vec<EksikMetaKaydi>,
}

/// Kitaplıktaki eksik meta verili kayıtları alan bazında raporlar.
#[tauri::command]
pub fn get_eksik_meta_raporu() -> Result<EksikMetaRaporu, String> {
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;

    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, baslik, yazar, dosya_turu, dosya_yolu, kapak_dosya,
                    aciklama, yayinevi, tur, sayfa_sayisi, isbn, isbn13
             FROM kitaplar
             ORDER BY baslik COLLATE NOCASE ASC",
        )?;

        let mut toplam_kitap = 0u32;
        let mut eksiksiz_sayi = 0u32;
        let mut kapaksiz = 0u32;
        let mut aciklamasiz = 0u32;
        let mut yayinevsiz = 0u32;
        let mut tursuz = 0u32;
        let mut sayfasiz = 0u32;
        let mut isbnsiz = 0u32;
        let mut kayitlar: Vec<EksikMetaKaydi> = Vec::new();

        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                parse_json_vec(r.get(2)?),
                r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, Option<String>>(7)?,
                parse_json_vec(r.get(8)?),
                r.get::<_, Option<i64>>(9)?,
                r.get::<_, Option<String>>(10)?,
                r.get::<_, Option<String>>(11)?,
            ))
        })?;

        for row in rows.flatten() {
            toplam_kitap += 1;
            let (id, baslik, yazar, dosya_turu, dosya_yolu, kapak_raw, aciklama, yayinevi, tur, sayfa, isbn, isbn13) = row;
            let mut eksikler: Vec<String> = Vec::new();

            if kapak_raw.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true) {
                kapaksiz += 1;
                eksikler.push("kapak".to_owned());
            }
            if aciklama.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true) {
                aciklamasiz += 1;
                eksikler.push("aciklama".to_owned());
            }
            if yayinevi.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true) {
                yayinevsiz += 1;
                eksikler.push("yayinevi".to_owned());
            }
            if tur.is_empty() {
                tursuz += 1;
                eksikler.push("tur".to_owned());
            }
            if sayfa.map(|n| n <= 0).unwrap_or(true) {
                sayfasiz += 1;
                eksikler.push("sayfa".to_owned());
            }
            let isbn_yok = isbn.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true)
                && isbn13.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true);
            if isbn_yok {
                isbnsiz += 1;
                eksikler.push("isbn".to_owned());
            }

            if eksikler.is_empty() {
                eksiksiz_sayi += 1;
            } else {
                let kapak_dosya = kapak_raw.map(|f| {
                    let p = std::path::Path::new(&f);
                    if p.is_absolute() { f } else { covers_dir.join(&f).to_string_lossy().into_owned() }
                });
                kayitlar.push(EksikMetaKaydi {
                    id,
                    baslik,
                    yazar,
                    dosya_turu,
                    dosya_yolu,
                    kapak_dosya,
                    eksikler,
                });
            }
        }

        let eksik_kitap = kayitlar.len() as u32;
        Ok(EksikMetaRaporu {
            toplam_kitap,
            eksiksiz_sayi,
            eksik_kitap,
            kapaksiz,
            aciklamasiz,
            yayinevsiz,
            tursuz,
            sayfasiz,
            isbnsiz,
            kayitlar,
        })
    })
    .map_err(|e| e.to_string())
}
