# FinTrack Windows

Pilot Windows x64 dengan Tauri v2. Dasbor, riwayat transaksi, dompet, dan anggaran bulanan memakai model dan perhitungan FinTrack. Ctrl+N membuka transaksi baru. Esc menutup dialog.

Aplikasi menyimpan data di `%LOCALAPPDATA%\app.fintrack.windows\fintrack.sqlite3`. Pilot ini berjalan offline dan belum menyinkronkan akun web. Data lokal terpisah untuk setiap profil Windows. Sebelum menghapus folder data aplikasi, salin file SQLite saat aplikasi tertutup jika data ingin dipertahankan.

## Installer

Workflow **FinTrack Windows** menghasilkan installer NSIS Windows x64 pada artefak **FinTrack-Windows-x64**. Pilot ini belum ditandatangani dengan sertifikat rilis.

## Pengembangan

Jalankan `npm ci` dari root untuk dependensi modul bersama, lalu:

```bash
npm --prefix apps/native ci
npm --prefix apps/native run dev
```

Vite menyediakan pratinjau browser dengan penyimpanan browser untuk uji UI. Jalankan `npm run tauri -- dev` dari `apps/native` di Windows untuk menguji penyimpanan SQLite dan WebView2. Build installer memerlukan Rust, MSVC, dan WebView2 di Windows.
