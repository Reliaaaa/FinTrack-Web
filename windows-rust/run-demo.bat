@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem Preview 1.0.0 memakai database demo lokal terisolasi; tidak menghubungi layanan akun.
cargo run --release --locked
if errorlevel 1 (
  echo [GAGAL] Aplikasi demo berhenti dengan galat. Pastikan build-windows.bat sudah berhasil.
  pause
  exit /b 1
)
