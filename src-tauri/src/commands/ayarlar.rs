use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use rusqlite::params;

use crate::{ai, app_dirs, commands::kutuphane::shared_http_client, db, settings};

// ─── Mevcut komutlar ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_setting(key: String) -> Result<Option<String>, String> {
    settings::get_setting(&key).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_setting(key: String, value: String) -> Result<(), String> {
    settings::set_setting(&key, &value).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_all_settings() -> Result<HashMap<String, String>, String> {
    settings::get_all_settings().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_schema_version() -> Result<u32, String> {
    db::get_schema_version().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_data_dir() -> Result<String, String> {
    app_dirs::get_data_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_data_dir(new_path: String) -> Result<String, String> {
    app_dirs::set_data_dir(&new_path).map_err(|e| e.to_string())?;
    Ok("Veri dizini güncellendi. Uygulamayı yeniden başlatın ve eski veriyi manuel olarak yeni konuma taşıyın.".to_owned())
}

// ─── Plug-in yönetimi ────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct PluginDurum {
    pub ad:        String,
    pub tur:       String,
    pub aktif:     bool,
    pub oncelik:   u32,
    pub aciklama:  String,
}

fn plugin_aciklamasi(ad: &str) -> &'static str {
    match ad {
        "kitapyurdu_meta"    => "Türkçe kitap künyeleri ve açıklamaları",
        "goodreads"          => "Puan, oy sayısı, tür ve seri bilgisi",
        "binkitap"           => "1000Kitap topluluk kataloğu ve Türkçe türler",
        "open_library"       => "Uluslararası açık kitap veritabanı",
        "amazon_tr"          => "Amazon Türkiye künye ve ISBN kayıtları",
        "bkm"                => "BKM Kitap kataloğu",
        "idefix"             => "İdefix kitap kataloğu",
        "storytel"           => "Storytel e-kitap kataloğu",
        "marti"              => "Martı Yayınları kataloğu",
        "cover_file"         => "Orijinal EPUB kapağı veya PDF ilk sayfası",
        "kitapyurdu"         => "Kitapyurdu kapak görseli",
        "google_books"       => "Google Books kapak servisi",
        "cover_goodreads"    => "Goodreads kapak görseli",
        "cover_open_library" => "Open Library ISBN kapak servisi",
        "cover_amazon_tr"    => "Amazon Türkiye kapak görseli",
        _                    => "",
    }
}

#[tauri::command]
pub fn get_plugin_listesi() -> Result<Vec<PluginDurum>, String> {
    db::with_conn(|conn| {
        let pluginler = conn
            .prepare("SELECT plugin_adi, tur, aktif, oncelik FROM plugin_durumu ORDER BY tur, oncelik")?
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)? != 0,
                    r.get::<_, u32>(3)?,
                ))
            })?
            .filter_map(|r| r.ok())
            .map(|(ad, tur, aktif, oncelik)| PluginDurum {
                aciklama: plugin_aciklamasi(&ad).to_string(),
                ad,
                tur,
                aktif,
                oncelik,
            })
            .collect();
        Ok(pluginler)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn plugin_guncelle(ad: String, aktif: bool, oncelik: u32) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "UPDATE plugin_durumu SET aktif = ?1, oncelik = ?2 WHERE plugin_adi = ?3",
            params![aktif as i32, oncelik, ad],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── Sistem fontları ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_sistem_fontlari() -> Vec<String> {
    let windir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
    let fonts_dir = std::path::Path::new(&windir).join("Fonts");

    let mut fontlar: Vec<String> = match std::fs::read_dir(&fonts_dir) {
        Ok(entries) => entries
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                let lower = name.to_lowercase();
                if lower.ends_with(".ttf") || lower.ends_with(".otf") || lower.ends_with(".ttc") {
                    // Uzantıyı kaldır, parantezli varyantları temizle
                    let base = name
                        .trim_end_matches(".ttf")
                        .trim_end_matches(".TTF")
                        .trim_end_matches(".otf")
                        .trim_end_matches(".OTF")
                        .trim_end_matches(".ttc")
                        .trim_end_matches(".TTC");
                    // Sadece temel aile adını bırak (Bold, Italic vb. kaldır)
                    let aile = base
                        .split(|c: char| c == '-' || c == '_')
                        .next()
                        .unwrap_or(base)
                        .trim()
                        .to_string();
                    if aile.len() > 1 { Some(aile) } else { None }
                } else {
                    None
                }
            })
            .collect(),
        Err(_) => Vec::new(),
    };

    fontlar.sort();
    fontlar.dedup();

    // Başa popüler seçenekleri ekle
    let oncelikli = ["system", "Segoe UI", "Calibri", "Arial", "Times New Roman", "Verdana"];
    let mut sonuc: Vec<String> = oncelikli.iter().map(|s| s.to_string()).collect();
    for f in fontlar {
        if !sonuc.contains(&f) {
            sonuc.push(f);
        }
    }
    sonuc
}

