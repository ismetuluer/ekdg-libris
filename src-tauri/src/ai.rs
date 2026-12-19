use anyhow::{anyhow, Context, Result};
use serde_json::{json, Value};

use crate::{
    model::{AramaParametreleri, KitapMeta},
    settings,
};

#[derive(Debug, Clone)]
pub struct AiAyarlari {
    pub saglayici: String, // "gemini" | "openai" | "claude" | "custom"
    pub api_key:   String,
    pub model:     String,
    pub base_url:  String,
}

pub fn ai_ayarlarini_oku() -> AiAyarlari {
    let oku = |k: &str, def: &str| {
        settings::get_setting(k)
            .ok()
            .flatten()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| def.to_owned())
    };
    let saglayici = oku("ai_saglayici", "gemini");
    let varsayilan_model = match saglayici.as_str() {
        "openai" => "gpt-4o-mini",
        "claude" => "claude-3-5-haiku-latest",
        "custom" => "llama3.1",
        _        => "gemini-2.5-flash",
    };
    AiAyarlari {
        saglayici,
        api_key:  oku("ai_api_key", ""),
        model:    oku("ai_model", varsayilan_model),
        base_url: oku("ai_base_url", ""),
    }
}

/// Yapılandırılan yapay zeka sağlayıcısına metin isteği gönderir.
/// Hem eklenti SDK'sı (`EKDG.ai`) hem de isteğe bağlı meta veri yedeği bunu kullanır.
pub fn ai_tamamla_sync(
    prompt: &str,
    system: Option<&str>,
    http: &reqwest::blocking::Client,
) -> Result<String> {
    let cfg = ai_ayarlarini_oku();
    if cfg.saglayici != "custom" && cfg.api_key.trim().is_empty() {
        return Err(anyhow!("Yapay zeka API anahtarı girilmemiş."));
    }

    match cfg.saglayici.as_str() {
        "gemini" => call_gemini(&cfg, prompt, system, http),
        "claude" => call_claude(&cfg, prompt, system, http),
        "openai" | "custom" => call_openai_compat(&cfg, prompt, system, http),
        diger => Err(anyhow!("Bilinmeyen yapay zeka sağlayıcısı: {diger}")),
    }
}

