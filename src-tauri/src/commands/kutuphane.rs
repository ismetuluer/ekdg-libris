use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    OnceLock,
};

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State, Window};

use crate::{
    app_dirs,
    commands::kitap::kapak_baskin_renk,
    db,
    model::AramaParametreleri,
    plugins::cover::{self, KitapArama},
    plugins::metadata,
    scanner::{self, ScanResult},
    settings,
    watcher,
    WatcherState,
};

// ─── Paylaşılan HTTP istemcisi ve eşzamanlılık / iptal kilitleri ─────────────

static SHARED_HTTP: OnceLock<Result<reqwest::blocking::Client, String>> = OnceLock::new();
static TARAMA_AKTIF: AtomicBool = AtomicBool::new(false);
static KAPAK_INDIRME_AKTIF: AtomicBool = AtomicBool::new(false);
static META_INDIRME_AKTIF: AtomicBool = AtomicBool::new(false);
static KAPAK_IPTAL: AtomicBool = AtomicBool::new(false);
static META_IPTAL: AtomicBool = AtomicBool::new(false);

struct AtomicGuard(&'static AtomicBool);

impl AtomicGuard {
    fn try_acquire(flag: &'static AtomicBool) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()
            .map(|_| Self(flag))
    }
}

impl Drop for AtomicGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// `reqwest::blocking::Client` kendi iç Tokio runtime'ını yönetir.
/// Tokio worker thread içinde oluşturulup düşürülmesi paniğe yol açtığından
/// istemciyi bir kez saf OS iş parçacığında üretip `'static` olarak saklıyoruz.
pub(crate) fn shared_http_client() -> Result<&'static reqwest::blocking::Client, String> {
    let res = SHARED_HTTP.get_or_init(|| {
        std::thread::spawn(|| {
            reqwest::blocking::Client::builder()
                .timeout(std::time::Duration::from_secs(25))
                .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
                .build()
                .map_err(|e| e.to_string())
        })
        .join()
        .map_err(|_| "HTTP istemcisi iş parçacığı başlatılamadı".to_string())?
    });
    res.as_ref().map_err(|e| e.clone())
}

#[tauri::command]
pub fn islem_durdur(tur: String) -> Result<(), String> {
    match tur.as_str() {
        "kapak" => KAPAK_IPTAL.store(true, Ordering::SeqCst),
        "meta"  => META_IPTAL.store(true, Ordering::SeqCst),
        "tumu"  => {
            KAPAK_IPTAL.store(true, Ordering::SeqCst);
            META_IPTAL.store(true, Ordering::SeqCst);
        }
        _ => {}
    }
    Ok(())
}