// ─── EPUB editör kuralları ───────────────────────────────────────────────────

#[tauri::command]
pub fn get_epub_editor_kurallari() -> Result<Vec<(String, String)>, String> {
    db::with_conn(|conn| {
        let kurallar = conn
            .prepare("SELECT css_parca, duzenleyici FROM epub_editor_kurallari ORDER BY css_parca")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(kurallar)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn epub_editor_kural_ekle(css_parca: String, duzenleyici: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO epub_editor_kurallari (css_parca, duzenleyici) VALUES (?1, ?2)
             ON CONFLICT(css_parca) DO UPDATE SET duzenleyici = excluded.duzenleyici",
            params![css_parca, duzenleyici],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn epub_editor_kural_sil(css_parca: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "DELETE FROM epub_editor_kurallari WHERE css_parca = ?1",
            params![css_parca],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── Kaynak kuralları ────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_kaynak_kurallari() -> Result<Vec<(String, String)>, String> {
    db::with_conn(|conn| {
        let kurallar = conn
            .prepare("SELECT dosya_parca, kaynak_adi FROM kaynak_kurallari ORDER BY dosya_parca")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(kurallar)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kaynak_kural_ekle(parca: String, kaynak: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO kaynak_kurallari (dosya_parca, kaynak_adi) VALUES (?1, ?2)
             ON CONFLICT(dosya_parca) DO UPDATE SET kaynak_adi = excluded.kaynak_adi",
            params![parca, kaynak],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kaynak_kural_sil(parca: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute(
            "DELETE FROM kaynak_kurallari WHERE dosya_parca = ?1",
            params![parca],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

// ─── Tür çevirisi ve yasaklı tür yönetimi ────────────────────────────────────

#[tauri::command]
pub fn get_tur_cevirileri() -> Result<Vec<(String, String)>, String> {
    db::with_conn(|conn| {
        let rows = conn
            .prepare("SELECT ingilizce, turkce FROM tur_cevirisi ORDER BY ingilizce")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn tur_cevirisi_ekle(ingilizce: String, turkce: String) -> Result<(), String> {
    let ing = ingilizce.trim().to_lowercase();
    let tr = turkce.trim().to_owned();
    if ing.is_empty() || tr.is_empty() {
        return Err("İki alan da doldurulmalı".to_owned());
    }
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO tur_cevirisi (ingilizce, turkce, kullanici) VALUES (?1, ?2, 1)
             ON CONFLICT(ingilizce) DO UPDATE SET turkce = excluded.turkce, kullanici = 1",
            params![ing, tr],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn tur_cevirisi_sil(ingilizce: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute("DELETE FROM tur_cevirisi WHERE ingilizce = ?1", params![ingilizce])?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_yasakli_turler() -> Result<Vec<String>, String> {
    db::with_conn(|conn| {
        let rows = conn
            .prepare("SELECT tur FROM yasakli_turler ORDER BY tur")?
            .query_map([], |r| r.get(0))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn yasakli_tur_ekle(tur: String) -> Result<(), String> {
    let t = tur.trim().to_lowercase();
    if t.is_empty() {
        return Err("Tür adı boş olamaz".to_owned());
    }
    db::with_conn(|conn| {
        conn.execute(
            "INSERT OR IGNORE INTO yasakli_turler (tur, kullanici) VALUES (?1, 1)",
            params![t],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn yasakli_tur_sil(tur: String) -> Result<(), String> {
    db::with_conn(|conn| {
        conn.execute("DELETE FROM yasakli_turler WHERE tur = ?1", params![tur])?;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize)]
pub struct SozlukGirisi {
    pub ingilizce: String,
    pub turkce:    String,
    pub kullanici: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct EksikTur {
    pub tur:  String,
    pub sayi: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TurSozluguPaketi {
    pub sozluk:               Vec<SozlukGirisi>,
    pub eksik_turler:         Vec<EksikTur>,
    pub yasaklilar:           Vec<String>,
    pub kullanici_yasaklilar: Vec<String>,
}

fn norm_tur(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .collect::<String>()
        .to_lowercase()
}

/// Bottaki 150+ yerleşik tür sözlüğünü, kullanıcı çevirilerini, yasaklı türleri ve
/// kitaplıktaki çevirisi henüz bulunmayan türleri tek pakette döner.
#[tauri::command]
pub fn get_tum_tur_sozlugu() -> Result<TurSozluguPaketi, String> {
    use std::collections::{HashMap, HashSet};
    use crate::metin::tur_cevirisi::{TUR_CEVIRI, YASAKLI_TURLER};

    let kullanici_map: HashMap<String, (String, String)> = db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT ingilizce, turkce FROM tur_cevirisi")?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .map(|(ing, tr)| (norm_tur(&ing), (ing, tr)))
            .collect();
        Ok(rows)
    })
    .unwrap_or_default();

    let mut birlesik: HashMap<String, SozlukGirisi> = HashMap::new();
    let mut bilinen_turkceler: HashSet<String> = HashSet::new();

    for &(ing, tr) in TUR_CEVIRI {
        let k = norm_tur(ing);
        bilinen_turkceler.insert(norm_tur(tr));
        birlesik.insert(
            k,
            SozlukGirisi {
                ingilizce: ing.to_owned(),
                turkce: tr.to_owned(),
                kullanici: false,
            },
        );
    }

    for (k, (ing, tr)) in kullanici_map {
        bilinen_turkceler.insert(norm_tur(&tr));
        birlesik.insert(
            k,
            SozlukGirisi {
                ingilizce: ing,
                turkce: tr,
                kullanici: true,
            },
        );
    }

    let mut yasak_set: HashSet<String> = YASAKLI_TURLER.iter().map(|s| s.to_lowercase()).collect();
    let mut kullanici_yasaklilar: Vec<String> = Vec::new();
    if let Ok(db_yasak) = get_yasakli_turler() {
        for y in db_yasak {
            let low = y.to_lowercase();
            yasak_set.insert(low.clone());
            kullanici_yasaklilar.push(low);
        }
    }
    kullanici_yasaklilar.sort();
    kullanici_yasaklilar.dedup();

    // Kitaplıktaki çevirisi bulunmayan (genellikle İngilizce/yabancı) türleri otomatik tespit et
    let mut eksik_sayim: HashMap<String, i64> = HashMap::new();
    let _ = db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT tur FROM kitaplar WHERE tur IS NOT NULL AND TRIM(tur) != ''")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok());
        for raw in rows {
            let liste: Vec<String> = serde_json::from_str(&raw).unwrap_or_else(|_| {
                raw.split(',').map(|s| s.trim().to_owned()).collect()
            });
            for t in liste {
                let temiz = t.trim();
                if temiz.len() < 2 {
                    continue;
                }
                let nk = norm_tur(temiz);
                if nk.is_empty()
                    || bilinen_turkceler.contains(&nk)
                    || birlesik.contains_key(&nk)
                    || yasak_set.contains(&temiz.to_lowercase())
                {
                    continue;
                }
                // Türkçe özel karakter (ğüşöçıİ) içeren türler zaten Türkçedir; sadece ASCII/yabancı türleri eksik olarak işaretle
                let turkce_harf_var = temiz.chars().any(|c| "çğıöşüÇĞİÖŞÜ".contains(c));
                if !turkce_harf_var {
                    *eksik_sayim.entry(temiz.to_owned()).or_insert(0) += 1;
                }
            }
        }
        Ok(())
    });

    let mut sozluk: Vec<SozlukGirisi> = birlesik.into_values().collect();
    sozluk.sort_by(|a, b| a.ingilizce.to_lowercase().cmp(&b.ingilizce.to_lowercase()));

    let mut eksik_turler: Vec<EksikTur> = eksik_sayim
        .into_iter()
        .map(|(tur, sayi)| EksikTur { tur, sayi })
        .collect();
    eksik_turler.sort_by(|a, b| b.sayi.cmp(&a.sayi).then_with(|| a.tur.cmp(&b.tur)));

    let mut yasaklilar: Vec<String> = yasak_set.into_iter().collect();
    yasaklilar.sort();

    Ok(TurSozluguPaketi {
        sozluk,
        eksik_turler,
        yasaklilar,
        kullanici_yasaklilar,
    })
}

/// Yeni tür çevirisini kaydeder ve mevcut kitaplıktaki eşleşen kitaplara anında uygular.
#[tauri::command]
pub fn tur_cevirisi_kaydet_ve_uygula(ingilizce: String, turkce: String) -> Result<u32, String> {
    tur_cevirisi_ekle(ingilizce.clone(), turkce.clone())?;
    let hedef_norm = norm_tur(&ingilizce);
    let yeni_tr = turkce.trim().to_owned();

    let guncellenen = db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT id, tur FROM kitaplar WHERE tur IS NOT NULL AND TRIM(tur) != ''")?;
        let kayitlar: Vec<(i64, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();

        let mut sayac = 0u32;
        for (id, raw) in kayitlar {
            let liste: Vec<String> = serde_json::from_str(&raw).unwrap_or_else(|_| {
                raw.split(',').map(|s| s.trim().to_owned()).collect()
            });
            let mut degisti = false;
            let mut yeni_liste = Vec::with_capacity(liste.len());
            for item in liste {
                if norm_tur(&item) == hedef_norm {
                    if !yeni_liste.iter().any(|x: &String| norm_tur(x) == norm_tur(&yeni_tr)) {
                        yeni_liste.push(yeni_tr.clone());
                    }
                    degisti = true;
                } else if !yeni_liste.iter().any(|x: &String| norm_tur(x) == norm_tur(&item)) {
                    yeni_liste.push(item);
                }
            }
            if degisti {
                if let Ok(json) = serde_json::to_string(&yeni_liste) {
                    conn.execute("UPDATE kitaplar SET tur = ?1 WHERE id = ?2", params![json, id])?;
                    sayac += 1;
                }
            }
        }
        Ok(sayac)
    })
    .map_err(|e| e.to_string())?;

    Ok(guncellenen)
}

// ─── Yapay zeka API komutları (EKDG.ai + ayarlar testi) ──────────────────────

#[tauri::command]
pub async fn ai_tamamla(prompt: String, system: Option<String>) -> Result<String, String> {
    let http = shared_http_client()?;
    tokio::task::spawn_blocking(move || ai::ai_tamamla_sync(&prompt, system.as_deref(), http))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ai_test_baglanti() -> Result<String, String> {
    let http = shared_http_client()?;
    tokio::task::spawn_blocking(move || {
        ai::ai_tamamla_sync("Sadece 'Bağlantı başarılı' yaz.", None, http)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}
