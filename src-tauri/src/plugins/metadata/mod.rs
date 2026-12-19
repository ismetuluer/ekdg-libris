pub mod amazon_tr;
pub mod binkitap;
pub mod bkm;
pub mod goodreads;
pub mod idefix;
pub mod kitapyurdu;
pub mod marti;
pub mod open_library;
pub mod parser;
pub mod saglik;
pub mod storytel;

use std::collections::HashMap;
use anyhow::Result;
use crate::{
    ai,
    db,
    metin::temizleme::metni_temizle,
    model::{AramaParametreleri, KitapMeta},
};

// ─── Trait ───────────────────────────────────────────────────────────────────

pub trait MetadataPlugin: Send + Sync {
    fn ad(&self)      -> &str;
    fn oncelik(&self) -> u32;
    fn aktif(&self)   -> bool { true }

    fn ara(
        &self,
        sorgu: &AramaParametreleri,
        http:  &reqwest::blocking::Client,
    ) -> Result<Option<KitapMeta>>;
}

// ─── Birleştirme ─────────────────────────────────────────────────────────────

/// "İlk gelen kazanır" birleştirme.
/// `goodreads_alanlari=true` iken puan, oy_sayisi, tur ve seri her zaman Goodreads'ten alınır;
/// mevcut Türkçe açıklama zayıfsa (<25 karakter) Goodreads açıklaması ile tamamlanır.
pub fn meta_birlestir(hedef: &mut KitapMeta, kaynak: &KitapMeta, goodreads_alanlari: bool) {
    macro_rules! ilk_kazan {
        ($alan:ident) => {
            if hedef.$alan.is_none() {
                hedef.$alan = kaynak.$alan.clone();
            }
        };
    }

    if hedef.baslik.is_empty() { hedef.baslik = kaynak.baslik.clone(); }

    ilk_kazan!(yazar);
    ilk_kazan!(isbn);
    ilk_kazan!(isbn13);
    ilk_kazan!(yayinevi);
    ilk_kazan!(cevirmen);
    ilk_kazan!(yayin_tarihi);
    ilk_kazan!(sayfa_sayisi);
    ilk_kazan!(dil);
    ilk_kazan!(ozgun_ad);
    ilk_kazan!(kaynak_url);
    ilk_kazan!(kaynak_adi);
    ilk_kazan!(kapak_url);

    if goodreads_alanlari {
        if kaynak.puan.is_some()      { hedef.puan      = kaynak.puan; }
        if kaynak.oy_sayisi.is_some() { hedef.oy_sayisi = kaynak.oy_sayisi; }
        if let Some(ref t) = kaynak.tur {
            if !t.is_empty() { hedef.tur = Some(t.clone()); }
        }
        if kaynak.seri.is_some()      { hedef.seri      = kaynak.seri.clone(); }
        if kaynak.seri_no.is_some()   { hedef.seri_no   = kaynak.seri_no; }

        let aciklama_zayif = hedef
            .aciklama
            .as_deref()
            .map(|a| a.chars().count() < 25)
            .unwrap_or(true);
        if aciklama_zayif {
            if let Some(ref gr_desc) = kaynak.aciklama {
                if gr_desc.chars().count() >= 25 {
                    hedef.aciklama = Some(gr_desc.clone());
                }
            }
        }
    } else {
        ilk_kazan!(aciklama);
        ilk_kazan!(seri);
        ilk_kazan!(seri_no);
        ilk_kazan!(puan);
        ilk_kazan!(oy_sayisi);
        ilk_kazan!(tur);
    }
}

fn sonuc_yeterli(meta: &KitapMeta) -> bool {
    meta.yazar.is_some() && meta.aciklama.is_some() && meta.yayinevi.is_some()
}

fn meta_anlamli(meta: &KitapMeta) -> bool {
    meta.yazar.is_some()
        || meta.aciklama.is_some()
        || meta.puan.is_some()
        || meta.tur.is_some()
        || meta.yayinevi.is_some()
}

fn plugin_durumlari_al() -> HashMap<String, (bool, u32)> {
    db::with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT plugin_adi, aktif, oncelik FROM plugin_durumu WHERE tur = 'metadata'",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)? != 0,
                    r.get::<_, u32>(2)?,
                ))
            })?
            .filter_map(|r| r.ok())
            .map(|(ad, aktif, oncelik)| (ad, (aktif, oncelik)))
            .collect();
        Ok(rows)
    })
    .unwrap_or_default()
}

