use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::{app_dirs, changelog, db, settings, updater, version};

#[derive(Serialize, Deserialize)]
pub struct AppInfo {
    pub surum: String,
    pub schema_version: u32,
    pub data_dir: String,
    pub config_dir: String,
    pub portable: bool,
}

#[tauri::command]
pub fn get_app_info() -> Result<AppInfo, String> {
    let schema_version = db::get_schema_version().map_err(|e| e.to_string())?;
    let data_dir = app_dirs::get_data_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())?;
    let config_dir = app_dirs::get_config_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())?;

    Ok(AppInfo {
        surum: version::APP_VERSION.to_owned(),
        schema_version,
        data_dir,
        config_dir,
        portable: app_dirs::is_portable_mode(),
    })
}

const CHANGELOG_MD: &str = include_str!("../../../resources/changelog.md");

#[tauri::command]
pub fn get_changelog() -> Vec<changelog::SurumNotu> {
    changelog::parse_changelog(CHANGELOG_MD)
}

#[tauri::command]
pub async fn guncelleme_kontrol_et() -> Result<updater::UpdateInfo, String> {
    tokio::task::spawn_blocking(updater::check_for_update)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn guncelleme_indir_ve_kur(
    app: AppHandle,
    info: updater::UpdateInfo,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        updater::download_and_install(&app, &info, |v| {
            let _ = settings::set_setting("pending_update_version", v);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn guncelleme_baslangic_durumu() -> updater::StartupUpdateStatus {
    let pending = settings::get_setting("pending_update_version")
        .ok()
        .flatten()
        .filter(|s| !s.trim().is_empty());
    if pending.is_some() {
        let _ = settings::set_setting("pending_update_version", "");
    }
    updater::take_startup_status(pending)
}
