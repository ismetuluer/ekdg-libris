use std::{
    collections::HashSet,
    io::Read,
    path::{Path, PathBuf},
    time::SystemTime,
};

use anyhow::{Context, Result};
use regex::Regex;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use walkdir::WalkDir;

use crate::{app_dirs, db, dosya_analizi, epub, pdf};

// ─── Veri tipleri ────────────────────────────────────────────────────────────

#[derive(Debug)]
pub struct FoundFile {
    pub yol: PathBuf,
    pub uzanti: String,
    pub boyut: u64,
    pub degistirilme_zamani: Option<SystemTime>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub yeni: u32,
    pub guncellenen: u32,
    pub silinen: u32,
    pub toplam: u32,
}

// ─── Başlık doğrulama ve dosya adı ayrıştırma ────────────────────────────────

/// PDF/EPUB gömülü başlığı geçersiz veya jenerikse true döner ("Untitled", "Document" vb.).
pub fn gecersiz_baslik_mi(raw: &str) -> bool {
    let s = raw.trim().to_lowercase();
    if s.chars().count() < 2 {
        return true;
    }
    let temiz: String = s
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect();
    let temiz = temiz.trim();
    if temiz.is_empty() || temiz.chars().all(|c| c.is_ascii_digit()) {
        return true;
    }
    matches!(
        temiz,
        "untitled"
            | "untitled document"
            | "document"
            | "new document"
            | "microsoft word"
            | "word document"
            | "adsiz"
            | "adsız"
            | "adlandirilmamis"
            | "adlandırılmamış"
            | "basliksiz"
            | "başlıksız"
            | "book"
            | "ebook"
            | "pdf"
            | "epub"
            | "scan"
            | "tarama"
            | "yeni belge"
            | "noname"
            | "no title"
            | "unknown"
            | "unknown title"
            | "bilinmiyor"
    ) || temiz.starts_with("microsoft word")
        || temiz.starts_with("untitled ")
        || temiz.starts_with("document ")
        || temiz.starts_with("slide ")
        || temiz.starts_with("scan ")
}

/// Dosya adından (uzantısız) teknik kalıntıları ayıklar; "Yazar - Kitap Adı" biçimini böler.
pub fn dosya_adindan_baslik_yazar(stem: &str) -> (String, Option<String>) {
    let mut s = stem.replace('_', " ");

    // Köşeli parantez veya teknik etiket temizliği: [CS], (2021), (EPUB), (Storytel) vb.
    if let Ok(re_bracket) = Regex::new(r"\[[^\]]*\]") {
        s = re_bracket.replace_all(&s, " ").into_owned();
    }
    if let Ok(re_tech) = Regex::new(
        r"(?i)\((?:pdf|epub|cs|clear\s*scan|ocr|ham|storytel|idefix|legimi|e-?kitap|\d{4})\)",
    ) {
        s = re_tech.replace_all(&s, " ").into_owned();
    }
    if let Ok(re_tags) = Regex::new(r"(?i)\b(?:clear\s*scan|cs|ocr|storytel|legimi)\b") {
        s = re_tags.replace_all(&s, " ").into_owned();
    }

    let temiz = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let temiz = temiz.trim_matches(|c: char| c == '-' || c == '–' || c == '—' || c.is_whitespace());

    if temiz.is_empty() {
        return ("Başlıksız".to_owned(), None);
    }

    // "Yazar - Kitap Adı" veya 3+ parçalı "Yazar - Seri/Yayınevi - Kitap Adı" ayırımı (bot kuralıyla uyumlu)
    for ayirici in [" - ", " – ", " — "] {
        let parcalar: Vec<&str> = temiz
            .split(ayirici)
            .map(|p| p.trim())
            .filter(|p| !p.is_empty())
            .collect();
        if parcalar.len() >= 2 {
            let sol_t = parcalar[0];
            let sag_t = parcalar[parcalar.len() - 1];
            let sol_kelime = sol_t.split_whitespace().count();
            if sol_t.chars().count() >= 3
                && sag_t.chars().count() >= 2
                && sol_kelime <= 5
                && !sol_t.chars().all(|c| c.is_ascii_digit())
            {
                return (sag_t.to_owned(), Some(sol_t.to_owned()));
            }
        }
    }

    (temiz.to_owned(), None)
}