fn call_gemini(
    cfg: &AiAyarlari,
    prompt: &str,
    system: Option<&str>,
    http: &reqwest::blocking::Client,
) -> Result<String> {
    let base = if cfg.base_url.is_empty() {
        "https://generativelanguage.googleapis.com/v1beta"
    } else {
        cfg.base_url.trim_end_matches('/')
    };
    let url = format!("{base}/models/{}:generateContent?key={}", cfg.model, cfg.api_key.trim());

    let mut body = json!({
        "contents": [{ "parts": [{ "text": prompt }] }]
    });
    if let Some(sys) = system {
        if !sys.trim().is_empty() {
            body["systemInstruction"] = json!({ "parts": [{ "text": sys }] });
        }
    }

    let resp = http.post(&url).json(&body).send().context("Gemini isteği başarısız")?;
    let status = resp.status();
    let v: Value = resp.json().context("Gemini yanıtı ayrıştırılamadı")?;
    if !status.is_success() {
        let msg = v["error"]["message"].as_str().unwrap_or("API hatası");
        return Err(anyhow!("Gemini ({status}): {msg}"));
    }

    v["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .map(|s| s.trim().to_owned())
        .ok_or_else(|| anyhow!("Gemini boş yanıt döndü"))
}

fn call_openai_compat(
    cfg: &AiAyarlari,
    prompt: &str,
    system: Option<&str>,
    http: &reqwest::blocking::Client,
) -> Result<String> {
    let base = if cfg.base_url.is_empty() {
        if cfg.saglayici == "custom" {
            "http://localhost:11434/v1"
        } else {
            "https://api.openai.com/v1"
        }
    } else {
        cfg.base_url.trim_end_matches('/')
    };
    let url = format!("{base}/chat/completions");

    let mut messages = Vec::new();
    if let Some(sys) = system {
        if !sys.trim().is_empty() {
            messages.push(json!({ "role": "system", "content": sys }));
        }
    }
    messages.push(json!({ "role": "user", "content": prompt }));

    let body = json!({
        "model": cfg.model,
        "messages": messages,
        "temperature": 0.2
    });

    let mut req = http.post(&url).json(&body);
    if !cfg.api_key.trim().is_empty() {
        req = req.bearer_auth(cfg.api_key.trim());
    }
    let resp = req.send().context("OpenAI uyumlu istek başarısız")?;
    let status = resp.status();
    let v: Value = resp.json().context("API yanıtı ayrıştırılamadı")?;
    if !status.is_success() {
        let msg = v["error"]["message"].as_str().unwrap_or("API hatası");
        return Err(anyhow!("API ({status}): {msg}"));
    }

    v["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.trim().to_owned())
        .ok_or_else(|| anyhow!("API boş yanıt döndü"))
}

fn call_claude(
    cfg: &AiAyarlari,
    prompt: &str,
    system: Option<&str>,
    http: &reqwest::blocking::Client,
) -> Result<String> {
    let base = if cfg.base_url.is_empty() {
        "https://api.anthropic.com/v1"
    } else {
        cfg.base_url.trim_end_matches('/')
    };
    let url = format!("{base}/messages");

    let mut body = json!({
        "model": cfg.model,
        "max_tokens": 1024,
        "messages": [{ "role": "user", "content": prompt }]
    });
    if let Some(sys) = system {
        if !sys.trim().is_empty() {
            body["system"] = json!(sys);
        }
    }

    let resp = http
        .post(&url)
        .header("x-api-key", cfg.api_key.trim())
        .header("anthropic-version", "2023-06-01")
        .json(&body)
        .send()
        .context("Claude isteği başarısız")?;
    let status = resp.status();
    let v: Value = resp.json().context("Claude yanıtı ayrıştırılamadı")?;
    if !status.is_success() {
        let msg = v["error"]["message"].as_str().unwrap_or("API hatası");
        return Err(anyhow!("Claude ({status}): {msg}"));
    }

    v["content"][0]["text"]
        .as_str()
        .map(|s| s.trim().to_owned())
        .ok_or_else(|| anyhow!("Claude boş yanıt döndü"))
}

/// Klasik kaynaklar meta veri bulamadığında isteğe bağlı yapay zeka yedeği.
pub fn ai_meta_tahmin(
    sorgu: &AramaParametreleri,
    http: &reqwest::blocking::Client,
) -> Option<KitapMeta> {
    let aktif = settings::get_setting("ai_meta_yedek")
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(false);
    if !aktif {
        return None;
    }

    let sistem = "Sen bir kitap katalog uzmanısın. Yalnızca emin olduğun bibliyografik bilgileri saf JSON olarak döndür; bilmediğin alanları null bırak. Kod bloğu veya ek açıklama yazma.";
    let istem = format!(
        "Kitap bilgisi: başlık=\"{}\", yazar=\"{}\", isbn=\"{}\".\n\
         Şu JSON şemasını döndür: {{\"baslik\": string|null, \"yazar\": [string]|null, \"yayinevi\": string|null, \"yayin_tarihi\": string|null, \"sayfa_sayisi\": number|null, \"dil\": string|null, \"tur\": [string]|null, \"aciklama\": string|null}}",
        sorgu.baslik,
        sorgu.yazar.as_deref().unwrap_or(""),
        sorgu.isbn13.as_deref().or(sorgu.isbn.as_deref()).unwrap_or("")
    );

    let yanit = ai_tamamla_sync(&istem, Some(sistem), http).ok()?;
    let json_bas = yanit.find('{')?;
    let json_son = yanit.rfind('}')?;
    if json_son < json_bas {
        return None;
    }
    let v: Value = serde_json::from_str(&yanit[json_bas..=json_son]).ok()?;

    let yazar = v["yazar"].as_array().map(|arr| {
        arr.iter()
            .filter_map(|x| x.as_str().map(|s| s.trim().to_owned()))
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
    }).filter(|v| !v.is_empty());

    let ham_tur: Vec<String> = v["tur"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.trim().to_owned()))
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let cevrili_tur = crate::metin::tur_cevirisi::tur_cevir_ve_filtrele(ham_tur);
    let tur = if cevrili_tur.is_empty() { None } else { Some(cevrili_tur) };

    let meta = KitapMeta {
        baslik: v["baslik"].as_str().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).unwrap_or_else(|| sorgu.baslik.clone()),
        yazar,
        yayinevi: v["yayinevi"].as_str().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()),
        yayin_tarihi: v["yayin_tarihi"].as_str().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()),
        sayfa_sayisi: v["sayfa_sayisi"].as_i64(),
        dil: v["dil"].as_str().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()),
        tur,
        aciklama: v["aciklama"].as_str().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()),
        kaynak_adi: Some("Yapay zeka".to_owned()),
        ..Default::default()
    };

    if meta.yazar.is_some() || meta.aciklama.is_some() || meta.yayinevi.is_some() || meta.tur.is_some() {
        Some(meta)
    } else {
        None
    }
}
