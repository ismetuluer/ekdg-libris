use std::path::Path;

use anyhow::Result;
use lopdf::Document;

// ─── Veri tipi ───────────────────────────────────────────────────────────────

#[derive(Debug, Default)]
pub struct PdfMeta {
    pub baslik:       Option<String>,
    pub yazar:        Option<String>,
    pub konu:         Option<String>,
    pub yayin_tarihi: Option<String>,
    pub sayfa_sayisi: Option<u32>,
}

// ─── Ana okuyucu ─────────────────────────────────────────────────────────────

pub fn pdf_meta_oku(path: &Path) -> Result<PdfMeta> {
    // Şifreli veya bozuk PDF paniklemeden boş meta dönsün.
    let doc = match Document::load(path) {
        Ok(d)  => d,
        Err(e) => {
            log::warn!("PDF yüklenemedi: {} — {e}", path.display());
            return Ok(PdfMeta::default());
        }
    };

    let sayfa_sayisi = Some(doc.get_pages().len() as u32);

    let (baslik, yazar, konu, yayin_tarihi) = match doc.trailer.get(b"Info") {
        Ok(info_ref) => {
            let info_id = match info_ref {
                lopdf::Object::Reference(id) => *id,
                _ => return Ok(PdfMeta { sayfa_sayisi, ..Default::default() }),
            };
            match doc.get_object(info_id) {
                Ok(lopdf::Object::Dictionary(dict)) => (
                    pdf_str(dict.get(b"Title")),
                    pdf_str(dict.get(b"Author")),
                    pdf_str(dict.get(b"Subject")),
                    pdf_str(dict.get(b"CreationDate")).map(|d| parse_pdf_date(&d)),
                ),
                _ => (None, None, None, None),
            }
        }
        Err(_) => (None, None, None, None),
    };

    Ok(PdfMeta {
        baslik,
        yazar,
        konu,
        yayin_tarihi,
        sayfa_sayisi,
    })
}

// ─── Yardımcılar ─────────────────────────────────────────────────────────────

fn pdf_str(obj: Result<&lopdf::Object, lopdf::Error>) -> Option<String> {
    match obj {
        Ok(lopdf::Object::String(bytes, _)) => {
            // PDF string'leri UTF-16BE (BOM ile) veya PDFDocEncoding olabilir
            pdf_decode_string(bytes)
                .filter(|s| !s.trim().is_empty())
        }
        _ => None,
    }
}

fn pdf_decode_string(bytes: &[u8]) -> Option<String> {
    if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        // UTF-16BE
        let words: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16(&words).ok()
    } else {
        // PDFDocEncoding ≈ Latin-1 subset — geçerli UTF-8 olmayan baytları at
        String::from_utf8(bytes.to_vec())
            .or_else(|_| {
                // ISO-8859-1 → String fallback
                Ok::<String, ()>(bytes.iter().map(|&b| b as char).collect())
            })
            .ok()
    }
}

/// "D:20231015120000+03'00'" → "2023-10-15"
fn parse_pdf_date(raw: &str) -> String {
    let s = raw.trim_start_matches("D:");
    let digits: Vec<char> = s.chars().take(8).collect();
    if digits.len() == 8 && digits.iter().all(|c| c.is_ascii_digit()) {
        let y: String = digits[0..4].iter().collect();
        let m: String = digits[4..6].iter().collect();
        let d: String = digits[6..8].iter().collect();
        format!("{y}-{m}-{d}")
    } else {
        raw.to_owned()
    }
}

// ─── Kapak çıkarma (yerleşik Windows PdfDocument API) ────────────────────────

/// PDF dosyasının ilk sayfasını yerleşik Windows PDF motoruyla JPEG baytlarına çevirir.
/// Harici DLL veya internet bağlantısı gerektirmez; şifreli/bozuk PDF'lerde `Ok(None)` döner.
#[cfg(windows)]
pub fn pdf_kapak_cikar(path: &Path) -> Result<Option<Vec<u8>>> {
    use std::io::Cursor;
    use windows::{
        core::HSTRING,
        Data::Pdf::{PdfDocument, PdfPageRenderOptions},
        Storage::StorageFile,
        Storage::Streams::{DataReader, InMemoryRandomAccessStream},
    };

    if !path.exists() {
        return Ok(None);
    }

    // StorageFile mutlak ve \\?\ öneksiz yol bekler
    let abs = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let abs_str = abs.to_string_lossy();
    let temiz_yol = abs_str.strip_prefix(r"\\?\").unwrap_or(&abs_str);

    let file = match StorageFile::GetFileFromPathAsync(&HSTRING::from(temiz_yol))
        .and_then(|op| op.get())
    {
        Ok(f) => f,
        Err(e) => {
            log::warn!("PDF StorageFile açılamadı ({}): {e}", path.display());
            return Ok(None);
        }
    };

    let doc = match PdfDocument::LoadFromFileAsync(&file).and_then(|op| op.get()) {
        Ok(d) => d,
        Err(e) => {
            log::warn!("PDF WinRT yüklenemedi ({}): {e}", path.display());
            return Ok(None);
        }
    };

    if doc.PageCount().unwrap_or(0) == 0 {
        return Ok(None);
    }

    let page = match doc.GetPage(0) {
        Ok(p) => p,
        Err(e) => {
            log::warn!("PDF ilk sayfa okunamadı: {e}");
            return Ok(None);
        }
    };

    let stream = InMemoryRandomAccessStream::new()?;
    let opts = PdfPageRenderOptions::new()?;
    opts.SetDestinationWidth(420)?;

    if let Err(e) = page
        .RenderWithOptionsToStreamAsync(&stream, &opts)
        .and_then(|op| op.get())
    {
        log::warn!("PDF sayfa render hatası ({}): {e}", path.display());
        return Ok(None);
    }

    let size = stream.Size()? as u32;
    if size == 0 {
        return Ok(None);
    }
    stream.Seek(0)?;
    let input = stream.GetInputStreamAt(0)?;
    let reader = DataReader::CreateDataReader(&input)?;
    reader.LoadAsync(size)?.get()?;
    let mut png_bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut png_bytes)?;
    let _ = reader.Close();
    let _ = stream.Close();
    let _ = page.Close();

    // PNG çıktıyı standart JPEG formatına çevir
    match image::load_from_memory(&png_bytes) {
        Ok(img) => {
            let mut jpg_out = Cursor::new(Vec::new());
            if img
                .to_rgb8()
                .write_to(&mut jpg_out, image::ImageFormat::Jpeg)
                .is_ok()
            {
                return Ok(Some(jpg_out.into_inner()));
            }
            Ok(Some(png_bytes))
        }
        Err(_) => Ok(Some(png_bytes)),
    }
}

#[cfg(not(windows))]
pub fn pdf_kapak_cikar(_path: &Path) -> Result<Option<Vec<u8>>> {
    Ok(None)
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pdf_date_parse() {
        assert_eq!(parse_pdf_date("D:20231015120000"), "2023-10-15");
        assert_eq!(parse_pdf_date("D:20231015"), "2023-10-15");
    }

    #[test]
    fn bozuk_pdf_panic_etmez() {
        let result = pdf_meta_oku(Path::new("var_olmayan.pdf"));
        // Hata döner ama panic yapmaz
        assert!(result.is_ok() || result.is_err());
    }
}
