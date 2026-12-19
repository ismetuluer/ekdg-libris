use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Serialize, Deserialize)]
struct AppConfig {
    data_dir: String,
}

/// Katman 1: %APPDATA%\EKDG-Kitaplık\  (değiştirilemez)
pub fn get_config_dir() -> Result<PathBuf> {
    let appdata = std::env::var("APPDATA").context("%APPDATA% ortam değişkeni bulunamadı")?;
    Ok(PathBuf::from(appdata).join("EKDG-Kitaplık"))
}

/// Katman 1: %APPDATA%\EKDG-Kitaplık\config.json
pub fn get_config_file() -> Result<PathBuf> {
    Ok(get_config_dir()?.join("config.json"))
}

fn default_data_dir() -> Result<PathBuf> {
    Ok(get_config_dir()?.join("data"))
}

fn read_config() -> Result<AppConfig> {
    let path = get_config_file()?;
    if !path.exists() {
        let default = AppConfig {
            data_dir: default_data_dir()?.to_string_lossy().into_owned(),
        };
        write_config(&default)?;
        return Ok(default);
    }
    let raw = std::fs::read_to_string(&path)
        .with_context(|| format!("config.json okunamadı: {}", path.display()))?;
    serde_json::from_str(&raw).context("config.json parse hatası")
}

fn write_config(cfg: &AppConfig) -> Result<()> {
    let path = get_config_file()?;
    std::fs::create_dir_all(path.parent().unwrap())?;
    let json = serde_json::to_string_pretty(cfg)?;
    std::fs::write(&path, json)
        .with_context(|| format!("config.json yazılamadı: {}", path.display()))
}

/// Uygulama .exe yanında `portable.flag` veya `data/` klasörü varsa taşınabilir mod etkinleşir.
pub fn is_portable_mode() -> bool {
    portable_data_dir().is_some()
}

fn portable_data_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let exe_dir = exe.parent()?;
    let dir_str = exe_dir.to_string_lossy().to_lowercase();
    if dir_str.contains("\\target\\debug") || dir_str.contains("\\target\\release") {
        return None;
    }
    if exe_dir.join("portable.flag").exists() || exe_dir.join("data").is_dir() {
        return Some(exe_dir.join("data"));
    }
    None
}

/// Katman 2: portable mod varsa exe/data, yoksa config.json'daki data_dir
pub fn get_data_dir() -> Result<PathBuf> {
    if let Some(p) = portable_data_dir() {
        return Ok(p);
    }
    let cfg = read_config()?;
    Ok(PathBuf::from(cfg.data_dir))
}

pub fn get_db_path() -> Result<PathBuf> {
    Ok(get_data_dir()?.join("kitaplik.db"))
}

pub fn get_covers_dir() -> Result<PathBuf> {
    Ok(get_data_dir()?.join("covers"))
}

pub fn get_plugins_dir() -> Result<PathBuf> {
    Ok(get_data_dir()?.join("plugins"))
}

pub fn get_themes_dir() -> Result<PathBuf> {
    Ok(get_data_dir()?.join("themes"))
}

/// config_dir + data_dir + tüm alt klasörleri oluşturur.
pub fn ensure_dirs() -> Result<()> {
    let config_dir = get_config_dir()?;
    std::fs::create_dir_all(&config_dir)
        .with_context(|| format!("config dizini oluşturulamadı: {}", config_dir.display()))?;

    // config.json yoksa oluşturur (read_config() içinde)
    let data_dir = get_data_dir()?;

    let dirs = [
        data_dir.clone(),
        data_dir.join("covers"),
        data_dir.join("plugins"),
        data_dir.join("themes"),
        data_dir.join("fonts"),
    ];
    for dir in &dirs {
        if !dir.exists() {
            std::fs::create_dir_all(dir)
                .with_context(|| format!("dizin oluşturulamadı: {}", dir.display()))?;
            log::info!("Dizin oluşturuldu: {}", dir.display());
        }
    }
    Ok(())
}

/// data_dir yolunu değiştirir; yeni klasörü oluşturur, config.json günceller.
/// Mevcut veriyi taşımaz — kullanıcı manuel taşır (v1.1 planında).
pub fn set_data_dir(new_path: &str) -> Result<()> {
    let new = PathBuf::from(new_path);
    let sub_dirs = ["covers", "plugins", "themes", "fonts"];
    std::fs::create_dir_all(&new)
        .with_context(|| format!("Yeni veri dizini oluşturulamadı: {}", new.display()))?;
    for sub in &sub_dirs {
        std::fs::create_dir_all(new.join(sub))?;
    }
    let cfg = AppConfig {
        data_dir: new.to_string_lossy().into_owned(),
    };
    write_config(&cfg)?;
    log::info!("Veri dizini değiştirildi: {}", new.display());
    Ok(())
}
