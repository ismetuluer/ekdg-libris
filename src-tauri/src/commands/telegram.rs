use crate::{db, settings};
use anyhow::anyhow;
use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;

const VARSAYILAN_SABLON: &str = "👤 <b>Yazar</b>  {yazar}\n\
📘 <b>Kitap</b>  {baslik}\n\
🏷 <b>Tür</b>  {tur_hashtag}\n\
⭐ <b>Puan</b>  {puan}/5 ({oy_sayisi} oy)\n\
🏢 <b>Yayınevi</b>  {yayinevi}\n\
📅 <b>Tarih</b>  {yayin_tarihi} · 📄 {sayfa_sayisi} sayfa\n\
💾 {dosya_turu}\n\
\n\
📝 <b>Açıklama</b>\n\
{aciklama_kisa}\n\
\n\
🔗 Kaynak: {kaynak}";

fn tur_hashtag(tur_str: &str) -> String {
    tur_str
        .split(',')
        .take(3)
        .map(|t| {
            let temiz: String = t
                .trim()
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == ' ')
                .collect::<String>()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join("_");
            format!("#{temiz}")
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn aciklama_kisalt(aciklama: &str, limit: usize) -> String {
    let trimmed = aciklama.trim();
    if trimmed.chars().count() <= limit {
        return trimmed.to_string();
    }
    let mut result: String = trimmed.chars().take(limit).collect();
    result.push_str("...");
    result
}

fn sayi_format(n: i64) -> String {
    let s = n.to_string();
    let mut result = String::new();
    for (i, c) in s.chars().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            result.push('.');
        }
        result.push(c);
    }
    result.chars().rev().collect()
}

fn liste_duz(raw: &str) -> String {
    let s = raw.trim();
    if let Ok(v) = serde_json::from_str::<Vec<String>>(s) {
        return v
            .into_iter()
            .map(|t| t.trim().to_owned())
            .filter(|t| !t.is_empty())
            .collect::<Vec<_>>()
            .join(", ");
    }
    if s.starts_with('[') {
        s.trim_matches(|c| c == '[' || c == ']')
            .split(',')
            .map(|t| t.trim().trim_matches('"'))
            .filter(|t| !t.is_empty())
            .collect::<Vec<_>>()
            .join(", ")
    } else {
        s.to_string()
    }
}

pub fn sablon_doldur(sablon: &str, id: i64) -> Result<String, String> {
    let sonuc = db::with_conn(|conn| {
        conn.query_row(
            "SELECT baslik, yazar, yayinevi, cevirmen, yayin_tarihi, dil,
                    sayfa_sayisi, tur, puan, oy_sayisi, aciklama, isbn,
                    kaynak_adi, seri, seri_no, ozgun_ad, dosya_turu, kalite
             FROM kitaplar WHERE id = ?1",
            rusqlite::params![id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    row.get::<_, Option<i64>>(6)?,
                    row.get::<_, Option<String>>(7)?,
                    row.get::<_, Option<f64>>(8)?,
                    row.get::<_, Option<i64>>(9)?,
                    row.get::<_, Option<String>>(10)?,
                    row.get::<_, Option<String>>(11)?,
                    row.get::<_, Option<String>>(12)?,
                    row.get::<_, Option<String>>(13)?,
                    row.get::<_, Option<f64>>(14)?,
                    row.get::<_, Option<String>>(15)?,
                    row.get::<_, Option<String>>(16)?,
                    row.get::<_, Option<String>>(17)?,
                ))
            },
        )
        .map_err(|e| anyhow!("Kitap bulunamadı (id={id}): {e}"))
    })
    .map_err(|e| format!("DB hatası: {e}"))?;

    let (baslik, yazar, yayinevi, cevirmen, yayin_tarihi, dil,
         sayfa_sayisi, tur, puan, oy_sayisi, aciklama, isbn,
         kaynak, seri, seri_no, ozgun_ad, dosya_turu, kalite) = sonuc;

    let tur_str   = tur.as_deref().map(liste_duz).unwrap_or_default();
    let tur_ilk3  = tur_str.split(',').take(3).map(str::trim).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", ");
    let yazar_str = yazar.as_deref().map(liste_duz).unwrap_or_default();

    let cevirmen_str = cevirmen
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(|c| format!("Çeviren: {c}"))
        .unwrap_or_default();

    let seri_str = match (seri.as_deref().filter(|s| !s.is_empty()), seri_no) {
        (Some(s), Some(n)) => format!("{s} #{n}"),
        (Some(s), None)    => s.to_owned(),
        _                  => "—".to_owned(),
    };

    let yayin_yil = yayin_tarihi
        .as_deref()
        .and_then(|raw| {
            let mut buf = String::new();
            for ch in raw.chars() {
                if ch.is_ascii_digit() {
                    buf.push(ch);
                    if buf.len() == 4 {
                        if let Ok(n) = buf.parse::<u32>() {
                            if (1500..=2099).contains(&n) {
                                return Some(buf);
                            }
                        }
                        buf.remove(0);
                    }
                } else {
                    buf.clear();
                }
            }
            let t = raw.trim();
            if t.is_empty() { None } else { Some(t.to_owned()) }
        })
        .unwrap_or_else(|| "—".to_string());

    let puan_str = puan.map(|p| format!("{:.2}", p)).unwrap_or_else(|| "—".to_string());
    let oy_str   = oy_sayisi.map(sayi_format).unwrap_or_else(|| "—".to_string());

    let aciklama_kisa = aciklama.as_deref()
        .map(|a| aciklama_kisalt(a, 350))
        .unwrap_or_default();

    let dosya_str = dosya_turu.as_deref().unwrap_or("—").to_uppercase();

    let sonuc = sablon
        .replace("{baslik}",        &baslik)
        .replace("{yazar}",         &yazar_str)
        .replace("{yayinevi}",      yayinevi.as_deref().unwrap_or("—"))
        .replace("{yayin_tarihi}",  &yayin_yil)
        .replace("{dil}",           dil.as_deref().unwrap_or("—"))
        .replace("{sayfa_sayisi}",  &sayfa_sayisi.map(|n| n.to_string()).unwrap_or_else(|| "—".to_string()))
        .replace("{puan}",          &puan_str)
        .replace("{oy_sayisi}",     &oy_str)
        .replace("{tur}",           &tur_ilk3)
        .replace("{tur_hashtag}",   &tur_hashtag(&tur_str))
        .replace("{aciklama_kisa}", &aciklama_kisa)
        .replace("{cevirmen}",      &cevirmen_str)
        .replace("{isbn}",          isbn.as_deref().unwrap_or("—"))
        .replace("{kaynak}",        kaynak.as_deref().unwrap_or("—"))
        .replace("{seri}",          &seri_str)
        .replace("{ozgun_ad}",      ozgun_ad.as_deref().unwrap_or("—"))
        .replace("{dosya_turu}",    &dosya_str)
        .replace("{kalite}",        kalite.as_deref().unwrap_or("—"));

    Ok(sonuc)
}

