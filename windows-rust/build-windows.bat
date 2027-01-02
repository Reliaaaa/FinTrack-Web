@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where cargo >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] Perintah cargo tidak ditemukan.
  echo Pasang Rust dari https://rustup.rs dan Visual Studio Build Tools ^(C++^), lalu buka ulang jendela ini.
  pause
  exit /b 1
)

echo Membangun FinTrack Windows 1.0.1-rc.3 ^(mode rilis Windows^)...
cargo build --release --locked
if errorlevel 1 (
  echo [GAGAL] Build gagal. Periksa pesan galat di atas.
  pause
  exit /b 1
)

if not exist "dist" mkdir "dist"
copy /Y "target\release\fintrack.exe" "dist\FinTrack-Windows-x64-1.0.1-rc.3.exe" >nul
if errorlevel 1 (
  echo [GAGAL] Tidak bisa menyalin fintrack.exe ke folder dist.
  pause
  exit /b 1
)

echo.
echo Selesai: %~dp0dist\FinTrack-Windows-x64-1.0.1-rc.3.exe
pause
