export type LegalDocument = {
  title: string;
  updatedAt: string;
  introduction: string[];
  sections: { title: string; paragraphs: string[]; bullets?: string[] }[];
};

const effectiveDate = 'Berlaku sejak versi ini pertama kali digabungkan ke cabang feature FinTrack.';

export const termsOfService: LegalDocument = {
  title: 'Ketentuan Layanan',
  updatedAt: effectiveDate,
  introduction: [
    'Ketentuan ini berlaku untuk penggunaan FinTrack, aplikasi pencatatan keuangan pribadi. Dalam dokumen ini, Tim FinTrack adalah identitas produk yang digunakan untuk menyebut pengelola layanan. Dengan memakai layanan, Anda menyetujui ketentuan ini. Jika tidak setuju, jangan gunakan layanan.',
  ],
  sections: [
    { title: 'Fungsi layanan', paragraphs: [
      'FinTrack membantu Anda mencatat pemasukan, pengeluaran, dompet, anggaran, tagihan berulang, dan informasi investasi yang Anda masukkan sendiri. Data dan ringkasan di aplikasi bergantung pada kelengkapan serta ketepatan masukan Anda.',
      'FinTrack bukan bank, penyelenggara jasa pembayaran, pialang, penasihat keuangan, penasihat pajak, atau penasihat hukum. Aplikasi tidak membuka rekening, menyimpan atau memindahkan uang, menjalankan transaksi investasi, maupun memberi rekomendasi investasi yang disesuaikan. Perkiraan harga emas dan kurs adalah informasi referensi, dapat terlambat atau keliru, dan bukan harga transaksi. Periksa sumber dan keputusan keuangan secara mandiri.',
    ] },
    { title: 'Akun dan keamanan', paragraphs: [
      'Anda bertanggung jawab menjaga kerahasiaan kata sandi dan perangkat yang digunakan, memastikan informasi akun tetap benar, serta segera mengamankan akun jika mengetahui penggunaannya tanpa izin. Aktivitas yang dilakukan melalui sesi akun Anda dapat dianggap berasal dari akun tersebut sampai sesi dicabut atau akun diamankan.',
      'Jangan mencoba mengakses akun atau data orang lain, mengganggu layanan, menghindari batas keamanan, atau menggunakan layanan untuk tindakan yang melanggar hukum. Anda tetap memiliki data keuangan yang Anda masukkan; Anda memberi izin terbatas kepada FinTrack untuk menyimpan dan memprosesnya agar fitur yang Anda minta dapat berjalan.',
    ] },
    { title: 'Ketersediaan dan batas tanggung jawab', paragraphs: [
      'Layanan dan integrasi pihak ketiga dapat berubah, terhenti, terlambat, atau tidak tersedia. Simpan salinan data penting dan periksa hasil ekspor. FinTrack disediakan sebagaimana tersedia. Sejauh diizinkan hukum, ketentuan ini membatasi tanggung jawab atas kerugian tidak langsung, kehilangan peluang, atau keputusan yang dibuat berdasarkan catatan, estimasi, atau data eksternal aplikasi. Ketentuan ini tidak menghapus tanggung jawab yang tidak boleh dibatasi oleh hukum yang berlaku.',
    ] },
    { title: 'Penghentian dan perubahan', paragraphs: [
      'Anda dapat berhenti menggunakan layanan dan menghapus akun melalui fitur yang tersedia. Akses dapat dibatasi atau dihentikan jika diperlukan untuk keamanan, mencegah penyalahgunaan, memenuhi hukum, atau menjaga layanan tetap berjalan. Ketentuan ini dapat diperbarui bila layanan atau kewajiban hukum berubah; versi terbaru berlaku sejak tanggal yang dicantumkan di halaman ini. Jika perubahan penting memerlukan persetujuan menurut hukum, penggunaan fitur terkait akan menunggu persetujuan tersebut.',
      'Untuk setiap fitur berbayar yang mungkin ditawarkan kemudian, harga, cakupan, dan syaratnya akan diberitahukan sebelum pembelian. Fitur berbayar memerlukan persetujuan Anda; tidak ada biaya berlangganan yang diberlakukan hanya karena ketentuan ini berubah.',
    ] },
    { title: 'Hukum yang berlaku', paragraphs: [
      'Ketentuan ini ditafsirkan berdasarkan hukum Republik Indonesia, dengan tetap tunduk pada hak wajib yang berlaku bagi konsumen. Perselisihan ditangani melalui mekanisme yang diwajibkan oleh hukum Indonesia.',
    ] },
    { title: 'Hak kekayaan intelektual', paragraphs: [
      'Perangkat lunak dan materi FinTrack dilindungi oleh hak yang berlaku. Kode sumber aplikasi ini memakai lisensi proprietary; seluruh hak atas bagian proprietary tetap dilindungi. Lisensi MIT yang disertakan dalam repositori tetap berlaku untuk berkas atau komponen yang secara khusus dicakupnya, dan lisensi masing-masing komponen pihak ketiga tetap berlaku sesuai pemberitahuannya. Ketentuan ini tidak mengubah lisensi tersebut.',
    ] },
  ],
};

