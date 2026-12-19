use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use anyhow::{anyhow, Context, Result};
use regex::Regex;
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

#[derive(Debug, Clone, Default)]
pub struct DosyaMetaYazGirdi {
    pub baslik:       String,
    pub yazarlar:     Vec<String>,
    pub yayinevi:     Option<String>,
    pub yayin_tarihi: Option<String>,
    pub dil:          Option<String>,
    pub isbn:         Option<String>,
    pub turler:       Vec<String>,
    pub aciklama:     Option<String>,
    pub kapak_bytes:  Option<Vec<u8>>,
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn atomik_degistir(hedef: &Path, gecici: &Path, yedek_al: bool) -> Result<()> {
    if yedek_al {
        let mut bak = hedef.as_os_str().to_os_string();
        bak.push(".bak");
        let bak_path = PathBuf::from(bak);
        if !bak_path.exists() {
            fs::copy(hedef, &bak_path)
                .with_context(|| format!("Yedek oluşturulamadı: {}", bak_path.display()))?;
        }
    }

    // Windows'ta hedef dosya mevcutken rename bazen başarısız olabileceğinden güvenli değişim yap
    let mut eski_tmp = hedef.as_os_str().to_os_string();
    eski_tmp.push(".ekdg_old");
    let eski_path = PathBuf::from(eski_tmp);
    let _ = fs::remove_file(&eski_path);

    fs::rename(hedef, &eski_path)
        .with_context(|| format!("Kaynak dosya geçici taşınamadı: {}", hedef.display()))?;

    if let Err(err) = fs::rename(gecici, hedef) {
        // Geri al
        let _ = fs::rename(&eski_path, hedef);
        return Err(anyhow!("Yeni dosya yerine konulamadı: {err}"));
    }

    let _ = fs::remove_file(&eski_path);
    Ok(())
}

// ─── EPUB atomik meta veri ve kapak yazıcı ───────────────────────────────────

fn opf_yolunu_bul(archive: &mut ZipArchive<File>) -> Result<String> {
    let mut container_xml = String::new();
    archive
        .by_name("META-INF/container.xml")
        .context("EPUB içinde META-INF/container.xml bulunamadı")?
        .read_to_string(&mut container_xml)?;

    let re = Regex::new(r#"full-path\s*=\s*["']([^"']+)["']"#)?;
    re.captures(&container_xml)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_owned())
        .ok_or_else(|| anyhow!("container.xml içinde OPF yolu bulunamadı"))
}

fn opf_kapak_href_bul(opf_xml: &str) -> Option<String> {
    // 1) EPUB 3: properties="cover-image"
    if let Ok(re3) = Regex::new(r#"(?i)<item\b[^>]*properties\s*=\s*["'][^"']*cover-image[^"']*["'][^>]*>"#) {
        if let Some(m) = re3.find(opf_xml) {
            if let Ok(re_href) = Regex::new(r#"(?i)href\s*=\s*["']([^"']+)["']"#) {
                if let Some(c) = re_href.captures(m.as_str()) {
                    return Some(c[1].to_owned());
                }
            }
        }
    }
    // 2) EPUB 2: <meta name="cover" content="cover-id"/>
    if let Ok(re_meta) = Regex::new(r#"(?i)<meta\b[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>"#) {
        if let Some(cap) = re_meta.captures(opf_xml) {
            let cid = regex::escape(&cap[1]);
            if let Ok(re_item) = Regex::new(&format!(r#"(?i)<item\b[^>]*id\s*=\s*["']{cid}["'][^>]*>"#)) {
                if let Some(m) = re_item.find(opf_xml) {
                    if let Ok(re_href) = Regex::new(r#"(?i)href\s*=\s*["']([^"']+)["']"#) {
                        if let Some(c) = re_href.captures(m.as_str()) {
                            return Some(c[1].to_owned());
                        }
                    }
                }
            }
        }
    }
    None
}

fn opf_meta_guncelle(opf_xml: &str, girdi: &DosyaMetaYazGirdi) -> Result<String> {
    let re_block = Regex::new(r"(?is)(<metadata\b[^>]*>)(.*?)(</metadata>)")?;
    let Some(caps) = re_block.captures(opf_xml) else {
        return Err(anyhow!("OPF dosyasında <metadata> bloğu bulunamadı"));
    };

    let acilis = &caps[1];
    let mut icerik = caps[2].to_owned();
    let kapanis = &caps[3];

    let temizle = |src: &str, tag: &str| -> String {
        let pat = format!(r"(?is)<dc:{tag}\b[^>]*>.*?</dc:{tag}>\s*");
        Regex::new(&pat)
            .map(|re| re.replace_all(src, "").into_owned())
            .unwrap_or_else(|_| src.to_owned())
    };

    icerik = temizle(&icerik, "title");
    if !girdi.yazarlar.is_empty() {
        icerik = temizle(&icerik, "creator");
    }
    if girdi.yayinevi.is_some() {
        icerik = temizle(&icerik, "publisher");
    }
    if girdi.dil.is_some() {
        icerik = temizle(&icerik, "language");
    }
    if girdi.yayin_tarihi.is_some() {
        icerik = temizle(&icerik, "date");
    }
    if girdi.aciklama.is_some() {
        icerik = temizle(&icerik, "description");
    }
    if !girdi.turler.is_empty() {
        icerik = temizle(&icerik, "subject");
    }

    let mut ek = String::new();
    ek.push_str(&format!("\n    <dc:title>{}</dc:title>", xml_escape(&girdi.baslik)));
    for y in &girdi.yazarlar {
        ek.push_str(&format!("\n    <dc:creator>{}</dc:creator>", xml_escape(y)));
    }
    if let Some(ref pub_name) = girdi.yayinevi {
        if !pub_name.trim().is_empty() {
            ek.push_str(&format!("\n    <dc:publisher>{}</dc:publisher>", xml_escape(pub_name)));
        }
    }
    if let Some(ref lang) = girdi.dil {
        if !lang.trim().is_empty() {
            ek.push_str(&format!("\n    <dc:language>{}</dc:language>", xml_escape(lang)));
        }
    }
    if let Some(ref date) = girdi.yayin_tarihi {
        if !date.trim().is_empty() {
            ek.push_str(&format!("\n    <dc:date>{}</dc:date>", xml_escape(date)));
        }
    }
    if let Some(ref desc) = girdi.aciklama {
        if !desc.trim().is_empty() {
            ek.push_str(&format!("\n    <dc:description>{}</dc:description>", xml_escape(desc)));
        }
    }
    if let Some(ref isbn) = girdi.isbn {
        if !isbn.trim().is_empty() && !icerik.contains(isbn.trim()) {
            ek.push_str(&format!(
                "\n    <dc:identifier opf:scheme=\"ISBN\">urn:isbn:{}</dc:identifier>",
                xml_escape(isbn.trim())
            ));
        }
    }
    for t in &girdi.turler {
        if !t.trim().is_empty() {
            ek.push_str(&format!("\n    <dc:subject>{}</dc:subject>", xml_escape(t)));
        }
    }
    ek.push('\n');

    let yeni_blok = format!("{acilis}{}{ek}{kapanis}", icerik.trim_end());
    Ok(re_block.replace(opf_xml, regex::NoExpand(yeni_blok.as_str())).into_owned())
}

pub fn epub_meta_yaz(path: &Path, girdi: &DosyaMetaYazGirdi, yedek_al: bool) -> Result<()> {
    let src_file = File::open(path).with_context(|| format!("EPUB açılamadı: {}", path.display()))?;
    let mut archive = ZipArchive::new(src_file)?;
    let opf_path = opf_yolunu_bul(&mut archive)?;

    let mut opf_xml = String::new();
    archive
        .by_name(&opf_path)
        .with_context(|| format!("OPF okunamadı: {opf_path}"))?
        .read_to_string(&mut opf_xml)?;

    let kapak_zip_yolu = opf_kapak_href_bul(&opf_xml).map(|href| {
        let opf_dir = Path::new(&opf_path).parent().unwrap_or(Path::new(""));
        let joined = opf_dir.join(href);
        joined.to_string_lossy().replace('\\', "/")
    });

    let yeni_opf = opf_meta_guncelle(&opf_xml, girdi)?;

    let mut tmp_os = path.as_os_str().to_os_string();
    tmp_os.push(".ekdg_tmp");
    let tmp_path = PathBuf::from(tmp_os);

    {
        let out_file = File::create(&tmp_path)?;
        let mut writer = ZipWriter::new(out_file);

        // EPUB standardı gereği mimetype ilk girdi olmalı ve sıkıştırılmamalı
        if let Ok(mut mt) = archive.by_name("mimetype") {
            let mut buf = Vec::new();
            mt.read_to_end(&mut buf)?;
            writer.start_file("mimetype", SimpleFileOptions::default().compression_method(CompressionMethod::Stored))?;
            writer.write_all(&buf)?;
        }

        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let name = entry.name().to_owned();
            if name == "mimetype" {
                continue;
            }
            if entry.is_dir() {
                writer.add_directory(&name, SimpleFileOptions::default())?;
                continue;
            }

            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            writer.start_file(&name, opts)?;

            if name == opf_path {
                writer.write_all(yeni_opf.as_bytes())?;
            } else if girdi.kapak_bytes.is_some()
                && kapak_zip_yolu.as_deref() == Some(name.as_str())
            {
                writer.write_all(girdi.kapak_bytes.as_ref().unwrap())?;
            } else {
                let mut buf = Vec::new();
                entry.read_to_end(&mut buf)?;
                writer.write_all(&buf)?;
            }
        }
        writer.finish()?;
    }

    atomik_degistir(path, &tmp_path, yedek_al)
}

// ─── PDF atomik Info sözlüğü yazıcı ──────────────────────────────────────────

fn utf16be_pdf_bytes(s: &str) -> Vec<u8> {
    let mut out = vec![0xFE, 0xFF];
    for u in s.encode_utf16() {
        out.extend_from_slice(&u.to_be_bytes());
    }
    out
}

pub fn pdf_meta_yaz(path: &Path, girdi: &DosyaMetaYazGirdi, yedek_al: bool) -> Result<()> {
    let mut doc = lopdf::Document::load(path)
        .with_context(|| format!("PDF yüklenemedi: {}", path.display()))?;

    let info_id = match doc.trailer.get(b"Info") {
        Ok(lopdf::Object::Reference(id)) => *id,
        _ => {
            let new_id = doc.add_object(lopdf::Dictionary::new());
            doc.trailer.set("Info", lopdf::Object::Reference(new_id));
            new_id
        }
    };

    if let Ok(lopdf::Object::Dictionary(ref mut dict)) = doc.get_object_mut(info_id) {
        dict.set(
            "Title",
            lopdf::Object::String(utf16be_pdf_bytes(&girdi.baslik), lopdf::StringFormat::Literal),
        );
        if !girdi.yazarlar.is_empty() {
            let y = girdi.yazarlar.join(", ");
            dict.set(
                "Author",
                lopdf::Object::String(utf16be_pdf_bytes(&y), lopdf::StringFormat::Literal),
            );
        }
        if let Some(ref aciklama) = girdi.aciklama {
            if !aciklama.trim().is_empty() {
                dict.set(
                    "Subject",
                    lopdf::Object::String(utf16be_pdf_bytes(aciklama), lopdf::StringFormat::Literal),
                );
            }
        }
        if !girdi.turler.is_empty() {
            let kw = girdi.turler.join(", ");
            dict.set(
                "Keywords",
                lopdf::Object::String(utf16be_pdf_bytes(&kw), lopdf::StringFormat::Literal),
            );
        }
        dict.set(
            "Creator",
            lopdf::Object::String(utf16be_pdf_bytes("EKDG Libris"), lopdf::StringFormat::Literal),
        );
    }

    let mut tmp_os = path.as_os_str().to_os_string();
    tmp_os.push(".ekdg_tmp");
    let tmp_path = PathBuf::from(tmp_os);
    doc.save(&tmp_path).context("Geçici PDF kaydedilemedi")?;

    atomik_degistir(path, &tmp_path, yedek_al)
}

pub fn kitap_dosyaya_yaz(path: &Path, girdi: &DosyaMetaYazGirdi, yedek_al: bool) -> Result<()> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "epub" => epub_meta_yaz(path, girdi, yedek_al),
        "pdf"  => pdf_meta_yaz(path, girdi, yedek_al),
        _      => Err(anyhow!("Yalnızca EPUB ve PDF dosyalarına meta yazılabilir")),
    }
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn epub_atomik_meta_yaz_ve_yedek() {
        let dir = TempDir::new().unwrap();
        let epub_path = dir.path().join("deneme.epub");

        // Minimal geçerli EPUB arşivi oluştur
        {
            let f = File::create(&epub_path).unwrap();
            let mut z = ZipWriter::new(f);
            z.start_file("mimetype", SimpleFileOptions::default().compression_method(CompressionMethod::Stored)).unwrap();
            z.write_all(b"application/epub+zip").unwrap();
            z.start_file("META-INF/container.xml", SimpleFileOptions::default()).unwrap();
            z.write_all(br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#).unwrap();
            z.start_file("OEBPS/content.opf", SimpleFileOptions::default()).unwrap();
            z.write_all(br#"<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf"><dc:title>Eski</dc:title><dc:language>tr</dc:language></metadata><manifest><item id="c" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>"#).unwrap();
            z.start_file("OEBPS/ch1.xhtml", SimpleFileOptions::default()).unwrap();
            z.write_all(b"<html/>").unwrap();
            z.finish().unwrap();
        }

        let girdi = DosyaMetaYazGirdi {
            baslik: "Suç ve Ceza".to_owned(),
            yazarlar: vec!["Fyodor Dostoyevski".to_owned()],
            yayinevi: Some("İş Bankası Kültür Yayınları".to_owned()),
            yayin_tarihi: Some("1866".to_owned()),
            dil: Some("tr".to_owned()),
            isbn: Some("9789754589023".to_owned()),
            turler: vec!["Roman".to_owned(), "Klasikler".to_owned()],
            aciklama: Some("Türkçe özel karakter testi: ğüşöçıİ".to_owned()),
            kapak_bytes: None,
        };

        epub_meta_yaz(&epub_path, &girdi, true).unwrap();

        // Yedek dosya oluştu mu?
        assert!(dir.path().join("deneme.epub.bak").exists());

        // Yeniden okuyunca güncellenmiş meta gelmeli
        let okunan = crate::epub::epub_meta_oku(&epub_path).unwrap();
        assert_eq!(okunan.baslik.as_deref(), Some("Suç ve Ceza"));
        assert_eq!(okunan.yazar.as_deref(), Some("Fyodor Dostoyevski"));
        assert_eq!(okunan.yayinevi.as_deref(), Some("İş Bankası Kültür Yayınları"));
    }
}
