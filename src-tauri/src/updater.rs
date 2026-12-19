use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

pub const REPO_OWNER: &str = "ismetuluer";
pub const REPO_NAME: &str = "ekdg-libris";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version:  String,
    pub has_update:      bool,
    pub release_url:     String,
    pub release_notes:   String,
    pub asset_url:       String,
    pub asset_name:      String,
    pub asset_size:      u64,
    pub sha256_url:      Option<String>,
    pub can_self_update: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateProgress {
    pub stage:         String, // "downloading" | "verifying" | "installing"
    pub percent:       u32,
    pub downloaded_mb: f64,
    pub total_mb:      f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupUpdateStatus {
    pub current_version:        String,
    pub just_installed_version: Option<String>,
    pub release_url:            String,
    pub failed_reason:          Option<String>,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: String,
    body:     Option<String>,
    assets:   Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name:                 String,
    browser_download_url: String,
    size:                 u64,
}

fn parse_semver(v: &str) -> (u64, u64, u64) {
    let clean = v.trim().trim_start_matches(['v', 'V']);
    let parts: Vec<u64> = clean
        .split('.')
        .map(|p| {
            p.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse::<u64>()
                .unwrap_or(0)
        })
        .collect();
    (
        parts.first().copied().unwrap_or(0),
        parts.get(1).copied().unwrap_or(0),
        parts.get(2).copied().unwrap_or(0),
    )
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

pub fn update_state_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| crate::app_dirs::get_data_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("EKDG-Libris").join("guncelleme");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn can_replace_current_exe() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Some(parent) = exe.parent() else {
        return false;
    };
    let probe = parent.join(format!(".ekdg_write_probe_{}", std::process::id()));
    match File::create(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(format!("EKDG-Libris/{CURRENT_VERSION}"))
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .map_err(|e| format!("Ağ istemcisi başlatılamadı: {e}"))
}

fn is_msi_install() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Some(parent) = exe.parent() else {
        return false;
    };
    if let Ok(entries) = fs::read_dir(parent) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_lowercase();
            if name.starts_with("uninstall") && name.ends_with(".lnk") {
                return true;
            }
        }
    }
    false
}

fn is_nsis_install() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Some(parent) = exe.parent() else {
        return false;
    };
    parent.join("uninstall.exe").exists()
}

pub fn check_for_update() -> Result<UpdateInfo, String> {
    let url = format!(
        "https://api.github.com/repos/{REPO_OWNER}/{REPO_NAME}/releases/latest"
    );
    let client = http_client()?;
    let resp = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .map_err(|e| format!("GitHub güncelleme kontrolü başarısız: {e}"))?;

    if resp.status().as_u16() == 404 {
        return Ok(UpdateInfo {
            current_version: CURRENT_VERSION.to_string(),
            latest_version:  CURRENT_VERSION.to_string(),
            has_update:      false,
            release_url:     format!("https://github.com/{REPO_OWNER}/{REPO_NAME}/releases"),
            release_notes:   "Henüz yayınlanmış yeni sürüm bulunmuyor.".to_string(),
            asset_url:       String::new(),
            asset_name:      String::new(),
            asset_size:      0,
            sha256_url:      None,
            can_self_update: false,
        });
    }

    if !resp.status().is_success() {
        return Err(format!("GitHub yanıt kodu: {}", resp.status()));
    }

    let rel: GhRelease = resp
        .json()
        .map_err(|e| format!("Sürüm bilgisi okunamadı: {e}"))?;

    let latest_version = rel.tag_name.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer(&latest_version, CURRENT_VERSION);

    let writable = can_replace_current_exe();
    let find_portable = || {
        rel.assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("EKDG-Libris-Portable.exe"))
    };
    let find_msi = || {
        rel.assets
            .iter()
            .find(|a| a.name.to_lowercase().ends_with(".msi"))
    };
    let find_setup = || {
        rel.assets
            .iter()
            .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
    };

    // Kurulum türüne uygun Windows paketini seç (Portable, MSI veya NSIS Setup)
    let primary_asset = if writable && !is_msi_install() && !is_nsis_install() {
        find_portable().or_else(find_setup).or_else(find_msi)
    } else if is_msi_install() {
        find_msi().or_else(find_setup).or_else(find_portable)
    } else if is_nsis_install() {
        find_setup().or_else(find_msi).or_else(find_portable)
    } else {
        find_msi().or_else(find_setup).or_else(find_portable)
    };

    let sha_asset = rel.assets.iter().find(|a| {
        let low = a.name.to_lowercase();
        low == "sha256sums.txt" || low == "ekdg-libris-portable.exe.sha256"
    });

    let (asset_url, asset_name, asset_size) = match primary_asset {
        Some(a) => (a.browser_download_url.clone(), a.name.clone(), a.size),
        None => (String::new(), String::new(), 0),
    };

    let can_self_update = !asset_url.is_empty();

    Ok(UpdateInfo {
        current_version: CURRENT_VERSION.to_string(),
        latest_version,
        has_update,
        release_url: rel.html_url,
        release_notes: rel.body.unwrap_or_default(),
        asset_url,
        asset_name,
        asset_size,
        sha256_url: sha_asset.map(|a| a.browser_download_url.clone()),
        can_self_update,
    })
}

