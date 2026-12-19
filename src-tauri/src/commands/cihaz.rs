use std::path::Path;
use serde::Serialize;

use crate::{
    cihaz::{self, AlintiKaydi, BagliCihaz, CihazKitabi, KoboOkumaKaydi, SmtpAyarlari},
    db, settings,
};

#[derive(Debug, Clone, Serialize)]
pub struct KoboVeriPaketi {
    pub okuma:     Vec<KoboOkumaKaydi>,
    pub alintilar: Vec<AlintiKaydi>,
}

#[tauri::command]
pub async fn cihazlari_tara() -> Result<Vec<BagliCihaz>, String> {
    tokio::task::spawn_blocking(cihaz::cihazlari_tara)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cihaz_kitaplari_listele(surucu: String, tip: String) -> Result<Vec<CihazKitabi>, String> {
    tokio::task::spawn_blocking(move || cihaz::cihaz_kitaplari(&surucu, &tip))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cihaza_kitap_gonder(
    surucu: String,
    tip: String,
    kitap_ids: Vec<i64>,
) -> Result<u32, String> {
    let yollar: Vec<String> = db::with_conn(|conn| {
        let mut liste = Vec::new();
        for id in &kitap_ids {
            if let Ok(Some(y)) = conn.query_row(
                "SELECT dosya_yolu FROM kitaplar WHERE id = ?1",
                rusqlite::params![id],
                |r| r.get::<_, Option<String>>(0),
            ) {
                liste.push(y);
            }
        }
        Ok(liste)
    })
    .map_err(|e| e.to_string())?;

    if yollar.is_empty() {
        return Err("Seçilen kitapların bağlı dosyası yok".to_owned());
    }

    tokio::task::spawn_blocking(move || -> Result<u32, String> {
        let mut gonderilen = 0u32;
        for y in yollar {
            if cihaz::cihaza_dosya_kopyala(&surucu, &tip, Path::new(&y)).is_ok() {
                gonderilen += 1;
            }
        }
        Ok(gonderilen)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn cihazdan_kitap_al(kaynak_yol: String, hedef_klasor: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || -> Result<String, String> {
        let src = Path::new(&kaynak_yol);
        let dst_dir = Path::new(&hedef_klasor);
        if !src.exists() {
            return Err("Cihazdaki dosya bulunamadı".to_owned());
        }
        std::fs::create_dir_all(dst_dir).map_err(|e| e.to_string())?;
        let ad = src.file_name().ok_or_else(|| "Geçersiz dosya adı".to_owned())?;
        let dst = dst_dir.join(ad);
        std::fs::copy(src, &dst).map_err(|e| e.to_string())?;
        Ok(dst.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn kobo_verileri_al(surucu: String) -> Result<KoboVeriPaketi, String> {
    tokio::task::spawn_blocking(move || {
        let (okuma, alintilar) = cihaz::kobo_verileri_oku(&surucu).map_err(|e| e.to_string())?;
        Ok(KoboVeriPaketi { okuma, alintilar })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn kindle_alintilari_al(surucu: String) -> Result<Vec<AlintiKaydi>, String> {
    tokio::task::spawn_blocking(move || cihaz::kindle_alintilari_oku(&surucu).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn kindle_eposta_gonder_cmd(kitap_id: i64) -> Result<String, String> {
    let (baslik, dosya_yolu) = db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, dosya_yolu FROM kitaplar WHERE id = ?1",
            rusqlite::params![kitap_id],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)),
        )
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    let Some(yol) = dosya_yolu else {
        return Err("Bu kitabın bağlı dosyası yok".to_owned());
    };

    let oku = |k: &str| settings::get_setting(k).ok().flatten().unwrap_or_default();
    let cfg = SmtpAyarlari {
        host: oku("kindle_smtp_host"),
        port: oku("kindle_smtp_port").parse::<u16>().unwrap_or(465),
        kullanici: oku("kindle_smtp_user"),
        parola: oku("kindle_smtp_pass"),
        kindle_adres: oku("kindle_email"),
    };

    tokio::task::spawn_blocking(move || {
        cihaz::kindle_eposta_gonder(&cfg, Path::new(&yol), &baslik).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok("Kindle e-posta adresine gönderildi".to_owned())
}
