# FinTrack Android

Aplikasi FinTrack Android dengan UI native yang mengikuti [dasbor web](../../docs/dashboard-desktop.png). Mode lokal memakai [data contoh](shared/demo.json).

| Halaman | Fitur |
| --- | --- |
| Dasbor | Ringkasan kekayaan bersih, pemasukan, pengeluaran, sisa anggaran, dan saldo |
| Transaksi | Filter, ekspor CSV, catat transaksi, serta ubah dan hapus transaksi biasa di mode lokal dan akun Web |
| Anggaran | Lihat ringkasan dan kelola anggaran bulanan atau periode khusus di Android |
| Investasi | Pantau simpanan rupiah, target emas, estimasi harga pasar, serta halaman Riwayat Investasi untuk semua setoran dan penarikan rupiah maupun emas |
| Dompet & Akun | Lihat saldo gabungan dan atur warna, arsip, serta dompet yang belum dipakai di Android |
| Tagihan Berulang | Lihat jadwal berikutnya, saring, kelola jadwal, dan tambahkan ke kalender Android |
| Laporan | Pilih periode, lihat grafik arus kas, lalu simpan CSV, Excel, atau PDF di Android |
| Pengaturan | Ganti tema, kelola profil dan keamanan akun, ekspor transaksi, serta cadangkan dan pulihkan data Android |

Mode lokal menyimpan data di perangkat dan berjalan offline. APK Android juga bisa masuk dengan email dan kata sandi FinTrack Web melalui **Pengaturan → Masuk dengan akun web**. Layar awal menawarkan login atau mode lokal. Setelah masuk, Android dapat membaca data akun, menambah, mengubah, dan menghapus transaksi biasa, serta mengubah nama dan foto profil. Data lokal dan akun terpisah. Perubahan transaksi memakai versi snapshot yang sama dengan FinTrack Web agar perangkat tidak saling menimpa. Sesi disimpan dalam memori aplikasi. Android dapat bertukar backup dengan FinTrack Web untuk data yang memenuhi format web. Cadangan simpanan lokal lama yang membawa saldo awal hanya dapat dipulihkan di mode lokal Android.

Android dapat menyimpan ringkasan periode beserta transaksi sebagai PDF dan menampilkan estimasi rupiah dari harga pasar emas FinTrack. Setoran emas dicatat dalam gram dan boleh menyertakan dompet sumber untuk melihat persentase kontribusi. Saldo dompet sumber tetap sama. Pencatatan gram di mode lokal berjalan tanpa koneksi.

Login Google, sinkronisasi perubahan offline dan pemrosesan jadwal otomatis dalam mode lokal belum tersedia.