// ─── Tarama ──────────────────────────────────────────────────────────────────

pub fn scan_directory(dir: &Path) -> Result<Vec<FoundFile>> {
    let mut found = Vec::new();

    for entry in WalkDir::new(dir)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| {
            e.map_err(|err| log::warn!("Klasör erişim hatası: {err}")).ok()
        })
    {
        if !entry.file_type().is_file() {
            continue;
        }

        let path = entry.path();
        let ext = match path.extension().and_then(|e| e.to_str()) {
            Some(e) => e.to_lowercase(),
            None => continue,
        };
        if ext != "epub" && ext != "pdf" {
            continue;
        }

        let meta = match std::fs::metadata(path) {
            Ok(m) => m,
            Err(err) => {
                log::warn!("Meta okunamadı: {} — {err}", path.display());
                continue;
            }
        };

        found.push(FoundFile {
            yol: path.to_path_buf(),
            uzanti: ext,
            boyut: meta.len(),
            degistirilme_zamani: meta.modified().ok(),
        });
    }

    Ok(found)
}

// ─── Hash (ilk 64 KB) ────────────────────────────────────────────────────────

pub fn compute_hash(path: &Path) -> Result<String> {
    const CAP: usize = 64 * 1024;
    let mut file = std::fs::File::open(path)
        .with_context(|| format!("Dosya açılamadı: {}", path.display()))?;
    let mut buf = vec![0u8; CAP];
    let n = file.read(&mut buf)?;
    Ok(format!("{:x}", Sha256::digest(&buf[..n])))
}

// ─── Kapak kaydet (ve sırt rengi hesapla) ───────────────────────────────────

fn kapak_kaydet_ve_renk(bytes: &[u8]) -> (Option<String>, Option<String>) {
    crate::commands::kitap::kapak_isle_ve_kaydet(bytes)
}

fn yazar_json_hazirla(yazar: Option<String>) -> Option<String> {
    yazar.and_then(|y| {
        let liste: Vec<String> = y
            .split(';')
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty() && !gecersiz_baslik_mi(s))
            .collect();
        if liste.is_empty() {
            None
        } else {
            serde_json::to_string(&liste).ok()
        }
    })
}

