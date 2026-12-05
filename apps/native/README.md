# FinTrack Windows

Aplikasi Windows x64 dengan Tauri v2. Pilih **Masuk ke akun web** untuk membuka FinTrack produksi di jendela akun. Gunakan email dan kata sandi FinTrack yang sama. Jendela ini memakai layanan akun FinTrack yang sama untuk transaksi, investasi, anggaran, tagihan, laporan, dan pengaturan. Login di browser biasa dan login di aplikasi dapat memiliki sesi terpisah.

Mode lokal menyediakan dasbor, riwayat transaksi, dompet, dan anggaran bulanan. Ctrl+N membuka transaksi baru. Esc menutup dialog.

Aplikasi menyimpan data di `%LOCALAPPDATA%\app.fintrack.windows\fintrack.sqlite3`. Data SQLite hanya digunakan oleh mode lokal. Jendela akun memerlukan internet dan memakai data akun web. Data lokal terpisah untuk setiap profil Windows. Sebelum menghapus folder data aplikasi, salin file SQLite saat aplikasi tertutup jika data ingin dipertahankan.

## Installer

Workflow **FinTrack Windows** menghasilkan installer NSIS Windows x64 pada artefak **FinTrack-Windows-x64**. Installer ini belum ditandatangani dengan sertifikat rilis.

## Pengembangan

Jalankan `npm ci` dari root untuk dependensi modul bersama, lalu:

```bash
npm --prefix apps/native ci
npm --prefix apps/native run dev
```

Vite menyediakan pratinjau browser dengan penyimpanan browser untuk uji UI. Jalankan `npm run tauri -- dev` dari `apps/native` di Windows untuk menguji penyimpanan SQLite dan WebView2. Build installer memerlukan Rust, MSVC, dan WebView2 di Windows.
