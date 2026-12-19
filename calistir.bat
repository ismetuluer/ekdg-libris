@echo off
chcp 65001 >nul
setlocal
title EKDG Libris (Geliştirme)

set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

where cargo >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo HATA: Cargo bulunamadi. Rust kurulumunu kontrol edin.
    pause
    exit /b 1
)

where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo HATA: Node.js bulunamadi.
    pause
    exit /b 1
)

cd /d "%~dp0"

echo Port 1420 kontrol ediliyor...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 1420 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"

if not exist "node_modules" (
    echo node_modules bulunamadi, npm install calistiriliyor...
    call npm install
    if %ERRORLEVEL% neq 0 (
        echo HATA: npm install basarisiz oldu.
        pause
        exit /b 1
    )
)

set "RUST_LOG=info,ekdg_kitaplik_lib=debug"

echo.
echo EKDG Libris baslatiliyor...
echo.

call npm run tauri dev

echo.
echo === Uygulama kapandi veya hata olustu (Kod: %ERRORLEVEL%) ===
pause
endlocal
