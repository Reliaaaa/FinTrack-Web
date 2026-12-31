# Database dan penyimpanan lokal

Implementasi saat ini memakai PostgreSQL untuk akun dan satu snapshot keuangan per pengguna. Skema pertama dibuat secara idempoten oleh `src/server/db.ts` pada akses server pertama; [`migrations/001_initial.sql`](../migrations/001_initial.sql) adalah padanan SQL untuk instalasi manual. [`migrations/002_snapshot_version.sql`](../migrations/002_snapshot_version.sql) menambah nomor versi, dan [`migrations/003_auth_providers.sql`](../migrations/003_auth_providers.sql) menambah tabel OAuth/pemulihan kata sandi pada instalasi lama. [`migrations/004_better_auth.sql`](../migrations/004_better_auth.sql) menyiapkan Better Auth dan menyalin kredensial serta tautan Google lama dengan ID pengguna yang sama. [`migrations/005_native_auth_browser.sql`](../migrations/005_native_auth_browser.sql) menambahkan tabel grant desktop berumur pendek. `ensureSchema()` menjalankan migrasi saat server mulai menangani permintaan. Pembuatan skema dibungkus transaksi dan PostgreSQL advisory transaction lock agar dua cold start tidak menjalankan DDL bersamaan. Salin database sebelum migrasi pada lingkungan yang berisi data nyata.

## Model server

| Tabel | Kunci dan kolom penting | Relasi dan indeks |
| --- | --- | --- |
| `users` | `id` UUID PK, `email` unik, `name`, `email_verified` | ID pengguna tetap menjadi kunci snapshot keuangan. `password_hash` adalah kolom kompatibilitas akun lama. |
| `auth_accounts` | `provider_id`, `account_id`, `user_id`, `password` | Better Auth menyimpan kredensial bcrypt dan identitas Google. Pasangan penyedia dan ID akun unik. |
| `auth_sessions` | `id` UUID PK, `token` unik, `user_id`, `expires_at` | Sesi Better Auth memakai cookie bertanda tangan dan HTTP-only. |
| `auth_verifications` | `id` UUID PK, `identifier`, `value`, `expires_at` | Penyimpanan verifikasi sementara Better Auth, termasuk state OAuth. |
| `sessions` | `token_hash` CHAR(64) PK, `user_id`, `expires_at`, `created_at` | Sesi versi lama yang tetap berlaku sampai kedaluwarsa atau dicabut. |
| `finance_data` | `user_id` UUID PK, `data` JSONB, `version` BIGINT mulai 1, `updated_at` | FK `user_id → users.id ON DELETE CASCADE`. Satu snapshot per pengguna. |
| `auth_attempts` | `key` TEXT PK, `attempts`, `window_start` | Kunci adalah hash dari IP/konteks login; dipakai untuk batas 15 menit. |
| `google_accounts` | `subject` TEXT PK, `user_id` unik | Sumber migrasi identitas Google lama ke `auth_accounts`. |
| `password_resets` | `token_hash` CHAR(64) PK, `user_id`, `expires_at` | FK `user_id → users.id ON DELETE CASCADE`; tabel lama dari migrasi historis, tidak dipakai aplikasi. |

Di dalam `finance_data.data` terdapat `name`, `wallets[]`, `entries[]`, `budgets[]`, dan `recurring[]`. ID dompet pada transaksi/jadwal dan ID tujuan transfer divalidasi oleh Zod, bukan foreign key PostgreSQL. Nominal disimpan sebagai angka rupiah tanpa sen. Saldo dompet dihitung dari `openingBalance` dan semua entri; tidak ada kolom saldo tersimpan yang harus disinkronkan. Dompet yang dibuat dari UI sejak fitur "saldo awal sebagai transaksi" selalu memakai `openingBalance: 0`; nominal yang pengguna isi saat membuat dompet disisipkan sebagai entri `income` berjudul "Saldo Awal" pada tanggal pembuatan. Field `openingBalance` tetap ada pada skema untuk kompatibilitas data lama (mis. dompet contoh/demo) yang nilainya bukan nol. `version` wajib naik setiap kali snapshot diubah oleh klien atau cron. Endpoint klien mengirim versi yang dibaca; versi lama harus menghasilkan HTTP 409 agar tab lama tidak menimpa transaksi cron atau tab lain.