/// Doğrudan URL verildiğinde ilgili kaynağın detay ayrıştırıcısına yönlendirir.
pub fn direkt_url_cek(url: &str, http: &reqwest::blocking::Client) -> Option<KitapMeta> {
    let mut meta = if url.contains("kitapyurdu.com") {
        kitapyurdu::KitapyurduMeta.detay_getir(url, http).ok().flatten()
    } else if url.contains("1000kitap.com") {
        binkitap::BinKitap.detay_getir(url, http).ok().flatten()
    } else if url.contains("amazon.com.tr") {
        amazon_tr::AmazonTr.detay_getir(url, http).ok().flatten()
    } else if url.contains("bkmkitap.com") {
        bkm::BkmKitap.detay_getir(url, http).ok().flatten()
    } else if url.contains("idefix.com") {
        idefix::Idefix.detay_getir(url, http).ok().flatten()
    } else if url.contains("storytel.com") {
        storytel::Storytel.detay_getir(url, http).ok().flatten()
    } else if url.contains("martiyayinlari.com") {
        marti::MartiYayinlari.detay_getir(url, http).ok().flatten()
    } else if url.contains("goodreads.com") {
        goodreads::Goodreads.detay_getir(url, http).ok().flatten()
    } else {
        None
    }?;

    let durumlar = plugin_durumlari_al();
    let gr_aktif = durumlar
        .get("goodreads")
        .map(|(a, _)| *a)
        .unwrap_or(true);
    if gr_aktif && !url.contains("goodreads.com") && saglik::kaynak_aktif_mi("goodreads") {
        let gr_sorgu = AramaParametreleri {
            baslik: meta.baslik.clone(),
            yazar: meta.yazar.as_ref().and_then(|v| v.first().cloned()),
            isbn: meta.isbn.clone(),
            isbn13: meta.isbn13.clone(),
            dil: meta.dil.clone(),
        };
        if let Ok(Some(gr_meta)) = goodreads::Goodreads.ara(&gr_sorgu, http) {
            meta_birlestir(&mut meta, &gr_meta, true);
        }
    }

    Some(meta)
}

// ─── Orkestratör ─────────────────────────────────────────────────────────────

pub fn meta_cek(
    sorgu: &AramaParametreleri,
    http:  &reqwest::blocking::Client,
) -> Option<KitapMeta> {
    // Başlık doğrudan URL ise direkt kaynağa yönlendir
    if sorgu.baslik.trim().starts_with("http://") || sorgu.baslik.trim().starts_with("https://") {
        return direkt_url_cek(sorgu.baslik.trim(), http);
    }

    let temiz_baslik = metni_temizle(&sorgu.baslik, false);
    let temiz_sorgu = AramaParametreleri {
        baslik: if temiz_baslik.len() >= 2 { temiz_baslik } else { sorgu.baslik.clone() },
        yazar: sorgu.yazar.clone(),
        isbn: sorgu.isbn.clone(),
        isbn13: sorgu.isbn13.clone(),
        dil: sorgu.dil.clone(),
    };

    let durumlar = plugin_durumlari_al();
    let mut toplam = KitapMeta::default();

    // Tüm meta kaynakları DB öncelik sırası, aktiflik ve sağlık durumuna göre çalışır
    let mut pluginler: Vec<(u32, Box<dyn MetadataPlugin>)> = vec![
        Box::new(kitapyurdu::KitapyurduMeta) as Box<dyn MetadataPlugin>,
        Box::new(goodreads::Goodreads),
        Box::new(binkitap::BinKitap),
        Box::new(open_library::OpenLibrary),
        Box::new(amazon_tr::AmazonTr),
        Box::new(bkm::BkmKitap),
        Box::new(idefix::Idefix),
        Box::new(storytel::Storytel),
        Box::new(marti::MartiYayinlari),
    ]
    .into_iter()
    .filter_map(|p| {
        let (aktif, oncelik) = durumlar
            .get(p.ad())
            .copied()
            .unwrap_or((p.aktif(), p.oncelik()));
        if aktif { Some((oncelik, p)) } else { None }
    })
    .collect();
    pluginler.sort_by_key(|(oncelik, _)| *oncelik);

    let gr_sirada = pluginler.iter().any(|(_, p)| p.ad() == "goodreads");
    let mut gr_calisti = false;

    for (_, plugin) in &pluginler {
        if !saglik::kaynak_aktif_mi(plugin.ad()) {
            log::debug!("{}: sağlık monitörü nedeniyle geçici atlandı", plugin.ad());
            continue;
        }
        let gr_mi = plugin.ad() == "goodreads";
        let aktif_sorgu = if gr_mi {
            AramaParametreleri {
                baslik: if !toplam.baslik.is_empty() { toplam.baslik.clone() } else { temiz_sorgu.baslik.clone() },
                yazar: toplam.yazar.as_ref().and_then(|v| v.first().cloned()).or_else(|| temiz_sorgu.yazar.clone()),
                isbn: toplam.isbn.clone().or_else(|| temiz_sorgu.isbn.clone()),
                isbn13: toplam.isbn13.clone().or_else(|| temiz_sorgu.isbn13.clone()),
                dil: toplam.dil.clone().or_else(|| temiz_sorgu.dil.clone()),
            }
        } else {
            temiz_sorgu.clone()
        };

        if gr_mi {
            gr_calisti = true;
            std::thread::sleep(std::time::Duration::from_millis(600));
        }
        match plugin.ara(&aktif_sorgu, http) {
            Ok(Some(meta)) => {
                meta_birlestir(&mut toplam, &meta, gr_mi);
                if sonuc_yeterli(&toplam) && (!gr_sirada || gr_calisti) {
                    break;
                }
            }
            Ok(None) => log::debug!("{}: sonuç yok", plugin.ad()),
            Err(e)   => log::warn!("{}: hata — {e}", plugin.ad()),
        }
        std::thread::sleep(std::time::Duration::from_millis(400));
    }

    // Klasik kaynaklar hiçbir anlamlı bilgi döndürmediyse isteğe bağlı yapay zeka yedeği
    if !meta_anlamli(&toplam) {
        if let Some(ai_meta) = ai::ai_meta_tahmin(&temiz_sorgu, http) {
            meta_birlestir(&mut toplam, &ai_meta, false);
        }
    }

    if meta_anlamli(&toplam) { Some(toplam) } else { None }
}
