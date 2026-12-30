# API FinTrack Web

Seluruh endpoint memakai origin yang sama. Operasi akun memerlukan cookie sesi `fintrack_session` (HTTP-only, SameSite=Lax; Secure di produksi). Permintaan penulisan harus memakai `Content-Type: application/json` dan `Origin` yang sama dengan host. `user_id` tidak diterima dari browser; server mengambilnya dari sesi. Respons bootstrap dan pembacaan data akun memakai `Cache-Control: private, no-store`.

## OpenAPI 3.1 (kontrak rilis ini)

```yaml
openapi: 3.1.0
info:
  title: FinTrack Web API
  version: 0.1.0
servers:
  - url: /
components:
  securitySchemes:
    session:
      type: apiKey
      in: cookie
      name: fintrack_session
    cronSecret:
      type: http
      scheme: bearer
  schemas:
    Error:
      type: object
      required: [error]
      properties:
        error: { type: string }
    Wallet:
      type: object
      required: [id, name, type, openingBalance, color]
      properties:
        id: { type: string }
        name: { type: string, minLength: 1, maxLength: 100 }
        type: { enum: [bank, ewallet, cash, credit, investment] }
        openingBalance: { type: number, minimum: 0 }
        color: { type: string, pattern: '^#[0-9a-fA-F]{6}$' }
        archived: { type: boolean }
        goal: { type: number, exclusiveMinimum: 0, description: 'Target dana opsional, hanya untuk wallet type investment' }
        investmentAsset: { enum: [money, gold], description: 'Jenis simpanan; opsional untuk kompatibilitas snapshot lama' }
        preferredWalletId: { type: string, description: 'Dompet bank/e-wallet pilihan untuk transfer simpanan' }
    Entry:
      type: object
      required: [id, type, amount, walletId, category, title, date]
      properties:
        id: { type: string }
        type: { enum: [income, expense, transfer] }
        amount: { type: number, exclusiveMinimum: 0 }
        walletId: { type: string }
        targetWalletId: { type: string }
        category: { type: string }
        title: { type: string }
        note: { type: string, maxLength: 500 }
        date: { type: string, pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
        receipt: { type: string, description: 'Data URL PNG/JPEG/WebP; maksimal 1,5 juta karakter' }
        investmentGrams: { type: number, exclusiveMinimum: 0, description: 'Berat emas dalam gram untuk transfer ke/dari simpanan emas' }
        investmentCostBasis: { type: integer, minimum: 1, description: 'Modal rupiah yang dikeluarkan dari simpanan pada penarikan emas' }
    Budget:
      type: object
      required: [id, category, limit]
      properties:
        id: { type: string }
        title: { type: string }
        category: { type: string }
        limit: { type: number, exclusiveMinimum: 0 }
        period: { type: string, description: 'YYYY-MM untuk satu bulan kalender' }
        startDate: { type: string, format: date, description: 'Awal rentang tetap atau siklus pertama' }
        endDate: { type: string, format: date, description: 'Akhir rentang sekali pakai, inklusif' }
        repeatEveryDays: { type: integer, enum: [30], description: 'Penanda format lama untuk anggaran berulang per bulan kalender. Memerlukan startDate sebagai penentu bulan pertama dan tidak memakai endDate atau period.' }
    Recurring:
      type: object
      required: [id, title, type, amount, walletId, category, frequency, nextDate, active]
      properties:
        id: { type: string }
        title: { type: string }
        type: { enum: [income, expense] }
        amount: { type: number, exclusiveMinimum: 0 }
        walletId: { type: string }
        category: { type: string }
        frequency: { enum: [weekly, monthly, yearly] }
        nextDate: { type: string, pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
        anchorDay: { type: integer, minimum: 1, maximum: 31, description: 'Tanggal asal jadwal agar akhir bulan konsisten' }
        active: { type: boolean }
    FinanceData:
      type: object
      required: [name, wallets, entries, budgets, recurring]
      properties:
        name: { type: string, minLength: 1, maxLength: 60 }
        wallets: { type: array, maxItems: 100, items: { $ref: '#/components/schemas/Wallet' } }
        entries: { type: array, maxItems: 10000, items: { $ref: '#/components/schemas/Entry' } }
        budgets: { type: array, maxItems: 200, items: { $ref: '#/components/schemas/Budget' } }
        recurring: { type: array, maxItems: 500, items: { $ref: '#/components/schemas/Recurring' } }
paths:
  /api/v1/bootstrap:
    get:
      summary: Status konfigurasi dan snapshot akun
      responses:
        '200': { description: 'Demo {configured:false} atau akun {configured:true,user,data,version,authOptions}; private, no-store' }
        '401': { description: 'Database aktif tetapi belum masuk; authOptions berisi status Google dan reset kata sandi' }
        '503': { description: 'Database tidak tersedia' }
  /api/v1/auth/register:
    post:
      summary: Buat akun dan sesi
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name, email, password]
              properties:
                name: { type: string, minLength: 1, maxLength: 60 }
                email: { type: string, format: email }
                password: { type: string, minLength: 8, maxLength: 128, description: 'Maksimum 72 byte UTF-8 untuk bcrypt' }
      responses:
        '201': { description: 'Akun dibuat; cookie sesi dikirim' }
        '400': { description: 'JSON atau field tidak valid' }
        '403': { description: 'Origin tidak cocok' }
        '413': { description: 'Body melebihi 4 KiB' }
        '409': { description: 'Email sudah terdaftar' }
        '429': { description: 'Terlalu banyak percobaan' }
        '503': { description: 'Database belum dikonfigurasi' }
  /api/v1/auth/login:
    post:
      summary: Masuk ke akun
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [email, password]
              properties:
                email: { type: string, format: email }
                password: { type: string }
      responses:
        '200': { description: 'Cookie sesi dikirim' }
        '400': { description: 'JSON atau field tidak valid' }
        '401': { description: 'Email atau kata sandi salah' }
        '403': { description: 'Origin tidak cocok' }
        '413': { description: 'Body melebihi 4 KiB' }
        '429': { description: 'Terlalu banyak percobaan' }
        '503': { description: 'Database belum dikonfigurasi' }
  /api/v1/auth/google:
    get:
      summary: Mulai OAuth Google dengan state sekali pakai
      responses:
        '307': { description: 'Redirect ke Google dengan cookie state HTTP-only' }
        '302': { description: 'Redirect ke halaman masuk bila provider belum dikonfigurasi' }
  /api/v1/auth/native/browser/start:
    post:
      summary: Mulai OAuth Google untuk sesi desktop dengan PKCE
      description: Untuk intent link, browser harus memiliki sesi Better Auth segar, expectedUserId harus sama dengan sesi itu, kata sandi harus benar, dan linkConfirmed harus true. Penautan memakai akun yang sama dan menolak konflik akun.
      responses:
        '200': { description: 'URL Google untuk flow sign-in atau link yang disimpan selama 10 menit' }
        '400': { description: 'Permintaan tidak valid atau konfirmasi tautan belum diberikan' }
        '401': { description: 'Sesi browser atau autentikasi ulang diperlukan' }
        '409': { description: 'ID akun tidak cocok atau Google sudah ditautkan' }
  /api/v1/auth/native/browser/authorize:
    post:
      summary: Setujui satu kali akses desktop setelah callback Google yang sah
      description: Membutuhkan sesi Better Auth Google yang dibuat setelah flow dimulai untuk sign-in, atau akun Google baru yang tertaut ke user flow untuk link. Membuat kode loopback sekali pakai selama 120 detik.
      responses:
        '200': { description: 'redirectUri loopback berisi code dan state' }
        '401': { description: 'Flow, sesi, atau bukti callback tidak valid' }
  /api/v1/auth/native/browser/exchange:
    post:
      summary: Tukar kode desktop dengan cookie sesi independen
      description: Kode dihapus atomik hanya saat redirect URI, challenge PKCE, hash kode, dan masa berlaku cocok. Token sesi hanya dikirim dalam cookie fintrack_session HTTP-only.
      responses:
        '200': { description: 'Cookie sesi desktop dan intent untuk pemeriksaan klien' }
        '400': { description: 'Kode atau grant tidak valid' }
  /api/v1/auth/google/callback:
    get:
      summary: Verifikasi state dan identitas Google lalu buat sesi
      description: 'Subjek Google menjadi identitas akun; email akun yang sudah ada tidak ditautkan otomatis.'
      responses:
        '307': { description: 'Sesi dibuat dan pengguna diarahkan ke dasbor' }
        '302': { description: 'State, provider, atau identitas tidak valid' }
  /api/v1/auth/password-reset/request:
    post:
      summary: Kirim OTP pemulihan kata sandi lewat email
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [email]
              properties:
                email: { type: string, format: email, maxLength: 255 }
      responses:
        '200': { description: 'Pesan generik untuk menjaga privasi keberadaan akun; OTP berlaku 240 detik' }
        '400': { description: 'Email atau JSON tidak valid' }
        '403': { description: 'Origin tidak cocok' }
        '429': { description: 'Terlalu banyak percobaan' }
        '503': { description: 'Database atau layanan email belum tersedia' }
  /api/v1/auth/password-reset/verify:
    post:
      summary: Verifikasi OTP dan terbitkan token reset sekali pakai
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [email, otp]
              properties:
                email: { type: string, format: email, maxLength: 255 }
                otp: { type: string, pattern: '^[0-9]{6}$' }
      responses:
        '200': { description: 'Token reset diterbitkan untuk waktu terbatas' }
        '400': { description: 'OTP salah atau kedaluwarsa' }
        '403': { description: 'Origin tidak cocok' }
        '429': { description: 'Terlalu banyak percobaan' }
        '503': { description: 'Database belum dikonfigurasi' }
  /api/v1/auth/password-reset/reset:
    post:
      summary: Tetapkan kata sandi baru dan cabut sesi lama
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [email, token, password]
              properties:
                email: { type: string, format: email, maxLength: 255 }
                token: { type: string, pattern: '^[A-Za-z0-9_-]{43}$' }
                password: { type: string, minLength: 8, maxLength: 128, description: 'Maksimum 72 byte UTF-8' }
      responses:
        '200': { description: 'Kata sandi berubah dan semua sesi dicabut' }
        '400': { description: 'Token tidak valid atau kedaluwarsa' }
        '403': { description: 'Origin tidak cocok' }
        '429': { description: 'Terlalu banyak percobaan' }
        '503': { description: 'Database belum dikonfigurasi' }
  /api/v1/auth/logout:
    post:
      summary: Cabut sesi saat ini
      security: [{ session: [] }]
      responses:
        '200': { description: 'Sesi dihapus' }
  /api/v1/auth/me:
    get:
      summary: Periksa identitas sesi aktif
      security: [{ session: [] }]
      responses:
        '200': { description: '{user:{id}}; private, no-store' }
        '401': { description: 'Sesi tidak valid' }
        '503': { description: 'Basis data tidak tersedia' }
  /api/v1/data:
    get:
      summary: Ambil snapshot dan versi akun
      security: [{ session: [] }]
      responses:
        '200': { description: '{data: FinanceData, version: string}; private, no-store' }
        '401': { description: 'Sesi tidak valid' }
        '503': { description: 'Database belum dikonfigurasi' }
    put:
      summary: Ganti snapshot secara atomik jika versi masih cocok
      security: [{ session: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [accountId, version, data]
              properties:
                accountId: { type: string, format: uuid, description: 'user.id dari bootstrap untuk mendeteksi pergantian akun' }
                version: { type: string, pattern: '^\\d+$', description: 'Versi dari bootstrap atau GET data' }
                data: { $ref: '#/components/schemas/FinanceData' }
      responses:
        '200': { description: '{ok:true, version:string}; versi baru setelah simpan' }
        '400': { description: 'Data atau versi tidak valid' }
        '401': { description: 'Sesi tidak valid' }
        '403': { description: 'Origin tidak cocok' }
        '404': { description: 'Data akun tidak ditemukan' }
        '409': { description: '{error,version}; snapshot server berubah, data klien tidak ditulis' }
        '412': { description: 'Akun pada snapshot berbeda dari akun yang sedang masuk' }
        '413': { description: 'Body melebihi 5 MB' }
        '503': { description: 'Database belum dikonfigurasi' }
  /api/v1/health:
    get:
      summary: Status aplikasi/database
      responses:
        '200': { description: 'Demo atau database terhubung' }
        '503': { description: 'Database tidak tersedia' }
  /api/v1/gold/spot:
    get:
      summary: Ambil harga spot emas dari Goldprice melalui server
      responses:
        '200': { description: 'Spot XAU/USD dan kurs USD/IDR yang diambil server, dengan timestamp dan status keterlambatan' }
        '401': { description: 'GOLDPRICE_API_KEY belum diatur atau tidak valid' }
        '429': { description: 'Batas permintaan tercapai atau Retry-After terlalu lama' }
        '502': { description: 'Permintaan/response Goldprice gagal atau tidak valid' }
  /api/cron/recurring:
    get:
      summary: Bukukan jadwal berulang yang jatuh tempo (08.00 WIB)
      security: [{ cronSecret: [] }]
      responses:
        '200': { description: '{status,created}' }
        '401': { description: 'Bearer token salah atau tidak ada' }
```

