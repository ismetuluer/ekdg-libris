pub mod ai;
pub mod app_dirs;
pub mod calibre;
pub mod changelog;
pub mod cihaz;
pub mod commands;
pub mod db;
pub mod dosya_analizi;
pub mod dosya_yazici;
pub mod epub;
pub mod icerik_sunucusu;
pub mod metin;
pub mod model;
pub mod pdf;
pub mod plugins;
pub mod scanner;
pub mod settings;
pub mod updater;
pub mod version;
pub mod watcher;

use std::io::Write;
use std::sync::Mutex;
use tauri::Manager;
use watcher::LibraryWatcher;

pub struct WatcherState(pub Mutex<Vec<LibraryWatcher>>);

impl Default for WatcherState {
    fn default() -> Self {
        WatcherState(Mutex::new(Vec::new()))
    }
}

struct DosyaVeKonsolLogger {
    dosya: Option<Mutex<std::fs::File>>,
    max_level: log::LevelFilter,
}

impl log::Log for DosyaVeKonsolLogger {
    fn enabled(&self, metadata: &log::Metadata) -> bool {
        metadata.level() <= self.max_level
    }

    fn log(&self, record: &log::Record) {
        if !self.enabled(record.metadata()) {
            return;
        }
        let zaman = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
        let satir = format!("[{zaman} {} {}] {}\n", record.level(), record.target(), record.args());
        let _ = std::io::stderr().write_all(satir.as_bytes());
        if let Some(ref m) = self.dosya {
            if let Ok(mut f) = m.lock() {
                let _ = f.write_all(satir.as_bytes());
                let _ = f.flush();
            }
        }
    }

    fn flush(&self) {
        let _ = std::io::stderr().flush();
        if let Some(ref m) = self.dosya {
            if let Ok(mut f) = m.lock() {
                let _ = f.flush();
            }
        }
    }
}

