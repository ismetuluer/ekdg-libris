use crate::db;
use anyhow::anyhow;
use serde::Deserialize;
use std::io::Write;

#[derive(Debug, Deserialize)]
pub struct ExportFiltre {
    pub arama:      Option<String>,
    pub tur:        Option<String>,
    pub dil:        Option<String>,
    pub okundu:     Option<bool>,
    pub favori:     Option<bool>,
    pub dosya_turu: Option<String>,
}

fn csv_escape(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

fn alan_basligi(alan: &str) -> &'static str {
    match alan {
        "baslik"       => "Başlık",
        "yazar"        => "Yazar",
        "yayinevi"     => "Yayınevi",
        "yayin_tarihi" => "Yayın Yılı",
        "dil"          => "Dil",
        "sayfa_sayisi" => "Sayfa Sayısı",
        "tur"          => "Tür",
        "puan"         => "Puan",
        "oy_sayisi"    => "Oy Sayısı",
        "isbn"         => "ISBN",
        "cevirmen"     => "Çevirmen",
        "dosya_turu"   => "Format",
        "kaynak"       => "Kaynak",
        "okundu"       => "Okundu",
        "favori"       => "Favori",
        _              => "—",
    }
}

fn yazar_duz(raw: &str) -> String {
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

fn yil_cikar(raw: &str) -> String {
    let mut buf = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_digit() {
            buf.push(ch);
            if buf.len() == 4 {
                if let Ok(n) = buf.parse::<u32>() {
                    if (1500..=2099).contains(&n) {
                        return buf;
                    }
                }
                buf.remove(0);
            }
        } else {
            buf.clear();
        }
    }
    raw.trim().to_owned()
}

fn row_alan(row: &rusqlite::Row, alan: &str) -> rusqlite::Result<String> {
    // Kolon sırası: baslik=0, yazar=1, yayinevi=2, yayin_tarihi=3, dil=4,
    //               sayfa_sayisi=5, tur=6, puan=7, oy_sayisi=8, isbn=9,
    //               cevirmen=10, dosya_turu=11, kaynak_adi=12, okundu=13, favori=14
    match alan {
        "baslik"       => Ok(row.get::<_, String>(0)?),
        "yazar"        => Ok(row.get::<_, Option<String>>(1)?.map(|s| yazar_duz(&s)).unwrap_or_default()),
        "yayinevi"     => Ok(row.get::<_, Option<String>>(2)?.unwrap_or_default()),
        "yayin_tarihi" => {
            let raw = row.get::<_, Option<String>>(3)?.unwrap_or_default();
            Ok(yil_cikar(&raw))
        }
        "dil"          => Ok(row.get::<_, Option<String>>(4)?.unwrap_or_default()),
        "sayfa_sayisi" => Ok(row.get::<_, Option<i64>>(5)?.map(|n| n.to_string()).unwrap_or_default()),
        "tur"          => {
            let raw = row.get::<_, Option<String>>(6)?.unwrap_or_default();
            Ok(yazar_duz(&raw))
        }
        "puan"         => Ok(row.get::<_, Option<f64>>(7)?.map(|p| format!("{:.2}", p)).unwrap_or_default()),
        "oy_sayisi"    => Ok(row.get::<_, Option<i64>>(8)?.map(|n| n.to_string()).unwrap_or_default()),
        "isbn"         => Ok(row.get::<_, Option<String>>(9)?.unwrap_or_default()),
        "cevirmen"     => Ok(row.get::<_, Option<String>>(10)?.unwrap_or_default()),
        "dosya_turu"   => Ok(row.get::<_, Option<String>>(11)?.unwrap_or_default()),
        "kaynak"       => Ok(row.get::<_, Option<String>>(12)?.unwrap_or_default()),
        "okundu"       => Ok(if row.get::<_, i32>(13)? != 0 { "Evet" } else { "Hayır" }.to_string()),
        "favori"       => Ok(if row.get::<_, i32>(14)? != 0 { "Evet" } else { "Hayır" }.to_string()),
        _              => Ok(String::new()),
    }
}