#[tauri::command]
pub fn telegram_sablon_uret(id: i64) -> Result<String, String> {
    let sablon = settings::get_setting("telegram_sablonu")
        .ok()
        .flatten()
        .unwrap_or_else(|| VARSAYILAN_SABLON.to_string());

    sablon_doldur(&sablon, id)
}

#[tauri::command]
pub fn telegram_panoya_kopyala(app: AppHandle, id: i64) -> Result<(), String> {
    let metin = telegram_sablon_uret(id)?;
    app.clipboard()
        .write_text(metin)
        .map_err(|e| format!("Pano yazma hatası: {e}"))
}

const VARSAYILAN_FORUM_HTML: &str = "<div class=\"kitap-kart\">\n  <h3>{baslik}</h3>\n  <p><strong>Yazar:</strong> {yazar} · <strong>Yayınevi:</strong> {yayinevi} ({yayin_tarihi})</p>\n  <p><strong>Tür:</strong> {tur} · <strong>Sayfa:</strong> {sayfa_sayisi} · <strong>Puan:</strong> {puan}/5</p>\n  <p>{aciklama_kisa}</p>\n</div>";

const VARSAYILAN_FORUM_BBCODE: &str = "[b]{baslik}[/b]\n[b]Yazar:[/b] {yazar}\n[b]Yayınevi:[/b] {yayinevi} ({yayin_tarihi})\n[b]Tür:[/b] {tur} · [b]Sayfa:[/b] {sayfa_sayisi} · [b]Puan:[/b] {puan}/5\n[b]Biçim:[/b] {dosya_turu}\n\n[quote]{aciklama_kisa}[/quote]";

#[tauri::command]
pub fn paylasim_sablon_uret(id: i64, bicim: String) -> Result<String, String> {
    let sablon = match bicim.as_str() {
        "forum_html" => settings::get_setting("forum_sablonu")
            .ok()
            .flatten()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| VARSAYILAN_FORUM_HTML.to_owned()),
        "forum_bbcode" => settings::get_setting("forum_bbcode_sablonu")
            .ok()
            .flatten()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| VARSAYILAN_FORUM_BBCODE.to_owned()),
        _ => settings::get_setting("telegram_sablonu")
            .ok()
            .flatten()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| VARSAYILAN_SABLON.to_owned()),
    };
    sablon_doldur(&sablon, id)
}

#[tauri::command]
pub fn metin_panoya_kopyala(app: AppHandle, metin: String) -> Result<(), String> {
    app.clipboard()
        .write_text(metin)
        .map_err(|e| format!("Pano yazma hatası: {e}"))
}

#[tauri::command]
pub fn dosya_klasorunde_goster(id: i64) -> Result<(), String> {
    let dosya_yolu: Option<String> = db::with_conn(|conn| {
        conn.query_row("SELECT dosya_yolu FROM kitaplar WHERE id = ?1", rusqlite::params![id], |r| r.get(0))
            .map_err(|e| anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    let Some(yol) = dosya_yolu else {
        return Err("Bu kitabın bağlı bir dosyası yok".to_owned());
    };
    let p = std::path::Path::new(&yol);
    if !p.exists() {
        return Err("Dosya diskte bulunamadı".to_owned());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", yol))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