fn logger_baslat() {
    let log_dosya = app_dirs::get_data_dir().ok().and_then(|dir| {
        let _ = std::fs::create_dir_all(&dir);
        let yol = dir.join("ekdg-libris.log");
        // 2 MB üzeri eski logu sıfırla
        if std::fs::metadata(&yol).map(|m| m.len() > 2 * 1024 * 1024).unwrap_or(false) {
            let _ = std::fs::write(&yol, b"");
        }
        std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&yol)
            .ok()
            .map(Mutex::new)
    });

    let logger = Box::new(DosyaVeKonsolLogger {
        dosya: log_dosya,
        max_level: log::LevelFilter::Info,
    });
    if log::set_boxed_logger(logger).is_ok() {
        log::set_max_level(log::LevelFilter::Info);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    app_dirs::ensure_dirs().expect("dizinler oluşturulamadı");
    logger_baslat();
    db::init().expect("veritabanı başlatılamadı");
    settings::init_defaults().expect("varsayılan ayarlar yazılamadı");
    settings::init_plugin_defaults().expect("varsayılan plugin kayıtları yazılamadı");
    version::init_version().expect("sürüm kaydı yazılamadı");

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(WatcherState::default())
        .setup(|app| {
            let canli_izle = settings::get_setting("canli_izleme_aktif")
                .ok()
                .flatten()
                .as_deref()
                != Some("false");
            if canli_izle {
                let handle = app.handle().clone();
                let state = app.state::<WatcherState>();
                if let Err(err) = commands::kutuphane::start_library_watch(handle, state) {
                    log::warn!("Watcher otomatik başlatılamadı: {err}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            // Ayarlar
            commands::ayarlar::get_setting,
            commands::ayarlar::set_setting,
            commands::ayarlar::get_all_settings,
            commands::ayarlar::get_schema_version,
            commands::ayarlar::get_data_dir,
            commands::ayarlar::set_data_dir,
            commands::ayarlar::get_plugin_listesi,
            commands::ayarlar::plugin_guncelle,
            commands::ayarlar::get_sistem_fontlari,
            commands::ayarlar::get_epub_editor_kurallari,
            commands::ayarlar::epub_editor_kural_ekle,
            commands::ayarlar::epub_editor_kural_sil,
            commands::ayarlar::get_kaynak_kurallari,
            commands::ayarlar::kaynak_kural_ekle,
            commands::ayarlar::kaynak_kural_sil,
            commands::ayarlar::get_tur_cevirileri,
            commands::ayarlar::tur_cevirisi_ekle,
            commands::ayarlar::tur_cevirisi_sil,
            commands::ayarlar::get_yasakli_turler,
            commands::ayarlar::yasakli_tur_ekle,
            commands::ayarlar::yasakli_tur_sil,
            commands::ayarlar::get_tum_tur_sozlugu,
            commands::ayarlar::tur_cevirisi_kaydet_ve_uygula,
            commands::ayarlar::ai_tamamla,
            commands::ayarlar::ai_test_baglanti,
            // Hakkında ve kendi kendine güncelleme
            commands::hakkinda::get_app_info,
            commands::hakkinda::get_changelog,
            commands::hakkinda::guncelleme_kontrol_et,
            commands::hakkinda::guncelleme_indir_ve_kur,
            commands::hakkinda::guncelleme_baslangic_durumu,
            // Kütüphane / tarama
            commands::kutuphane::get_library_folders,
            commands::kutuphane::add_library_folder,
            commands::kutuphane::remove_library_folder,
            commands::kutuphane::scan_library,
            commands::kutuphane::start_library_watch,
            commands::kutuphane::kapak_yenile,
            commands::kutuphane::toplu_kapak_indir,
            commands::kutuphane::meta_yenile,
            commands::kutuphane::meta_urlden_cek,
            commands::kutuphane::toplu_meta_indir,
            commands::kutuphane::islem_durdur,
            commands::kutuphane::bozuk_kayitlari_onar_cmd,
            commands::kutuphane::eksik_isleri_devam_ettir,
            commands::kutuphane::dosyalari_ekle,
            // Kitap CRUD
            commands::kitap::get_kitaplar,
            commands::kitap::get_kitap_sayisi,
            commands::kitap::get_kitap_detay,
            commands::kitap::get_kapak_url,
            commands::kitap::kitap_okundu_guncelle,
            commands::kitap::kitap_favori_guncelle,
            commands::kitap::kitap_sil,
            commands::kitap::kitap_ac,
            commands::kitap::kitap_notlar_guncelle,
            commands::kitap::kitap_guncelle,
            commands::kitap::kitap_toplu_guncelle,
            commands::kitap::get_filtre_secenekleri,
            commands::kitap::sirt_renklerini_hesapla,
            commands::kitap::kitaplari_birlestir,
            commands::kitap::kitap_gruptan_ayir,
            commands::kitap::esleme_reddet,
            commands::kitap::get_esleme_redleri,
            commands::kitap::kitap_ekle_manuel,
            commands::kitap::internetten_meta_ara,
            commands::kitap::kapak_dosyadan_al,
            commands::kitap::kapak_yerelden_ayarla,
            commands::kitap::kapak_urlden_ayarla,
            commands::kitap::kapak_adaylari_ara,
            commands::kitap::meta_dosyadan_al,
            commands::kitap::meta_dosyaya_yaz,
            commands::kitap::get_eksik_meta_raporu,
            // Temalar ve Eklentiler
            commands::eklenti::get_harici_temalar,
            commands::eklenti::get_harici_eklentiler,
            commands::eklenti::tema_klasoru_ac,
            commands::eklenti::eklenti_klasoru_ac,
            // Telegram & Paylaşım
            commands::telegram::telegram_sablon_uret,
            commands::telegram::telegram_panoya_kopyala,
            commands::telegram::paylasim_sablon_uret,
            commands::telegram::metin_panoya_kopyala,
            commands::telegram::dosya_klasorunde_goster,
            // İstatistikler
            commands::istatistik::get_kutuphane_istatistikleri,
            // Okuma hedefi, Goodreads CSV ve Calibre
            commands::hedef::get_okuma_hedefi,
            commands::hedef::okuma_hedefi_kaydet,
            commands::hedef::goodreads_csv_ice_aktar,
            commands::hedef::calibre_kutuphane_ice_aktar,
            commands::hedef::calibre_kutuphane_disa_aktar,
            // Cihazlar (Kobo & Kindle)
            commands::cihaz::cihazlari_tara,
            commands::cihaz::cihaz_kitaplari_listele,
            commands::cihaz::cihaza_kitap_gonder,
            commands::cihaz::cihazdan_kitap_al,
            commands::cihaz::kobo_verileri_al,
            commands::cihaz::kindle_alintilari_al,
            commands::cihaz::kindle_eposta_gonder_cmd,
            // Export & Meta CSV Paylaşımı
            commands::export::export_kitap_listesi,
            commands::export::meta_csv_disa_aktar,
            commands::export::meta_csv_ice_aktar,
            // v2: Sanal kitaplıklar, Gezgin, Tam metin arama, Yerleşik EPUB okuyucu, Wi-Fi sunucu
            commands::v2::get_sanal_kitapliklar,
            commands::v2::sanal_kitaplik_kaydet,
            commands::v2::sanal_kitaplik_sil,
            commands::v2::get_gezgin_agaci,
            commands::v2::varlik_notu_al,
            commands::v2::varlik_notu_kaydet,
            commands::v2::kitap_ici_ara,
            commands::v2::epub_ac,
            commands::v2::epub_bolum_oku,
            commands::v2::okuma_konumu_kaydet,
            icerik_sunucusu::sunucu_durum,
            icerik_sunucusu::sunucu_baslat,
            icerik_sunucusu::sunucu_durdur,
            // Versiyon
            version::get_version,
        ])
        .run(tauri::generate_context!())
        .expect("uygulama çalıştırılamadı");
}