/// Veritabanındaki "Untitled", yanlış "Dora Günel" / "Espas Sanat Kuram" zehirlenmesi,
/// kesme işaretiyle başlayan kırpılmış başlık veya `[CS]` / `Yazar - Başlık` kalıntılarını onarır.
pub fn bozuk_kayitlari_onar() -> Result<u32> {
    let adaylar: Vec<(i64, String, String, Option<String>, Option<String>, Option<String>)> =
        db::with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, baslik, dosya_yolu, yazar, yayinevi, isbn FROM kitaplar WHERE dosya_yolu IS NOT NULL",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, Option<String>>(3)?,
                        r.get::<_, Option<String>>(4)?,
                        r.get::<_, Option<String>>(5)?,
                    ))
                })?
                .filter_map(|r| r.ok())
                .collect();
            Ok(rows)
        })?;

    let mut onarilan = 0u32;
    for (id, eski_baslik, yol_str, mevcut_yazar, mevcut_yayinevi, mevcut_isbn) in adaylar {
        let baslik_bozuk = gecersiz_baslik_mi(&eski_baslik)
            || eski_baslik.starts_with('\'')
            || eski_baslik.starts_with('’');
        let unvan_kitabi = eski_baslik.to_lowercase().contains("unvan");
        let dora_zehirli = !unvan_kitabi
            && (mevcut_yazar.as_deref().map(|y| y.contains("Dora Günel")).unwrap_or(false)
                || mevcut_isbn.as_deref() == Some("9786054363117")
                || mevcut_yayinevi.as_deref() == Some("Espas Sanat Kuram"));
        let teknik_etiketli = eski_baslik.contains("[CS]")
            || eski_baslik.contains("(CS)")
            || eski_baslik.contains("_CS_")
            || (eski_baslik.contains(" - ") && mevcut_yazar.as_deref().map(|y| !y.trim().is_empty()).unwrap_or(false));

        if !baslik_bozuk && !dora_zehirli && !teknik_etiketli {
            continue;
        }

        let path = Path::new(&yol_str);
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Başlıksız");
        let (yeni_baslik, dosya_yazari) = dosya_adindan_baslik_yazar(stem);

        let yazar_bos = mevcut_yazar.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true);
        let yeni_yazar_json: Option<String> = if dora_zehirli || yazar_bos {
            yazar_json_hazirla(dosya_yazari)
        } else {
            None
        };

        // Bozuk başlıklı veya Dora Günel zehirli kayıtlarda orijinal kapak dosyadan çıkarılır
        let mut yeni_kapak: Option<String> = None;
        let mut yeni_sirt: Option<String> = None;
        if (baslik_bozuk || dora_zehirli) && path.exists() {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();
            let bytes = match ext.as_str() {
                "epub" => epub::epub_meta_oku(path).ok().and_then(|m| m.kapak),
                "pdf"  => pdf::pdf_kapak_cikar(path).ok().flatten(),
                _      => None,
            };
            if let Some(b) = bytes {
                let (kd, sr) = kapak_kaydet_ve_renk(&b);
                yeni_kapak = kd;
                yeni_sirt = sr;
            }
        }

        let res = db::with_conn(|conn| {
            if dora_zehirli {
                conn.execute(
                    "UPDATE kitaplar SET
                        baslik = ?1,
                        yazar = COALESCE(?2, yazar),
                        yayinevi = NULL,
                        isbn = NULL,
                        tur = NULL,
                        aciklama = NULL,
                        puan = NULL,
                        oy_sayisi = NULL,
                        kaynak_adi = NULL,
                        kaynak_url = NULL,
                        kapak_dosya = COALESCE(?3, kapak_dosya),
                        sirt_rengi = COALESCE(?4, sirt_rengi),
                        guncelleme_tarihi = datetime('now')
                     WHERE id = ?5",
                    params![yeni_baslik, yeni_yazar_json, yeni_kapak, yeni_sirt, id],
                )?;
            } else {
                conn.execute(
                    "UPDATE kitaplar SET
                        baslik = ?1,
                        yazar = COALESCE(?2, yazar),
                        kapak_dosya = COALESCE(?3, kapak_dosya),
                        sirt_rengi = COALESCE(?4, sirt_rengi),
                        guncelleme_tarihi = datetime('now')
                     WHERE id = ?5",
                    params![yeni_baslik, yeni_yazar_json, yeni_kapak, yeni_sirt, id],
                )?;
            }
            Ok(())
        });
        match res {
            Ok(()) => onarilan += 1,
            Err(e) => log::warn!("Bozuk kayıt onarılamadı (id={id}): {e}"),
        }
    }

    if onarilan > 0 {
        log::info!("{onarilan} adet bozuk veya etiketli kayıt dosya adından onarıldı.");
    }

    // Aynı SHA-256 hash'e sahip birebir kopya kayıtları temizle (en zengin metaverili olanı koru)
    let silinen_kopya: u32 = db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT dosya_hash FROM kitaplar
             WHERE dosya_hash IS NOT NULL AND dosya_hash != ''
             GROUP BY dosya_hash HAVING COUNT(*) > 1",
        )?;
        let hashler: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();

        let mut sayac = 0u32;
        for h in hashler {
            let mut s2 = conn.prepare(
                "SELECT id FROM kitaplar
                 WHERE dosya_hash = ?1
                 ORDER BY
                    (CASE WHEN aciklama IS NOT NULL AND TRIM(aciklama) != '' THEN 1 ELSE 0 END) DESC,
                    (CASE WHEN yayinevi IS NOT NULL AND TRIM(yayinevi) != '' THEN 1 ELSE 0 END) DESC,
                    (CASE WHEN kapak_dosya IS NOT NULL AND TRIM(kapak_dosya) != '' THEN 1 ELSE 0 END) DESC,
                    id ASC",
            )?;
            let idler: Vec<i64> = s2
                .query_map(params![h], |r| r.get(0))?
                .filter_map(|r| r.ok())
                .collect();
            for sil_id in idler.into_iter().skip(1) {
                if conn.execute("DELETE FROM kitaplar WHERE id = ?1", params![sil_id]).is_ok() {
                    sayac += 1;
                }
            }
        }
        Ok(sayac)
    })
    .unwrap_or(0);

    if silinen_kopya > 0 {
        log::info!("{silinen_kopya} adet birebir kopya dosya kaydı temizlendi.");
    }

    // 250 KB üzeri eski büyük kapakları 480x720 JPEG boyutuna küçült (WebView2 bellek koruması)
    if let Ok(covers_dir) = app_dirs::get_covers_dir() {
        if let Ok(entries) = std::fs::read_dir(&covers_dir) {
            let mut kucultulen = 0u32;
            for entry in entries.flatten() {
                let p = entry.path();
                let Ok(meta) = entry.metadata() else { continue };
                if !meta.is_file() || meta.len() <= 250_000 {
                    continue;
                }
                if let Ok(img) = image::open(&p) {
                    let kucuk = if img.width() > 480 || img.height() > 720 {
                        img.thumbnail(480, 720)
                    } else {
                        img
                    };
                    let mut out = std::io::Cursor::new(Vec::new());
                    if kucuk.to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).is_ok() {
                        if std::fs::write(&p, out.into_inner()).is_ok() {
                            kucultulen += 1;
                        }
                    }
                }
            }
            if kucultulen > 0 {
                log::info!("{kucultulen} adet büyük kapak dosyası optimize edildi.");
            }
        }
    }

    // Mevcut veritabanındaki tutarsız dil kodlarını ("TÜRKÇE", "tr-TR", "tr", "Turkish") tek standarda getir
    let _ = db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT DISTINCT dil FROM kitaplar WHERE dil IS NOT NULL AND TRIM(dil) != ''")?;
        let diller: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();
        for eski in diller {
            let yeni = crate::metin::turkce::dil_normallestir(&eski);
            if yeni.as_deref() != Some(eski.as_str()) {
                let _ = conn.execute(
                    "UPDATE kitaplar SET dil = ?1 WHERE dil = ?2",
                    params![yeni, eski],
                );
            }
        }
        Ok(())
    });

    Ok(onarilan + silinen_kopya)
}

