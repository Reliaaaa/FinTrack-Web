# Audit parity FinTrack Web → Native Windows

Audit ini membandingkan Native Windows v4 dengan FinTrack Web pada commit
`1c04b66866b4a417bdf2bf79bfaafd6c2b4d2e05` di `/workspace/v4/web-ref`.
Status di bawah menjelaskan dukungan data dan perilaku yang dapat dibuktikan dari
source; bukan klaim bahwa seluruh UI atau alur akun sudah setara.

| Area | Dukungan Native Windows | Batas yang tersisa |
|---|---|---|
| Snapshot finansial | Dompet, transaksi, anggaran, jadwal berulang, dan nama data memakai skema Web. Field Web yang belum dikenal ditolak agar impor/sinkronisasi tidak diam-diam menghapusnya. | Perubahan lokal masuk antrean sinkronisasi setelah tersimpan dan saat menyambung kembali ketika versi dasar tersedia. Konflik 409 menghentikan pengiriman otomatis akun itu sampai pengguna mencoba ulang atau memilih pemulihan cloud. Tidak ada penyelesaian konflik field per field. |
| Struk transaksi | PNG, JPEG, WebP; data URL Web diterjemahkan ke receipt metadata dan SQLite BLOB. Import/export JSON dan backup Web mempertahankan struk. | Foto Web lebih dari batas Web 1.500.000 karakter ditolak untuk sinkronisasi/ekspor Web. Korupsi atau BLOB yatim dilaporkan sebagai galat. |
| Investasi Web | Jenis investasi, wallet pilihan, grams sampai enam desimal, biaya penarikan, mutasi emas, tujuan penarikan, dan marker anggaran bulanan dipetakan ke model native. | Quote dan basis biaya emas native bersifat lokal. Proyeksi Web mempertahankan gram dan riwayat mutasi, tetapi tidak menjamin metadata harga lokal ikut ke perangkat lain. |
| Data lokal native | Kategori khusus, posisi emas lama, histori emas, quote, dan biaya lokal dipertahankan saat snapshot Web mengganti data. | Metadata tersebut tidak menjadi field finansial Web dan tidak otomatis dipulihkan di perangkat baru. Data Web tetap berwenang atas penghapusan dompet/transaksi/jadwalnya. |
| Penyimpanan | SQLite memakai revisi optimistis; receipt disimpan terpisah sebagai BLOB. Import memvalidasi seluruh model sebelum commit. File database akun dipisah berdasarkan ID akun yang di-encode. | Konflik revisi lokal memerlukan pemuatan ulang. Pemulihan dari backup merupakan tindakan penggantian data. |
| Profil akun | Nama data finansial `name` ikut snapshot Web. Pada sesi akun, foto profil PNG/JPEG/WebP hingga 256 KiB dapat diubah/dihapus, dan kata sandi credential dapat diperbarui melalui endpoint akun Web. | Foto dan kata sandi berada di API akun, tidak di backup finansial. Penghapusan akun dan perubahan nama identitas server belum tersedia di Native. Akun Google tanpa password tidak menampilkan form ubah password. |
| Backup dan ekspor | Backup Web versi 1 dan JSON native dapat diimpor; backup Web menghasilkan wrapper dengan tema dan waktu ekspor. CSV/XLSX/PDF mengekspor transaksi native. | Tema backup Web diterima/diekspor, tetapi bukan preferensi akun lintas perangkat. Ekspor laporan transaksi bukan backup penuh. |

## Pemeriksaan yang tersedia

Tes unit di `src/web_data.rs` mencakup round-trip snapshot dan backup Web,
receipt kosong/biner, marker arsip, anggaran berulang, tujuan mutasi emas, serta
metadata lokal. Fixture produksi seed Web membandingkan snapshot dan backup
untuk snapshot yang diturunkan dari `seedData` pada tanggal tetap. Tes
`src/account_settings.rs` memakai byte gambar sintetis untuk memeriksa tanda
format/batas ukuran dan panjang password tanpa data akun sungguhan. Tes
`src/storage.rs` mencakup round-trip receipt BLOB, inline
receipt lama, backup, revisi basi, dan penolakan receipt BLOB yatim. Verifikasi RC1 dijalankan dengan `cargo fmt --all -- --check`, `cargo clippy --release --locked --all-targets -- -D warnings`, serta `DISPLAY=:98 cargo test --release --locked` di bawah Xvfb. Hasil: 81 unit test, 3 tes `gold_v3`, dan UI smoke lulus; `tests/local_auth_roundtrip.rs` dilewati oleh suite biasa. Owner ledger juga melaporkan uji akun sintetis lokal Next/PostgreSQL lulus 1/1 di salinan harness sementara. Tidak ada akun produksi digunakan.

## Rujukan

- Kontrak Web: `src/lib/finance.ts`, `src/server/validation.ts`, `src/lib/backup.ts`.
- Upload profil Web: `src/app/api/v1/auth/account/route.ts` dan `src/lib/profile-photo.ts`.
- Native: `src/web_data.rs`, `src/model.rs`, `src/storage.rs`, `src/finance.rs`.
