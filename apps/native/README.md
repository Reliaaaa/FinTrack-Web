# FinTrack Windows

Aplikasi Windows x64 dengan Tauri v2. Pilih **Masuk ke akun web** untuk membuka FinTrack produksi di jendela akun. Gunakan email dan kata sandi FinTrack yang sama. Jendela ini memakai layanan akun FinTrack yang sama untuk transaksi, investasi, anggaran, tagihan, laporan, dan pengaturan. Login di browser biasa dan login di aplikasi dapat memiliki sesi terpisah.

Mode lokal memakai layar FinTrack yang sama untuk dasbor, filter transaksi, struk, dompet, investasi rupiah dan emas, anggaran, tagihan berulang, laporan CSV/XLSX/PDF, tema, dan backup/pemulihan. Ctrl+N membuka transaksi baru. Esc menutup dialog. Estimasi harga emas memakai koneksi internet. Jadwal lokal dapat diekspor sebagai kalender. Pembukuan otomatis berjalan pada akun web.

Data offline tersimpan di `%LOCALAPPDATA%\app.fintrack.windows\fintrack.sqlite3` dan tidak disinkronkan otomatis ke akun web. Data dari pilot sebelumnya dimuat dengan struktur SQLite yang sama. Sebelum menghapus folder data aplikasi, cadangkan data dari Pengaturan atau salin SQLite saat aplikasi tertutup.

## Installer

Workflow **FinTrack Windows** menghasilkan installer NSIS Windows x64 pada artefak **FinTrack-Windows-x64**. Installer ini belum ditandatangani dengan sertifikat rilis.

## Pengembangan

Jalankan `npm ci` dari root untuk dependensi modul bersama, lalu:

```bash
npm --prefix apps/native ci
npm --prefix apps/native run dev
```

Vite menyediakan pratinjau browser dengan penyimpanan browser untuk uji UI. Jalankan `npm run tauri -- dev` dari `apps/native` di Windows untuk menguji penyimpanan SQLite dan WebView2. Build installer memerlukan Rust, MSVC, dan WebView2 di Windows.