/// Sürükle-bırak ile gelen tekil EPUB/PDF dosyalarını (veya klasörleri) kataloğa ekler.
pub fn dosyalari_ice_aktar(yollar: &[PathBuf]) -> Result<ScanResult> {
    let mut bulunanlar: Vec<FoundFile> = Vec::new();
    for yol in yollar {
        if yol.is_dir() {
            if let Ok(mut alt) = scan_directory(yol) {
                bulunanlar.append(&mut alt);
            }
        } else if yol.is_file() {
            let ext = yol
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();
            if ext == "epub" || ext == "pdf" {
                if let Ok(meta) = std::fs::metadata(yol) {
                    bulunanlar.push(FoundFile {
                        yol: yol.clone(),
                        uzanti: ext,
                        boyut: meta.len(),
                        degistirilme_zamani: meta.modified().ok(),
                    });
                }
            }
        }
    }
    if bulunanlar.is_empty() {
        return Ok(ScanResult { yeni: 0, guncellenen: 0, silinen: 0, toplam: 0 });
    }
    // Sürükle-bırak eklemesinde mevcut başka klasördeki dosyalar silinmez; sadece yeni dosyalar eklenir
    let (db_yollar, db_hashler): (HashSet<String>, HashSet<String>) = db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT dosya_yolu, dosya_hash FROM kitaplar WHERE dosya_yolu IS NOT NULL")?;
        let rows: Vec<(String, Option<String>)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        let y = rows.iter().map(|(p, _)| p.clone()).collect();
        let h = rows.into_iter().filter_map(|(_, h)| h).collect();
        Ok((y, h))
    })?;

    let mut yeni = 0u32;
    let mut bilinen_hash = db_hashler;
    for dosya in &bulunanlar {
        let yol_str = dosya.yol.to_string_lossy().into_owned();
        if db_yollar.contains(&yol_str) {
            continue;
        }
        let hash = compute_hash(&dosya.yol).unwrap_or_default();
        if !hash.is_empty() && bilinen_hash.contains(&hash) {
            continue;
        }
        if !hash.is_empty() {
            bilinen_hash.insert(hash.clone());
        }
        let dosya_adi = dosya.yol.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let analiz = dosya_analizi::dosya_adi_analiz_et(dosya_adi);
        let stem = dosya.yol.file_stem().and_then(|s| s.to_str()).unwrap_or("Başlıksız");
        let (mut baslik, dosya_yazari) = dosya_adindan_baslik_yazar(stem);

        let (mut yazar, isbn, dil_raw, yayinevi, yayin_tarihi, aciklama,
             kapak_dosya, sirt_rengi, sayfa_sayisi, cevirmen) =
            if dosya.uzanti == "epub" {
                match epub::epub_meta_oku(&dosya.yol) {
                    Ok(m) => {
                        if let Some(ref t) = m.baslik {
                            if !gecersiz_baslik_mi(t) { baslik = t.trim().to_owned(); }
                        }
                        let (kd, sr) = m.kapak.as_deref().map(kapak_kaydet_ve_renk).unwrap_or((None, None));
                        (m.yazar, m.isbn, m.dil, m.yayinevi, m.yayin_tarihi, m.aciklama, kd, sr, None, m.duzenleyici)
                    }
                    Err(_) => (None, None, None, None, None, None, None, None, None, None),
                }
            } else {
                match pdf::pdf_meta_oku(&dosya.yol) {
                    Ok(m) => {
                        if let Some(ref t) = m.baslik {
                            if !gecersiz_baslik_mi(t) { baslik = t.trim().to_owned(); }
                        }
                        let (kd, sr) = pdf::pdf_kapak_cikar(&dosya.yol).ok().flatten().as_deref().map(kapak_kaydet_ve_renk).unwrap_or((None, None));
                        (m.yazar, None, None, None, m.yayin_tarihi, m.konu, kd, sr, m.sayfa_sayisi, None)
                    }
                    Err(_) => (None, None, None, None, None, None, None, None, None, None),
                }
            };

        if yazar.as_deref().map(|y| y.trim().is_empty() || gecersiz_baslik_mi(y)).unwrap_or(true) {
            yazar = dosya_yazari;
        }
        let yazar_json = yazar_json_hazirla(yazar);
        let dil = dil_raw.as_deref().and_then(crate::metin::turkce::dil_normallestir);

        db::with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO kitaplar
                 (dosya_yolu, dosya_turu, dosya_hash, baslik, yazar, isbn,
                  dil, yayinevi, yayin_tarihi, aciklama, kapak_dosya, sirt_rengi,
                  sayfa_sayisi, kaynak_adi, cevirmen, kalite)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
                params![
                    yol_str, dosya.uzanti, hash, baslik, yazar_json, isbn,
                    dil, yayinevi, yayin_tarihi, aciklama, kapak_dosya, sirt_rengi,
                    sayfa_sayisi, analiz.kaynak, cevirmen, analiz.kalite
                ],
            )?;
            Ok(())
        })?;
        yeni += 1;
    }

    let toplam: u32 = db::with_conn(|conn| {
        Ok(conn.query_row("SELECT COUNT(*) FROM kitaplar", [], |r| r.get(0))?)
    })?;
    Ok(ScanResult { yeni, guncellenen: 0, silinen: 0, toplam })
}

