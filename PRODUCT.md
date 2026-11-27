# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Kode yang sudah ada (bukan greenfield): Express 5 + EJS (server-side rendering) + MySQL (mysql2, database `db_arsip`). Auth berbasis session (`express-session`), upload dokumen via Multer ke `/uploads`, dropdown cari pakai Tom Select. UI memakai Bootstrap 4 bergaya AdminLTE dengan tema kustom teal/emerald. Dev lokal via Laragon (Windows), `PORT=3000`.

## Users

- **Internal (pengelola/operator):** saat ini dipegang oleh pengembang & pemilik sistem ("hanya saya"). Tugasnya mengelola master data, menginput/memverifikasi data perusahaan, personil, dan pekerjaan, serta meninjau log aktivitas.
- **Eksternal (perusahaan):** penyedia jasa konstruksi yang mendaftar sendiri (register publik tersedia) dan mengisi/mengelola data serta dokumen legalitasnya.

Catatan: pengguna utama dikonfirmasi sebagai *"keduanya"* (internal + perusahaan), sedangkan instansi pengelola adalah *"hanya saya"* — artinya peran operator internal saat ini dipegang oleh satu orang (pengembang). Ini fakta produk, bukan keputusan desain.

## Product Purpose

**SI Arsip** (Sistem Informasi Arsip) adalah database terpusat kelengkapan data penyedia jasa konstruksi dalam satu tempat: **legalitas perusahaan** (NIB beserta daftar KBLI, Akta, SBU, sub-klasifikasi, kualifikasi/SKA), **personil** (pendidikan & sertifikat keahlian), dan **pekerjaan/proyek** (termasuk lokasi, personil, sub-klasifikasi). Keberhasilan berarti setiap entitas memiliki data & dokumen yang lengkap dan dapat ditelusuri — menjadi "arsip digital terpercaya" bagi pemilik dan perusahaannya.

## Positioning

Satu database yang menggabungkan tiga lapis yang biasanya terpisah — perusahaan (dengan seluruh legalitasnya), personil, dan pekerjaan — di mana perusahaan dapat mengisi datanya sendiri dan operator dapat memverifikasi kelengkapannya. Frasa jangkar: **"Arsip Digital Terpercaya"**.

## Operating Context

- Bahasa antarmuka: **Indonesia** di seluruh halaman.
- Pengguna bekerja melalui formulir CRUD per modul; halaman **Perusahaan** memakai tab-tab dokumen (Akta Perusahaan / NIB / SBU / Legalitas Lainnya).
- **NIB** berperan sebagai induk yang berisi daftar **KBLI** (detail), dan alur "Tambah KBLI" berjalan lewat modal + AJAX.
- Dokumen diunggah dan disimpan sebagai berkas; setiap aksi tercatat di `app_logs` (log aktivitas).
- Halaman publik: login & register. Sesudah login, menu navigasi: Dashboard, Master (Klasifikasi, Sub Klasifikasi, Jurusan, Universitas, Kualifikasi SKA, Ijin Usaha, KBLI, SBU Non Konstruksi), Dinas, Personil, Perusahaan, Pejabat, Pekerjaan, Log Aktivitas.

## Capabilities and Constraints

- Modul yang ada: Dashboard, Perusahaan (dokumen + NIB + detail KBLI + sub-klasifikasi + kualifikasi + SBU), Personil (pendidikan, sertifikat keahlian, SKA), Pekerjaan (lokasi, personil, sub-klasifikasi), Pejabat, Log Aktivitas, dan master data (Klasifikasi, Sub Klasifikasi, Jurusan, Universitas, Kualifikasi SKA, Ijin Usaha, KBLI, SBU Non Konstruksi).
- Auth: username/password dengan session; halaman register terbuka untuk publik. **Tidak ada peran/RBAC saat ini.**
- Deployment dikonfirmasi **online/produksi** (bukan hanya lokal/LAN).
- Terminologi yang sudah mapan: KBLI, NIB, SBU, SKA, sub-klasifikasi — harus dipertahankan.
- **Keputusan terbuka (belum diputuskan):** model akses staf vs perusahaan — apakah akan dipisahkan perannya, dan kapan. Sampai diputuskan, UI harus tetap dapat dipakai kedua audiens. Kehadiran akun peran/level belum ada di skema `users`.

## Brand Commitments

- Nama produk: **SI Arsip** — di sidebar ditulis sebagai "SI" (hijau teal) + "Arsip" (merah) dalam font Plus Jakarta Sans 800.
- Tagline halaman login: **"Arsip Digital Terpercaya"**.
- Warna brand: teal/emerald — `#00bc8c`, `#00a67d`, `#0e7a5f`, `#0a5c46`, `#052e25`; aksen merah `#e74c3c`; tinta `#102A43`; latar `#f7f9f8`.
- Font: **Plus Jakarta Sans** (display/heading) + **Inter** (body); radius kartu ~12px.
- Semua teks antarmuka dalam bahasa Indonesia.

## Evidence on Hand

- Kode sumber: [routes/](routes/), [views/](views/), [public/](public/), [app.js](app.js).
- Screenshot desain: `login_desktop_1440.png` dan `modal_pendidikan.png` di akar project.
- Tidak ada README, testimoni, studi kasus, atau materi pemasaran — karya desain ke depan **tidak boleh** menciptakan klaim faktual atau materi itu tanpa konfirmasi.

## Product Principles

1. **Kelengkapan yang dapat ditelusuri** — nilai utama adalah status lengkap/tidaknya data & dokumen legalitas, bukan sekadar penyimpanan. Antarmuka harus membuat status itu terbaca cepat.
2. **Operate-first** — pengguna menyelesaikan tugas (input, verifikasi, cari). Kecepatan, keterbacaan, dan konsistensi menang atas ekspresi; merek hidup pada detail presisi.
3. **Dua audiens, satu antarmuka** — sampai model peran diputuskan, UI harus tetap nyaman dipakai operator maupun perusahaan tanpa asumsi tentang peran tertentu.
4. **Data nyata, produksi** — sistem online berisi data sungguhan: jangan menghapus/menimpa data, dan jangan menambahkan klaim faktual, tanpa konfirmasi.
5. **Bahasa Indonesia sepanjang antarmuka** — semua copy, label, dan pesan dalam bahasa Indonesia.