#[tauri::command]
pub fn export_kitap_listesi(
    format: String,
    alan_listesi: Vec<String>,
    filtre: Option<ExportFiltre>,
    kayit_yolu: String,
) -> Result<u32, String> {
    let alan_listesi_klon = alan_listesi.clone();

    let satirlar: Vec<Vec<String>> = db::with_conn(|conn| {
        let mut kosullar: Vec<String> = Vec::new();
        let mut degerler: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(ref f) = filtre {
            if let Some(ref ara) = f.arama {
                if !ara.is_empty() {
                    let pat = format!("%{ara}%");
                    kosullar.push("(baslik LIKE ? OR yazar LIKE ?)".to_string());
                    degerler.push(rusqlite::types::Value::Text(pat.clone()));
                    degerler.push(rusqlite::types::Value::Text(pat));
                }
            }
            if let Some(ref t) = f.tur {
                kosullar.push("tur LIKE ?".to_string());
                degerler.push(rusqlite::types::Value::Text(format!("%{t}%")));
            }
            if let Some(ref d) = f.dil {
                kosullar.push("dil = ?".to_string());
                degerler.push(rusqlite::types::Value::Text(d.clone()));
            }
            if let Some(ok) = f.okundu {
                kosullar.push("okundu = ?".to_string());
                degerler.push(rusqlite::types::Value::Integer(if ok { 1 } else { 0 }));
            }
            if let Some(fav) = f.favori {
                kosullar.push("favori = ?".to_string());
                degerler.push(rusqlite::types::Value::Integer(if fav { 1 } else { 0 }));
            }
            if let Some(ref dt) = f.dosya_turu {
                kosullar.push("dosya_turu = ?".to_string());
                degerler.push(rusqlite::types::Value::Text(dt.clone()));
            }
        }

        let where_clause = if kosullar.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", kosullar.join(" AND "))
        };
        let sql = format!(
            "SELECT baslik, yazar, yayinevi, yayin_tarihi, dil, sayfa_sayisi,
                    tur, puan, oy_sayisi, isbn, cevirmen, dosya_turu, kaynak_adi,
                    okundu, favori
             FROM kitaplar {where_clause} ORDER BY baslik COLLATE NOCASE ASC"
        );

        let mut stmt = conn.prepare(&sql)
            .map_err(|e| anyhow!("SQL hazırlanamadı: {e}"))?;

        let mut rows_result: Vec<Vec<String>> = Vec::new();
        let mut rows = stmt.query(rusqlite::params_from_iter(degerler.iter()))
            .map_err(|e| anyhow!("Sorgu hatası: {e}"))?;

        while let Some(row) = rows.next().map_err(|e| anyhow!("Satır hatası: {e}"))? {
            let mut satir: Vec<String> = Vec::new();
            for alan in &alan_listesi_klon {
                let deger = row_alan(row, alan).unwrap_or_default();
                satir.push(deger);
            }
            rows_result.push(satir);
        }
        Ok(rows_result)
    })
    .map_err(|e| format!("DB hatası: {e}"))?;

    let sayi = satirlar.len() as u32;

    let mut dosya = std::fs::File::create(&kayit_yolu)
        .map_err(|e| format!("Dosya oluşturulamadı: {e}"))?;

    if format == "csv" {
        // UTF-8 BOM — Excel Türkçe uyumu
        dosya.write_all(b"\xEF\xBB\xBF")
            .map_err(|e| format!("BOM yazma hatası: {e}"))?;

        let baslik_satiri = alan_listesi
            .iter()
            .map(|a| csv_escape(alan_basligi(a)))
            .collect::<Vec<_>>()
            .join(",");
        writeln!(dosya, "{baslik_satiri}")
            .map_err(|e| format!("Yazma hatası: {e}"))?;

        for satir in &satirlar {
            let satir_str = satir.iter().map(|v| csv_escape(v)).collect::<Vec<_>>().join(",");
            writeln!(dosya, "{satir_str}")
                .map_err(|e| format!("Yazma hatası: {e}"))?;
        }
    } else {
        // TXT: seçilen tüm sütunları okunaklı tek satırda yaz
        for satir in &satirlar {
            let mut parcalar: Vec<String> = Vec::new();
            for (idx, alan) in alan_listesi.iter().enumerate() {
                let deger = satir.get(idx).map(|s| s.trim()).unwrap_or("");
                if deger.is_empty() {
                    continue;
                }
                if alan == "baslik" || alan == "yazar" {
                    parcalar.push(deger.to_owned());
                } else {
                    parcalar.push(format!("{}: {deger}", alan_basligi(alan)));
                }
            }
            writeln!(dosya, "{}", parcalar.join(" | "))
                .map_err(|e| format!("Yazma hatası: {e}"))?;
        }
    }

    Ok(sayi)
}

