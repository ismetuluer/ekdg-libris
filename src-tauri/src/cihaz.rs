use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::TcpStream,
    path::{Path, PathBuf},
};

use anyhow::{anyhow, Context, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use native_tls::TlsConnector;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct BagliCihaz {
    pub tip:            String, // "kobo" | "kindle"
    pub surucu:         String, // "E:\\"
    pub ad:             String,
    pub kitap_sayisi:   usize,
    pub sqlite_mevcut:  bool,
    pub alinti_mevcut:  bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CihazKitabi {
    pub ad:         String,
    pub dosya_yolu: String,
    pub uzanti:     String,
    pub boyut:      u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct KoboOkumaKaydi {
    pub baslik:      String,
    pub yazar:       String,
    pub yuzde:       i64,
    pub okuma_dk:    i64,
    pub durum:       String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AlintiKaydi {
    pub kitap:    String,
    pub yazar:    String,
    pub metin:    String,
    pub not_ek:   Option<String>,
    pub tarih:    Option<String>,
}

const CIHAZ_UZANTILAR: &[&str] = &["epub", "pdf", "mobi", "azw3", "azw", "kfx"];

/// Windows sürücü harflerini (D..Z) tarayıp bağlı Kobo ve USB Kindle cihazlarını tespit eder.
pub fn cihazlari_tara() -> Vec<BagliCihaz> {
    let mut bulunan = Vec::new();
    for harf in b'D'..=b'Z' {
        let root_str = format!("{}:\\", harf as char);
        let root = Path::new(&root_str);
        if !root.exists() {
            continue;
        }

        let kobo_db = root.join(".kobo").join("KoboReader.sqlite");
        if kobo_db.exists() {
            let kitap_sayisi = cihaz_kitaplari(&root_str, "kobo").len();
            bulunan.push(BagliCihaz {
                tip: "kobo".to_owned(),
                surucu: root_str,
                ad: format!("Kobo ({}:)", harf as char),
                kitap_sayisi,
                sqlite_mevcut: true,
                alinti_mevcut: true,
            });
            continue;
        }

        let kindle_docs = root.join("documents");
        let kindle_sys = root.join("system");
        let clippings = kindle_docs.join("My Clippings.txt");
        if kindle_docs.is_dir() && (kindle_sys.is_dir() || clippings.exists()) {
            let kitap_sayisi = cihaz_kitaplari(&root_str, "kindle").len();
            bulunan.push(BagliCihaz {
                tip: "kindle".to_owned(),
                surucu: root_str,
                ad: format!("Kindle ({}:)", harf as char),
                kitap_sayisi,
                sqlite_mevcut: false,
                alinti_mevcut: clippings.exists(),
            });
        }
    }
    bulunan
}

pub fn cihaz_kitaplari(surucu: &str, tip: &str) -> Vec<CihazKitabi> {
    let baslangic = if tip == "kindle" {
        Path::new(surucu).join("documents")
    } else {
        PathBuf::from(surucu)
    };
    if !baslangic.exists() {
        return Vec::new();
    }

    let mut liste = Vec::new();
    for entry in WalkDir::new(&baslangic)
        .max_depth(4)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path.to_string_lossy().contains(".kobo") {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();
        if !CIHAZ_UZANTILAR.contains(&ext.as_str()) {
            continue;
        }
        let boyut = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        let ad = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Kitap")
            .to_owned();
        liste.push(CihazKitabi {
            ad,
            dosya_yolu: path.to_string_lossy().into_owned(),
            uzanti: ext,
            boyut,
        });
    }
    liste.sort_by(|a, b| a.ad.to_lowercase().cmp(&b.ad.to_lowercase()));
    liste
}

pub fn cihaza_dosya_kopyala(surucu: &str, tip: &str, kaynak: &Path) -> Result<PathBuf> {
    if !kaynak.exists() {
        return Err(anyhow!("Kaynak dosya bulunamadı: {}", kaynak.display()));
    }
    let hedef_klasor = if tip == "kindle" {
        Path::new(surucu).join("documents").join("EKDG-Libris")
    } else {
        Path::new(surucu).join("EKDG-Libris")
    };
    fs::create_dir_all(&hedef_klasor)?;

    let ad = kaynak
        .file_name()
        .ok_or_else(|| anyhow!("Geçersiz dosya adı"))?;
    let hedef = hedef_klasor.join(ad);
    fs::copy(kaynak, &hedef)
        .with_context(|| format!("Cihaza kopyalanamadı: {}", hedef.display()))?;
    Ok(hedef)
}

// ─── KoboReader.sqlite (Salt okunur) ─────────────────────────────────────────

pub fn kobo_verileri_oku(surucu: &str) -> Result<(Vec<KoboOkumaKaydi>, Vec<AlintiKaydi>)> {
    let db_path = Path::new(surucu).join(".kobo").join("KoboReader.sqlite");
    if !db_path.exists() {
        return Err(anyhow!("KoboReader.sqlite bulunamadı"));
    }

    let conn = Connection::open_with_flags(&db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("Kobo veritabanı açılamadı: {}", db_path.display()))?;

    let mut okuma = Vec::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT COALESCE(Title, ''), COALESCE(Attribution, ''),
                COALESCE(___PercentRead, 0), COALESCE(TimeSpentReading, 0),
                COALESCE(ReadStatus, 0)
         FROM content
         WHERE ContentType = 6 AND Title IS NOT NULL AND TRIM(Title) != ''
         ORDER BY DateLastRead DESC
         LIMIT 200",
    ) {
        let rows = stmt.query_map([], |r| {
            let status_code: i64 = r.get(4)?;
            let durum = match status_code {
                2 => "Okundu",
                1 => "Okunuyor",
                _ => "Başlanmadı",
            };
            let sure_sn: i64 = r.get(3)?;
            Ok(KoboOkumaKaydi {
                baslik: r.get(0)?,
                yazar: r.get(1)?,
                yuzde: r.get(2)?,
                okuma_dk: sure_sn / 60,
                durum: durum.to_owned(),
            })
        });
        if let Ok(iter) = rows {
            okuma.extend(iter.filter_map(|r| r.ok()));
        }
    }

    let mut alintilar = Vec::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT COALESCE(c.Title, b.VolumeID), COALESCE(c.Attribution, ''),
                COALESCE(b.Text, ''), b.Annotation, b.DateCreated
         FROM Bookmark b
         LEFT JOIN content c ON c.ContentID = b.VolumeID
         WHERE b.Text IS NOT NULL AND TRIM(b.Text) != ''
         ORDER BY b.DateCreated DESC
         LIMIT 300",
    ) {
        let rows = stmt.query_map([], |r| {
            Ok(AlintiKaydi {
                kitap: r.get(0)?,
                yazar: r.get(1)?,
                metin: r.get::<_, String>(2)?.trim().to_owned(),
                not_ek: r.get::<_, Option<String>>(3)?.filter(|s| !s.trim().is_empty()),
                tarih: r.get(4)?,
            })
        });
        if let Ok(iter) = rows {
            alintilar.extend(iter.filter_map(|r| r.ok()));
        }
    }

    Ok((okuma, alintilar))
}

// ─── Kindle My Clippings.txt ayrıştırıcı ─────────────────────────────────────

pub fn my_clippings_ayristir(icerik: &str) -> Vec<AlintiKaydi> {
    let temiz = icerik.trim_start_matches('\u{feff}');
    let mut sonuc = Vec::new();

    for blok in temiz.split("==========") {
        let satirlar: Vec<&str> = blok
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if satirlar.len() < 3 {
            continue;
        }

        let baslik_satiri = satirlar[0];
        let (kitap, yazar) = if let Some(son_ac) = baslik_satiri.rfind('(') {
            if baslik_satiri.ends_with(')') && son_ac > 1 {
                let k = baslik_satiri[..son_ac].trim().to_owned();
                let y = baslik_satiri[son_ac + 1..baslik_satiri.len() - 1].trim().to_owned();
                (k, y)
            } else {
                (baslik_satiri.to_owned(), String::new())
            }
        } else {
            (baslik_satiri.to_owned(), String::new())
        };

        let meta_satiri = satirlar[1];
        let tarih = meta_satiri
            .rsplit('|')
            .next()
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());

        let metin = satirlar[2..].join("\n").trim().to_owned();
        if metin.is_empty() {
            continue;
        }

        sonuc.push(AlintiKaydi {
            kitap,
            yazar,
            metin,
            not_ek: None,
            tarih,
        });
    }

    sonuc
}

pub fn kindle_alintilari_oku(surucu: &str) -> Result<Vec<AlintiKaydi>> {
    let p = Path::new(surucu).join("documents").join("My Clippings.txt");
    if !p.exists() {
        return Err(anyhow!("My Clippings.txt bulunamadı"));
    }
    let icerik = fs::read_to_string(&p)?;
    Ok(my_clippings_ayristir(&icerik))
}

// ─── İsteğe bağlı Send-to-Kindle SMTP gönderimi (native-tls) ─────────────────

pub struct SmtpAyarlari {
    pub host:         String,
    pub port:         u16,
    pub kullanici:    String,
    pub parola:       String,
    pub kindle_adres: String,
}

fn smtp_yanit_oku<R: Read>(reader: &mut BufReader<R>) -> Result<String> {
    let son;
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            return Err(anyhow!("SMTP bağlantısı beklenmedik biçimde kapandı"));
        }
        if line.len() >= 4 && &line.as_bytes()[3..4] == b" " {
            son = line;
            break;
        }
    }
    if son.starts_with('4') || son.starts_with('5') {
        return Err(anyhow!("SMTP sunucu hatası: {}", son.trim()));
    }
    Ok(son)
}

