use std::path::Path;
use serde::{Deserialize, Serialize};

use crate::app_dirs;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HariciTema {
    pub id:       String,
    pub ad:       String,
    pub yazar:    Option<String>,
    pub versiyon: Option<String>,
    pub css:      String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HariciEklentiManifest {
    pub id:       String,
    pub ad:       String,
    pub versiyon: String,
    pub yazar:    Option<String>,
    pub aciklama: Option<String>,
    pub giris:    String,
    pub kod:      Option<String>,
}

/// `data/themes/` klasöründeki `.css` ve `.json` kullanıcı temalarını okur.
#[tauri::command]
pub fn get_harici_temalar() -> Result<Vec<HariciTema>, String> {
    let dir = app_dirs::get_themes_dir().map_err(|e| e.to_string())?;
    let mut temalar = Vec::new();

    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(_) => return Ok(temalar),
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();
            if ext == "css" {
                if let Ok(css) = std::fs::read_to_string(&path) {
                    let id = path
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("ozel")
                        .to_owned();
                    temalar.push(HariciTema {
                        ad: id.replace(['-', '_'], " "),
                        id,
                        yazar: None,
                        versiyon: None,
                        css,
                    });
                }
            } else if ext == "json" {
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        let id = path
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("ozel")
                            .to_owned();
                        let ad = val
                            .get("ad")
                            .and_then(|v| v.as_str())
                            .unwrap_or(&id)
                            .to_owned();
                        let yazar = val.get("yazar").and_then(|v| v.as_str()).map(str::to_owned);
                        let versiyon = val.get("versiyon").and_then(|v| v.as_str()).map(str::to_owned);
                        let css = json_tema_to_css(&id, &val);
                        temalar.push(HariciTema { id, ad, yazar, versiyon, css });
                    }
                }
            }
        } else if path.is_dir() {
            let css_path = path.join("theme.css");
            if css_path.exists() {
                if let Ok(css) = std::fs::read_to_string(&css_path) {
                    let id = path
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("ozel")
                        .to_owned();
                    let meta_path = path.join("theme.json");
                    let meta_val = std::fs::read_to_string(&meta_path)
                        .ok()
                        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());
                    let ad = meta_val
                        .as_ref()
                        .and_then(|v| v.get("ad"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(&id)
                        .to_owned();
                    let yazar = meta_val
                        .as_ref()
                        .and_then(|v| v.get("yazar"))
                        .and_then(|v| v.as_str())
                        .map(str::to_owned);
                    let versiyon = meta_val
                        .as_ref()
                        .and_then(|v| v.get("versiyon"))
                        .and_then(|v| v.as_str())
                        .map(str::to_owned);
                    temalar.push(HariciTema { id, ad, yazar, versiyon, css });
                }
            }
        }
    }

    temalar.sort_by(|a, b| a.ad.cmp(&b.ad));
    Ok(temalar)
}

fn json_tema_to_css(id: &str, val: &serde_json::Value) -> String {
    let mut vars = String::new();
    if let Some(renkler) = val.get("renkler").and_then(|v| v.as_object()) {
        for (k, v) in renkler {
            if let Some(s) = v.as_str() {
                let key = if k.starts_with("--") { k.clone() } else { format!("--{k}") };
                vars.push_str(&format!("  {key}: {s};\n"));
            }
        }
    }
    format!("[data-theme-id=\"{id}\"] {{\n{vars}}}\n")
}

/// `data/plugins/<id>/manifest.json` içindeki kullanıcı JS eklentilerini tarar.
#[tauri::command]
pub fn get_harici_eklentiler() -> Result<Vec<HariciEklentiManifest>, String> {
    let dir = app_dirs::get_plugins_dir().map_err(|e| e.to_string())?;
    let mut sonuc = Vec::new();

    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(_) => return Ok(sonuc),
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let manifest_path = path.join("manifest.json");
        if !manifest_path.exists() {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(&manifest_path) else { continue; };
        let Ok(mut manifest) = serde_json::from_str::<HariciEklentiManifest>(&raw) else { continue; };

        let entry_file = path.join(&manifest.giris);
        if entry_file.exists() && entry_file.starts_with(&path) {
            manifest.kod = std::fs::read_to_string(&entry_file).ok();
        }
        sonuc.push(manifest);
    }

    sonuc.sort_by(|a, b| a.ad.cmp(&b.ad));
    Ok(sonuc)
}

fn klasor_ac_windows(path: &Path) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|e| e.to_string())?;
    std::process::Command::new("explorer")
        .arg(path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn tema_klasoru_ac() -> Result<(), String> {
    let dir = app_dirs::get_themes_dir().map_err(|e| e.to_string())?;
    klasor_ac_windows(&dir)
}

#[tauri::command]
pub fn eklenti_klasoru_ac() -> Result<(), String> {
    let dir = app_dirs::get_plugins_dir().map_err(|e| e.to_string())?;
    klasor_ac_windows(&dir)
}
