pub mod ayarlar;
pub mod cihaz;
pub mod eklenti;
pub mod export;
pub mod hakkinda;
pub mod hedef;
pub mod istatistik;
pub mod kitap;
pub mod kutuphane;
pub mod telegram;
pub mod v2;

#[tauri::command]
pub fn ping() -> &'static str {
    "pong"
}