fn parse_expected_sha256(text: &str, target_file: &str) -> Option<String> {
    let target_low = target_file.to_lowercase();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hex = parts.next()?;
        if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            match parts.next() {
                None => return Some(hex.to_lowercase()),
                Some(fname) => {
                    let clean_name = fname.trim_start_matches('*').to_lowercase();
                    if clean_name == target_low || clean_name.ends_with(&target_low) {
                        return Some(hex.to_lowercase());
                    }
                }
            }
        }
    }
    None
}

fn compute_sha256_hex(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("Dosya açılamadı: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}

pub fn download_and_install(
    app: &AppHandle,
    info: &UpdateInfo,
    mark_pending_version: impl FnOnce(&str),
) -> Result<(), String> {
    if info.asset_url.is_empty() {
        return Err("İndirilebilir güncelleme paketi bulunamadı".into());
    }

    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Çalışan exe yolu bulunamadı: {e}"))?;
    let state_dir = update_state_dir();
    let failure_file = state_dir.join("hata.txt");
    let _ = fs::remove_file(&failure_file);

    let asset_low = info.asset_name.to_lowercase();
    let is_msi_pkg = asset_low.ends_with(".msi");
    let is_installer_setup = asset_low.ends_with("-setup.exe");
    let writable_exe_dir = can_replace_current_exe();

    let stage_dir = if !is_msi_pkg && !is_installer_setup && writable_exe_dir {
        current_exe.parent().unwrap_or(&state_dir).to_path_buf()
    } else {
        state_dir.clone()
    };

    let stage_ext = if is_msi_pkg { "msi" } else { "exe" };
    let staged_exe = stage_dir.join(format!("ekdg_update_{}.{stage_ext}", info.latest_version));
    let _ = fs::remove_file(&staged_exe);

    let client = http_client()?;
    let mut resp = client
        .get(&info.asset_url)
        .send()
        .map_err(|e| format!("Güncelleme indirilemedi: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("İndirme hatası: HTTP {}", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(info.asset_size).max(1);
    let mut out = File::create(&staged_exe)
        .map_err(|e| format!("Geçici dosya oluşturulamadı: {e}"))?;

    let mut downloaded: u64 = 0;
    let mut last_pct: u32 = 999;
    let mut buf = [0u8; 65536];
    loop {
        let n = resp.read(&mut buf).map_err(|e| format!("İndirme kesildi: {e}"))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|e| format!("Yazma hatası: {e}"))?;
        downloaded += n as u64;
        let pct = ((downloaded as f64 / total_bytes as f64) * 100.0).min(100.0) as u32;
        if pct != last_pct {
            last_pct = pct;
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    stage: "downloading".into(),
                    percent: pct,
                    downloaded_mb: (downloaded as f64) / (1024.0 * 1024.0),
                    total_mb: (total_bytes as f64) / (1024.0 * 1024.0),
                },
            );
        }
    }
    out.flush().map_err(|e| e.to_string())?;
    drop(out);

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "verifying".into(),
            percent: 100,
            downloaded_mb: (downloaded as f64) / (1024.0 * 1024.0),
            total_mb: (total_bytes as f64) / (1024.0 * 1024.0),
        },
    );

    if let Some(ref sha_url) = info.sha256_url {
        if let Ok(sha_resp) = client.get(sha_url).send() {
            if sha_resp.status().is_success() {
                if let Ok(text) = sha_resp.text() {
                    if let Some(expected) = parse_expected_sha256(&text, &info.asset_name) {
                        let actual = compute_sha256_hex(&staged_exe)?;
                        if actual != expected {
                            let _ = fs::remove_file(&staged_exe);
                            return Err(
                                "SHA-256 doğrulaması eşleşmedi; dosya bozuk olabilir, kurulum iptal edildi"
                                    .into(),
                            );
                        }
                    }
                }
            }
        }
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "installing".into(),
            percent: 100,
            downloaded_mb: (downloaded as f64) / (1024.0 * 1024.0),
            total_mb: (total_bytes as f64) / (1024.0 * 1024.0),
        },
    );

    mark_pending_version(&info.latest_version);

    let pid = std::process::id();
    let script_path = state_dir.join("guncelle.ps1");
    let target_str = current_exe.to_string_lossy().replace('\'', "''");
    let staged_str = staged_exe.to_string_lossy().replace('\'', "''");
    let backup_str = format!("{target_str}.bak");
    let fail_str = failure_file.to_string_lossy().replace('\'', "''");

    let ps_script = if is_msi_pkg {
        format!(
            r#"
$ErrorActionPreference = 'Stop'
$targetPid = {pid}
$targetExe = '{target_str}'
$stagedMsi = '{staged_str}'
$failFile  = '{fail_str}'

for ($i = 0; $i -lt 120; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 500
}}

try {{
    $msiArgs = "/i `"$stagedMsi`" /qb-! /norestart"
    $proc = Start-Process -FilePath "msiexec.exe" -ArgumentList $msiArgs -Verb RunAs -Wait -PassThru
    if ($proc.ExitCode -ne 0 -and $proc.ExitCode -ne 3010) {{
        throw "MSI kurulumu hata kodu ile sonlandı ($($proc.ExitCode))."
    }}
    Remove-Item -LiteralPath $stagedMsi -Force -ErrorAction SilentlyContinue
    if (Test-Path $targetExe) {{ Start-Process -FilePath $targetExe }}
}} catch {{
    $msg = $_.Exception.Message
    Set-Content -Path $failFile -Value $msg -Encoding UTF8
    Remove-Item -LiteralPath $stagedMsi -Force -ErrorAction SilentlyContinue
    if (Test-Path $targetExe) {{ Start-Process -FilePath $targetExe }}
}}
"#
        )
    } else if is_installer_setup {
        let run_as = if writable_exe_dir { "" } else { " -Verb RunAs" };
        format!(
            r#"
$ErrorActionPreference = 'Stop'
$targetPid   = {pid}
$targetExe   = '{target_str}'
$stagedSetup = '{staged_str}'
$failFile    = '{fail_str}'

for ($i = 0; $i -lt 120; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 500
}}

try {{
    $proc = Start-Process -FilePath $stagedSetup -ArgumentList '/S'{run_as} -Wait -PassThru
    if ($proc.ExitCode -ne 0) {{
        throw "Kurulum hata kodu ile sonlandı ($($proc.ExitCode))."
    }}
    Remove-Item -LiteralPath $stagedSetup -Force -ErrorAction SilentlyContinue
    if (Test-Path $targetExe) {{ Start-Process -FilePath $targetExe }}
}} catch {{
    $msg = $_.Exception.Message
    Set-Content -Path $failFile -Value $msg -Encoding UTF8
    Remove-Item -LiteralPath $stagedSetup -Force -ErrorAction SilentlyContinue
    if (Test-Path $targetExe) {{ Start-Process -FilePath $targetExe }}
}}
"#
        )
    } else {
        format!(
            r#"
$ErrorActionPreference = 'Stop'
$targetPid = {pid}
$targetExe = '{target_str}'
$stagedExe = '{staged_str}'
$backupExe = '{backup_str}'
$failFile  = '{fail_str}'

for ($i = 0; $i -lt 120; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 500
}}

$swapped = $false
try {{
    if (Test-Path $backupExe) {{ Remove-Item -Force $backupExe -ErrorAction SilentlyContinue }}
    for ($attempt = 0; $attempt -lt 20; $attempt++) {{
        try {{
            Move-Item -LiteralPath $targetExe -Destination $backupExe -Force
            Move-Item -LiteralPath $stagedExe -Destination $targetExe -Force
            $swapped = $true
            break
        }} catch {{
            Start-Sleep -Milliseconds 600
        }}
    }}
    if (-not $swapped) {{
        throw "Dosya başka bir işlem tarafından kilitli olduğu için değiştirilemedi."
    }}
    Start-Process -FilePath $targetExe
    Start-Sleep -Seconds 2
    if (Test-Path $backupExe) {{ Remove-Item -Force $backupExe -ErrorAction SilentlyContinue }}
}} catch {{
    $msg = $_.Exception.Message
    Set-Content -Path $failFile -Value $msg -Encoding UTF8
    if ((Test-Path $backupExe) -and (-not (Test-Path $targetExe))) {{
        Move-Item -LiteralPath $backupExe -Destination $targetExe -Force -ErrorAction SilentlyContinue
    }}
    if (Test-Path $stagedExe) {{ Remove-Item -Force $stagedExe -ErrorAction SilentlyContinue }}
    if (Test-Path $targetExe) {{ Start-Process -FilePath $targetExe }}
}}
"#
        )
    };

    fs::write(&script_path, ps_script)
        .map_err(|e| format!("Güncelleme betiği yazılamadı: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-WindowStyle",
                "Hidden",
                "-File",
                &script_path.to_string_lossy(),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Güncelleme yardımcısı başlatılamadı: {e}"))?;
    }

    app.exit(0);
    Ok(())
}

pub fn take_startup_status(pending_version: Option<String>) -> StartupUpdateStatus {
    let fail_file = update_state_dir().join("hata.txt");
    let failed_reason = if fail_file.exists() {
        let msg = fs::read_to_string(&fail_file)
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let _ = fs::remove_file(&fail_file);
        msg
    } else {
        None
    };

    let just_installed_version = pending_version.filter(|v| v == CURRENT_VERSION);
    let release_url = format!(
        "https://github.com/{REPO_OWNER}/{REPO_NAME}/releases/tag/v{CURRENT_VERSION}"
    );

    StartupUpdateStatus {
        current_version: CURRENT_VERSION.to_string(),
        just_installed_version,
        release_url,
        failed_reason,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_karsilastirma() {
        assert!(is_newer("1.1.0", "1.0.0"));
        assert!(is_newer("v1.0.2", "1.0.1"));
        assert!(!is_newer("1.0.0", "1.0.0"));
        assert!(!is_newer("0.9.9", "1.0.0"));
    }

    #[test]
    fn sha256_dosya_eslestirme() {
        let hash = "a".repeat(64);
        let text = format!(
            "{hash}  EKDG-Libris-Portable.exe\n{}  EKDG.Libris_1.0.1_x64-setup.exe\n",
            "b".repeat(64)
        );
        assert_eq!(
            parse_expected_sha256(&text, "EKDG-Libris-Portable.exe"),
            Some(hash)
        );
        assert_eq!(
            parse_expected_sha256(&text, "EKDG.Libris_1.0.1_x64-setup.exe"),
            Some("b".repeat(64))
        );
        assert_eq!(parse_expected_sha256(&text, "yok.exe"), None);
    }
}
