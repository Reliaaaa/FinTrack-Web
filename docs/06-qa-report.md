# Laporan QA — 25 November 2026

## Gate terbaru

| Gate | Hasil | Bukti utama |
| --- | --- | --- |
| `npm run typecheck` | Lulus | TypeScript tanpa error. |
| `npm test` | 13/13 lulus | Validasi data, nominal/saldo, periode, jadwal, batas JSON, dan mock Google/Resend. |
| `npm run build` | Lulus | 22 halaman/route statis dan dinamis, termasuk `/api/v1/auth/me`, terbangun. |
| `FINTRACK_TEST_ADMIN_URL=… node --test tests/integration/postgres.test.mjs` | 7/7 lulus | PostgreSQL 16 lokal, database QA acak yang dibuat dan dihapus otomatis. |
| `npm run test:ui` | 8/8 lulus | Chromium lokal; server Next dijalankan tunggal oleh Playwright. |

Tes integrasi menolak URL database di luar localhost dan hanya membuat database bernama `fintrack_qa_<acak>`. Tes memakai `next start` dari build terakhir, lalu menghentikannya dan menghapus database. Tidak ada database QA tersisa sesudah pengujian. Untuk mengulang: jalankan `docker compose up -d postgres`, `npm run build`, lalu `FINTRACK_TEST_ADMIN_URL='postgresql://<user>:<password>@localhost:5432/postgres' node --test tests/integration/postgres.test.mjs`. Role PostgreSQL harus boleh `CREATE DATABASE`.

## Cakupan yang terbukti

- Database nyata: registrasi dua akun, snapshot awal terpisah, simpan dan baca ulang transaksi/dompet/anggaran, isolasi akun, penolakan versi usang dengan `409`, dan penolakan payload akun A memakai cookie akun B dengan `412` tanpa mengubah B.
- Autentikasi: login, logout, `GET /api/v1/auth/me` sesuai sesi aktif dan menolak sesi lama, token reset sekali pakai, kata sandi lama ditolak, seluruh sesi lama dicabut saat reset, data keuangan tetap ada, dan balapan login/reset tidak meninggalkan sesi dengan kata sandi lama. Token reset dimasukkan langsung sebagai fixture ke database; pengiriman email nyata tidak diuji.
- Browser: tambah/hapus transaksi demo dan reload, anggaran per bulan, tujuh route pada 375 px tanpa overflow, fokus modal kembali setelah Escape, konflik menyimpan draf di `sessionStorage` pada tab yang sama dan tidak membawanya ke tab baru, link reset dengan token di fragment pada 375/1440 px, serta keluar akun lalu masuk demo tanpa membawa data akun ke tampilan atau `localStorage` demo. Sinyal pergantian sesi antar-tab memicu `GET /api/v1/auth/me`: data akun lama tersembunyi saat pemeriksaan tertunda dan layar masuk tampil setelah ID akun berbeda.

Uji manual pada 15 November mencakup tujuh route di lebar 375, 768, 1024, dan 1440 px, filter kategori/tanggal, dompet, tema, ekspor CSV/XLSX, dan shell offline. Rangkaian manual tersebut belum diulang seluruhnya setelah perubahan autentikasi terbaru; hasilnya dicatat sebagai bukti historis, bukan gate rilis terbaru.

## Siklus bug

| ID | Reproduksi | Keparahan | Status dan uji ulang |
| --- | --- | --- | --- |
| QA-01 | Buka Laporan/Tagihan di 375 px atau Dasbor di 768 px; konten melebar 1–9 px. | P1 | Ditutup; perbaikan layout dan smoke tujuh route mobile lulus. |
| QA-02 | Putuskan jaringan saat bootstrap; aplikasi masuk demo tanpa penjelasan. | P1 | Ditutup; banner menyatakan server tidak tersedia dan perubahan demo tidak tersinkron. |
| QA-03 | Cookie sesi akun B dipakai tab dengan snapshot A lalu `PUT /data`. | P1 | Ditutup di API; `accountId` tidak cocok menghasilkan `412`, snapshot B tidak berubah pada DB nyata. |
| QA-04 | Keluar dari akun saat belum ada data demo, lalu pilih “Jelajahi mode demo”. | P1 | Ditutup; tes Chromium membuktikan data A hilang dari UI dan tidak disalin ke `localStorage` demo. |
| QA-05 | Ganti sesi ke B di tab lain ketika tab A masih menampilkan data pribadi. | P1 | Ditutup; tes Chromium membuktikan data A langsung tersembunyi selama verifikasi sesi dan layar masuk tampil bila ID berbeda. |
| QA-06 | Buka Desember untuk anggaran 30 hari yang mulai 1 Desember. Dua siklus menyentuh bulan yang sama sehingga kartu dan pagu tampil dua kali. | P1 | Ditutup. Tes Chromium pada 375 px memeriksa satu kartu dan satu pagu pada 1–31 Desember, 1–31 Januari, dan 1–28 Februari. Tes unit juga mencakup 29 Februari pada tahun kabisat. |

## Batas pengujian

PostgreSQL yang diuji adalah container lokal, bukan database produksi. Google OAuth dan Resend hanya diuji dengan mock; kredensial/provider nyata dan pengiriman email belum diuji. Uji browser terbaru memakai Chromium saja, dan sebagian besar pemeriksaan responsif otomatis berada pada 375 px. Belum ada audit aksesibilitas menyeluruh, pengukuran Lighthouse/Core Web Vitals, pengujian beban data besar, atau uji pemulihan backup. Implementasi masih memakai snapshot JSONB per akun, bukan CRUD granular dan paginasi server yang dijelaskan dalam PRD.

## Android 0.3.0

- Build antarmuka dan pemeriksaan tipe lulus bersama 33 tes unit. Pratinjau Chromium 390 px menguji navigasi sentuh, penyimpanan lokal, serta perpindahan ke login tanpa tab tambahan.
- APK rilis ditandatangani dan diverifikasi untuk arm64 serta x86_64. Registrasi dan login hingga data akun tidak dijalankan dengan kredensial sungguhan.
- Emulator Android 35 memasang APK yang didistribusikan, menyimpan profil melalui SQLite, membuka login produksi dalam aktivitas yang sama, kembali ke mode lokal setelah jaringan dimatikan, dan membuka kembali data dari awal saat offline. Pengujian dilakukan pada emulator. [Log verifikasi APK](https://github.com/Reliaaaa/FinTrack-Web/actions/runs/47526770404)
- Instalasi Windows dan perpindahan lokal → akun → lokal juga lulus setelah kode Rust dipakai bersama. [Log Windows](https://github.com/Reliaaaa/FinTrack-Web/actions/runs/47525062900)
