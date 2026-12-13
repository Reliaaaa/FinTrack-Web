# Animasi FinTrack Native Android

Panduan ini berlaku untuk APK beta di apps/native-beta/android. Gerakan programatis mengikuti pengaturan durasi animator Android. Opsi **Animasi angka minimal** menonaktifkan gulir digit secara terpisah.

| Interaksi | Perilaku | Durasi |
| --- | --- | --- |
| Login dan kartu halaman | Konten masuk dari skala 0,97 dan opacity 0 dengan ease-out. Kartu muncul berurutan, dengan batas jeda untuk daftar panjang. | 200 ms per elemen |
| Tombol | Saat ditekan skala menuju 0,97, lalu kembali ke 1 saat dilepas. | 150 ms tiap arah |
| Indikator dock | Kotak bersudut lembut bergerak di dalam pil kaca dan sedikit melebar saat berpindah. Ketukan berikutnya melanjutkan dari posisi saat itu. Ikon terpilih memantul ringan. | 248 ms untuk indikator, 240 ms untuk ikon |
| Pergantian tab | Halaman masuk dari arah tujuan. Geser kiri maju satu tab dan geser kanan mundur satu tab utama. Tombol Kembali Android memakai riwayat. | 230 ms |
| Judul dan dock saat digulir | Judul menyusut dan dock bergeser ringan mengikuti scroll. Label ringkas masuk saat melewati ambang. | Mengikuti scroll, pergantian label 200 ms |
| Lainnya dan pintasan | Menu memakai titik ketukan sebagai jangkar. Opsi masuk berurutan. | Menu 230 ms, opsi 185 ms dengan jeda 30 ms |
| Panel tambah transaksi | Formulir membuka dari bawah sambil menggeser halaman. Tab jenis transaksi dan pilihan dompet/kategori memberi umpan balik pendek. Header dan tombol simpan tetap terlihat saat isi digulir. | Panel masuk 200 ms, halaman bergeser 220 ms, panel keluar 160 ms |
| Pencarian bawah | Panel naik dan menggeser halaman. Ikon pencarian berpindah dari tombol ke judul. Panel keluar lebih cepat saat ditutup. | Masuk 240 ms, keluar 160 ms |
| Nominal | Digit bukan nol bergulir dari 0 ke digit akhir. Digit memakai lebar tabular dan pembaca layar menyebut nilai akhir. | 230 ms |
| Grafik dan bar progres | Diagram pengeluaran dan bar mengisi proporsi akhir dengan ease-out. Titik grafik garis laporan bereaksi langsung saat diketuk. | 240 ms |
| Kesalahan login | Kolom kata sandi menampilkan pesan saat server menolak kredensial dan bergeser dengan simpangan makin kecil. | 360 ms |
| Jadwal | Sakelar merespons langsung dan kembali ke keadaan lama jika penyimpanan gagal. Gerak sakelar mengikuti platform. | Durasi sistem |
| Tema | Tampilan memakai warna baru saat dibangun ulang. | Langsung |

## Pedoman komponen baru

- Gunakan sp untuk teks yang mengikuti skala font sistem dan dp untuk jarak, ukuran target sentuh, garis, serta bayangan. Bagi lebar dengan bobot relatif, ukur tinggi dari konten, dan gunakan ruang jendela yang tersedia untuk bagian layar penuh. Padanan webnya adalah rem untuk teks, persentase untuk layout, vw untuk bagian selebar layar, em untuk padding relatif teks, serta px untuk garis dan bayangan.
- Gunakan translasi, skala, atau opacity untuk perpindahan. Untuk akordeon ukur tinggi konten. Jika sebuah item berpindah, mulai transisi dari posisi lamanya.
- Jangkar animasi pada titik aksi untuk menu dan elemen yang berpindah antartampilan. Untuk drag atau flick, pertahankan kecepatan saat dilepas bila memakai spring, dan gunakan resistansi di tepi carousel.
- Gunakan perubahan bentuk untuk tahap memuat dan sukses yang memiliki status tersendiri. Stepper masuk dari arah langkah tujuan. Untuk kelompok tooltip, beri jeda hanya pada tooltip yang pertama.
- Uji layar 320 dp, ukuran font besar, keyboard terbuka, tema gelap, dan animator sistem nonaktif. Uji urutan geser setelah melompat tab dengan ketukan.

Implementasi ada di [MainActivity](../apps/native-beta/android/src/main/java/app/fintrack/nativebeta/MainActivity.java), [Motion](../apps/native-beta/android/src/main/java/app/fintrack/nativebeta/Motion.java), [GlassDock](../apps/native-beta/android/src/main/java/app/fintrack/nativebeta/GlassDock.java), dan [NavigationGesture](../apps/native-beta/android/src/main/java/app/fintrack/nativebeta/NavigationGesture.java).