#[tauri::command]
pub async fn bozuk_kayitlari_onar_cmd() -> Result<u32, String> {
    tokio::task::spawn_blocking(scanner::bozuk_kayitlari_onar)
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

// ─── Kütüphane klasörü yönetimi ──────────────────────────────────────────────

fn load_folders() -> Result<Vec<String>, String> {
    let raw = settings::get_setting("kutuphane_klasorleri")
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| "[]".to_owned());
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn save_folders(folders: &[String]) -> Result<(), String> {
    let json = serde_json::to_string(folders).map_err(|e| e.to_string())?;
    settings::set_setting("kutuphane_klasorleri", &json).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_library_folders() -> Result<Vec<String>, String> {
    load_folders()
}

#[tauri::command]
pub fn add_library_folder(
    path: String,
    app: AppHandle,
    state: State<'_, WatcherState>,
) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() { return Err(format!("Klasör bulunamadı: {path}")); }
    if !p.is_dir()  { return Err(format!("Bu bir klasör değil: {path}")); }
    let mut folders = load_folders()?;
    if !folders.contains(&path) {
        folders.push(path);
        save_folders(&folders)?;
        reload_watchers(&app, &state)?;
    }
    Ok(())
}

#[tauri::command]
pub fn remove_library_folder(
    path: String,
    app: AppHandle,
    state: State<'_, WatcherState>,
) -> Result<(), String> {
    let mut folders = load_folders()?;
    folders.retain(|f| f != &path);
    save_folders(&folders)?;
    reload_watchers(&app, &state)
}

// ─── Tarama ──────────────────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
struct ScanProgress {
    tarama_yuzde:  u32,
    mevcut_klasor: String,
    bulunan_sayi:  u32,
    asama:         String,
}

#[tauri::command]
pub async fn scan_library(window: Window) -> Result<ScanResult, String> {
    let Some(_tarama_kilidi) = AtomicGuard::try_acquire(&TARAMA_AKTIF) else {
        log::info!("Kütüphane taraması zaten devam ediyor, yinelenen istek atlandı.");
        return Ok(ScanResult { yeni: 0, guncellenen: 0, silinen: 0, toplam: 0 });
    };

    let folders = load_folders()?;
    if folders.is_empty() {
        return Ok(ScanResult { yeni: 0, guncellenen: 0, silinen: 0, toplam: 0 });
    }

    let win_scan = window.clone();
    let result = tokio::task::spawn_blocking(move || -> Result<ScanResult, String> {
        let mut all_found = Vec::new();
        let total = folders.len() as u32;

        for (i, folder) in folders.iter().enumerate() {
            let pct = ((i as u32 * 50) / total).max(5);
            let _ = win_scan.emit("scan-progress", ScanProgress {
                tarama_yuzde: pct,
                mevcut_klasor: folder.clone(),
                bulunan_sayi: all_found.len() as u32,
                asama: "Dosyalar taranıyor".to_owned(),
            });
            match scanner::scan_directory(Path::new(folder)) {
                Ok(found) => all_found.extend(found),
                Err(err)  => log::warn!("Klasör taranamadı {folder}: {err}"),
            }
        }

        let _ = win_scan.emit("scan-progress", ScanProgress {
            tarama_yuzde: 65,
            mevcut_klasor: String::new(),
            bulunan_sayi: all_found.len() as u32,
            asama: "Kapaklar ve künye okunuyor".to_owned(),
        });

        let res = scanner::sync_with_db(all_found).map_err(|e| e.to_string())?;

        let _ = win_scan.emit("scan-progress", ScanProgress {
            tarama_yuzde: 100,
            mevcut_klasor: String::new(),
            bulunan_sayi: res.toplam,
            asama: "Tamamlandı".to_owned(),
        });
        Ok(res)
    })
    .await
    .map_err(|e| e.to_string())??;

    arka_plan_zenginlestir_baslat(window);
    Ok(result)
}

/// Eksik kapak ve eksik meta verisi olan kitaplar için arka plan zenginleştirmesini her zaman başlatır.
fn arka_plan_zenginlestir_baslat(window: Window) {
    if !KAPAK_INDIRME_AKTIF.load(Ordering::SeqCst) {
        let kapaksiz: Vec<i64> = db::with_conn(|conn| {
            let ids: Vec<i64> = conn
                .prepare("SELECT id FROM kitaplar WHERE kapak_dosya IS NULL")?
                .query_map([], |r| r.get(0))?
                .filter_map(|r| r.ok())
                .collect();
            Ok(ids)
        })
        .unwrap_or_default();

        if !kapaksiz.is_empty() {
            let win = window.clone();
            tokio::spawn(async move {
                let _ = kapak_indir_impl(win, kapaksiz).await;
            });
        }
    }

    if !META_INDIRME_AKTIF.load(Ordering::SeqCst) {
        let meta_eksik: Vec<i64> = db::with_conn(|conn| {
            let ids: Vec<i64> = conn
                .prepare(
                    "SELECT id FROM kitaplar
                     WHERE (aciklama IS NULL OR TRIM(aciklama) = ''
                            OR yayinevi IS NULL OR TRIM(yayinevi) = ''
                            OR tur IS NULL OR TRIM(tur) = '' OR tur = '[]'
                            OR puan IS NULL OR sayfa_sayisi IS NULL)
                       AND (meta_manuel = 0 OR meta_manuel IS NULL)",
                )?
                .query_map([], |r| r.get(0))?
                .filter_map(|r| r.ok())
                .collect();
            Ok(ids)
        })
        .unwrap_or_default();

        if !meta_eksik.is_empty() {
            let win = window.clone();
            tokio::spawn(async move {
                let _ = toplu_meta_indir_impl(win, meta_eksik).await;
            });
        }
    }
}

/// Uygulama açıldığında yarım kalan kapak/meta zenginleştirmelerini kaldığı yerden devam ettirir.
#[tauri::command]
pub async fn eksik_isleri_devam_ettir(window: Window) -> Result<(), String> {
    arka_plan_zenginlestir_baslat(window);
    Ok(())
}

/// Pencereye sürüklenip bırakılan EPUB/PDF dosyalarını (veya klasörleri) ekler ve zenginleştirir.
#[tauri::command]
pub async fn dosyalari_ekle(window: Window, yollar: Vec<String>) -> Result<scanner::ScanResult, String> {
    let paths: Vec<std::path::PathBuf> = yollar.into_iter().map(std::path::PathBuf::from).collect();
    let res = tokio::task::spawn_blocking(move || scanner::dosyalari_ice_aktar(&paths))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;

    if res.yeni > 0 {
        arka_plan_zenginlestir_baslat(window);
    }
    Ok(res)
}

// ─── Kapak indirme ───────────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
pub struct KapakProgress {
    pub tamamlanan: u32,
    pub toplam:     u32,
    pub son_baslik: String,
    pub bitti:      bool,
}

#[derive(Serialize)]
pub struct TekliSonuc {
    pub basarili:  u32,
    pub basarisiz: u32,
}

fn ilk_yazar(yazar_str: Option<String>) -> Option<String> {
    let s = yazar_str?;
    let trimmed = s.trim();
    if trimmed.is_empty() { return None; }
    if let Ok(v) = serde_json::from_str::<Vec<String>>(trimmed) {
        v.into_iter().find(|y| !y.trim().is_empty())
    } else {
        Some(trimmed.to_owned())
    }
}

/// Tekil kapak yenileme
#[tauri::command]
pub async fn kapak_yenile(id: i64) -> Result<String, String> {
    let (mut baslik, mut yazar_str, isbn, isbn13, dosya_yolu) = db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, yazar, isbn, isbn13, dosya_yolu FROM kitaplar WHERE id = ?1",
            params![id],
            |r| Ok((
                r.get::<_, Option<String>>(0)?.unwrap_or_default(),
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
            )),
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    if scanner::gecersiz_baslik_mi(&baslik) {
        if let Some(ref yol) = dosya_yolu {
            let stem = Path::new(yol).file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let (yeni_b, yeni_y) = scanner::dosya_adindan_baslik_yazar(stem);
            baslik = yeni_b;
            if yazar_str.is_none() {
                yazar_str = yeni_y;
            }
        }
    }

    let yazar = ilk_yazar(yazar_str);
    let meta = KitapArama { baslik, yazar, isbn, isbn13, dosya_yolu };
    let http = shared_http_client()?;

    let bytes = tokio::task::spawn_blocking(move || cover::kapak_indir_cascade(&meta, http))
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Kapak bulunamadı".to_string())?;

    let (kapak_opt, sirt_rengi) = tokio::task::spawn_blocking(move || crate::commands::kitap::kapak_isle_ve_kaydet(&bytes))
        .await
        .map_err(|e| e.to_string())?;
    let Some(dosya_adi) = kapak_opt else {
        return Err("Kapak dosyası kaydedilemedi".to_string());
    };
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;
    let tam_yol = covers_dir.join(&dosya_adi);

    db::with_conn(|conn| {
        conn.execute(
            "UPDATE kitaplar SET kapak_dosya = ?1, sirt_rengi = ?2 WHERE id = ?3",
            params![dosya_adi, sirt_rengi, id],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    Ok(tam_yol.to_string_lossy().into_owned())
}

/// Toplu kapak indirme
#[tauri::command]
pub async fn toplu_kapak_indir(window: Window, ids: Vec<i64>) -> Result<TekliSonuc, String> {
    kapak_indir_impl(window, ids).await
}

async fn kapak_indir_impl(window: Window, ids: Vec<i64>) -> Result<TekliSonuc, String> {
    let Some(_kilid) = AtomicGuard::try_acquire(&KAPAK_INDIRME_AKTIF) else {
        log::info!("Arka plan kapak indirmesi zaten devam ediyor, yinelenen görev atlandı.");
        return Ok(TekliSonuc { basarili: 0, basarisiz: 0 });
    };
    KAPAK_IPTAL.store(false, Ordering::SeqCst);

    log::info!("{} kitap için arka plan kapak indirmesi başlıyor", ids.len());
    let toplam = ids.len() as u32;
    let mut basarili  = 0u32;
    let mut basarisiz = 0u32;

    let http = shared_http_client()?;

    for id in ids {
        if KAPAK_IPTAL.load(Ordering::SeqCst) {
            log::info!("Kapak indirme kullanıcı tarafından durduruldu.");
            break;
        }

        let kitap = db::with_conn(|conn| {
            conn.query_row(
                "SELECT baslik, yazar, isbn, isbn13, dosya_yolu FROM kitaplar WHERE id = ?1",
                params![id],
                |r| Ok((
                    r.get::<_, Option<String>>(0)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                )),
            )
            .map_err(|e| anyhow::anyhow!(e))
        });

        let (mut baslik, mut yazar_str, isbn, isbn13, dosya_yolu) = match kitap {
            Ok(v) => v,
            Err(_) => { basarisiz += 1; continue; }
        };

        if scanner::gecersiz_baslik_mi(&baslik) {
            if let Some(ref yol) = dosya_yolu {
                let stem = Path::new(yol).file_stem().and_then(|s| s.to_str()).unwrap_or("");
                let (yeni_b, yeni_y) = scanner::dosya_adindan_baslik_yazar(stem);
                baslik = yeni_b;
                if yazar_str.is_none() {
                    yazar_str = yeni_y;
                }
            }
        }

        let yazar = ilk_yazar(yazar_str);
        let baslik_goster = baslik.clone();
        let meta = KitapArama { baslik, yazar, isbn, isbn13, dosya_yolu };

        let bytes = tokio::task::spawn_blocking(move || cover::kapak_indir_cascade(&meta, http))
            .await
            .unwrap_or(None);

        match bytes {
            Some(data) => {
                let (kapak_opt, sirt_rengi) = tokio::task::spawn_blocking(move || crate::commands::kitap::kapak_isle_ve_kaydet(&data))
                    .await
                    .unwrap_or((None, None));
                if let Some(dosya_adi) = kapak_opt {
                    let _ = db::with_conn(|conn| {
                        conn.execute(
                            "UPDATE kitaplar SET kapak_dosya = ?1, sirt_rengi = ?2 WHERE id = ?3",
                            params![dosya_adi, sirt_rengi, id],
                        )?;
                        Ok(())
                    });
                    basarili += 1;
                    let _ = window.emit("kapak-guncellendi", id);
                } else {
                    basarisiz += 1;
                }
            }
            None => { basarisiz += 1; }
        }

        let _ = window.emit("kapak-progress", KapakProgress {
            tamamlanan: basarili + basarisiz,
            toplam,
            son_baslik: baslik_goster,
            bitti: false,
        });
    }

    let _ = window.emit("kapak-progress", KapakProgress {
        tamamlanan: basarili + basarisiz,
        toplam,
        son_baslik: String::new(),
        bitti: true,
    });

    Ok(TekliSonuc { basarili, basarisiz })
}

// ─── Meta veri indirme ───────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
pub struct MetaProgress {
    pub tamamlanan: u32,
    pub toplam:     u32,
    pub son_baslik: String,
    pub bitti:      bool,
}

/// Tek kitap için meta veri yenileme
#[tauri::command]
pub async fn meta_yenile(window: Window, id: i64) -> Result<(), String> {
    meta_yenile_ic(window, id, true).await
}

async fn meta_yenile_ic(window: Window, id: i64, zorla: bool) -> Result<(), String> {
    let (mut baslik, mut yazar_str, isbn, isbn13, dil, dosya_yolu, meta_manuel) = db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, yazar, isbn, isbn13, dil, dosya_yolu, COALESCE(meta_manuel, 0) FROM kitaplar WHERE id = ?1",
            params![id],
            |r| Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, i64>(6)? != 0,
            )),
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    if !zorla && meta_manuel {
        return Ok(());
    }

    // Eğer başlık "Untitled" gibi geçersiz bir gömülü başlıksa dosya adından düzelt
    let mut duzeltilen_baslik: Option<String> = None;
    let mut duzeltilen_yazar: Option<String> = None;
    if scanner::gecersiz_baslik_mi(&baslik) {
        if let Some(ref yol) = dosya_yolu {
            let stem = Path::new(yol).file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let (yeni_b, yeni_y) = scanner::dosya_adindan_baslik_yazar(stem);
            if !scanner::gecersiz_baslik_mi(&yeni_b) {
                baslik = yeni_b.clone();
                duzeltilen_baslik = Some(yeni_b);
            }
            if yazar_str.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true) {
                if let Some(y) = yeni_y {
                    yazar_str = Some(y.clone());
                    duzeltilen_yazar = serde_json::to_string(&vec![y]).ok();
                }
            }
        }
    }

    if let Some(ref b) = duzeltilen_baslik {
        let _ = db::with_conn(|conn| {
            conn.execute(
                "UPDATE kitaplar SET baslik = ?1, yazar = COALESCE(?2, yazar) WHERE id = ?3",
                params![b, duzeltilen_yazar, id],
            )?;
            Ok(())
        });
    }

    let yazar = ilk_yazar(yazar_str);
    let sorgu = AramaParametreleri { baslik, yazar, isbn, isbn13, dil };
    let http = shared_http_client()?;

    let meta = tokio::task::spawn_blocking(move || metadata::meta_cek(&sorgu, http))
        .await
        .map_err(|e| e.to_string())?;

    let Some(meta) = meta else {
        if duzeltilen_baslik.is_some() {
            let _ = window.emit("meta-guncellendi", id);
        }
        return Err("Meta veri bulunamadı".to_string());
    };

    // Mevcut kapak yoksa ve kaynak kapak URL'si döndürdüyse indir
    let mevcut_kapak_var: bool = db::with_conn(|conn| {
        let k: Option<String> = conn
            .query_row("SELECT kapak_dosya FROM kitaplar WHERE id = ?1", params![id], |r| r.get(0))
            .unwrap_or(None);
        Ok(k.map(|s| !s.trim().is_empty()).unwrap_or(false))
    })
    .unwrap_or(false);

    let mut kapak_dosya_adi: Option<String> = None;
    let mut sirt_rengi: Option<String> = None;

    if !mevcut_kapak_var {
        if let Some(ref url) = meta.kapak_url {
            if url.starts_with("http") {
                let url = url.clone();
                let bytes = tokio::task::spawn_blocking(move || -> Option<Vec<u8>> {
                    let resp = http.get(&url).send().ok()?;
                    if !resp.status().is_success() { return None; }
                    resp.bytes().ok().map(|b| b.to_vec())
                })
                .await
                .unwrap_or(None);

                if let Some(data) = bytes {
                    if let Ok(covers_dir) = app_dirs::get_covers_dir() {
                        let dosya_adi = format!("{}.jpg", uuid::Uuid::new_v4());
                        let tam_yol   = covers_dir.join(&dosya_adi);
                        if std::fs::write(&tam_yol, &data).is_ok() {
                            let tam_yol_renk = tam_yol.clone();
                            sirt_rengi = tokio::task::spawn_blocking(move || kapak_baskin_renk(&tam_yol_renk))
                                .await
                                .ok()
                                .flatten();
                            kapak_dosya_adi = Some(dosya_adi);
                        }
                    }
                }
            }
        }
    }

    db::with_conn(|conn| {
        let yazar_json = meta.yazar.as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_default());
        let tur_json = meta.tur.as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_default());
        let dil_norm = meta.dil.as_deref().and_then(crate::metin::turkce::dil_normallestir);
        let baslik_opt = if !meta.baslik.trim().is_empty() && !scanner::gecersiz_baslik_mi(&meta.baslik) {
            Some(meta.baslik.trim().to_owned())
        } else {
            None
        };

        conn.execute(
            "UPDATE kitaplar SET
                baslik       = COALESCE(?1,  baslik),
                yazar        = COALESCE(?2,  yazar),
                isbn         = COALESCE(?3,  isbn),
                isbn13       = COALESCE(?4,  isbn13),
                yayinevi     = COALESCE(?5,  yayinevi),
                cevirmen     = COALESCE(?6,  cevirmen),
                yayin_tarihi = COALESCE(?7,  yayin_tarihi),
                sayfa_sayisi = COALESCE(?8,  sayfa_sayisi),
                dil          = COALESCE(?9,  dil),
                tur          = COALESCE(?10, tur),
                seri         = COALESCE(?11, seri),
                seri_no      = COALESCE(?12, seri_no),
                puan         = COALESCE(?13, puan),
                oy_sayisi    = COALESCE(?14, oy_sayisi),
                aciklama     = COALESCE(?15, aciklama),
                ozgun_ad     = COALESCE(?16, ozgun_ad),
                kaynak_url   = COALESCE(?17, kaynak_url),
                kaynak_adi   = COALESCE(?18, kaynak_adi),
                kapak_dosya  = COALESCE(kapak_dosya, ?19),
                sirt_rengi   = COALESCE(sirt_rengi, ?20),
                guncelleme_tarihi = datetime('now')
             WHERE id = ?21 AND (?22 = 1 OR meta_manuel = 0 OR meta_manuel IS NULL)",
            params![
                baslik_opt,
                yazar_json,
                meta.isbn,
                meta.isbn13,
                meta.yayinevi,
                meta.cevirmen,
                meta.yayin_tarihi,
                meta.sayfa_sayisi,
                dil_norm,
                tur_json,
                meta.seri,
                meta.seri_no,
                meta.puan,
                meta.oy_sayisi,
                meta.aciklama,
                meta.ozgun_ad,
                meta.kaynak_url,
                meta.kaynak_adi,
                kapak_dosya_adi,
                sirt_rengi,
                id,
                if zorla { 1 } else { 0 },
            ],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    let _ = window.emit("meta-guncellendi", id);
    Ok(())
}

/// Kullanıcının verdiği doğrudan kaynak linkinden (Kitapyurdu, Goodreads, 1000Kitap, Amazon vb.)
/// meta veri ve eksikse kapak çeker.
#[tauri::command]
pub async fn meta_urlden_cek(window: Window, id: i64, url: String) -> Result<String, String> {
    let temiz_url = url.trim().to_owned();
    if !temiz_url.starts_with("http://") && !temiz_url.starts_with("https://") {
        return Err("Geçerli bir http veya https bağlantısı gir".to_owned());
    }
    let http = shared_http_client()?;
    let url_c = temiz_url.clone();
    let meta = tokio::task::spawn_blocking(move || metadata::direkt_url_cek(&url_c, http))
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Bu bağlantıdan meta veri okunamadı. Desteklenen kaynak: Kitapyurdu, Goodreads, 1000Kitap, Amazon TR, BKM, İdefix, Storytel, Martı.".to_owned())?;

    let mevcut_kapak_var: bool = db::with_conn(|conn| {
        let k: Option<String> = conn
            .query_row("SELECT kapak_dosya FROM kitaplar WHERE id = ?1", params![id], |r| r.get(0))
            .unwrap_or(None);
        Ok(k.map(|s| !s.trim().is_empty()).unwrap_or(false))
    })
    .unwrap_or(false);

    let mut kapak_dosya_adi: Option<String> = None;
    let mut sirt_rengi: Option<String> = None;
    if !mevcut_kapak_var {
    if let Some(ref k_url) = meta.kapak_url {
        if k_url.starts_with("http") {
            let ku = k_url.clone();
            let bytes = tokio::task::spawn_blocking(move || -> Option<Vec<u8>> {
                let r = http.get(&ku).send().ok()?;
                if !r.status().is_success() { return None; }
                r.bytes().ok().map(|b| b.to_vec())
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
                        kapak_dosya_adi = Some(ad);
                    }
                }
            }
        }
    }
    }

    let kaynak_etiket = meta.kaynak_adi.clone().unwrap_or_else(|| "Kaynak".to_owned());
    db::with_conn(|conn| {
        let yazar_json = meta.yazar.as_ref().map(|v| serde_json::to_string(v).unwrap_or_default());
        let tur_json = meta.tur.as_ref().map(|v| serde_json::to_string(v).unwrap_or_default());
        let dil_norm = meta.dil.as_deref().and_then(crate::metin::turkce::dil_normallestir);
        let baslik_opt = if !meta.baslik.trim().is_empty() { Some(meta.baslik.trim().to_owned()) } else { None };

        conn.execute(
            "UPDATE kitaplar SET
                baslik       = COALESCE(?1,  baslik),
                yazar        = COALESCE(?2,  yazar),
                isbn         = COALESCE(?3,  isbn),
                isbn13       = COALESCE(?4,  isbn13),
                yayinevi     = COALESCE(?5,  yayinevi),
                cevirmen     = COALESCE(?6,  cevirmen),
                yayin_tarihi = COALESCE(?7,  yayin_tarihi),
                sayfa_sayisi = COALESCE(?8,  sayfa_sayisi),
                dil          = COALESCE(?9,  dil),
                tur          = COALESCE(?10, tur),
                seri         = COALESCE(?11, seri),
                seri_no      = COALESCE(?12, seri_no),
                puan         = COALESCE(?13, puan),
                oy_sayisi    = COALESCE(?14, oy_sayisi),
                aciklama     = COALESCE(?15, aciklama),
                ozgun_ad     = COALESCE(?16, ozgun_ad),
                kaynak_url   = ?17,
                kaynak_adi   = COALESCE(?18, kaynak_adi),
                kapak_dosya  = COALESCE(kapak_dosya, ?19),
                sirt_rengi   = COALESCE(sirt_rengi, ?20),
                guncelleme_tarihi = datetime('now')
             WHERE id = ?21",
            params![
                baslik_opt,
                yazar_json,
                meta.isbn,
                meta.isbn13,
                meta.yayinevi,
                meta.cevirmen,
                meta.yayin_tarihi,
                meta.sayfa_sayisi,
                dil_norm,
                tur_json,
                meta.seri,
                meta.seri_no,
                meta.puan,
                meta.oy_sayisi,
                meta.aciklama,
                meta.ozgun_ad,
                temiz_url,
                meta.kaynak_adi,
                kapak_dosya_adi,
                sirt_rengi,
                id,
            ],
        )?;
        Ok(())
    })
    .map_err(|e| e.to_string())?;

    let _ = window.emit("meta-guncellendi", id);
    Ok(format!("{kaynak_etiket} bağlantısından meta veri güncellendi"))
}

/// Toplu meta indirme
#[tauri::command]
pub async fn toplu_meta_indir(window: Window, ids: Vec<i64>) -> Result<TekliSonuc, String> {
    toplu_meta_indir_impl(window, ids).await
}

async fn toplu_meta_indir_impl(window: Window, ids: Vec<i64>) -> Result<TekliSonuc, String> {
    let Some(_kilid) = AtomicGuard::try_acquire(&META_INDIRME_AKTIF) else {
        log::info!("Arka plan meta indirmesi zaten devam ediyor, yinelenen görev atlandı.");
        return Ok(TekliSonuc { basarili: 0, basarisiz: 0 });
    };
    META_IPTAL.store(false, Ordering::SeqCst);

    log::info!("{} kitap için arka plan meta indirmesi başlıyor", ids.len());
    let toplam = ids.len() as u32;
    let mut basarili  = 0u32;
    let mut basarisiz = 0u32;

    for id in ids {
        if META_IPTAL.load(Ordering::SeqCst) {
            log::info!("Meta indirme kullanıcı tarafından durduruldu.");
            break;
        }

        match meta_yenile_ic(window.clone(), id, false).await {
            Ok(_)  => basarili  += 1,
            Err(_) => basarisiz += 1,
        }

        let baslik: String = db::with_conn(|conn| {
            conn.query_row(
                "SELECT baslik FROM kitaplar WHERE id = ?1",
                params![id],
                |r| r.get(0),
            ).map_err(|e| anyhow::anyhow!(e))
        }).unwrap_or_default();

        let _ = window.emit("meta-progress", MetaProgress {
            tamamlanan: basarili + basarisiz,
            toplam,
            son_baslik: baslik,
            bitti: false,
        });

        tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
    }

    let _ = window.emit("meta-progress", MetaProgress {
        tamamlanan: basarili + basarisiz,
        toplam,
        son_baslik: String::new(),
        bitti: true,
    });

    Ok(TekliSonuc { basarili, basarisiz })
}

// ─── Watcher yönetimi ────────────────────────────────────────────────────────

fn reload_watchers(
    app: &AppHandle,
    state: &State<'_, WatcherState>,
) -> Result<(), String> {
    let folders = load_folders()?;
    let mut watchers = state.0.lock().map_err(|e| e.to_string())?;
    watchers.clear();
    for folder in &folders {
        match watcher::start_watcher(Path::new(folder), app.clone()) {
            Ok(w)  => watchers.push(w),
            Err(e) => log::warn!("Watcher başlatılamadı {folder}: {e}"),
        }
    }
    Ok(())
}

#[tauri::command]
pub fn start_library_watch(
    app: AppHandle,
    state: State<'_, WatcherState>,
) -> Result<(), String> {
    reload_watchers(&app, &state)
}
