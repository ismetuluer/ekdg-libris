use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SurumNotu {
    pub surum: String,
    pub tarih: String,
    pub notlar: Vec<String>,
}

fn satirlari_topla(satirlar: &[&str]) -> Vec<String> {
    satirlar
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && !s.starts_with("###"))
        .map(|s| s.strip_prefix("- ").or_else(|| s.strip_prefix("* ")).unwrap_or(s).trim().to_owned())
        .filter(|s| !s.is_empty())
        .collect()
}

/// "## [x.y.z] - YYYY-MM-DD" başlıklarını parse eder.
/// Her başlık altındaki maddeler bir sonraki "## [" satırına kadar notlar olur.
pub fn parse_changelog(content: &str) -> Vec<SurumNotu> {
    let mut result = Vec::new();
    let mut current_surum: Option<String> = None;
    let mut current_tarih = String::new();
    let mut current_notlar: Vec<&str> = Vec::new();

    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("## [") {
            if let Some(surum) = current_surum.take() {
                result.push(SurumNotu {
                    surum,
                    tarih: current_tarih.clone(),
                    notlar: satirlari_topla(&current_notlar),
                });
                current_notlar.clear();
            }
            if let Some((ver, rest2)) = rest.split_once(']') {
                current_surum = Some(ver.trim().to_owned());
                current_tarih = rest2
                    .trim_start_matches(|c: char| c == ' ' || c == '-')
                    .trim()
                    .to_owned();
            }
        } else if current_surum.is_some() {
            current_notlar.push(line);
        }
    }
    if let Some(surum) = current_surum {
        result.push(SurumNotu {
            surum,
            tarih: current_tarih,
            notlar: satirlari_topla(&current_notlar),
        });
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_single_entry() {
        let md = "## [1.0.0] - 2025-01-01\n### Yeni\n- İlk sürüm\n";
        let entries = parse_changelog(md);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].surum, "1.0.0");
        assert_eq!(entries[0].tarih, "2025-01-01");
        assert_eq!(entries[0].notlar, vec!["İlk sürüm"]);
    }
}
