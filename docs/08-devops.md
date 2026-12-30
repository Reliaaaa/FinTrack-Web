# Rilis, CI, dan operasi

## Status koneksi

Repositori [Reliaaaa/FinTrack-Web](https://github.com/Reliaaaa/FinTrack-Web) dirilis melalui proyek [fintrack-web di Vercel](https://vercel.com/varelliolouis-3927s-projects/fintrack-web). Tim memakai deployment langsung dari commit GitHub. Production sudah menerima konfigurasi PostgreSQL dari Neon. Cek fungsi runtime pada [API kesehatan](https://fintrack-web671.vercel.app/api/v1/health). Hasil rilis tercatat di PR GitHub.

1. Setelah commit rilis siap di GitHub, hubungkan **proyek Vercel yang sudah ada** melalui Project Settings → Git → Connect Git Repository, pilih `Reliaaaa/FinTrack-Web`, dan tetapkan production branch `main`. Alternatif CLI resmi setelah login ke tim: `vercel link --scope varelliolouis-3927s-projects` lalu `vercel git connect` dari repo dengan remote `origin`. Periksa kembali bahwa project ID tetap `prj_nL4Q6IIQSa6lAK22xKI4gf0SuozZ`. Tool konektor `create_git_project` hanya dapat membuat atau menggunakan proyek yang **sudah** tertaut; tool itu tidak menghubungkan proyek existing yang belum tertaut.
2. Proyek memakai Vercel Authentication dengan Standard Protection. URL preview dan URL unik deployment memerlukan login Vercel atau tautan berbagi sementara. Domain produksi proyek adalah [fintrack-web671.vercel.app](https://fintrack-web671.vercel.app). Verifikasi domain dari browser tanpa login setelah deployment produksi Ready.
3. Bila Git terhubung, Vercel dapat membuat deployment dari push. Tetap gunakan PR/gate di bawah sebelum merge ke `main`. Jika memilih deployment manual, pastikan SHA yang dideploy dan URL hasilnya tercatat. Workflow `backend-deploy.yml` tersedia untuk deploy manual setelah kredensial Vercel di GitHub diatur.

## Branch dan gate rilis

Gunakan tiga branch permanen `feature`, `dev`, dan `main`. Pengetesan dilakukan oleh GitHub Actions; jangan menjalankan rangkaian tes/build lokal untuk alur rilis agar cache dan artefak tidak menumpuk di komputer pengembang.

1. Sinkronkan branch sebelum mulai: `git fetch origin`, `git switch feature`, lalu `git merge --ff-only origin/feature` dan `git merge --ff-only origin/dev`.
2. Buat commit perubahan dan push ke `feature`. Push ini otomatis menjalankan workflow **Client build**: typecheck, tes unit, audit dependensi, build Next.js, integrasi PostgreSQL, serta tes UI Chromium. Tunggu semua job selesai dan pastikan workflow sukses sebelum melanjutkan. Jika gagal, perbaiki perubahan, push ulang ke `feature`, lalu tunggu workflow terbaru.
3. Setelah workflow `feature` sukses, gabungkan `feature` ke `dev` dengan **merge commit**, lalu push `dev`. Push ke `dev` menjalankan kembali seluruh tes/build jarak jauh. Tunggu hasilnya; bila ada job gagal, perbaiki di `feature`, push, dan ulangi alur.
4. Setelah workflow `dev` sukses, gabungkan `dev` ke `main` dengan **merge commit**. Pertahankan ketiga branch. Rilis produksi berasal dari `main`; verifikasi deployment dan `/api/v1/health` setelah Vercel selesai. Workflow manual `backend-deploy.yml` menerima deploy preview dari `feature`/`dev` dan production dari `main`.

Pull request tetap dapat dipakai untuk peninjauan. Bila memakai PR, alur yang diperiksa workflow adalah `feature` → `dev` atau `dev` → `main`; tunggu seluruh job hijau sebelum merge. Jangan merge saat CI merah atau belum selesai.

Build lokal: `npm ci && npm run typecheck && npm test && npm run test:ui && npm run build`. Jalankan build **setelah** tes UI karena server tes memakai direktori `.next` yang sama. CI memisahkan job UI dari job build.

## Konfigurasi

Fungsi aplikasi ditempatkan di region Vercel `sin1` melalui `vercel.json`, dekat dengan region Neon yang dipilih untuk FinTrack. Vercel menyajikan aset statis melalui CDN global, menangani kompresi, dan menskalakan fungsi secara otomatis.

| Lokasi | Nama | Kegunaan |
| --- | --- | --- |
| Vercel Environment Variables | `DATABASE_URL` | PostgreSQL untuk akun/sinkronisasi; tanpa ini aplikasi hanya mode demo browser. |
| Vercel Environment Variables | `CRON_SECRET` | Bearer token kuat untuk Vercel Cron. |
| Vercel Environment Variables | `APP_URL` | Origin kanonis HTTPS yang berbeda untuk Beta dan produksi. Better Auth menggunakannya untuk cookie dan Google OAuth. |
| Vercel Environment Variables | `BETTER_AUTH_SECRET` | Kunci privat Better Auth. Gunakan `openssl rand -base64 32` dan pakai kunci berbeda di Beta dan produksi. |
| Vercel Environment Variables | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Opsional untuk login Google; callback harus didaftarkan pada origin `APP_URL`. |
| Vercel Environment Variables (Sensitive) | `GOLDPRICE_API_KEY` | Secret server untuk Goldprice; dipakai hanya oleh route harga emas, jangan tambahkan ke GitHub atau variabel `NEXT_PUBLIC_*`. Atur pada Production (dan Preview bila diperlukan). |
| GitHub Actions Secret | `VERCEL_TOKEN` | Hanya untuk workflow deploy manual. |
| GitHub Actions Variable | `VERCEL_ORG_ID` | ID tim Vercel (`team_FZK4x4KAdyCnzf65mdKHmMWv`). |
| GitHub Actions Variable | `VERCEL_PROJECT_ID` | ID proyek Vercel (`prj_nL4Q6IIQSa6lAK22xKI4gf0SuozZ`). |

Simpan kredensial di Vercel atau GitHub Secrets. CI menjalankan PostgreSQL sementara dengan kredensial pengujian sendiri. Harga emas memakai `GOLDPRICE_API_KEY` sebagai Vercel Sensitive Environment Variable; perubahan nilainya berlaku pada deployment berikutnya. Endpoint internal `/api/v1/gold/spot` meneruskan 401 tanpa retry dan menghormati `Retry-After` untuk 429 hingga tiga kali retry, dengan batas tunggu satu menit.

### Neon khusus FinTrack

Resource Neon untuk FinTrack memasok `DATABASE_URL` ke proyek Vercel. Environment Production memiliki `APP_URL` dan `CRON_SECRET`. Better Auth memakai PostgreSQL yang sama dengan data keuangan. Atur `BETTER_AUTH_SECRET` dan `APP_URL` sebelum deploy versi ini. Pendaftar email baru langsung mendapat sesi. Reset kata sandi memakai OTP email dan memerlukan konfigurasi SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`) pada environment server. Tes SMTP nyata belum diverifikasi. Migrasi mempertahankan ID, data, password hash, dan akses akun lama. Sesi lama berlaku sampai kedaluwarsa atau dicabut. URL callback Google tetap `/api/v1/auth/google/callback`.

Sambungan Neon saat penyiapan mengisi variabel untuk Production, Preview, dan Development. Verifikasi preview dengan pembacaan status dan tampilan login. Pisahkan database Preview jika perlu melakukan pengujian yang menulis data.

Jalur melalui Vercel dashboard: buka Storage/Marketplace → Neon pada tim yang sama, tambahkan proyek `fintrack-web` ke akses instalasi, buat resource database baru bernama khusus FinTrack dengan paket Free dan region yang dipilih, lalu sambungkan resource itu ke **Production saja**. Buat resource/branch terpisah untuk Preview sebelum menghubungkannya ke Preview. Jangan biarkan pilihan default yang menghubungkan satu database ke Production, Preview, dan Development jika data harus terpisah. Pastikan koneksi menghasilkan `DATABASE_URL` di lingkungan yang tepat; jika nama variabel berbeda, tambahkan `DATABASE_URL` sebagai Secret environment variable yang menunjuk URL PostgreSQL Neon yang benar. Jangan salin nilainya ke GitHub atau dokumen.

Jalur CLI resmi dari sesi Vercel yang terautentikasi dan direktori yang sudah `vercel link`:

```bash
vercel integration update neon --installation icfg_NPQLHr7Gbxm2sDSQJg0t59nB --projects prj_nL4Q6IIQSa6lAK22xKI4gf0SuozZ
vercel integration add neon --name fintrack-prod --meta region=sin1 --environment production
vercel integration add neon --name fintrack-preview --meta region=sin1 --environment preview
vercel integration list fintrack-web
vercel env list
```

Periksa pilihan paket Free dan metadata pada layar sebelum menjalankan perintah `integration add`; perintah itu membuat resource sungguhan. Alternatif untuk resource Neon yang sudah ada: `vercel integration resource connect <nama-resource> fintrack-web --environment production`. Setelah konfigurasi, buat deployment **baru** karena perubahan environment variable tidak berlaku surut pada deployment lama. `/api/v1/health` harus melaporkan `ok` dan `connected`; `503` perlu diperiksa sebelum menguji akun.

PostgreSQL lokal tersedia melalui `docker compose up -d`. Gunakan URL `postgresql://fintrack:fintrack_local_only@localhost:5432/fintrack` hanya pada `.env.local`. Tabel dibuat otomatis saat akses pertama. Untuk migrasi instalasi lama, lihat [panduan database](05-database.md). Backup harian dan uji pemulihan wajib disiapkan pada penyedia database produksi.

## Verifikasi deployment

1. Periksa build Vercel berstatus Ready dan buka URL preview pada desktop/mobile.
2. `GET /api/v1/health`: `demo` bila tanpa database, `ok` dan `connected` bila database tersedia; `503` berarti koneksi gagal.
3. Saat database tersedia, uji daftar → login → catat pemasukan/pengeluaran/transfer → reload → logout/login ulang, lalu bandingkan saldo. Uji dua tab untuk respons konflik `409` dan salinan draf.
4. Uji endpoint cron dengan kredensial pada akun uji, verifikasi idempoten dan penambahan versi snapshot. Jadwal di `vercel.json` berjalan 01:00 UTC (08:00 WIB) hanya pada production deployment.
5. Periksa Core Web Vitals/Lighthouse dan backup sebelum memasukkan data keuangan riil. Pengukuran target PRD belum tersedia.

Alur browser desktop memakai callback Google yang sudah terdaftar (`APP_URL/api/v1/auth/google/callback`); tidak memerlukan variabel environment baru atau perubahan OAuth redirect URI. Tabel `native_auth_flows` dan `native_auth_codes` dibuat idempoten oleh `ensureSchema`, menyimpan grant berumur pendek, dan tidak memodifikasi record akun/data lama. CI feature/dev menjalankan typecheck, unit, audit, Chromium UI, build, dan PostgreSQL integration. Setelah deploy preview, uji auth hanya dengan akun uji di database preview terpisah. Jangan gunakan data pengguna produksi untuk pengujian.

## Rollback

Untuk kegagalan UI/API, kembalikan alias produksi ke deployment Vercel sebelumnya melalui dashboard Vercel. Untuk perubahan data, pulihkan database dari backup penyedia setelah menilai transaksi yang terjadi sejak backup; deployment rollback tidak membatalkan perubahan database. Setelah rilis Better Auth, versi lama tidak dapat memproses sesi baru atau kredensial akun yang dibuat oleh Better Auth. Gunakan migrasi kompatibel dan backup sebelum mengubah skema. Jangan menggabungkan PR dengan CI merah atau temuan keamanan Critical/High terbuka.

Rollback kode browser desktop dapat dilakukan dengan mengembalikan alias deployment. Tabel flow/code hanya menyimpan hash grant dan user ID untuk waktu singkat (10 menit/2 menit), tidak memuat data keuangan, dan baris kedaluwarsa dibersihkan pada flow berikutnya; tabel aman dibiarkan saat rollback. Tidak ada migrasi destruktif atau perubahan environment dalam rilis ini. Verifikasi kembali `/api/v1/health` setelah alias dipindah.
