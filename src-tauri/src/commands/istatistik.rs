use std::collections::HashMap;
use serde::Serialize;
use crate::{app_dirs, db};

#[derive(Debug, Clone, Serialize)]
pub struct SayimOge {
    pub ad:   String,
    pub sayi: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct VitrinKitap {
    pub id:           i64,
    pub baslik:       String,
    pub yazar:        String,
    pub puan:         Option<f64>,
    pub sayfa_sayisi: Option<i64>,
    pub kapak_dosya:  Option<String>,
    pub sirt_rengi:   Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct KutuphaneIstatistikleri {
    pub toplam_kitap:        i64,
    pub okunan_kitap:        i64,
    pub favori_kitap:        i64,
    pub kapakli_kitap:       i64,
    pub meta_tam_kitap:      i64,
    pub toplam_sayfa:        i64,
    pub okunan_sayfa:        i64,
    pub ortalama_puan:       Option<f64>,
    pub bicim_dagilimi:      Vec<SayimOge>,
    pub tur_dagilimi:        Vec<SayimOge>,
    pub yazar_dagilimi:      Vec<SayimOge>,
    pub yayinevi_dagilimi:   Vec<SayimOge>,
    pub dil_dagilimi:        Vec<SayimOge>,
    pub puan_histogrami:     Vec<SayimOge>,
    pub yil_dagilimi:        Vec<SayimOge>,
    pub en_yuksek_puanlilar: Vec<VitrinKitap>,
    pub en_kalin_kitaplar:   Vec<VitrinKitap>,
}

fn json_veya_duz_liste(raw: &str) -> Vec<String> {
    let s = raw.trim();
    if s.is_empty() {
        return Vec::new();
    }
    if let Ok(v) = serde_json::from_str::<Vec<String>>(s) {
        return v
            .into_iter()
            .map(|t| t.trim().to_owned())
            .filter(|t| !t.is_empty())
            .collect();
    }
    s.split(|c| c == ';' || c == ',')
        .map(|t| t.trim().to_owned())
        .filter(|t| !t.is_empty())
        .collect()
}

fn en_cok(map: HashMap<String, i64>, limit: usize) -> Vec<SayimOge> {
    let mut v: Vec<SayimOge> = map
        .into_iter()
        .map(|(ad, sayi)| SayimOge { ad, sayi })
        .collect();
    v.sort_by(|a, b| b.sayi.cmp(&a.sayi).then_with(|| a.ad.cmp(&b.ad)));
    v.truncate(limit);
    v
}

fn yil_ayikla(raw: &str) -> Option<i32> {
    // "05.10.2018" veya "2021-03-14" içinden 4 haneli yılı bul
    for parca in raw.split(|c: char| !c.is_ascii_digit()) {
        if parca.len() == 4 {
            if let Ok(y) = parca.parse::<i32>() {
                if (1800..=2030).contains(&y) {
                    return Some(y);
                }
            }
        }
    }
    None
}

#[tauri::command]
pub fn get_kutuphane_istatistikleri() -> Result<KutuphaneIstatistikleri, String> {
    let covers_dir = app_dirs::get_covers_dir().map_err(|e| e.to_string())?;

    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, baslik, yazar, dosya_turu, yayinevi, yayin_tarihi,
                    sayfa_sayisi, dil, tur, puan, okundu, favori, kapak_dosya, aciklama, sirt_rengi
             FROM kitaplar",
        )?;

        let mut toplam_kitap = 0i64;
        let mut okunan_kitap = 0i64;
        let mut favori_kitap = 0i64;
        let mut kapakli_kitap = 0i64;
        let mut meta_tam_kitap = 0i64;
        let mut toplam_sayfa = 0i64;
        let mut okunan_sayfa = 0i64;
        let mut puan_toplam = 0.0f64;
        let mut puan_adet = 0i64;

        let mut bicim_map: HashMap<String, i64> = HashMap::new();
        let mut tur_map: HashMap<String, i64> = HashMap::new();
        let mut yazar_map: HashMap<String, i64> = HashMap::new();
        let mut yayinevi_map: HashMap<String, i64> = HashMap::new();
        let mut dil_map: HashMap<String, i64> = HashMap::new();
        let mut yil_map: HashMap<String, i64> = HashMap::new();
        let mut puan_kova = [0i64; 5];
        let mut puanlilar: Vec<VitrinKitap> = Vec::new();
        let mut kalinlar: Vec<VitrinKitap> = Vec::new();

        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<i64>>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, Option<f64>>(9)?,
                r.get::<_, i64>(10)? != 0,
                r.get::<_, i64>(11)? != 0,
                r.get::<_, Option<String>>(12)?,
                r.get::<_, Option<String>>(13)?,
                r.get::<_, Option<String>>(14)?,
            ))
        })?;

        for row in rows.flatten() {
            let (id, baslik, yazar, dosya_turu, yayinevi, yayin_tarihi,
                 sayfa, dil, tur, puan, okundu, favori, kapak_raw, aciklama, sirt_rengi) = row;

            toplam_kitap += 1;
            if okundu { okunan_kitap += 1; }
            if favori { favori_kitap += 1; }

            let kapak_dosya = kapak_raw
                .filter(|s| !s.trim().is_empty())
                .map(|f| {
                    let p = std::path::Path::new(&f);
                    if p.is_absolute() { f } else { covers_dir.join(&f).to_string_lossy().into_owned() }
                });
            if kapak_dosya.is_some() {
                kapakli_kitap += 1;
            }
            if aciklama.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) && puan.is_some() {
                meta_tam_kitap += 1;
            }

            let yazarlar = yazar.as_deref().map(json_veya_duz_liste).unwrap_or_default();
            let ilk_yazar = yazarlar.first().cloned().unwrap_or_default();
            for y in &yazarlar {
                *yazar_map.entry(y.clone()).or_insert(0) += 1;
            }

            if let Some(s) = sayfa {
                if s > 0 && s < 20_000 {
                    toplam_sayfa += s;
                    if okundu { okunan_sayfa += s; }
                    kalinlar.push(VitrinKitap {
                        id,
                        baslik: baslik.clone(),
                        yazar: ilk_yazar.clone(),
                        puan,
                        sayfa_sayisi: Some(s),
                        kapak_dosya: kapak_dosya.clone(),
                        sirt_rengi: sirt_rengi.clone(),
                    });
                }
            }

            let bicim_etiket = match dosya_turu.to_lowercase().as_str() {
                "epub"   => "EPUB",
                "pdf"    => "PDF",
                "basili" => "Matbu",
                _        => "Diğer",
            };
            *bicim_map.entry(bicim_etiket.to_owned()).or_insert(0) += 1;

            if let Some(p) = puan {
                if p > 0.0 && p <= 5.0 {
                    puan_toplam += p;
                    puan_adet += 1;
                    let idx = if p < 3.0 { 0 } else if p < 3.5 { 1 } else if p < 4.0 { 2 } else if p < 4.5 { 3 } else { 4 };
                    puan_kova[idx] += 1;
                    puanlilar.push(VitrinKitap {
                        id,
                        baslik: baslik.clone(),
                        yazar: ilk_yazar.clone(),
                        puan: Some(p),
                        sayfa_sayisi: sayfa,
                        kapak_dosya: kapak_dosya.clone(),
                        sirt_rengi: sirt_rengi.clone(),
                    });
                }
            }

            if let Some(ref t_raw) = tur {
                for t in json_veya_duz_liste(t_raw) {
                    *tur_map.entry(t).or_insert(0) += 1;
                }
            }

            if let Some(ref yay) = yayinevi {
                let t = yay.trim();
                if !t.is_empty() {
                    *yayinevi_map.entry(t.to_owned()).or_insert(0) += 1;
                }
            }

            if let Some(ref d) = dil {
                let t = d.trim();
                if !t.is_empty() {
                    *dil_map.entry(t.to_owned()).or_insert(0) += 1;
                }
            }

            if let Some(ref yt) = yayin_tarihi {
                if let Some(yil) = yil_ayikla(yt) {
                    let onyil = (yil / 10) * 10;
                    *yil_map.entry(format!("{onyil}lar")).or_insert(0) += 1;
                }
            }
        }

        let ortalama_puan = if puan_adet > 0 {
            Some((puan_toplam / puan_adet as f64 * 100.0).round() / 100.0)
        } else {
            None
        };

        puanlilar.sort_by(|a, b| {
            b.puan
                .unwrap_or(0.0)
                .partial_cmp(&a.puan.unwrap_or(0.0))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        puanlilar.truncate(5);

        kalinlar.sort_by(|a, b| b.sayfa_sayisi.unwrap_or(0).cmp(&a.sayfa_sayisi.unwrap_or(0)));
        kalinlar.truncate(5);

        let mut yil_dagilimi: Vec<SayimOge> = yil_map
            .into_iter()
            .map(|(ad, sayi)| SayimOge { ad, sayi })
            .collect();
        yil_dagilimi.sort_by(|a, b| a.ad.cmp(&b.ad));

        let puan_histogrami = vec![
            SayimOge { ad: "< 3.0".to_owned(),   sayi: puan_kova[0] },
            SayimOge { ad: "3.0–3.5".to_owned(), sayi: puan_kova[1] },
            SayimOge { ad: "3.5–4.0".to_owned(), sayi: puan_kova[2] },
            SayimOge { ad: "4.0–4.5".to_owned(), sayi: puan_kova[3] },
            SayimOge { ad: "4.5–5.0".to_owned(), sayi: puan_kova[4] },
        ];

        Ok(KutuphaneIstatistikleri {
            toplam_kitap,
            okunan_kitap,
            favori_kitap,
            kapakli_kitap,
            meta_tam_kitap,
            toplam_sayfa,
            okunan_sayfa,
            ortalama_puan,
            bicim_dagilimi: en_cok(bicim_map, 6),
            tur_dagilimi: en_cok(tur_map, 10),
            yazar_dagilimi: en_cok(yazar_map, 8),
            yayinevi_dagilimi: en_cok(yayinevi_map, 8),
            dil_dagilimi: en_cok(dil_map, 6),
            puan_histogrami,
            yil_dagilimi,
            en_yuksek_puanlilar: puanlilar,
            en_kalin_kitaplar: kalinlar,
        })
    })
    .map_err(|e| e.to_string())
}