fn smtp_komut<S: Read + Write>(stream: &mut S, komut: &str) -> Result<String> {
    stream.write_all(komut.as_bytes())?;
    stream.write_all(b"\r\n")?;
    stream.flush()?;
    let mut buf = [0u8; 1024];
    let n = stream.read(&mut buf)?;
    let yanit = String::from_utf8_lossy(&buf[..n]).into_owned();
    if yanit.starts_with('4') || yanit.starts_with('5') {
        return Err(anyhow!("SMTP hatası: {}", yanit.trim()));
    }
    Ok(yanit)
}

/// Dosyayı ekli e-posta olarak Send-to-Kindle adresine SSL/TLS (port 465) veya STARTTLS (587) ile yollar.
pub fn kindle_eposta_gonder(cfg: &SmtpAyarlari, dosya: &Path, baslik: &str) -> Result<()> {
    if cfg.host.trim().is_empty() || cfg.kullanici.trim().is_empty() || cfg.kindle_adres.trim().is_empty() {
        return Err(anyhow!("SMTP sunucu, gönderen veya Kindle e-posta adresi eksik"));
    }
    let bytes = fs::read(dosya).with_context(|| format!("Dosya okunamadı: {}", dosya.display()))?;
    let dosya_adi = dosya
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("kitap.epub");

    let addr = format!("{}:{}", cfg.host.trim(), cfg.port);
    let tcp = TcpStream::connect(&addr).with_context(|| format!("SMTP sunucusuna bağlanılamadı: {addr}"))?;
    tcp.set_read_timeout(Some(std::time::Duration::from_secs(25)))?;
    tcp.set_write_timeout(Some(std::time::Duration::from_secs(25)))?;

    let connector = TlsConnector::new()?;
    let mut tls = if cfg.port == 465 {
        let mut s = connector.connect(cfg.host.trim(), tcp)?;
        let mut br = BufReader::new(&mut s);
        smtp_yanit_oku(&mut br)?;
        drop(br);
        smtp_komut(&mut s, "EHLO ekdg-libris.local")?;
        s
    } else {
        let mut tcp_mut = tcp;
        let mut br = BufReader::new(&mut tcp_mut);
        smtp_yanit_oku(&mut br)?;
        drop(br);
        smtp_komut(&mut tcp_mut, "EHLO ekdg-libris.local")?;
        smtp_komut(&mut tcp_mut, "STARTTLS")?;
        let mut s = connector.connect(cfg.host.trim(), tcp_mut)?;
        smtp_komut(&mut s, "EHLO ekdg-libris.local")?;
        s
    };

    smtp_komut(&mut tls, "AUTH LOGIN")?;
    smtp_komut(&mut tls, &B64.encode(cfg.kullanici.trim().as_bytes()))?;
    smtp_komut(&mut tls, &B64.encode(cfg.parola.as_bytes()))?;
    smtp_komut(&mut tls, &format!("MAIL FROM:<{}>", cfg.kullanici.trim()))?;
    smtp_komut(&mut tls, &format!("RCPT TO:<{}>", cfg.kindle_adres.trim()))?;
    smtp_komut(&mut tls, "DATA")?;

    let boundary = "----EKDG_LIBRIS_BOUNDARY_7421";
    let b64_data = B64.encode(&bytes);
    let mut mime = String::new();
    mime.push_str(&format!("From: <{}>\r\n", cfg.kullanici.trim()));
    mime.push_str(&format!("To: <{}>\r\n", cfg.kindle_adres.trim()));
    mime.push_str(&format!("Subject: {baslik}\r\n"));
    mime.push_str("MIME-Version: 1.0\r\n");
    mime.push_str(&format!("Content-Type: multipart/mixed; boundary=\"{boundary}\"\r\n\r\n"));
    mime.push_str(&format!("--{boundary}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nEKDG Libris ile gönderildi.\r\n\r\n"));
    mime.push_str(&format!(
        "--{boundary}\r\nContent-Type: application/octet-stream; name=\"{dosya_adi}\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{dosya_adi}\"\r\n\r\n"
    ));
    for chunk in b64_data.as_bytes().chunks(76) {
        mime.push_str(std::str::from_utf8(chunk).unwrap_or(""));
        mime.push_str("\r\n");
    }
    mime.push_str(&format!("\r\n--{boundary}--\r\n.\r\n"));

    tls.write_all(mime.as_bytes())?;
    tls.flush()?;
    let mut buf = [0u8; 512];
    let n = tls.read(&mut buf)?;
    let resp = String::from_utf8_lossy(&buf[..n]);
    if resp.starts_with('4') || resp.starts_with('5') {
        return Err(anyhow!("E-posta teslim edilemedi: {}", resp.trim()));
    }
    let _ = smtp_komut(&mut tls, "QUIT");
    Ok(())
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clippings_ayristirma_testi() {
        let ornek = "\u{feff}Suç ve Ceza (Fyodor Dostoyevski)\r\n\
- Your Highlight on Location 142-145 | Added on Monday, June 12, 2025 9:14:22 PM\r\n\
\r\n\
Acı ve ıstırap, büyük bir zeka ve derin bir yürek için her zaman kaçınılmazdır.\r\n\
==========\r\n\
Kürk Mantolu Madonna (Sabahattin Ali)\r\n\
- Vurgunuz Konum 88-90 | Eklenme: 14 Mart 2026\r\n\
\r\n\
Dünyanın en basit, en zavallı, hatta en ahmak adamı bile insanı hayretten hayrete düşürecek ne müthiş ve karışık bir ruha maliktir.\r\n\
==========\r\n";

        let sonuc = my_clippings_ayristir(ornek);
        assert_eq!(sonuc.len(), 2);
        assert_eq!(sonuc[0].kitap, "Suç ve Ceza");
        assert_eq!(sonuc[0].yazar, "Fyodor Dostoyevski");
        assert!(sonuc[0].metin.contains("Acı ve ıstırap"));
        assert_eq!(sonuc[1].kitap, "Kürk Mantolu Madonna");
        assert_eq!(sonuc[1].yazar, "Sabahattin Ali");
    }
}
