use std::net::UdpSocket;
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

use crate::{app_dirs, db};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SunucuDurum {
    pub calisiyor: bool,
    pub port:      u16,
    pub lan_ip:    String,
    pub web_url:   String,
    pub opds_url:  String,
    pub pin_aktif: bool,
}

struct AktifSunucu {
    port:      u16,
    lan_ip:    String,
    pin_aktif: bool,
    durdur_tx: Option<oneshot::Sender<()>>,
}

static SUNUCU_STATE: OnceLock<Mutex<Option<AktifSunucu>>> = OnceLock::new();

fn state_mutex() -> &'static Mutex<Option<AktifSunucu>> {
    SUNUCU_STATE.get_or_init(|| Mutex::new(None))
}

fn yerel_lan_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_owned()
}

fn html_kacis(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn url_coz(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
        } else if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
            }
            out.push(bytes[i]);
            i += 1;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                let d = url_coz(v);
                if !d.trim().is_empty() {
                    return Some(d);
                }
            }
        }
    }
    None
}

fn yazar_duz(raw: Option<String>) -> String {
    let Some(s) = raw else { return String::new(); };
    if let Ok(v) = serde_json::from_str::<Vec<String>>(s.trim()) {
        return v.join(", ");
    }
    s
}

struct SunucuKitap {
    id:          i64,
    baslik:      String,
    yazar:       String,
    yayinevi:    Option<String>,
    dosya_turu:  String,
    kapak_dosya: Option<String>,
    aciklama:    Option<String>,
}

fn kitaplari_getir(arama: Option<&str>) -> Vec<SunucuKitap> {
    db::with_conn(|conn| {
        let (sql, param) = if let Some(q) = arama.filter(|s| !s.trim().is_empty()) {
            (
                "SELECT id, baslik, yazar, yayinevi, dosya_turu, dosya_yolu, kapak_dosya, aciklama
                 FROM kitaplar
                 WHERE dosya_yolu IS NOT NULL AND (baslik LIKE ?1 OR yazar LIKE ?1 OR yayinevi LIKE ?1)
                 ORDER BY baslik COLLATE NOCASE ASC LIMIT 250",
                Some(format!("%{}%", q.trim())),
            )
        } else {
            (
                "SELECT id, baslik, yazar, yayinevi, dosya_turu, dosya_yolu, kapak_dosya, aciklama
                 FROM kitaplar
                 WHERE dosya_yolu IS NOT NULL
                 ORDER BY eklenme_tarihi DESC LIMIT 250",
                None,
            )
        };
        let mut stmt = conn.prepare(sql)?;
        let mapper = |r: &rusqlite::Row| {
            Ok(SunucuKitap {
                id:          r.get(0)?,
                baslik:      r.get(1)?,
                yazar:       yazar_duz(r.get(2)?),
                yayinevi:    r.get(3)?,
                dosya_turu:  r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                kapak_dosya: r.get(6)?,
                aciklama:    r.get(7)?,
            })
        };
        let rows: Vec<SunucuKitap> = if let Some(p) = param {
            stmt.query_map([p], mapper)?.filter_map(|r| r.ok()).collect()
        } else {
            stmt.query_map([], mapper)?.filter_map(|r| r.ok()).collect()
        };
        Ok(rows)
    })
    .unwrap_or_default()
}

