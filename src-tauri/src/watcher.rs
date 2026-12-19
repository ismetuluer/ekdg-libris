use std::path::Path;

use anyhow::{Context, Result};
use notify::{
    event::{CreateKind, RemoveKind},
    Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
pub struct LibraryChangedPayload {
    pub olay: String,      // "eklendi" | "silindi"
    pub dosya_yolu: String,
}

pub struct LibraryWatcher {
    // Drop edilince watcher durur.
    _watcher: RecommendedWatcher,
}

pub fn start_watcher(dir: &Path, app_handle: AppHandle) -> Result<LibraryWatcher> {
    let dir = dir.to_path_buf();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        let event = match res {
            Ok(e) => e,
            Err(err) => {
                log::warn!("Watcher hatası: {err}");
                return;
            }
        };

        let olay = match &event.kind {
            EventKind::Create(CreateKind::File) => "eklendi",
            EventKind::Remove(RemoveKind::File) => "silindi",
            _ => return,
        };

        for path in &event.paths {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();

            if ext != "epub" && ext != "pdf" {
                continue;
            }

            let payload = LibraryChangedPayload {
                olay: olay.to_owned(),
                dosya_yolu: path.to_string_lossy().into_owned(),
            };

            if let Err(err) = app_handle.emit("library-changed", &payload) {
                log::warn!("Event emit hatası: {err}");
            }
        }
    })
    .context("Watcher oluşturulamadı")?;

    watcher
        .watch(&dir, RecursiveMode::Recursive)
        .with_context(|| format!("İzleme başlatılamadı: {}", dir.display()))?;

    log::info!("Klasör izleniyor: {}", dir.display());
    Ok(LibraryWatcher { _watcher: watcher })
}
