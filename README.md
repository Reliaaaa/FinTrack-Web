<div align="center">

<img src="public/icon.svg" width="88" height="88" alt="Logo FinTrack">

# FinTrack Web

**Catat uang masuk. Pantau uang keluar. Kendalikan anggaran.**

Aplikasi keuangan pribadi berbahasa Indonesia untuk ponsel dan desktop.

[![Client build](https://github.com/Reliaaaa/FinTrack-Web/actions/workflows/client-build.yml/badge.svg?branch=dev)](https://github.com/Reliaaaa/FinTrack-Web/actions/workflows/client-build.yml) [![Proprietary License](https://img.shields.io/badge/license-Proprietary-235347)](LICENSE)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

<a href="https://fintrack-web671.vercel.app/?mode=lokal"><img src="https://img.shields.io/badge/🚀_Coba_Tanpa_Akun-235347?style=for-the-badge" alt="Coba tanpa akun"></a>
<a href="https://fintrack-web671.vercel.app/login"><img src="https://img.shields.io/badge/🔐_Masuk_atau_Daftar-163832?style=for-the-badge" alt="Masuk atau daftar"></a>

[Fitur](#-fitur) · [Tampilan](#-tampilan) · [Cara pakai](#-cara-pakai) · [Instalasi](#-jalankan-di-komputer) · [Dokumentasi](#-dokumentasi)

</div>

## ✨ Fitur

<table>
<tr>
<td width="50%" valign="top">

### 📊 Dasbor
Lihat kekayaan bersih, saldo uang digital dan tunai, pemasukan, pengeluaran, sisa anggaran, tagihan berikutnya, dan arus kas 6 bulan.

</td>
<td width="50%" valign="top">

### 💸 Transaksi
Catat pemasukan, pengeluaran, dan transfer. Cari dan saring data. Lampirkan foto struk hingga 1 MB.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 👛 Dompet
Pisahkan saldo rekening bank, e-wallet, tunai, dan kartu kredit. Arsipkan dompet yang tidak dipakai.

</td>
<td width="50%" valign="top">

### 🎯 Anggaran
Atur batas yang berulang setiap bulan kalender, atau pilih satu bulan maupun rentang tanggal sekali pakai. Anggaran berulang tampil dalam satu kartu per bulan, dengan pemakaian dihitung dari tanggal 1 sampai hari terakhir bulan itu. Pagu tersedia kembali pada tanggal 1 bulan berikutnya. Status berubah saat pemakaian mencapai 80% dan 100%.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔁 Tagihan Berulang
Buat jadwal mingguan, bulanan, atau tahunan. Unduh file `.ics` untuk kalender kamu. Mode akun mendukung pencatatan otomatis jika server dan cron sudah dikonfigurasi.

</td>
<td width="50%" valign="top">

### 📈 Laporan
Tentukan tanggal mulai dan akhir laporan sesuai kebutuhan, atau gunakan preset 1, 3, 6, dan 12 bulan. Ringkasan pemasukan/pengeluaran, arus kas, kategori, dan 5 pengeluaran terbesar mengikuti periode yang sama. Ekspor CSV berkolom rapi, Excel (XLSX) dengan lembar Ringkasan dan Transaksi, atau PDF A4 melalui dialog cetak; ketiganya memuat transaksi dalam rentang tanggal inklusif yang dipilih.

</td>
</tr>
</table>

### 🏦 Investasi dan Simpanan

- **Simpanan rupiah.** Setor dari rekening bank atau e-wallet pilihan. Tarik kembali ke dompet tersebut atau dompet digital lain. Kedua saldo ikut berubah.
- **Tabungan emas.** Catat setoran dan penarikan dalam gram. Sumber setoran bersifat opsional dan hanya masuk riwayat. Saldo dompet tidak berubah.
- **Estimasi nilai emas.** FinTrack memakai harga spot XAU/USD dari [goldprice.dev](https://goldprice.dev) dan kurs USD/IDR. Nilai ini bukan harga jual toko emas.
- **Target.** Pasang target opsional dan pantau progresnya di halaman Investasi dan dasbor.

### 💾 Backup dan Pemulihan

Buka **Pengaturan** untuk mengunduh seluruh data (termasuk foto struk) sebagai file JSON. Pulihkan dari file yang sama, maksimal 10 MB. Pemulihan mengganti data saat ini dan lebih dulu mengunduh salinan pengaman.

🌗 Tersedia tema terang dan gelap.

## 📱 Tampilan

Konten aplikasi berada di tengah dengan lebar sekitar 70% pada desktop, hingga batas 72 rem. Ruang di kiri dan kanan mengecil pada layar yang lebih sempit. Navigasi berada di dock kaca transparan yang mengambang di bawah. Dock mengikuti tema terang dan gelap serta menandai halaman aktif.

| Layar | Akses dari dock |
| --- | --- |
| Desktop | Delapan menu dan tombol **Tambah** untuk mencatat transaksi. |
| Ponsel dan tablet hingga 800 px | Dasbor, Transaksi, Anggaran, Investasi, dan Dompet. Buka **Lainnya** untuk Tagihan Berulang, Laporan, Pengaturan, dan panduan. Tombol tambah mengambang di atas dock. |

Interaksi memakai animasi ease-out singkat, sekitar 200–300 ms. Tombol mengecil ke skala 0,96 saat ditekan lalu kembali dengan efek pegas. Daftar tampil bertahap dan menu terbuka dari sisi tombol pemicunya. Angka memakai tabular agar lebar digit konsisten sejak tampilan awal. Preferensi **Kurangi Gerakan** mengikuti pengaturan perangkat.

Formulir kata sandi memakai ikon mata untuk menampilkan atau menyembunyikan isinya. Ikon tetap memiliki label yang dapat dibaca pembaca layar.

### Pratinjau dasbor utama

Tangkapan layar dari FinTrack produksi dalam mode lokal dengan data contoh.

<p align="center">
  <a href="docs/dashboard-desktop.png"><img src="docs/dashboard-desktop.png" alt="Dasbor desktop dengan ringkasan saldo, transaksi terbaru, grafik arus kas, dan dock navigasi" width="68%"></a>
  <a href="docs/dashboard-mobile.png"><img src="docs/dashboard-mobile.png" alt="Dasbor ponsel dengan ringkasan saldo dalam dua kolom dan dock navigasi di bawah" width="24%"></a>
</p>

[Buka dasbor utama tanpa akun](https://fintrack-web671.vercel.app/?mode=lokal)

### Galeri halaman

Klik gambar untuk membukanya dalam ukuran penuh. Semua tangkapan layar memakai data contoh.

<table>
<tr>
<td width="50%" valign="top">
  <strong>Transaksi</strong><br>
  <a href="docs/screenshots/transactions.webp"><img src="docs/screenshots/transactions.webp" alt="Riwayat transaksi dengan pencarian, filter, dan tabel"></a>
</td>
<td width="50%" valign="top">
  <strong>Anggaran</strong><br>
  <a href="docs/screenshots/budgets.webp"><img src="docs/screenshots/budgets.webp" alt="Ringkasan pemakaian dan kartu anggaran per kategori"></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <strong>Dompet &amp; Akun</strong><br>
  <a href="docs/screenshots/wallets.webp"><img src="docs/screenshots/wallets.webp" alt="Saldo rekening bank, e-wallet, dan uang tunai"></a>
</td>
<td width="50%" valign="top">
  <strong>Investasi</strong><br>
  <a href="docs/screenshots/investments.webp"><img src="docs/screenshots/investments.webp" alt="Target simpanan dan riwayat setoran"></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <strong>Tagihan Berulang</strong><br>
  <a href="docs/screenshots/recurring.webp"><img src="docs/screenshots/recurring.webp" alt="Ringkasan dan daftar jadwal berulang"></a>
</td>
<td width="50%" valign="top">
  <strong>Laporan Keuangan</strong><br>
  <a href="docs/screenshots/reports.webp"><img src="docs/screenshots/reports.webp" alt="Filter periode, ekspor, dan grafik arus kas"></a>
</td>
</tr>
</table>

### Galeri halaman

Klik gambar untuk membukanya dalam ukuran penuh. Semua tangkapan layar memakai data contoh.

<table>
<tr>
<td width="50%" valign="top">
  <strong>Transaksi</strong><br>
  <a href="docs/screenshots/transactions.webp"><img src="docs/screenshots/transactions.webp" alt="Riwayat transaksi dengan pencarian, filter, dan tabel"></a>
</td>
<td width="50%" valign="top">
  <strong>Anggaran</strong><br>
  <a href="docs/screenshots/budgets.webp"><img src="docs/screenshots/budgets.webp" alt="Ringkasan pemakaian dan kartu anggaran per kategori"></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <strong>Dompet &amp; Akun</strong><br>
  <a href="docs/screenshots/wallets.webp"><img src="docs/screenshots/wallets.webp" alt="Saldo rekening bank, e-wallet, dan uang tunai"></a>
</td>
<td width="50%" valign="top">
  <strong>Investasi</strong><br>
  <a href="docs/screenshots/investments.webp"><img src="docs/screenshots/investments.webp" alt="Target simpanan dan riwayat setoran"></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <strong>Tagihan Berulang</strong><br>
  <a href="docs/screenshots/recurring.webp"><img src="docs/screenshots/recurring.webp" alt="Ringkasan dan daftar jadwal berulang"></a>
</td>
<td width="50%" valign="top">
  <strong>Laporan Keuangan</strong><br>
  <a href="docs/screenshots/reports.webp"><img src="docs/screenshots/reports.webp" alt="Filter periode, ekspor, dan grafik arus kas"></a>
</td>
</tr>
</table>

## 🧭 Cara pakai

| | 💻 Mode lokal | ☁️ Mode akun |
| --- | --- | --- |
| **Perlu daftar** | Tidak | Ya |
| **Penyimpanan** | Browser | Server (PostgreSQL) |
| **Akses dari perangkat lain** | Tidak | Ya |
| **Tagihan berulang** | Jadwal dan file kalender | Pencatatan otomatis dengan cron |
| **Mulai** | [Buka mode lokal](https://fintrack-web671.vercel.app/?mode=lokal) | [Daftar akun](https://fintrack-web671.vercel.app/login) |

> [!IMPORTANT]
> Data mode lokal hilang jika kamu membersihkan data browser. Unduh backup JSON dari **Pengaturan** sebelum berganti perangkat. Ekspor CSV hanya berisi transaksi.

> [!NOTE]
> Setelah mendaftar, masuk melalui formulir login. Jika verifikasi email diaktifkan oleh pengelola, buka tautan yang dikirim ke alamat email sebelum masuk. Respons pendaftaran dibuat seragam untuk menjaga privasi alamat email yang sudah terdaftar.
>
> Pemulihan kata sandi lewat email belum tersedia.

**3 langkah pertama:**

1. Tambahkan dompet dan isi saldo awal (otomatis tercatat sebagai transaksi pemasukan "Saldo Awal").
2. Catat transaksi.
3. Atur anggaran bulanan.

## 🛠️ Teknologi

| Bagian | Teknologi |
| --- | --- |
| Antarmuka | Next.js 15, React 19, TypeScript, CSS, Recharts, Lucide |
| Server | Next.js Route Handlers, Better Auth, Zod, bcryptjs |
| Data | PostgreSQL atau penyimpanan browser |
| Pengujian | Node test runner, Playwright |
| Otomasi | GitHub Actions, Vercel Cron |

```mermaid
flowchart LR
    U([Pengguna]) --> A[Aplikasi FinTrack]
    A -->|Mode lokal| B[(Browser)]
    A -->|Mode akun| C[API Next.js]
    C --> D[(PostgreSQL)]
    E[Vercel Cron] --> F[Proses tagihan berulang]
    F --> D
```

## 🚀 Jalankan di komputer

Siapkan **Node.js 22**.

```bash
git clone https://github.com/Reliaaaa/FinTrack-Web.git
cd FinTrack-Web
npm ci
npm run dev
```

Buka [localhost:3000](http://localhost:3000). Aplikasi berjalan dengan penyimpanan browser jika `DATABASE_URL` kosong.

<details>
<summary><b>🗄️ Aktifkan akun dengan PostgreSQL</b></summary>

<br>

1. Jalankan `docker compose up -d`.
2. Salin `.env.example` ke `.env.local`.
3. Isi `DATABASE_URL` sesuai kredensial di [docker-compose.yml](docker-compose.yml).
4. Isi `APP_URL=http://localhost:3000`.
5. Isi `BETTER_AUTH_SECRET` (minimal 32 karakter). Buat dengan `openssl rand -base64 32`.
6. Jalankan ulang `npm run dev`.

</details>

<details>
<summary><b>⚙️ Konfigurasi deployment</b></summary>

<br>

| Variabel | Fungsi |
| --- | --- |
| `DATABASE_URL` | Akun dan penyimpanan server (wajib untuk mode akun) |
| `CRON_SECRET` | Mengamankan cron transaksi berulang (harian, 08.00 WIB) |
| `APP_URL` | URL publik kanonis untuk Better Auth dan Google OAuth (wajib untuk mode akun, HTTPS di Vercel) |
| `BETTER_AUTH_SECRET` | Kunci privat Better Auth, minimal 32 karakter (wajib untuk mode akun). Buat dengan `openssl rand -base64 32`. |
| `BETTER_AUTH_API_KEY` | Kunci server opsional untuk verifikasi kepemilikan Better Auth Dash. Tambahkan ke environment Production di Vercel, deploy ulang, lalu verifikasi menggunakan `APP_URL/api/auth`. |
| `FINTRACK_VERIFY_EMAIL` | Set `true` untuk mewajibkan verifikasi email saat login dengan kata sandi. Default nonaktif. |
| `FINTRACK_FROM_EMAIL` | Alamat pengirim terverifikasi untuk email verifikasi, wajib jika `FINTRACK_VERIFY_EMAIL=true` |
| `RESEND_API_KEY` | Kunci server Resend untuk pengiriman email, wajib jika verifikasi email diaktifkan |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Login Google (opsional) |
| `GOLDPRICE_API_KEY` | Secret server untuk mengambil harga spot emas dari Goldprice (opsional; dibutuhkan untuk harga live) |

Atur `APP_URL` dan `BETTER_AUTH_SECRET` pada setiap environment Vercel yang menjalankan mode akun. Untuk Preview, gunakan secret tersendiri dan URL HTTPS kanonis sesuai branch `feature` atau `dev`. Variabel Production tidak otomatis tersedia di Preview. Deploy ulang setelah mengubah konfigurasi.

- **Google OAuth:** daftarkan callback `APP_URL/api/v1/auth/google/callback`. Akun kata sandi yang sudah ada tidak otomatis tertaut ke Google.

Baca [panduan deployment dan rollback](docs/08-devops.md). Cek [status layanan produksi](https://fintrack-web671.vercel.app/api/v1/health).

</details>

### 🧪 Pengujian

```bash
npm run typecheck
npm test
npx playwright install chromium
npm run test:ui
npm run build
```

## Kontribusi

Punya saran, menemukan bug, atau ingin menyumbang kode? [Cek issue yang sudah ada](https://github.com/Reliaaaa/FinTrack-Web/issues). Kalau topiknya sudah dibahas, tambahkan konteks di issue tersebut. Kalau belum, [buat issue baru](https://github.com/Reliaaaa/FinTrack-Web/issues/new) dengan judul yang spesifik.

- **Laporkan bug.** Sebutkan halaman, langkah untuk mengulang masalah, hasil yang kamu harapkan, dan hasil yang muncul. Tambahkan browser atau perangkat jika relevan. Gunakan data contoh jika menyertakan tangkapan layar.
- **Usulkan fitur atau perbaikan.** Jelaskan masalah yang kamu alami, perubahan yang kamu usulkan, dan contoh cara fitur itu dipakai.
- **Usulkan perubahan kode.** Jelaskan bagian yang kamu ubah dan cara mengujinya. Sertakan cuplikan kode, tautan commit, atau tautan branch di fork kamu agar pengelola bisa meninjaunya.

### Alur rilis untuk pengelola

Perubahan mengalir satu arah. Jangan push langsung ke `dev`, `main`, `windowsapp`, atau `androidapp`.

```mermaid
flowchart LR
    F[feature] --> D[dev] --> M[main]
    M --> W[windowsapp]
    M --> A[androidapp]
```

1. Commit dan push ke `feature`. Workflow **Client build** berjalan otomatis.
2. Setelah semua job lulus, buka pull request `feature` → `dev` dan merge dengan merge commit.
3. Tunggu Client build di `dev` lulus, lalu buka pull request `dev` → `main`. Merge ini merilis ke produksi.
4. Sinkronkan `main` ke `windowsapp` dan `androidapp` lewat pull request `main` → `windowsapp` dan `main` → `androidapp`. Workflow **Native branch flow** menolak sumber selain `main`.

Jangan merge saat CI merah. [Panduan branch dan rilis](docs/08-devops.md#branch-dan-gate-rilis)

## 📚 Dokumentasi

| Produk dan desain | Teknis | Kualitas |
| --- | --- | --- |
| [Fitur](docs/01-features.md) | [Arsitektur](docs/02-architecture.md) | [Laporan QA](docs/06-qa-report.md) |
| [PRD](docs/reference/PRD.md) | [API](docs/04-api.md) | [Keamanan](docs/07-security.md) |
| [Panduan desain](docs/03-design.md) | [Basis data](docs/05-database.md) | [Catatan tinjauan](docs/09-review.md) |
| [Gerak dan interaksi](docs/11-motion-guidelines.md) | | |
| [Spesifikasi UI/UX](docs/reference/UI-UX-Stitch.md) | [DevOps](docs/08-devops.md) | |
| [Ekspor Google Stitch](docs/stitch/) | [Prompt pengembangan awal](docs/reference/Codex-master-prompt.md) | |
| [Panduan UI/UX untuk Codex](docs/10-uiux-codex.md) | | |

## Lisensi

[Proprietary — All Rights Reserved](LICENSE)

Kode dan materi FinTrack yang dimiliki Reliaaaa bersifat proprietary. Penggunaan,
modifikasi, distribusi, atau penjualan memerlukan persetujuan tertulis pemegang
hak, kecuali hak yang diberikan hukum, ketentuan GitHub, atau izin yang sudah
berlaku. Komponen pihak ketiga tetap mengikuti lisensi masing-masing. Versi
FinTrack terdahulu yang dirilis dengan MIT tetap tunduk pada lisensi MIT.

---

<div align="center">

Dibuat oleh [**Reliaaaa**](https://github.com/Reliaaaa)

⭐ Beri bintang jika FinTrack membantu kamu.

</div>

## FinTrack Android

[Unduh APK Android](https://github.com/Reliaaaa/FinTrack-Web/releases/tag/android-v1.1.0) · [Panduan build APK](apps/native-beta/README.md) · [Dokumentasi animasi](docs/android-animation.md)