Android memakai [IBM Plex Sans](https://github.com/IBM/plex) Regular (400) dan Bold (700) untuk isi, serta [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) ExtraBold (800) untuk judul. Ketiga TTF statis dan lisensi SIL OFL dibundel agar font tersedia offline. Nominal memakai angka tabular. Dock dengan label di bawah ikon memakai tint transparan dan sorotan tepi serta menciut saat digulir. Di ponsel dock menampilkan lima tab utama dan **Lainnya**; layar lebar non-tablet menampilkan kedelapan tab utama, sedangkan tablet tetap memakai navigasi samping. TalkBack membacakan nama dan status tab. Geser kiri untuk membuka tab utama berikutnya dan geser kanan untuk membuka tab utama di sebelah kiri. Tahan ikon tab untuk membuka pintasan. Tombol cari membuka panel di atas halaman aktif. Animasi mengikuti pengaturan gerak Android. Opsi **Animasi angka minimal** di Pengaturan menghilangkan efek acak pada nominal.

Di **Pengaturan → Tampilan**, pilih **Transparent Liquid Button** atau **Surface Liquid Button** dan atur **Animasi glass**. Dock memakai backdrop Android native dan material [React Native Liquid Glass](https://github.com/luckylca/react-native-liquid-glass), dengan lapisan tint sebagai fallback. Lisensi shader disertakan dalam APK.

Di layar tablet, navigasi berpindah ke bilah sisi dan dasbor menggunakan lebar konten yang tersedia. Ekspor PDF memuat kartu ringkasan, grafik arus kas, kategori pengeluaran, dan halaman riwayat transaksi untuk periode terpilih.

Buka **Investasi → Riwayat Investasi** untuk melihat catatan seluruh periode dengan filter **Semua**, **Setoran**, dan **Penarikan**. Setoran emas bisa diubah dari sini atau dari Riwayat Transaksi. Saat menarik emas, dompet tujuan bersifat opsional dan tersimpan sebagai keterangan pada transaksi. Saldo rupiah dompet hanya berubah jika ada transaksi rupiah tersendiri. Sumber emas tersisa memakai urutan setoran terlama saat mengurangi jumlah yang ditarik.

## Widget dan notifikasi

Tambahkan widget **Ringkasan FinTrack** dari layar utama Android. Widget menampilkan grafik batang pemasukan dan pengeluaran enam bulan, progres anggaran, dan tagihan terdekat. Ketuk kartu arus kas, anggaran, atau tagihan untuk membuka bagiannya. Di **Pengaturan → Widget & notifikasi**, nominal widget bisa ditampilkan dan masing-masing jenis notifikasi bisa diaktifkan. Nominal widget tersembunyi saat pertama kali digunakan. Android meminta izin saat pengingat tagihan atau peringatan anggaran diaktifkan untuk pertama kali.

Pengingat muncul pada hari tagihan jatuh tempo mulai pukul 09.00 waktu setempat. Pengiriman bisa tertunda oleh penghemat baterai Android. Peringatan anggaran muncul saat penggunaan pada periode aktif pertama kali mencapai 80% atau 100%. Notifikasi tidak memuat nominal dan disembunyikan pada layar terkunci. Data akun Web digunakan selama sesi Android aktif. Saat sesi ditutup, notifikasi akun dibersihkan dan widget tidak lagi memakai data akun. Pengingat data lokal tetap bisa berjalan tanpa koneksi.

## Build Android

Build Android tetap memakai `javac`, `aapt2`, dan `d8` tanpa Gradle. Toolchain yang diuji adalah Temurin JDK 17.0.21 dan Android SDK Platform 35 dengan Build-Tools 35.0.0. Siapkan toolchain dan set `ANDROID_SDK_ROOT`:

Build Android menargetkan versi 1.4.6 dengan `versionCode` 29.

```bash
sdkmanager "platforms;android-35" "build-tools;35.0.0"
export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
bash apps/native-beta/build-android.sh
```

Dependency Android Credential Manager 1.3.0, Credential Manager Play Services Auth 1.3.0, dan Google ID 1.1.1 serta transitifnya tercatat di [android-dependencies.lock](android-dependencies.lock). Script mengambil AAR/JAR saat build dan memverifikasi SHA-256 sebelum ekstraksi, menggabungkan manifest/resource AAR, lalu memasukkan kelas ke DEX. Tidak ada dependency atau source library yang disalin ke APK tanpa checksum yang cocok.

Untuk build resmi, set `FINTRACK_RELEASE_KEYSTORE`, `FINTRACK_RELEASE_KEY_ALIAS`, `FINTRACK_RELEASE_STORE_PASS`, dan `FINTRACK_RELEASE_KEY_PASS` dari identitas penandatangan resmi yang sudah ada. Build lokal tanpa variabel rilis memakai keystore uji yang dibuat di `apps/native-beta/build/android/beta-debug.keystore`; APK ini hanya untuk pengujian dan tidak dapat memperbarui instalasi resmi.

Script menjalankan `apksigner verify` dan mencetak SHA-256 APK. Untuk memeriksa package, signer, dan cert fingerprint secara manual:

```bash
SDK_BUILD_TOOLS="$ANDROID_SDK_ROOT/build-tools/35.0.0"
"$SDK_BUILD_TOOLS/apksigner" verify --verbose --print-certs apps/native-beta/build/android/FinTrack-Native-Beta-Android.apk
sha256sum apps/native-beta/build/android/FinTrack-Native-Beta-Android.apk
"$SDK_BUILD_TOOLS/aapt" dump badging apps/native-beta/build/android/FinTrack-Native-Beta-Android.apk | head -3
```

APK resmi GitHub Release `android-v1.4.1` memakai paket `app.fintrack.nativebeta`, `versionCode` 24, dan sertifikat dengan SHA-1 `f854b30f46cfea0a22e824669117a6c3680e5794`. Fingerprint tersebut diambil read-only dari APK rilis resmi. Keystore uji lokal memiliki fingerprint berbeda. Jangan mengganti kunci penandatangan resmi atau menggunakan fingerprint APK uji untuk konfigurasi rilis.

Keystore uji yang dibuat pada workspace ini memiliki SHA-1 `9daf3f83a82eefe7ff32518ef31023632ca5a1bf`. Keystore itu dibuat lokal, tidak dibagikan, dan bisa berbeda pada workstation/CI lain. APK bertanda tangan fingerprint uji tidak kompatibel sebagai pembaruan APK resmi; build rilis harus memakai sertifikat resmi yang fingerprint SHA-1-nya `f854b30f46cfea0a22e824669117a6c3680e5794`.

Di Google Cloud Console, gunakan OAuth Web Client ID yang sama sebagai `serverClientId` Android. Buat Android OAuth Client untuk package `app.fintrack.nativebeta` dengan SHA-1 sertifikat yang benar: fingerprint rilis resmi di atas untuk distribusi resmi, atau fingerprint APK uji lokal dari `apksigner verify --print-certs` untuk pengujian lokal. Jangan menaruh Client Secret di APK atau repositori. Konfigurasi Android OAuth Client di Console masih harus dilakukan pemilik project Google Cloud.

Pasang `apps/native-beta/build/android/FinTrack-Native-Beta-Android.apk` di Android 14 atau lebih baru. Build lokal memakai ID `app.fintrack.nativebeta`, yang juga dipakai rilis Android resmi. Android hanya menerima pembaruan APK dengan sertifikat penandatangan yang sama.

Lihat [panduan animasi Android](../../docs/android-animation.md).

Rilis Android resmi memakai nama FinTrack dan ID paket yang sama dengan native beta. Unduh APK dari [GitHub Releases](https://github.com/Reliaaaa/FinTrack-Web/releases). APK WebView lama dipasang dengan ID paket terpisah. Untuk memindahkan data lokal, ekspor backup JSON melalui Pengaturan di WebView, lalu pulihkan di FinTrack Android. Data akun FinTrack Web tersedia setelah masuk kembali.

## Pemeriksaan pembaruan

**Cek pembaruan** membaca aset dari GitHub Releases FinTrack. Rilis Android yang menawarkan pembaruan reguler perlu menyertakan APK dan aset `FinTrack-Android-Update.json` dengan properti `channel` bernilai `stable`, `packageName`, `versionCode` (angka), `versionName`, `signerSha256`, `apkName`, dan `apkSha256`. Ambil nilai dari APK yang sudah dibangun dan ditandatangani. GitHub juga harus menyediakan digest SHA-256 untuk kedua aset.

APK untuk memperbarui instalasi FinTrack Android resmi memakai paket `app.fintrack.nativebeta`, sertifikat yang sama dengan instalasi sebelumnya, dan `versionCode` yang lebih tinggi. Jika metadata resmi belum tersedia, aplikasi menampilkan status dan menyediakan pemeriksaan ulang. Saat ada pembaruan terverifikasi, **Update APK** membuka halaman rilis GitHub agar pengguna dapat memilih unduhan dan mengonfirmasi pemasangan di Android.
