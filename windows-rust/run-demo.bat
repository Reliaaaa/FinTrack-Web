@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem FinTrack 1.0.1-rc.3 memulai pemeriksaan sesi akun; demo tetap pilihan eksplisit di layar masuk.
cargo run --release --locked
if errorlevel 1 (
  echo [GAGAL] Aplikasi berhenti dengan galat. Pastikan build-windows.bat sudah berhasil.
  pause
  exit /b 1
)
