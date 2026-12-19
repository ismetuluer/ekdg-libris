use anyhow::Result;
use rusqlite::params;

use crate::db;

pub const DEFAULTS: &[(&str, &str)] = &[
    ("dil",                  "tr"),
    ("tema",                 "sistem"),
    ("tema_id",              "arsiv"),
    ("font_ui",              "system"),
    ("font_boyut",           "14"),
    ("benzerlik_orani",      "0.35"),
    ("kelime_eslesme_orani", "0.65"),
    ("kart_genisligi",       "148"),
    ("rozet_pozisyonu",      "sol-ust"),
    ("sirt_etiket_modu",     "baslik"),
    ("gorunum_birlesik",        "true"),
    ("dosya_yaz_yedek_al",      "true"),
    ("acilis_gorunumu",         "son"),
    ("varsayilan_okuyucu",      "yerlesik"),
    ("cift_tiklama_eylemi",     "detay"),
    ("inceleme_paneli_goster",  "true"),
    ("canli_izleme_aktif",      "true"),
    ("silinen_dosyalari_kaldir","true"),
    ("silme_onayi_iste",           "true"),
    ("animasyonlar_aktif",         "true"),
    ("otomatik_guncelleme_kontrol","true"),
    ("ai_saglayici",         "gemini"),
    ("ai_model",             "gemini-2.5-flash"),
    ("ai_api_key",           ""),
    ("ai_base_url",          ""),
    ("ai_meta_yedek",        "false"),
    (
        "telegram_sablonu",
        "👤 <b>Yazar</b>  {yazar}\n📘 <b>Kitap</b>  {baslik}\n🏷 <b>Tür</b>  {tur_hashtag}\n⭐ <b>Puan</b>  {puan}/5 ({oy_sayisi} oy)\n🏢 <b>Yayınevi</b>  {yayinevi}\n📅 <b>Tarih</b>  {yayin_tarihi} · 📄 {sayfa_sayisi} sayfa\n💾 {dosya_turu}\n\n📝 <b>Açıklama</b>\n{aciklama_kisa}\n\n🔗 Kaynak: {kaynak}",
    ),
    (
        "forum_sablonu",
        "<div class=\"kitap-kart\">\n  <h3>{baslik}</h3>\n  <p><strong>Yazar:</strong> {yazar} · <strong>Yayınevi:</strong> {yayinevi} ({yayin_tarihi})</p>\n  <p><strong>Tür:</strong> {tur} · <strong>Sayfa:</strong> {sayfa_sayisi} · <strong>Puan:</strong> {puan}/5</p>\n  <p>{aciklama_kisa}</p>\n</div>",
    ),
    (
        "forum_bbcode_sablonu",
        "[b]{baslik}[/b]\n[b]Yazar:[/b] {yazar}\n[b]Yayınevi:[/b] {yayinevi} ({yayin_tarihi})\n[b]Tür:[/b] {tur} · [b]Sayfa:[/b] {sayfa_sayisi} · [b]Puan:[/b] {puan}/5\n\n{aciklama_kisa}",
    ),
];

const PLUGIN_DEFAULTS: &[(&str, &str, i32, u32)] = &[
    ("kitapyurdu_meta",    "metadata", 1, 10),
    ("goodreads",          "metadata", 1, 20),
    ("binkitap",           "metadata", 1, 25),
    ("open_library",       "metadata", 1, 30),
    ("amazon_tr",          "metadata", 1, 40),
    ("bkm",                "metadata", 1, 50),
    ("idefix",             "metadata", 1, 60),
    ("storytel",           "metadata", 1, 70),
    ("marti",              "metadata", 1, 80),
    ("cover_file",         "cover",    1, 5),
    ("kitapyurdu",         "cover",    1, 10),
    ("google_books",       "cover",    1, 20),
    ("cover_goodreads",    "cover",    1, 30),
    ("cover_open_library", "cover",    1, 40),
    ("cover_amazon_tr",    "cover",    1, 50),
];

/// Plugin varsayılanlarını `plugin_durumu` tablosuna yazar (varsa dokunmaz).
pub fn init_plugin_defaults() -> Result<()> {
    db::with_conn(|conn| {
        for (ad, tur, aktif, oncelik) in PLUGIN_DEFAULTS {
            conn.execute(
                "INSERT OR IGNORE INTO plugin_durumu (plugin_adi, tur, aktif, oncelik) VALUES (?1, ?2, ?3, ?4)",
                params![ad, tur, aktif, oncelik],
            )?;
        }
        Ok(())
    })
}

/// Varsayılan ayarları `ayarlar` tablosuna yazar (varsa dokunmaz).
pub fn init_defaults() -> Result<()> {
    db::with_conn(|conn| {
        for (key, val) in DEFAULTS {
            conn.execute(
                "INSERT OR IGNORE INTO ayarlar (anahtar, deger) VALUES (?1, ?2)",
                params![key, val],
            )?;
        }
        Ok(())
    })
}

pub fn get_setting(key: &str) -> Result<Option<String>> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT deger FROM ayarlar WHERE anahtar = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    })
}

pub fn set_setting(key: &str, value: &str) -> Result<()> {
    db::with_conn(|conn| {
        conn.execute(
            "INSERT INTO ayarlar (anahtar, deger) VALUES (?1, ?2)
             ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger",
            params![key, value],
        )?;
        Ok(())
    })
}

pub fn get_all_settings() -> Result<std::collections::HashMap<String, String>> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT anahtar, deger FROM ayarlar")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut map = std::collections::HashMap::new();
        for row in rows {
            let (k, v) = row?;
            map.insert(k, v);
        }
        Ok(map)
    })
}