fn web_katalog_html(arama: Option<&str>, pin_q: &str) -> String {
    let kitaplar = kitaplari_getir(arama);
    let q_val = html_kacis(arama.unwrap_or(""));
    let mut kartlar = String::new();

    for k in &kitaplar {
        let baslik = html_kacis(&k.baslik);
        let yazar = html_kacis(if k.yazar.is_empty() { "Yazar belirtilmemiş" } else { &k.yazar });
        let yay = k.yayinevi.as_deref().map(html_kacis).unwrap_or_default();
        let tur_ust = html_kacis(&k.dosya_turu.to_uppercase());
        let kapak_html = if k.kapak_dosya.is_some() {
            format!("<img src=\"/cover/{}{pin_q}\" loading=\"lazy\" alt=\"{baslik}\">", k.id)
        } else {
            format!("<div class=\"ph\">{baslik}</div>")
        };
        kartlar.push_str(&format!(
            "<div class=\"card\">\
                <div class=\"cov\">{kapak_html}<span class=\"fmt\">{tur_ust}</span></div>\
                <div class=\"meta\">\
                    <div class=\"t\">{baslik}</div>\
                    <div class=\"a\">{yazar}</div>\
                    <div class=\"y\">{yay}</div>\
                    <a class=\"dl\" href=\"/download/{}{pin_q}\">İndir ({tur_ust})</a>\
                </div>\
            </div>",
            k.id
        ));
    }

    format!(
        "<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
         <title>EKDG Libris · Yerel Kütüphane</title>\
         <style>\
         body{{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#F6F2EA;color:#1F1B16;padding:18px;}}\
         @media(prefers-color-scheme:dark){{body{{background:#161412;color:#EFE9DF;}}.card{{background:#1E1B18;border-color:#2E2924;}}input{{background:#1E1B18;color:#EFE9DF;border-color:#352F29;}}}}\
         header{{max-width:1080px;margin:0 auto 18px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;}}\
         h1{{margin:0;font-size:20px;}}form{{display:flex;gap:8px;flex:1;max-width:380px;}}\
         input{{flex:1;padding:9px 12px;border-radius:8px;border:1px solid #C8BEB0;font-size:14px;}}\
         button{{padding:9px 15px;border-radius:8px;border:none;background:#9A462A;color:#FAF7F1;font-weight:600;cursor:pointer;}}\
         .grid{{max-width:1080px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:14px;}}\
         .card{{background:#FAF7F1;border:1px solid #DDD4C6;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;}}\
         .cov{{position:relative;aspect-ratio:2/3;background:#3A2E25;overflow:hidden;}}\
         .cov img{{width:100%;height:100%;object-fit:cover;display:block;}}\
         .ph{{padding:14px;color:#FAF7F1;font-weight:600;font-size:14px;}}\
         .fmt{{position:absolute;top:6px;left:6px;background:rgba(20,18,16,.78);color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;}}\
         .meta{{padding:10px;display:flex;flex-direction:column;gap:4px;flex:1;}}\
         .t{{font-weight:600;font-size:13px;line-height:1.3;}}\
         .a{{font-size:11.5px;color:#9A462A;}}\
         .y{{font-size:11px;opacity:.7;margin-bottom:6px;}}\
         .dl{{margin-top:auto;display:block;text-align:center;text-decoration:none;padding:7px;border-radius:6px;background:#9A462A;color:#FAF7F1;font-size:12px;font-weight:600;}}\
         </style></head><body>\
         <header><h1>EKDG Libris · Yerel Ağ ({} kitap)</h1>\
         <form method=\"get\" action=\"/\"><input name=\"q\" value=\"{q_val}\" placeholder=\"Kitap veya yazar ara…\">{}\
         <button type=\"submit\">Ara</button></form></header>\
         <div class=\"grid\">{kartlar}</div></body></html>",
        kitaplar.len(),
        if !pin_q.is_empty() {
            let p = pin_q.trim_start_matches("?pin=");
            format!("<input type=\"hidden\" name=\"pin\" value=\"{}\">", html_kacis(p))
        } else {
            String::new()
        }
    )
}

fn opds_xml(arama: Option<&str>, pin_q: &str) -> String {
    let kitaplar = kitaplari_getir(arama);
    let mut entries = String::new();
    for k in &kitaplar {
        let baslik = html_kacis(&k.baslik);
        let yazar = html_kacis(&k.yazar);
        let ozet = html_kacis(k.aciklama.as_deref().unwrap_or(""));
        let mime = if k.dosya_turu == "epub" { "application/epub+zip" } else { "application/pdf" };
        entries.push_str(&format!(
            "<entry><id>urn:ekdg:book:{}</id><title>{baslik}</title>\
             <author><name>{yazar}</name></author>\
             <summary>{ozet}</summary>\
             <link rel=\"http://opds-spec.org/image\" href=\"/cover/{}{pin_q}\" type=\"image/jpeg\"/>\
             <link rel=\"http://opds-spec.org/acquisition\" href=\"/download/{}{pin_q}\" type=\"{mime}\"/>\
             </entry>",
            k.id, k.id, k.id
        ));
    }
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\
         <feed xmlns=\"http://www.w3.org/2005/Atom\">\
         <id>urn:ekdg:libris:opds</id>\
         <title>EKDG Libris Kataloğu</title>\
         {entries}</feed>"
    )
}

async fn yanit_gonder(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8], extra: &str) {
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n{extra}\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes()).await;
    let _ = stream.write_all(body).await;
}

async fn istek_isle(mut stream: TcpStream, pin: Arc<Option<String>>) {
    let mut buf = vec![0u8; 4096];
    let Ok(n) = stream.read(&mut buf).await else { return };
    if n == 0 {
        return;
    }
    let req_str = String::from_utf8_lossy(&buf[..n]);
    let first_line = req_str.lines().next().unwrap_or("");
    let target = first_line.split_whitespace().nth(1).unwrap_or("/");
    let (path, query) = target.split_once('?').unwrap_or((target, ""));

    // PIN koruması varsa doğrula
    let mut pin_q = String::new();
    if let Some(ref beklenen) = *pin {
        let gelen = query_param(query, "pin").unwrap_or_default();
        if gelen != *beklenen {
            let form = "<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>EKDG Libris PIN</title><body style=\"font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:90vh;background:#F6F2EA;\"><form method=\"get\" style=\"background:#fff;padding:24px;border-radius:10px;border:1px solid #ddd;display:flex;flex-direction:column;gap:10px;\"><b>EKDG Libris Erişim PIN'i</b><input name=\"pin\" type=\"password\" placeholder=\"PIN\" style=\"padding:8px;border:1px solid #ccc;border-radius:6px;\"><button style=\"padding:8px;background:#9A462A;color:#fff;border:none;border-radius:6px;\">Giriş</button></form></body></html>";
            yanit_gonder(&mut stream, "401 Unauthorized", "text/html; charset=utf-8", form.as_bytes(), "").await;
            return;
        }
        pin_q = format!("?pin={}", beklenen);
    }

    if path == "/" {
        let q = query_param(query, "q");
        let html = web_katalog_html(q.as_deref(), &pin_q);
        yanit_gonder(&mut stream, "200 OK", "text/html; charset=utf-8", html.as_bytes(), "").await;
        return;
    }

    if path == "/opds" {
        let q = query_param(query, "q");
        let xml = opds_xml(q.as_deref(), &pin_q);
        yanit_gonder(&mut stream, "200 OK", "application/atom+xml; charset=utf-8", xml.as_bytes(), "").await;
        return;
    }

    if let Some(id_str) = path.strip_prefix("/cover/") {
        if let Ok(id) = id_str.parse::<i64>() {
            let kapak_yolu = db::with_conn(|conn| {
                let raw: Option<String> = conn
                    .query_row("SELECT kapak_dosya FROM kitaplar WHERE id = ?1", [id], |r| r.get(0))
                    .ok()
                    .flatten();
                Ok(raw)
            })
            .ok()
            .flatten()
            .and_then(|f| {
                let p = Path::new(&f);
                if p.is_absolute() {
                    Some(p.to_path_buf())
                } else {
                    app_dirs::get_covers_dir().ok().map(|d| d.join(f))
                }
            });
            if let Some(p) = kapak_yolu {
                if let Ok(bytes) = std::fs::read(&p) {
                    yanit_gonder(&mut stream, "200 OK", "image/jpeg", &bytes, "Cache-Control: public, max-age=3600\r\n").await;
                    return;
                }
            }
        }
        yanit_gonder(&mut stream, "404 Not Found", "text/plain", b"Kapak yok", "").await;
        return;
    }

    if let Some(id_str) = path.strip_prefix("/download/") {
        if let Ok(id) = id_str.parse::<i64>() {
            let dosya = db::with_conn(|conn| {
                let row = conn
                    .query_row(
                        "SELECT dosya_yolu, dosya_turu FROM kitaplar WHERE id = ?1",
                        [id],
                        |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?)),
                    )
                    .ok();
                Ok(row)
            })
            .ok()
            .flatten();

            if let Some((Some(yol), tur)) = dosya {
                let p = Path::new(&yol);
                if let Ok(bytes) = std::fs::read(p) {
                    let ad = p.file_name().and_then(|n| n.to_str()).unwrap_or("kitap.epub").replace('"', "");
                    let mime = if tur.as_deref() == Some("epub") { "application/epub+zip" } else { "application/pdf" };
                    let extra = format!("Content-Disposition: attachment; filename=\"{ad}\"\r\n");
                    yanit_gonder(&mut stream, "200 OK", mime, &bytes, &extra).await;
                    return;
                }
            }
        }
        yanit_gonder(&mut stream, "404 Not Found", "text/plain", b"Dosya bulunamadi", "").await;
        return;
    }

    yanit_gonder(&mut stream, "404 Not Found", "text/plain", b"Bulunamadi", "").await;
}

#[tauri::command]
pub fn sunucu_durum() -> SunucuDurum {
    let guard = state_mutex().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(ref s) = *guard {
        SunucuDurum {
            calisiyor: true,
            port:      s.port,
            lan_ip:    s.lan_ip.clone(),
            web_url:   format!("http://{}:{}/", s.lan_ip, s.port),
            opds_url:  format!("http://{}:{}/opds", s.lan_ip, s.port),
            pin_aktif: s.pin_aktif,
        }
    } else {
        let ip = yerel_lan_ip();
        SunucuDurum {
            calisiyor: false,
            port:      8089,
            lan_ip:    ip.clone(),
            web_url:   format!("http://{ip}:8089/"),
            opds_url:  format!("http://{ip}:8089/opds"),
            pin_aktif: false,
        }
    }
}

#[tauri::command]
pub async fn sunucu_baslat(port: u16, pin: Option<String>) -> Result<SunucuDurum, String> {
    let _ = sunucu_durdur();
    let hedef_port = if port < 1024 { 8089 } else { port };
    let listener = TcpListener::bind(("0.0.0.0", hedef_port))
        .await
        .map_err(|e| format!("Port {hedef_port} açılamadı: {e}"))?;

    let temiz_pin = pin.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    let pin_aktif = temiz_pin.is_some();
    let pin_arc = Arc::new(temiz_pin);
    let lan_ip = yerel_lan_ip();
    let (tx, mut rx) = oneshot::channel::<()>();

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => {
                    log::info!("Yerel içerik sunucusu durduruldu.");
                    break;
                }
                kabul = listener.accept() => {
                    if let Ok((stream, _)) = kabul {
                        let p = pin_arc.clone();
                        tokio::spawn(async move {
                            istek_isle(stream, p).await;
                        });
                    }
                }
            }
        }
    });

    {
        let mut guard = state_mutex().lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(AktifSunucu {
            port: hedef_port,
            lan_ip: lan_ip.clone(),
            pin_aktif,
            durdur_tx: Some(tx),
        });
    }

    log::info!("Yerel içerik sunucusu başlatıldı: http://{lan_ip}:{hedef_port}/");
    Ok(SunucuDurum {
        calisiyor: true,
        port:      hedef_port,
        lan_ip:    lan_ip.clone(),
        web_url:   format!("http://{lan_ip}:{hedef_port}/"),
        opds_url:  format!("http://{lan_ip}:{hedef_port}/opds"),
        pin_aktif,
    })
}

#[tauri::command]
pub fn sunucu_durdur() -> Result<SunucuDurum, String> {
    {
        let mut guard = state_mutex().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(mut s) = guard.take() {
            if let Some(tx) = s.durdur_tx.take() {
                let _ = tx.send(());
            }
        }
    }
    Ok(sunucu_durum())
}