// ─── DB senkronizasyonu ──────────────────────────────────────────────────────

pub fn sync_with_db(found: Vec<FoundFile>) -> Result<ScanResult> {
    let mut yeni = 0u32;
    let mut guncellenen = 0u32;
    let mut silinen = 0u32;

    // Önce eski taramalardan kalma "Untitled" kayıtları varsa onar
    let _ = bozuk_kayitlari_onar();

    let (db_yollar, db_hash_map) = db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT dosya_yolu, dosya_hash FROM kitaplar WHERE dosya_yolu IS NOT NULL",
        )?;
        let rows: Vec<(String, Option<String>)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        let yollar: HashSet<String> = rows.iter().map(|(y, _)| y.clone()).collect();
        let hash_map: std::collections::HashMap<String, String> = rows
            .into_iter()
            .filter_map(|(y, h)| h.map(|h| (y, h)))
            .collect();
        Ok((yollar, hash_map))
    })?;

    let mut bilinen_hashler: HashSet<String> = db_hash_map.values().cloned().collect();

    let found_yollar: HashSet<String> = found
        .iter()
        .map(|f| f.yol.to_string_lossy().into_owned())
        .collect();

    for dosya in &found {
        let yol_str = dosya.yol.to_string_lossy().into_owned();

        if !db_yollar.contains(&yol_str) {
            let hash = compute_hash(&dosya.yol).unwrap_or_default();
            // Farklı klasörde birebir aynı dosya zaten eklendiyse tekrar ekleme
            if !hash.is_empty() && bilinen_hashler.contains(&hash) {
                continue;
            }
            if !hash.is_empty() {
                bilinen_hashler.insert(hash.clone());
            }

            let dosya_adi = dosya
                .yol
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("");
            let analiz = dosya_analizi::dosya_adi_analiz_et(dosya_adi);

            let stem = dosya
                .yol
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Başlıksız");
            let (mut baslik, dosya_yazari) = dosya_adindan_baslik_yazar(stem);

            let (mut yazar, isbn, dil, yayinevi, yayin_tarihi, aciklama,
                 kapak_dosya, sirt_rengi, sayfa_sayisi, cevirmen) =
                if dosya.uzanti == "epub" {
                    match epub::epub_meta_oku(&dosya.yol) {
                        Ok(m) => {
                            if let Some(ref t) = m.baslik {
                                if !gecersiz_baslik_mi(t) {
                                    baslik = t.trim().to_owned();
                                }
                            }
                            let (kd, sr) = m
                                .kapak
                                .as_deref()
                                .map(kapak_kaydet_ve_renk)
                                .unwrap_or((None, None));
                            (
                                m.yazar, m.isbn, m.dil, m.yayinevi,
                                m.yayin_tarihi, m.aciklama, kd, sr, None, m.duzenleyici,
                            )
                        }
                        Err(e) => {
                            log::warn!("EPUB meta hatası {}: {e}", dosya.yol.display());
                            (None, None, None, None, None, None, None, None, None, None)
                        }
                    }
                } else {
                    match pdf::pdf_meta_oku(&dosya.yol) {
                        Ok(m) => {
                            if let Some(ref t) = m.baslik {
                                if !gecersiz_baslik_mi(t) {
                                    baslik = t.trim().to_owned();
                                }
                            }
                            // PDF kapağını doğrudan ilk sayfadan çıkar (1. öncelik: orijinal dosya)
                            let (kd, sr) = pdf::pdf_kapak_cikar(&dosya.yol)
                                .ok()
                                .flatten()
                                .as_deref()
                                .map(kapak_kaydet_ve_renk)
                                .unwrap_or((None, None));
                            (
                                m.yazar, None, None, None,
                                m.yayin_tarihi, m.konu, kd, sr, m.sayfa_sayisi, None,
                            )
                        }
                        Err(e) => {
                            log::warn!("PDF meta hatası {}: {e}", dosya.yol.display());
                            (None, None, None, None, None, None, None, None, None, None)
                        }
                    }
                };

            if yazar.as_deref().map(|y| y.trim().is_empty() || gecersiz_baslik_mi(y)).unwrap_or(true) {
                yazar = dosya_yazari;
            }
            let yazar_json = yazar_json_hazirla(yazar);

            let kaynak_adi = analiz.kaynak;
            let kalite = analiz.kalite;
            let dil_norm = dil.as_deref().and_then(crate::metin::turkce::dil_normallestir);

            db::with_conn(|conn| {
                conn.execute(
                    "INSERT OR IGNORE INTO kitaplar
                     (dosya_yolu, dosya_turu, dosya_hash, baslik, yazar, isbn,
                      dil, yayinevi, yayin_tarihi, aciklama, kapak_dosya, sirt_rengi,
                      sayfa_sayisi, kaynak_adi, cevirmen, kalite)
                     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
                    params![
                        yol_str, dosya.uzanti, hash, baslik, yazar_json, isbn,
                        dil_norm, yayinevi, yayin_tarihi, aciklama, kapak_dosya, sirt_rengi,
                        sayfa_sayisi, kaynak_adi, cevirmen, kalite
                    ],
                )?;
                Ok(())
            })?;
            yeni += 1;
        } else {
            let eski_hash = db_hash_map.get(&yol_str).map(|s| s.as_str()).unwrap_or("");
            let yeni_hash = compute_hash(&dosya.yol).unwrap_or_default();
            if yeni_hash != eski_hash {
                db::with_conn(|conn| {
                    conn.execute(
                        "UPDATE kitaplar
                         SET dosya_hash = ?1, guncelleme_tarihi = datetime('now')
                         WHERE dosya_yolu = ?2",
                        params![yeni_hash, yol_str],
                    )?;
                    Ok(())
                })?;
                guncellenen += 1;
            }
        }
    }

    let silinen_kaldir = crate::settings::get_setting("silinen_dosyalari_kaldir")
        .ok()
        .flatten()
        .map(|v| v != "false")
        .unwrap_or(true);

    for yol in db_yollar.difference(&found_yollar) {
        let p = Path::new(yol);
        // Sürücü/üst klasör hâlâ erişilebilirken dosya diskten silindiyse (ve ayar açıksa) katalogdan kaldır
        let ust_var = p.parent().map(|u| u.exists()).unwrap_or(false);
        if silinen_kaldir && !p.exists() && ust_var {
            let _ = db::with_conn(|conn| {
                conn.execute("DELETE FROM kitaplar WHERE dosya_yolu = ?1", params![yol])?;
                Ok(())
            });
            log::info!("Diskten silinen kitap katalogdan kaldırıldı: {yol}");
            silinen += 1;
        } else {
            log::info!("Kayıp veya geçici erişilemeyen dosya: {yol}");
        }
    }

    let toplam = db::with_conn(|conn| {
        let n: u32 = conn.query_row(
            "SELECT COUNT(*) FROM kitaplar WHERE dosya_yolu IS NOT NULL",
            [],
            |row| row.get(0),
        )?;
        Ok(n)
    })?;

    Ok(ScanResult { yeni, guncellenen, silinen, toplam })
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    #[test]
    fn scan_bulur_epub_ve_pdf() {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join("kitap.epub"), b"dummy").unwrap();
        fs::write(dir.path().join("roman.pdf"), b"dummy").unwrap();
        fs::write(dir.path().join("not.txt"), b"dummy").unwrap();

        let found = scan_directory(dir.path()).unwrap();
        assert_eq!(found.len(), 2);
    }

    #[test]
    fn compute_hash_tutarli() {
        let dir = TempDir::new().unwrap();
        let p = dir.path().join("test.epub");
        fs::write(&p, b"merhaba dunya").unwrap();
        let h1 = compute_hash(&p).unwrap();
        let h2 = compute_hash(&p).unwrap();
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 64);
    }

    #[test]
    fn gecersiz_baslik_tespiti() {
        assert!(gecersiz_baslik_mi("Untitled"));
        assert!(gecersiz_baslik_mi("  untitled  "));
        assert!(gecersiz_baslik_mi("Microsoft Word - belge"));
        assert!(gecersiz_baslik_mi("Document"));
        assert!(!gecersiz_baslik_mi("Anılarım"));
        assert!(!gecersiz_baslik_mi("Suç ve Ceza"));
    }

    #[test]
    fn dosya_adi_yazar_baslik_ayirma() {
        let (b, y) = dosya_adindan_baslik_yazar("Osman Akdağ - Anılarım");
        assert_eq!(b, "Anılarım");
        assert_eq!(y.as_deref(), Some("Osman Akdağ"));

        let (b2, y2) = dosya_adindan_baslik_yazar("Yves Lacoste - Coğrafya Savaş Yapmaya Yarar [CS] (2021)");
        assert_eq!(b2, "Coğrafya Savaş Yapmaya Yarar");
        assert_eq!(y2.as_deref(), Some("Yves Lacoste"));
    }
}
