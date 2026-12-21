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

Android memakai [IBM Plex Sans](https://github.com/IBM/plex) Regular (400) dan Bold (700) untuk isi, serta [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) ExtraBold (800) untuk judul. Ketiga TTF statis dan lisensi SIL OFL dibundel agar font tersedia offline. Nominal memakai angka tabular. Dock dengan label di bawah ikon memakai tint transparan dan sorotan tepi serta menciut saat digulir. TalkBack membacakan nama tab. Geser kiri untuk membuka tab utama berikutnya dan geser kanan untuk membuka tab utama di sebelah kiri. Tahan ikon tab untuk membuka pintasan. Tombol cari membuka panel di atas halaman aktif. Animasi mengikuti pengaturan gerak Android. Opsi **Animasi angka minimal** di Pengaturan menghilangkan efek acak pada nominal.

Di **Pengaturan → Tampilan**, pilih **Transparent Liquid Button** atau **Surface Liquid Button** dan atur **Animasi glass**. Dock memakai backdrop Android native dan material [React Native Liquid Glass](https://github.com/luckylca/react-native-liquid-glass), dengan lapisan tint sebagai fallback. Lisensi shader disertakan dalam APK.

Di layar tablet, navigasi berpindah ke bilah sisi dan dasbor menggunakan lebar konten yang tersedia. Ekspor PDF memuat kartu ringkasan, grafik arus kas, kategori pengeluaran, dan halaman riwayat transaksi untuk periode terpilih.

Buka **Investasi → Riwayat Investasi** untuk melihat catatan seluruh periode dengan filter **Semua**, **Setoran**, dan **Penarikan**. Setoran emas bisa diubah dari sini atau dari Riwayat Transaksi. Saat menarik emas, dompet tujuan bersifat opsional dan tersimpan sebagai keterangan pada transaksi. Saldo rupiah dompet hanya berubah jika ada transaksi rupiah tersendiri. Sumber emas tersisa memakai urutan setoran terlama saat mengurangi jumlah yang ditarik.

## Widget dan notifikasi

Tambahkan widget **Ringkasan FinTrack** dari layar utama Android. Widget menampilkan grafik batang pemasukan dan pengeluaran enam bulan, progres anggaran, dan tagihan terdekat. Ketuk kartu arus kas, anggaran, atau tagihan untuk membuka bagiannya. Di **Pengaturan → Widget & notifikasi**, nominal widget bisa ditampilkan dan masing-masing jenis notifikasi bisa diaktifkan. Nominal widget tersembunyi saat pertama kali digunakan. Android meminta izin saat pengingat tagihan atau peringatan anggaran diaktifkan untuk pertama kali.

Pengingat muncul pada hari tagihan jatuh tempo mulai pukul 09.00 waktu setempat. Pengiriman bisa tertunda oleh penghemat baterai Android. Peringatan anggaran muncul saat penggunaan pada periode aktif pertama kali mencapai 80% atau 100%. Notifikasi tidak memuat nominal dan disembunyikan pada layar terkunci. Data akun Web digunakan selama sesi Android aktif. Saat sesi ditutup, notifikasi akun dibersihkan dan widget tidak lagi memakai data akun. Pengingat data lokal tetap bisa berjalan tanpa koneksi.

## Build Android

Gunakan JDK 17 atau yang lebih baru, Android SDK Platform 35, dan Build-Tools 35.0.0. Atur `ANDROID_SDK_ROOT`, lalu jalankan dari root repositori:

```bash
bash apps/native-beta/build-android.sh
```

Untuk build rilis, set `FINTRACK_RELEASE_KEYSTORE`, `FINTRACK_RELEASE_KEY_ALIAS`, `FINTRACK_RELEASE_STORE_PASS`, dan `FINTRACK_RELEASE_KEY_PASS` dari identitas penandatangan resmi yang sudah ada. Build lokal tanpa variabel rilis memakai kunci uji.

Pasang `apps/native-beta/build/android/FinTrack-Native-Beta-Android.apk` di Android 14 atau lebih baru. Build lokal memakai ID `app.fintrack.nativebeta`, yang juga dipakai rilis Android resmi. Android hanya menerima pembaruan APK dengan sertifikat penandatangan yang sama.

Lihat [panduan animasi Android](../../docs/android-animation.md).

Rilis Android resmi memakai nama FinTrack dan ID paket yang sama dengan native beta. Unduh APK dari [GitHub Releases](https://github.com/Reliaaaa/FinTrack-Web/releases). APK WebView lama dipasang dengan ID paket terpisah. Untuk memindahkan data lokal, ekspor backup JSON melalui Pengaturan di WebView, lalu pulihkan di FinTrack Android. Data akun FinTrack Web tersedia setelah masuk kembali.

## Pemeriksaan pembaruan

**Cek pembaruan** membaca aset dari GitHub Releases FinTrack. Rilis Android yang menawarkan pembaruan reguler perlu menyertakan APK dan aset `FinTrack-Android-Update.json` dengan properti `channel` bernilai `stable`, `packageName`, `versionCode` (angka), `versionName`, `signerSha256`, `apkName`, dan `apkSha256`. Ambil nilai dari APK yang sudah dibangun dan ditandatangani. GitHub juga harus menyediakan digest SHA-256 untuk kedua aset.

APK untuk memperbarui instalasi FinTrack Android resmi memakai paket `app.fintrack.nativebeta`, sertifikat yang sama dengan instalasi sebelumnya, dan `versionCode` yang lebih tinggi. Jika metadata resmi belum tersedia, aplikasi menampilkan status dan menyediakan pemeriksaan ulang. Saat ada pembaruan terverifikasi, **Update APK** membuka halaman rilis GitHub agar pengguna dapat memilih unduhan dan mengonfirmasi pemasangan di Android.