Simpanan adalah wallet bertipe `investment` di snapshot yang sama. `investmentAsset` opsional bernilai `money` atau `gold`; data lama tanpa field ini tetap dianggap simpanan rupiah. `preferredWalletId` menunjuk dompet bank/e-wallet untuk transfer berikutnya. Setoran mengurangi saldo sumber dan menambah saldo simpanan melalui entri transfer biasa. Pada emas, `investmentGrams` menyimpan gram sampai enam desimal. Penarikan menyimpan nilai rupiah yang diterima pada `amount`, gram yang dilepas pada `investmentGrams`, dan modal yang dikeluarkan dari saldo simpanan pada `investmentCostBasis`. Estimasi kekayaan emas dihitung dari gram dikali harga spot IDR per gram; jika harga tidak tersedia, aplikasi memakai modal tersisa.

## Migrasi dan pemeriksaan

Untuk instalasi baru, `ensureSchema()` membuat semua tabel termasuk `version`. Untuk instalasi lama, jalankan SQL migrasi sebelum atau bersamaan dengan deploy aplikasi baru:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/002_snapshot_version.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/003_auth_providers.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/004_better_auth.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/005_native_auth_browser.sql
```

Setelahnya, cek bahwa baris lama mendapat versi 1 dan tidak berubah isinya:

```sql
SELECT COUNT(*) AS rows_without_version FROM finance_data WHERE version IS NULL;
SELECT user_id, version, updated_at FROM finance_data LIMIT 5;
```

`rows_without_version` harus 0. Migrasi ini tidak menulis ulang JSONB. Pada 25 November 2026, pemeriksaan integrasi PostgreSQL 16 lokal lulus dengan perintah berikut:

```bash
DB_INTEGRATION_TEST=1 DATABASE_URL=postgresql://fintrack:fintrack_local_only@127.0.0.1:5432/fintrack \
  node --import tsx scripts/check-database.mjs
```

Skrip membuat tiga database uji sementara, lalu menghapusnya setelah selesai. Ia menjalankan dua proses cold start bersamaan, membandingkan kolom, constraint, dan indeks antara skema runtime, instalasi migrasi baru, dan upgrade skema lama; menjalankan migrasi dua kali; memastikan data lama tetap utuh dengan `version=1`; menolak penulis dengan versi lama; dan memastikan cron membuat tepat satu transaksi serta menaikkan versi sekali saat dipanggil ulang. Koneksi `127.0.0.1` berhasil tanpa TLS; pemeriksaan terpisah pada URL cloud dengan kata sandi yang mengandung kata `localhost` memastikan TLS tetap aktif. Pemilihan TLS menggunakan `URL.hostname`. Ini memverifikasi PostgreSQL lokal, bukan layanan produksi atau backup.

Untuk mengulang pengujian manual, jalankan `docker compose up -d postgres`, lalu gunakan `DATABASE_URL=postgresql://fintrack:fintrack_local_only@localhost:5432/fintrack`. Nama pengguna/password tersebut hanya untuk pengembangan lokal di [`docker-compose.yml`](../docker-compose.yml); gunakan kredensial terpisah dan rahasia di environment Vercel untuk produksi.

Akun online membutuhkan `DATABASE_URL`, `BETTER_AUTH_SECRET`, dan `APP_URL`. Cron menggunakan `CRON_SECRET`. Karena `ensureSchema()` menjalankan DDL pada proses aplikasi, role database saat ini harus dapat membuat/mengubah tabel pada skema `public`. Sebelum memakai role dengan hak minimum di produksi, pindahkan seluruh DDL ke langkah migrasi deployment dan ubah `ensureSchema()` menjadi pemeriksaan versi skema saja.

## Lokal, offline, dan sinkronisasi

Mode demo memakai `localStorage` dengan key `fintrack-demo-v1`. Ini hanya untuk contoh dan bukan penyimpanan terenkripsi; pengguna lain yang memiliki akses browser/profil yang sama dapat membaca data. Jangan simpan data sensitif nyata di mode demo. Draf konflik akun disimpan sementara di `sessionStorage` per tab dan hilang saat tab ditutup. Browser tidak mempunyai antrean penulisan offline untuk akun server. Service worker hanya meng-cache shell dan berkas statik, tidak respons `/api/`. Jika jaringan/DB gagal, UI harus menunjukkan kegagalan dan tidak menyatakan perubahan tersinkron.

Model snapshot dengan nomor versi mencegah overwrite diam-diam, tetapi konflik belum digabungkan otomatis. Saat skala naik, pindahkan `wallets`, `transactions`, `budgets`, dan `recurring_transactions` ke tabel relasional dengan FK, operasi CRUD granular, dan indeks `(user_id, transaction_date DESC)` untuk filter/paginasi server. Foto struk harus dipindahkan dari data URL JSONB ke object storage dengan akses terbatas. Jadwalkan backup PostgreSQL harian melalui penyedia database dan uji pemulihannya.