Rute lama `/reset`, `/reset-password`, `/api/v1/auth/forgot-password`, dan `/api/v1/auth/reset-password` bukan bagian dari kontrak ini dan merespons 404.

## Perilaku konflik

PostgreSQL menaikkan `finance_data.version` pada `PUT` dan cron. Browser hanya mengirim `PUT` dengan versi terakhir yang diterima. Jika versi sudah berubah, server mengembalikan `409` tanpa mengubah data. Browser mempertahankan perubahan lokal dalam memori dan `sessionStorage` (`fintrack-pending-change:<user-id>`), menampilkan pemberitahuan, serta menawarkan unduh draf JSON sebelum memuat snapshot server terbaru. Draf tidak digabung otomatis agar tidak menimpa transaksi dari tab lain.

`accountId` berasal dari `user.id` pada bootstrap. Jika pengguna berganti akun pada tab lain dalam browser yang sama, server mengembalikan `412` untuk snapshot dari akun yang sebelumnya aktif. Otorisasi tetap memakai sesi pada server.

Nominal adalah angka rupiah tanpa sen; tanggal memakai `YYYY-MM-DD`. Kode saat ini memakai satu endpoint dokumen, belum endpoint granular dan paginasi server yang tercantum pada PRD.
Body JSON login dan registrasi dibatasi 4 KiB, sedangkan `PUT /api/v1/data` dibatasi 5 MB, termasuk bila `Content-Length` tidak dikirim. Percobaan login dibatasi 20 kali per IP dan 10 kali per email; registrasi 10 kali per IP dan 5 kali per email dalam jendela 15 menit.