// ─── Meta Veri Paylaşımı (CSV Dışa Aktarım + Yalnızca Sahip Olunan Kitaplara İçe Aktarım) ───

#[derive(Debug, Clone, serde::Serialize)]
pub struct MetaCsvAktarimSonucu {
    pub toplam_satir:      u32,
    pub eslesen_kitap:     u32,
    pub guncellenen_kitap: u32,
    pub eslesmeyen_satir:  u32,
}

fn norm_eslesme(s: &str) -> String {
    let low = crate::metin::turkce::turkce_kucult(s);
    low.chars()
        .filter(|c| *c != '\'' && *c != '’' && *c != '‘' && *c != '`')
        .map(|c| match c {
            'ç' => 'c', 'ğ' => 'g', 'ı' => 'i', 'ö' => 'o', 'ş' => 's', 'ü' => 'u',
            'â' => 'a', 'î' => 'i', 'û' => 'u',
            other if other.is_alphanumeric() => other,
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn norm_isbn_csv(s: &str) -> Option<String> {
    let d: String = s.chars().filter(|c| c.is_ascii_digit() || *c == 'X' || *c == 'x').collect();
    if d.len() == 10 || d.len() == 13 { Some(d.to_uppercase()) } else { None }
}

fn csv_parse_rfc4180(icerik: &str) -> Vec<Vec<String>> {
    let temiz = icerik.trim_start_matches('\u{FEFF}');
    let mut satirlar: Vec<Vec<String>> = Vec::new();
    let mut satir: Vec<String> = Vec::new();
    let mut alan = String::new();
    let mut tirnak = false;
    let mut chars = temiz.chars().peekable();

    while let Some(c) = chars.next() {
        if tirnak {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    alan.push('"');
                } else {
                    tirnak = false;
                }
            } else {
                alan.push(c);
            }
        } else {
            match c {
                '"' => tirnak = true,
                ',' => {
                    satir.push(alan.trim().to_owned());
                    alan.clear();
                }
                '\r' => {}
                '\n' => {
                    satir.push(alan.trim().to_owned());
                    alan.clear();
                    if satir.iter().any(|x| !x.is_empty()) {
                        satirlar.push(std::mem::take(&mut satir));
                    } else {
                        satir.clear();
                    }
                }
                _ => alan.push(c),
            }
        }
    }
    if !alan.is_empty() || !satir.is_empty() {
        satir.push(alan.trim().to_owned());
        if satir.iter().any(|x| !x.is_empty()) {
            satirlar.push(satir);
        }
    }
    satirlar
}

/// Paylaşılabilir tam meta veri CSV dosyası oluşturur (dosya yolları gibi kişisel yolları içermez).
#[tauri::command]
pub fn meta_csv_disa_aktar(kayit_yolu: String) -> Result<u32, String> {
    let kayitlar: Vec<Vec<String>> = db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT isbn13, isbn, baslik, yazar, yayinevi, cevirmen, yayin_tarihi,
                    sayfa_sayisi, dil, tur, seri, seri_no, puan, oy_sayisi,
                    ozgun_ad, aciklama, kaynak_adi, kaynak_url
             FROM kitaplar
             ORDER BY baslik COLLATE NOCASE ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                let yazar_s = r.get::<_, Option<String>>(3)?.map(|s| yazar_duz(&s)).unwrap_or_default();
                let tur_s = r.get::<_, Option<String>>(9)?.map(|s| yazar_duz(&s)).unwrap_or_default();
                let yil_s = r.get::<_, Option<String>>(6)?.map(|s| yil_cikar(&s)).unwrap_or_default();
                Ok(vec![
                    r.get::<_, Option<String>>(0)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    r.get::<_, String>(2)?,
                    yazar_s,
                    r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                    yil_s,
                    r.get::<_, Option<i64>>(7)?.map(|n| n.to_string()).unwrap_or_default(),
                    r.get::<_, Option<String>>(8)?.unwrap_or_default(),
                    tur_s,
                    r.get::<_, Option<String>>(10)?.unwrap_or_default(),
                    r.get::<_, Option<f64>>(11)?.map(|n| n.to_string()).unwrap_or_default(),
                    r.get::<_, Option<f64>>(12)?.map(|n| format!("{n:.2}")).unwrap_or_default(),
                    r.get::<_, Option<i64>>(13)?.map(|n| n.to_string()).unwrap_or_default(),
                    r.get::<_, Option<String>>(14)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(15)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(16)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(17)?.unwrap_or_default(),
                ])
            })?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .map_err(|e| format!("DB hatası: {e}"))?;

    let mut dosya = std::fs::File::create(&kayit_yolu)
        .map_err(|e| format!("Dosya oluşturulamadı: {e}"))?;
    dosya.write_all(b"\xEF\xBB\xBF").map_err(|e| format!("Yazma hatası: {e}"))?;

    let basliklar = "isbn13,isbn,baslik,yazar,yayinevi,cevirmen,yayin_tarihi,sayfa_sayisi,dil,tur,seri,seri_no,puan,oy_sayisi,ozgun_ad,aciklama,kaynak_adi,kaynak_url";
    writeln!(dosya, "{basliklar}").map_err(|e| format!("Yazma hatası: {e}"))?;
    for satir in &kayitlar {
        let ln = satir.iter().map(|v| csv_escape(v)).collect::<Vec<_>>().join(",");
        writeln!(dosya, "{ln}").map_err(|e| format!("Yazma hatası: {e}"))?;
    }
    Ok(kayitlar.len() as u32)
}