export const privacyPolicy: LegalDocument = {
  title: 'Kebijakan Privasi',
  updatedAt: effectiveDate,
  introduction: [
    'Kebijakan ini menjelaskan bagaimana data diproses ketika Anda memakai FinTrack. Tim FinTrack adalah identitas produk yang digunakan untuk menyebut pengelola layanan. FinTrack adalah aplikasi pencatatan keuangan pribadi; layanan ini tidak meminta kredensial bank dan tidak menghubungkan rekening bank Anda.',
  ],
  sections: [
    { title: 'Data yang diproses', paragraphs: ['Jenis data bergantung pada fitur yang Anda gunakan. Data akun disimpan untuk menyediakan autentikasi dan layanan akun. Data keuangan yang Anda masukkan disimpan agar aplikasi dapat menampilkan catatan dan ringkasan Anda.'], bullets: [
      'Akun dan profil: nama, alamat email, status verifikasi email, foto profil bila tersedia, kata sandi dalam bentuk hash, serta identitas akun Google jika Anda memilih Google untuk masuk atau menghubungkan akun.',
      'Data keuangan: dompet dan saldo awal, transaksi pemasukan/pengeluaran/transfer, kategori, catatan, tanggal, anggaran, jadwal berulang, target, serta catatan investasi atau simpanan yang Anda masukkan.',
      'Lampiran: foto struk opsional yang dipilih pada perangkat. Aplikasi membaca gambar menjadi data URL berbasis base64 dan menyimpannya bersama data transaksi akun; tidak ada pemrosesan OCR atau pengiriman ke layanan OCR dalam alur ini.',
      'Data autentikasi dan keamanan: hash kata sandi untuk login email, identitas/kredensial OAuth yang diperlukan untuk login atau pengaitan Google, sesi masuk dan waktu kedaluwarsanya, alamat IP dan user-agent yang tersedia pada permintaan, serta catatan percobaan autentikasi untuk pembatasan percobaan. Cookie sesi digunakan untuk mempertahankan login.',
      'Mode lokal web menyimpan data demo dan preferensi tampilan di localStorage browser pada perangkat Anda, sampai Anda atau browser menghapus penyimpanan tersebut. Mode lokal aplikasi native Windows menyimpan data keuangan, termasuk foto struk, di basis data SQLite pada folder data lokal aplikasi Windows; data itu tidak otomatis disinkronkan ke akun web. Pratinjau browser Windows menggunakan localStorage. Aplikasi beta Android menyimpan snapshot dan preferensi mode lokal di penyimpanan privat aplikasi pada perangkat; foto profil lokal juga disimpan di sana. Sesi Android dan salinan data akun Android hanya berada dalam memori proses aplikasi, sedangkan data akun tetap disimpan di server.',
    ] },
    { title: 'Google dan layanan pihak ketiga', paragraphs: [
      'Jika Anda menggunakan Google, aplikasi meminta cakupan openid, email, dan profile untuk mengidentifikasi akun, memverifikasi kecocokan email saat pengaitan, dan menampilkan informasi profil yang diperlukan. Aplikasi tidak meminta akses ke Gmail, Drive, Kontak, Kalender, atau kredensial perbankan melalui integrasi ini.',
      'Data yang diperoleh dari Google hanya digunakan untuk autentikasi, pengaitan akun, dan fungsi profil yang dijelaskan di atas. Data Google tidak dijual, dipakai untuk iklan bertarget, atau digunakan untuk melatih model AI. Penggunaan dan perlindungan data Google tunduk pada Google API Services User Data Policy, termasuk persyaratan Limited Use: https://developers.google.com/terms/api-services-user-data-policy.',
      'Aplikasi menggunakan Vercel untuk hosting/runtime dan Neon untuk basis data PostgreSQL. Permintaan yang diperlukan untuk menyajikan aplikasi dan mengakses akun melewati infrastruktur tersebut; data akun disimpan di basis data. Email verifikasi dapat dikirim melalui Resend hanya jika verifikasi email diaktifkan dan konfigurasinya tersedia; alamat email dan isi tautan verifikasi diperlukan untuk pengiriman itu. Aplikasi dapat meminta harga spot emas XAU/USD dari goldprice.dev dan kurs USD dari open.er-api.com untuk fitur estimasi; permintaan itu tidak menyertakan catatan keuangan atau identitas akun. Penyedia tersebut memproses data sesuai layanan dan kebijakan mereka sendiri.',
      'Mencabut koneksi Google di FinTrack menghapus hubungan akun yang disimpan aplikasi. Tindakan itu tidak dengan sendirinya menjamin pencabutan izin di sisi Google. Anda dapat meninjau atau mencabut akses FinTrack pada https://myaccount.google.com/connections.',
    ] },
    { title: 'Tujuan penggunaan', paragraphs: ['Kami memproses data untuk menjalankan fitur yang diminta, mengamankan login dan akun, mencegah penyalahgunaan, menyimpan serta memulihkan data, dan memenuhi kewajiban hukum yang berlaku. Kami tidak menjual data pribadi atau catatan keuangan, tidak menggunakannya untuk iklan bertarget, dan tidak menggunakannya untuk melatih model AI.'], bullets: [
      'Autentikasi dan sesi akun; verifikasi email jika fitur itu diaktifkan; pengaitan atau pelepasan akun Google atas permintaan Anda.',
      'Menyimpan data keuangan akun agar tersedia lintas sesi, serta menyediakan ekspor data dan penghapusan akun.',
      'Menjaga keamanan dan ketersediaan layanan serta menangani permintaan dukungan atau kewajiban hukum yang sah.',
    ] },
    { title: 'Penyimpanan, keamanan, dan penghapusan', paragraphs: [
      'Data keuangan akun disimpan pada basis data PostgreSQL yang digunakan aplikasi. Data mode lokal/demo berada di penyimpanan browser dan tidak otomatis tersinkron ke akun. Ekspor melalui Pengaturan mencakup snapshot data keuangan, termasuk foto struk, tetapi bukan profil atau metadata autentikasi.',
      'Pada beta Android, data mode lokal dan foto profil lokal disimpan di penyimpanan privat aplikasi pada perangkat sampai data aplikasi dihapus atau aplikasi dihapus. Android tidak menyimpan sesi atau salinan data akun ke penyimpanan perangkat secara permanen; sesi dan salinan kerja akun berada di memori proses. Foto profil untuk akun dikirim ke layanan akun. Fitur foto struk tersedia di web; beta Android tidak memiliki alur lampiran struk.',
      'Pada aplikasi native Windows, mode lokal menyimpan data dan lampiran struk dalam SQLite di folder data lokal aplikasi Windows. Mode ini tidak otomatis disinkronkan dengan data akun web. Jika Anda memilih masuk ke akun web dari aplikasi Windows, aplikasi memuat layanan akun web; data akun mengikuti penyimpanan dan pemrosesan akun web yang dijelaskan di atas.',
      'Aplikasi menerapkan kontrol akses akun, cookie sesi, pembatasan percobaan autentikasi, dan perlindungan penyimpanan kredensial OAuth tertentu. Tidak ada sistem yang dapat menjamin keamanan mutlak; jangan gunakan catatan aplikasi sebagai satu-satunya salinan data penting.',
      'Anda dapat meminta penghapusan akun lewat fitur penghapusan akun yang tersedia. Penghapusan akun menghapus catatan akun yang terkait melalui mekanisme aplikasi dan basis data; salinan yang mungkin tersisa pada cadangan atau log infrastruktur bergantung pada kebijakan retensi penyedia terkait. Aplikasi tidak menetapkan jangka retensi cadangan atau catatan pembatasan percobaan yang dapat dijanjikan dalam kebijakan ini. Data mode lokal perlu dihapus dari perangkat atau browser secara terpisah. Setelah menghapus akun atau melepas Google, cabut juga izin Google melalui halaman koneksi Google jika Anda ingin menghapus izin di sisi Google.',
    ] },
    { title: 'Pilihan dan hak Anda', paragraphs: [
      'Anda dapat mengelola catatan, mengunduh ekspor yang tersedia, menghapus data lokal melalui pengaturan penyimpanan browser, serta meminta penghapusan akun melalui fitur aplikasi. Anda juga dapat meninjau dan mencabut akses Google melalui halaman koneksi Google. Hak akses, koreksi, penghapusan, keberatan, atau hak lain yang tersedia menurut hukum Indonesia dapat dijalankan sejauh didukung fitur aplikasi. Saat ini belum ada kanal privat yang diumumkan untuk permintaan privasi; jangan kirim data pribadi melalui issue publik.',
    ] },
    { title: 'Insiden dan perubahan kebijakan', paragraphs: [
      'Jika terjadi insiden yang berdampak pada data pribadi, penanganan dan pemberitahuan akan dilakukan sesuai kewajiban hukum yang berlaku. Kebijakan ini dapat diperbarui saat praktik layanan atau kewajiban hukum berubah. Versi terbaru dan tanggal berlakunya akan ditampilkan di halaman ini.',
    ] },
    { title: 'Kontak', paragraphs: [
      'Untuk pertanyaan umum yang tidak memuat data pribadi, kanal umpan balik publik tersedia di https://github.com/Reliaaaa/FinTrack-Web/issues. Kanal ini bukan kanal privat: jangan kirim data pribadi, kata sandi, atau rincian transaksi melalui issue publik. Saat ini aplikasi belum menetapkan alamat email dukungan atau kanal privat untuk permintaan privasi; hak yang dapat dijalankan melalui fitur aplikasi tetap tersedia melalui ekspor dan penghapusan akun.',
    ] },
  ],
};
