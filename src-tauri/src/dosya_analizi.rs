use serde::{Deserialize, Serialize};

use crate::db;

// ─── Sabit kaynak kuralları ───────────────────────────────────────────────────

// Büyük/küçük harf duyarsız eşleşme (dosya adı küçültülerek kontrol edilir).
// Her çift: (aranacak parçacık, görünen etiket)
const KAYNAK_KURALLARI: &[(&str, &str)] = &[
    ("storytel",   "Storytel"),
    ("_cs_",       "Clear Scan"),
    (" cs ",       "Clear Scan"),
    ("_ham_",      "Ham"),
    (" ham ",      "Ham"),
    ("idefix",     "İdefix"),
    ("kitapyurdu", "Kitapyurdu"),
    ("legimi",     "Legimi"),
    ("epub.d",     "epub.d"),
];

// ─── Veri tipi ───────────────────────────────────────────────────────────────

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct DosyaAnalizi {
    pub kaynak:  Option<String>,
    pub kalite:  Option<String>,
    pub etiket:  Vec<String>,
}

// ─── Ana fonksiyon ───────────────────────────────────────────────────────────

pub fn dosya_adi_analiz_et(dosya_adi: &str) -> DosyaAnalizi {
    // Uzantıyı çıkar, küçük harfe çevir
    let gövde = std::path::Path::new(dosya_adi)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(dosya_adi)
        .to_lowercase();

    let mut etiketler: Vec<String> = Vec::new();

    // 1. Sabit kurallar
    for (parcacik, etiket) in KAYNAK_KURALLARI {
        if gövde.contains(parcacik) {
            let e = etiket.to_string();
            if !etiketler.contains(&e) {
                etiketler.push(e);
            }
        }
    }

    // 2. Kullanıcı kuralları (kaynak_kurallari tablosundan — DB yoksa hata toleranslı)
    let kullanici_kurallar: Vec<(String, String)> = db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT dosya_parca, kaynak_adi FROM kaynak_kurallari ORDER BY dosya_parca",
        )?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(rows)
    })
    .unwrap_or_default();

    for (parca, kaynak_adi) in kullanici_kurallar {
        let parcacik = parca.to_lowercase();
        if !parcacik.is_empty() && gövde.contains(&parcacik) && !etiketler.contains(&kaynak_adi) {
            etiketler.push(kaynak_adi);
        }
    }

    // Kaynak: ilk etiket (varsa)
    let kaynak = etiketler.first().cloned();

    // Kalite: etiketler arasında Ham / Clear Scan varsa
    let kalite = etiketler.iter().find(|e| {
        e.as_str() == "Ham" || e.as_str() == "Clear Scan"
    }).cloned();

    DosyaAnalizi { kaynak, kalite, etiket: etiketler }
}

// ─── Testler ─────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storytel_tespiti() {
        let a = dosya_adi_analiz_et("kitap_storytel_tr.epub");
        assert_eq!(a.kaynak.as_deref(), Some("Storytel"));
    }

    #[test]
    fn clear_scan_tespiti() {
        let a = dosya_adi_analiz_et("roman_CS_v2.epub");
        // "_cs_" veya " cs " eşleşmesi için küçük harf gövde kontrol edilir
        // "roman_cs_v2" içinde "_cs_" var → eşleşmeli
        assert!(a.etiket.iter().any(|e| e == "Clear Scan"), "Clear Scan bekleniyor: {:?}", a.etiket);
    }

    #[test]
    fn bilinmeyen_dosya_bos_donar() {
        let a = dosya_adi_analiz_et("sıradan_kitap.pdf");
        assert!(a.etiket.is_empty());
        assert!(a.kaynak.is_none());
    }
}
