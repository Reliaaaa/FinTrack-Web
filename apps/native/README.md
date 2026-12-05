# FinTrack Windows

Aplikasi Windows x64 berjalan dalam satu jendela WebView2. Pilih **Masuk ke akun web** untuk memuat FinTrack produksi di jendela yang sama. Gunakan email dan kata sandi FinTrack yang sama. Pembaruan yang sudah dirilis ke web tersedia setelah halaman akun dimuat ulang. Pilih **FinTrack → Mode lokal** di menu Windows untuk kembali ke SQLite, termasuk ketika internet putus. Sesi akun di aplikasi dan di browser biasa dapat terpisah.

Mode lokal memakai komponen dan navigasi yang sama dengan versi web. Paket UI lokal disertakan dalam installer agar bisa dibuka tanpa koneksi. Mode ini memiliki layar dasbor, filter transaksi, struk, dompet, investasi rupiah dan emas, anggaran, tagihan berulang, laporan CSV/XLSX/PDF, tema, dan backup/pemulihan. Ctrl+N membuka transaksi baru. Esc menutup dialog. Estimasi harga emas memakai koneksi internet. Jadwal lokal dapat diekspor sebagai kalender. Pembukuan otomatis berjalan pada akun web.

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