/// Paylaşılan meta veri CSV dosyasını okur ve YALNIZCA kitaplığınızda zaten bulunan kitaplara uygular.
/// Eşleştirme sırası: (1) ISBN-13 / ISBN + yazar güvenliği, (2) normalize edilmiş başlık + yazar.
#[tauri::command]
pub fn meta_csv_ice_aktar(
    csv_yol: String,
    sadece_boslari_doldur: bool,
) -> Result<MetaCsvAktarimSonucu, String> {
    let icerik = std::fs::read_to_string(&csv_yol).map_err(|e| format!("CSV okunamadı: {e}"))?;
    let satirlar = csv_parse_rfc4180(&icerik);
    if satirlar.len() < 2 {
        return Err("CSV dosyasında aktarılacak kayıt bulunamadı".to_owned());
    }

    let sutun: std::collections::HashMap<String, usize> = satirlar[0]
        .iter()
        .enumerate()
        .map(|(i, h)| (h.trim().to_lowercase(), i))
        .collect();

    let al = |row: &[String], k: &str| -> Option<String> {
        sutun
            .get(k)
            .and_then(|&i| row.get(i))
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty())
    };

    let mut eslesen_kitap = 0u32;
    let mut guncellenen_kitap = 0u32;
    let mut eslesmeyen_satir = 0u32;
    let toplam_satir = (satirlar.len() - 1) as u32;

    db::with_conn(|conn| {
        // Mevcut kitaplık indeksini belleğe yükle (100k kitapta bile milisaniyeler sürer)
        let mut isbn_indeks: std::collections::HashMap<String, Vec<(i64, String)>> = std::collections::HashMap::new();
        let mut baslik_yazar_indeks: std::collections::HashMap<(String, String), Vec<i64>> = std::collections::HashMap::new();
        let mut baslik_indeks: std::collections::HashMap<String, Vec<i64>> = std::collections::HashMap::new();

        {
            let mut stmt = conn.prepare("SELECT id, baslik, yazar, isbn, isbn13 FROM kitaplar")?;
            let rows = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            })?;
            for row in rows.flatten() {
                let (id, baslik, yazar_raw, isbn, isbn13) = row;
                let y_duz = yazar_raw.as_deref().map(yazar_duz).unwrap_or_default();
                let y_norm = norm_eslesme(&y_duz);
                let b_norm = norm_eslesme(&baslik);

                if let Some(code) = isbn13.as_deref().and_then(norm_isbn_csv) {
                    isbn_indeks.entry(code).or_default().push((id, y_norm.clone()));
                }
                if let Some(code) = isbn.as_deref().and_then(norm_isbn_csv) {
                    isbn_indeks.entry(code).or_default().push((id, y_norm.clone()));
                }
                if !b_norm.is_empty() && !y_norm.is_empty() {
                    baslik_yazar_indeks.entry((b_norm.clone(), y_norm)).or_default().push(id);
                }
                if !b_norm.is_empty() {
                    baslik_indeks.entry(b_norm).or_default().push(id);
                }
            }
        }

        let mut dokunulan_idler: std::collections::HashSet<i64> = std::collections::HashSet::new();

        for row in &satirlar[1..] {
            let csv_baslik = al(row, "baslik").or_else(|| al(row, "başlık"));
            let csv_yazar = al(row, "yazar");
            let csv_isbn13 = al(row, "isbn13").and_then(|s| norm_isbn_csv(&s));
            let csv_isbn = al(row, "isbn").and_then(|s| norm_isbn_csv(&s));

            let csv_y_norm = csv_yazar.as_deref().map(norm_eslesme).unwrap_or_default();
            let csv_b_norm = csv_baslik.as_deref().map(norm_eslesme).unwrap_or_default();

            let mut hedef_idler: Vec<i64> = Vec::new();

            // 1. ISBN eşleşmesi (her iki tarafta yazar varsa yazar çakışmasını önle)
            for code in [csv_isbn13.as_ref(), csv_isbn.as_ref()].into_iter().flatten() {
                if let Some(adaylar) = isbn_indeks.get(code) {
                    for (id, kitap_y) in adaylar {
                        let yazar_uyumlu = csv_y_norm.is_empty()
                            || kitap_y.is_empty()
                            || kitap_y == &csv_y_norm
                            || kitap_y.contains(&csv_y_norm)
                            || csv_y_norm.contains(kitap_y.as_str());
                        if yazar_uyumlu && !hedef_idler.contains(id) {
                            hedef_idler.push(*id);
                        }
                    }
                }
            }

            // 2. Normalize Başlık + Yazar eşleşmesi
            if hedef_idler.is_empty() && !csv_b_norm.is_empty() && !csv_y_norm.is_empty() {
                if let Some(ids) = baslik_yazar_indeks.get(&(csv_b_norm.clone(), csv_y_norm.clone())) {
                    hedef_idler.extend(ids.iter().copied());
                }
            }

            // 3. Yalnızca kitaplığınızda yazar bilgisi boşsa tekil başlık eşleşmesi
            if hedef_idler.is_empty() && !csv_b_norm.is_empty() {
                if let Some(ids) = baslik_indeks.get(&csv_b_norm) {
                    if ids.len() == 1 {
                        hedef_idler.push(ids[0]);
                    }
                }
            }

            if hedef_idler.is_empty() {
                eslesmeyen_satir += 1;
                continue;
            }

            let yazar_json = csv_yazar.as_deref().map(|s| {
                let v: Vec<String> = s.split(',').map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect();
                serde_json::to_string(&v).unwrap_or_else(|_| "[]".to_owned())
            });
            let tur_json = al(row, "tur").or_else(|| al(row, "tür")).and_then(|s| {
                let ham: Vec<String> = s.split(',').map(|x| x.trim().to_owned()).filter(|x| !x.is_empty()).collect();
                let v = crate::metin::tur_cevirisi::tur_cevir_ve_filtrele(ham);
                if v.is_empty() { None } else { serde_json::to_string(&v).ok() }
            });
            let yayinevi = al(row, "yayinevi").or_else(|| al(row, "yayınevi"));
            let cevirmen = al(row, "cevirmen").or_else(|| al(row, "çevirmen"));
            let yayin_tarihi = al(row, "yayin_tarihi").or_else(|| al(row, "yayın yılı"));
            let sayfa = al(row, "sayfa_sayisi").and_then(|s| s.parse::<i64>().ok()).filter(|&n| n > 0);
            let dil = al(row, "dil").and_then(|s| crate::metin::turkce::dil_normallestir(&s));
            let seri = al(row, "seri");
            let seri_no = al(row, "seri_no").and_then(|s| s.parse::<f64>().ok());
            let puan = al(row, "puan").and_then(|s| s.replace(',', ".").parse::<f64>().ok()).filter(|&n| n > 0.0 && n <= 5.0);
            let oy_sayisi = al(row, "oy_sayisi").and_then(|s| s.parse::<i64>().ok()).filter(|&n| n > 0);
            let ozgun_ad = al(row, "ozgun_ad");
            let aciklama = al(row, "aciklama");
            let kaynak_adi = al(row, "kaynak_adi").or_else(|| al(row, "kaynak"));
            let kaynak_url = al(row, "kaynak_url");

            for id in hedef_idler {
                if dokunulan_idler.insert(id) {
                    eslesen_kitap += 1;
                }
                let sql = if sadece_boslari_doldur {
                    "UPDATE kitaplar SET
                        yazar        = COALESCE(NULLIF(TRIM(yazar), ''), ?1),
                        isbn         = COALESCE(NULLIF(TRIM(isbn), ''), ?2),
                        isbn13       = COALESCE(NULLIF(TRIM(isbn13), ''), ?3),
                        yayinevi     = COALESCE(NULLIF(TRIM(yayinevi), ''), ?4),
                        cevirmen     = COALESCE(NULLIF(TRIM(cevirmen), ''), ?5),
                        yayin_tarihi = COALESCE(NULLIF(TRIM(yayin_tarihi), ''), ?6),
                        sayfa_sayisi = COALESCE(sayfa_sayisi, ?7),
                        dil          = COALESCE(NULLIF(TRIM(dil), ''), ?8),
                        tur          = CASE WHEN tur IS NULL OR TRIM(tur) = '' OR tur = '[]' THEN COALESCE(?9, tur) ELSE tur END,
                        seri         = COALESCE(NULLIF(TRIM(seri), ''), ?10),
                        seri_no      = COALESCE(seri_no, ?11),
                        puan         = COALESCE(puan, ?12),
                        oy_sayisi    = COALESCE(oy_sayisi, ?13),
                        ozgun_ad     = COALESCE(NULLIF(TRIM(ozgun_ad), ''), ?14),
                        aciklama     = COALESCE(NULLIF(TRIM(aciklama), ''), ?15),
                        kaynak_adi   = COALESCE(NULLIF(TRIM(kaynak_adi), ''), ?16),
                        kaynak_url   = COALESCE(NULLIF(TRIM(kaynak_url), ''), ?17),
                        guncelleme_tarihi = datetime('now')
                     WHERE id = ?18"
                } else {
                    "UPDATE kitaplar SET
                        yazar        = COALESCE(?1, yazar),
                        isbn         = COALESCE(?2, isbn),
                        isbn13       = COALESCE(?3, isbn13),
                        yayinevi     = COALESCE(?4, yayinevi),
                        cevirmen     = COALESCE(?5, cevirmen),
                        yayin_tarihi = COALESCE(?6, yayin_tarihi),
                        sayfa_sayisi = COALESCE(?7, sayfa_sayisi),
                        dil          = COALESCE(?8, dil),
                        tur          = COALESCE(?9, tur),
                        seri         = COALESCE(?10, seri),
                        seri_no      = COALESCE(?11, seri_no),
                        puan         = COALESCE(?12, puan),
                        oy_sayisi    = COALESCE(?13, oy_sayisi),
                        ozgun_ad     = COALESCE(?14, ozgun_ad),
                        aciklama     = COALESCE(?15, aciklama),
                        kaynak_adi   = COALESCE(?16, kaynak_adi),
                        kaynak_url   = COALESCE(?17, kaynak_url),
                        guncelleme_tarihi = datetime('now')
                     WHERE id = ?18"
                };

                let degisen = conn.execute(
                    sql,
                    rusqlite::params![
                        yazar_json, csv_isbn, csv_isbn13, yayinevi, cevirmen,
                        yayin_tarihi, sayfa, dil, tur_json, seri, seri_no,
                        puan, oy_sayisi, ozgun_ad, aciklama, kaynak_adi, kaynak_url, id
                    ],
                )?;
                if degisen > 0 {
                    guncellenen_kitap += 1;
                }
            }
        }
        Ok(())
    })
    .map_err(|e| format!("DB hatası: {e}"))?;

    Ok(MetaCsvAktarimSonucu {
        toplam_satir,
        eslesen_kitap,
        guncellenen_kitap,
        eslesmeyen_satir,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_rfc4180_cok_satirli_parse() {
        let csv = "\u{FEFF}isbn13,baslik,aciklama\n9789754589023,\"Suç ve Ceza\",\"Birinci satır\n\"\"Alıntı\"\" ikinci satır\"";
        let rows = csv_parse_rfc4180(csv);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[1][0], "9789754589023");
        assert_eq!(rows[1][1], "Suç ve Ceza");
        assert_eq!(rows[1][2], "Birinci satır\n\"Alıntı\" ikinci satır");
    }

    #[test]
    fn eslesme_normallestirme() {
        assert_eq!(norm_eslesme("Tom Bombadil’in Maceraları"), norm_eslesme("Tom Bombadilin Maceralari"));
    }
}
