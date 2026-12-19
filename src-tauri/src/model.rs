use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct KitapMeta {
    pub id:               Option<i64>,
    pub dosya_yolu:       Option<String>,
    pub dosya_turu:       Option<String>,
    pub dosya_hash:       Option<String>,
    pub baslik:           String,
    pub yazar:            Option<Vec<String>>,
    pub isbn:             Option<String>,
    pub isbn13:           Option<String>,
    pub yayinevi:         Option<String>,
    pub cevirmen:         Option<String>,
    pub yayin_tarihi:     Option<String>,
    pub sayfa_sayisi:     Option<i64>,
    pub dil:              Option<String>,
    pub tur:              Option<Vec<String>>,
    pub seri:             Option<String>,
    pub seri_no:          Option<f64>,
    pub puan:             Option<f64>,
    pub oy_sayisi:        Option<i64>,
    pub aciklama:         Option<String>,
    pub kapak_dosya:      Option<String>,   // yerel dosya adı / yolu
    pub kapak_url:        Option<String>,   // eklentilerden gelen uzak URL
    pub ozgun_ad:         Option<String>,
    pub kaynak_url:       Option<String>,
    pub kaynak_adi:       Option<String>,
    pub okundu:           bool,
    pub favori:           bool,
    pub okunma_tarihi:    Option<String>,
    pub notlar:           Option<String>,
    pub meta_manuel:      bool,
    pub eklenme_tarihi:   Option<String>,
    pub guncelleme_tarihi: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct AramaParametreleri {
    pub baslik: String,
    pub yazar:  Option<String>,
    pub isbn:   Option<String>,
    pub isbn13: Option<String>,
    pub dil:    Option<String>,
}
