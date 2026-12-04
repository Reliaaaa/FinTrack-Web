# Gerak dan interaksi

Panduan ini menerapkan prinsip motion pada FinTrack tanpa menambah library UI. Animasi harus membantu pengguna memahami aksi, state, dan hierarki. Gerak dekoratif tidak boleh memperlambat pencatatan keuangan.

## Aturan implementasi

| Prinsip | Penerapan di FinTrack |
| --- | --- |
| Exaggeration dan squash/stretch | Tombol memberi respons tekan singkat dengan skala non-uniform, lalu kembali dengan easing pegas yang ringan. Error form memakai getaran kecil dan warna error. |
| Origin awareness | `MotionButton` menyimpan koordinat pointer. Dialog editor memakai titik tekan pemicu sebagai `transform-origin`. Input keyboard memakai titik tengah sebagai fallback. |
| Staggering | Baris form editor dan item menu Lainnya masuk berurutan. Stagger dibatasi agar seluruh urutan selesai dalam 300 ms. |
| Rubber banding | Scroll sentuh tetap memakai perilaku native browser. Lenis hanya menghaluskan wheel desktop (`syncTouch: false`), sehingga overscroll elastis platform tidak diganti animasi kustom. |
| Doherty threshold | State tekan tampil langsung. Operasi async tetap menampilkan status simpan, konflik, atau error tanpa menunggu animasi. |
| Anticipation | Hover dan focus memberi sinyal kecil sebelum aksi. Tidak ada jeda sebelum klik dijalankan. |
| Fitts dan Hick | Target kontrol pada ponsel minimal 44 × 44 px. Lima tujuan utama tetap di dock, tujuan sekunder dikelompokkan di Lainnya. |
| Slow in/out dan timing | Gunakan easing halus dan durasi interaksi maksimal 300 ms. Hindari transisi layout yang menggeser konten. |
| Follow-through dan secondary action | Modal/toast sedikit overshoot lalu settle. Label tombol bergulir menjadi aksen sekunder, dengan nama aksesibel yang tetap stabil. |
| Interruptible motion | Indikator dock menggeser posisi dan menyesuaikan ukuran dengan easing yang sama. Transisi CSS melanjutkan dari posisi yang terlihat ketika tujuan berubah sebelum gerakan selesai. |
| Von Restorff | Penanda dock aktif memberi kontras yang jelas. Status aktif tidak bergantung pada gerakan saja. |
| Solid drawing | Kartu yang memiliki aksi mendapat elevasi ringan saat hover. Permukaan lain tetap datar dan konsisten dengan token tema. |
| Frequency of use | Dasbor tidak menjalankan animasi masuk berulang. Gerak dipusatkan pada perubahan state dan aksi yang membutuhkan umpan balik. |
| Peak-end rule | Penyimpanan berhasil diakhiri dengan toast dan aksen ikon sukses. Pesan error tetap jelas dan tidak mengandalkan animasi saja. |

## Batas gerak dan aksesibilitas

- Animasi masuk dan interaksi berlangsung 80–260 ms. Stagger terlama dibatasi hingga 286 ms.
- Gunakan `transform`, `opacity`, atau properti visual yang tidak mengubah alur layout.
- Semua efek dekoratif dinonaktifkan saat `prefers-reduced-motion: reduce`. State, indikator aktif, dan feedback teks tetap tersedia.
- Gerak tidak boleh menunda aksi. Pengguna dapat mengganti tujuan dock selama animasi berjalan.
- Jangan menambahkan animasi ke setiap KPI atau kartu dashboard. Frekuensi penggunaan tinggi membutuhkan UI yang stabil.
- Pertahankan target sentuh, focus-visible, dan label aksesibel saat menambah motion.

## Verifikasi

GitHub Actions menjalankan `npm run test:ui` bersama typecheck, unit test, audit dependensi, build, dan integrasi PostgreSQL. Tambahkan regresi Playwright untuk perilaku motion baru. Ikuti [gate branch dan rilis](08-devops.md#branch-dan-gate-rilis), yaitu `feature` → `dev` → `main`.
