use anyhow::Result;
use rusqlite::params;

use crate::{changelog, db};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Changelog içeriğini embed eder; build'de derlenir.
const CHANGELOG_MD: &str = include_str!("../../resources/changelog.md");

/// Bu sürümün changelog notunu döndürür.
fn changelog_notu() -> String {
    let entries = changelog::parse_changelog(CHANGELOG_MD);
    entries
        .into_iter()
        .find(|e| e.surum == APP_VERSION)
        .map(|e| e.notlar.join("\n"))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "—".to_owned())
}

/// Sürüm kaydını `surumler` tablosuna ekler (varsa dokunmaz).
pub fn init_version() -> Result<()> {
    let notlar = changelog_notu();
    db::with_conn(|conn| {
        conn.execute(
            "INSERT OR IGNORE INTO surumler (surum, tarih, notlar) VALUES (?1, date('now'), ?2)",
            params![APP_VERSION, notlar],
        )?;
        Ok(())
    })
}

#[tauri::command]
pub fn get_version() -> &'static str {
    APP_VERSION
}
