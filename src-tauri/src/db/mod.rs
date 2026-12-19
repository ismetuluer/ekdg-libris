pub mod migrations;

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::sync::{Mutex, OnceLock};

use crate::app_dirs;

static DB: OnceLock<Mutex<Connection>> = OnceLock::new();

/// Veritabanını başlatır; WAL + foreign_keys + migrasyon.
pub fn init() -> Result<()> {
    let db_path = app_dirs::get_db_path()?;
    let mut conn = Connection::open(&db_path)
        .with_context(|| format!("SQLite açılamadı: {}", db_path.display()))?;

    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;

    migrations::run_migrations(&mut conn)
        .context("Veritabanı migrasyonu başarısız. Uygulama başlatılamıyor.")?;

    DB.set(Mutex::new(conn))
        .map_err(|_| anyhow::anyhow!("DB zaten başlatıldı"))?;

    log::info!("Veritabanı hazır: {}", db_path.display());
    Ok(())
}

/// Global bağlantı üzerinde işlem yapar.
pub fn with_conn<F, T>(f: F) -> Result<T>
where
    F: FnOnce(&Connection) -> Result<T>,
{
    let guard = DB
        .get()
        .context("DB başlatılmadı")?
        .lock()
        .map_err(|e| anyhow::anyhow!("DB kilidi alınamadı: {e}"))?;
    f(&guard)
}

/// SQLite user_version değerini döndürür (şema versiyonu).
pub fn get_schema_version() -> Result<u32> {
    with_conn(|conn| {
        let v: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
        Ok(v)
    })
}
