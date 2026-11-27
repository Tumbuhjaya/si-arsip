---
name: SI Arsip
description: Arsip Digital Terpercaya — database kelengkapan penyedia jasa konstruksi
colors:
  teal-bright: "#00bc8c"
  teal-action: "#00a67d"
  teal-mid: "#0e7a5f"
  teal-dark: "#0a5c46"
  teal-deep: "#052e25"
  accent-red: "#e74c3c"
  ink: "#102A43"
  ink-deep: "#0F2233"
  muted: "#5b6b7a"
  muted-2: "#64748b"
  surface-mint: "#f7f9f8"
  surface-tinted: "#eef3f1"
  border: "#e3e9e7"
  danger-bg: "#fef2f2"
  danger-border: "#fecaca"
  danger-text: "#dc2626"
typography:
  display:
    fontFamily: "'Plus Jakarta Sans', sans-serif"
    fontWeight: 800
  body:
    fontFamily: "'Inter', sans-serif"
    fontWeight: 400
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.teal-bright}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "6px 14px"
  button-warning:
    backgroundColor: "#ffc107"
    textColor: "#212529"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  button-danger:
    backgroundColor: "#dc3545"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  card:
    backgroundColor: "#ffffff"
    borderColor: "{colors.border}"
    rounded: "{rounded.sm}"
  sidebar:
    backgroundColor: "{colors.teal-deep}"
    textColor: "#d9fff2"
  badge-ada:
    backgroundColor: "#28a745"
    textColor: "#ffffff"
  badge-tidak:
    backgroundColor: "#dc3545"
    textColor: "#ffffff"
  input-field:
    backgroundColor: "#ffffff"
    borderColor: "#ced4da"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
---

# Design System: SI Arsip

## Overview

**Creative North Star: "The Trusted Vault"**

SI Arsip adalah brankas digital untuk data penyedia jasa konstruksi — tempat arsip legalitas perusahaan, personil, dan pekerjaan disimpan rapi, aman, dan dapat dipercaya. Desainnya berdiri di atas fondasi **emerald tua** yang teduh (`#052e25`) dan aksen **teal terang** (`#00bc8c`) yang bertindak sebagai kunci menuju aksi: satu-satunya elemen yang "menyala" di layar. Seluruh sistem adalah **Operate-first**: pengguna datang untuk menginput, memverifikasi, dan mencari data; kecepatan dan keterbacaan menang atas ekspresi. Merek hidup pada presisi detail — border-kiri teal pada kartu detail, label uppercase kecil, badge status yang tegas — bukan pada dekorasi.

Kepadatan antarmuka sedang hingga tinggi (tabel padat, form bertab), mengikuti idiom AdminLTE yang sudah mapan. Sebagai arsip yang dikelola dua audiens (operator internal & perusahaan), sistem menghindari kesan "dashboard pamer": hierarki visual selalu dipimpin oleh **data**, dan warna adalah penanda semantik, bukan hiasan. Elevasi bersifat **flat by default** — permukaan datar di posisi diam, kedalaman hanya muncul sebagai respons interaksi (hover, focus, tab aktif).

**Key Characteristics:**
- Emerald tua sebagai fondasi aman + teal terang sebagai aksen aksi yang langka dan disengaja
- Permukaan flat dengan layering tone (putih di atas latar `#eef3f1` ber-nuansa mint)
- Tipografi: Plus Jakarta Sans untuk identitas & heading, Inter untuk data — dua suara yang tegas, tidak bercampur
- Radius kecil (6–12px) — terasa solid dan teruji, bukan bulat dan menyenangkan
- Bahasa visual konsisten di seluruh modul CRUD: kartu `card-header` + `card-tools`, tabel bergaris, badge status berwarna
- Anti-reference: dekorasi berlebihan, bayangan dramatis, gradien acak, dan ikon yang "menjerit" — semua menabrak etos brankas yang tenang

## Colors

Palet berpusat pada **satu keluarga teal** yang menurun dari terang ke sangat tua, plus satu aksen merah untuk peringatan/brand-name. Tone-nya cenderung hijau-biru (mint→emerald) sehingga terasa institusional namun segar.

### Primary
- **Teal Instansi** (`#00bc8c`): warna identitas dan aksi utama. Dipakai untuk tombol primary, brand "SI", icon aksi, border-kiri kartu detail, teks label uppercase, hover ring. Aksen utama yang langka dan disengaja.
- **Teal Aksi** (`#00a67d`): turunan tombol saat state solid; dipakai untuk aksen sekunder dan bayangan hover teal.
- **Teal Menengah** (`#0e7a5f`): jembatan antara teal terang dan emerald; muncul pada radial-gradient latar dashboard dan elemen penengah.
- **Teal Tua** (`#0a5c46`): ujung atas gradien sidebar; warna logo & identitas yang lebih dalam.
- **Emerald Deep** (`#052e25`): fondasi paling gelap — dasar gradien sidebar, warna kontras tertinggi dengan teal terang.

### Secondary
- **Aksen Merah** (`#e74c3c`): satu-satunya warna kedua. Dipakai untuk "Arsip" pada logo, peringatan/aksi destruktif, dan titik-titik yang perlu menarik perhatian. Jangan diperbanyak.

### Neutral
- **Ink** (`#102A43`): warna teks utama pada konten & dashboard.
- **Ink Dalam** (`#0F2233`): variasi gelap untuk judul/teks penting.
- **Muted** (`#5b6b7a`): teks sekunder, deskripsi, placeholder.
- **Muted-2** (`#64748b`): teks tersier / meta.
- **Surface Mint** (`#f7f9f8`): latar kartu & area konten putih-hijau.
- **Surface Tinted** (`#eef3f1`): latar halaman dashboard, dengan radial-gradient teal samar.
- **Border** (`#e3e9e7`): garis kartu, pemisah, border halus.
- **Danger** (`#fef2f2` / `#fecaca` / `#dc2626`): latar, border, dan teks untuk error/peringatan.

### Named Rules
**The Rarity Rule.** Teal terang `#00bc8c` adalah aksen aksi — gunakan pada ≤10% dari setiap layar. Kemunculannya yang jarang adalah poin: begitu teal menyala, pengguna tahu itu yang bisa diklik atau yang sedang aktif.
**The One-Tone Rule.** Semua permukaan arsip tetap dalam keluarga netral (putih, mint, tinted, border). Warna hijau apa pun yang bukan bagian dari skala teal di atas (mis. hijau Bootstrap `#28a745` untuk "Ada") hanya diizinkan untuk badge semantik status, bukan sebagai tone permukaan.

## Typography

**Display Font:** Plus Jakarta Sans (fallback `sans-serif`) — identitas, judul, brand.
**Body Font:** Inter (fallback `sans-serif`) — seluruh data dan antarmuka operasional.
**Label Font:** Inter, weight 700, uppercase — untuk label mikro dan header field.

**Character:** Plus Jakarta Sans yang tegas-geometris membawa otoritas institusi; Inter yang netral dan sangat terbaca membawa data. Perpaduan ini berbicara "instansi yang andal" tanpa terasa kaku atau mewah.

### Hierarchy
- **Display** (Plus Jakarta Sans, 800, `1.1rem–2rem`): brand "SI Arsip", judul besar halaman login, greeting dashboard. Dipakai hemat.
- **Headline** (Plus Jakarta Sans, 700–800, 1.5–1.6rem): `h1` di header konten ("Data Perusahaan") dan `h3.card-title`.
- **Title** (Plus Jakarta Sans, 600–700, 1rem): judul kartu, nama entitas, header section.
- **Body** (Inter, 400–600, 14–16px): data tabel, isi field, paragraf. Baris data di tabel memakai 14px.
- **Label** (Inter, 700, 11px, uppercase, `letter-spacing .4px`): label field mikro dalam kartu detail (berwarna `#00bc8c`), header kolom semantik.

### Named Rules
**The Two-Voice Rule.** Plus Jakarta Sans hanya untuk identitas & heading; Inter untuk semua data operasional. Memasukkan font ketiga, atau memakai font display untuk badan tabel, memecah kepercayaan brankas.

## Layout

Sistem mengikuti shell AdminLTE: `wrapper` > sidebar (gradien emerald) + navbar putih + `content-wrapper` (dengan `margin-top:57px` dan `min-height:calc(100vh - 57px)`). Setiap halaman CRUD mengikuti pola seragam:

1. `content-header` — `h1` judul di kiri, breadcrumb (`Home › Modul › Aktif`) di kanan.
2. `content` → `card` dengan `card-header` (judul `h3.card-title` kiri + aksi `.btn-primary.btn-sm` di `.card-tools` kanan) dan `card-body`.
3. Tabel `table-bordered table-striped` di dalam `card-body`.

Konten dashboard memakai `max-width:1460px` dengan `padding:clamp(20px,2.6vw,34px) clamp(18px,2.6vw,34px) 56px` — ruang bernapas lebih besar di layar lebar. Form perusahaan bertab (`nav-tabs`) di dalam satu `card`, tiap tab `tab-pane` berisi kartu-kartu section. Pada breakpoint `sm` ke bawah, elemen flex (mis. tab baris, tombol di header) turun menjadi kolom/`wrap`.

### Dashboard Anatomy
Dashboard adalah satu-satunya halaman yang memakai komposisi bebas (bukan pola CRUD seragam), dengan urutan kepentingan: **hero → tren pekerjaan**.

1. **Hero** (`.dash-hero`) — panel gradien `#04261f → #063b2e → #0a5c46` dengan mesh grid halus dan glow teal di kanan atas. Berisi sapaan kontekstual (pagi/siang/sore/malam + tanggal Indonesia), satu kalimat value proposition, dua aksi (solid putih + ghost), dan **dial komposisi arsip** (donut SVG 140×140, `r=58`, `stroke-width=12`) dengan legenda nilai di sampingnya. Dial hanya memakai keluarga teal + netral.
2. **Pekerjaan per Tahun** — bar chart CSS murni selebar konten (8 tahun terakhir, `YEAR(COALESCE(tgl_kontrak, tgl_selesai))` — hanya tanggal kontrak/selesai, **tanpa** fallback `created_at`), batang maksimal 64px. Nilai ditempel di atas tiap batang (`.dash-bar__value` absolut terhadap track), tahun aktif ditebalkan dengan batang lebih terang, dan baris meta menampilkan rata-rata/rentang/puncak.

Ringkasan kartu modul, daftar personil terbaru, dan grid akses cepat sengaja tidak ditampilkan — navigasi modul sudah tersedia di sidebar. Semua kartu dashboard datar saat diam (border `#e3e9e7`); bayangan hanya pada hover. Animasi masuk memakai `dashFadeUp` (12px, 0.45–0.5s) dan `barGrow` untuk batang. Breakpoint: `1199.98px` (hero jadi satu kolom), `991.98px` (chart 260px), `575.98px` (chart 178px, batang maks 40px), dan `prefers-reduced-motion` mematikan seluruh animasi.

## Elevation & Depth

**Flat by default, elevated on interaction** (hibrida). Permukaan diam-diam datar; kedalaman dikomunikasikan lewat **layering tone** — kartu putih di atas latar mint `#eef3f1`, dipisahkan garis `#e3e9e7` — bukan lewat bayangan permanen.

### Shadow Vocabulary
- **Ambient-low** (`0 1px 3px rgba(0,0,0,.05)`): kartu detail modal — bayangan paling halus, hampir tak terlihat.
- **State-focus** (`0 0 0 3px rgba(0,123,255,.25)`): ring fokus tab & elemen interaktif.
- **Active-lift** (`0 2px 6px rgba(0,123,255,.3)`): tab aktif terangkat.
- **Hover-soft** (`0 1px 4px rgba(0,188,140,.08)`): field detail saat hover, dengan border teal samar.

### Named Rules
**The Interaction-Only Rule.** Bayangan hanya muncul sebagai respons state (hover, focus, active) — tidak pernah sebagai dekorasi permanen pada kartu statis. Jika sebuah permukaan membutuhkan pemisahan visual dalam keadaan diam, gunakan layering tone + border, bukan shadow.

## Shapes

Bahasa bentuk solid dan konsisten: sudut sedang-kecil, **tidak pernah bulat penuh**.
- **12px** (`lg`): permukaan utama halaman login (kartu/surface), radius terbesar yang dipakai.
- **8px** (`md`): logo sidebar, ikon file detail, nav-link sidebar.
- **6px** (`sm`): tombol, input, field detail, border-radius kartu AdminLTE.
- **4px**: badge (`badge-ada`/`badge-tidak`), chip kecil.

Border umumnya `1px solid` dengan tone `#e3e9e7`/`#ced4da`. **Border-kiri 4px teal** pada kartu detail modal & section adalah sinyal bentuk khas: ia "menyemat" judul ke arsip dengan tegas.

## Components

### Buttons
- **Shape:** radius 6px; solid, tidak pill.
- **Primary:** `#00bc8c` + teks putih, padding `6px 14px` (tabel: `2px 8px`, font13px). Icon Font Awesome 5 mendahului teks.
- **Hover / Focus:** bertransisi halus; hover mempergelap menuju `#00a67d`; ring fokus muncul pada focus.
- **Warning (Edit):** `#ffc107` + teks gelap; dipakai untuk aksi edit baris tabel.
- **Danger (Hapus):** `#dc3545` + putih; aksi destruktif.
- **Ghost/Link:** `btn-link` untuk aksi sekunder berbasis teks (mis. "Tambah Kode - Judul KBLI baru").

### Cards / Containers
- **Corner:** 6px (AdminLTE default); **Background:** putih; **Border:** `1px #e3e9e7`.
- **Header:** `h3.card-title` (Plus Jakarta Sans) kiri, `.card-tools` kanan berisi tombol aksi (margin-kiri 5px antar tombol).
- **Shadow Strategy:** flat; hanya `ambient-low` pada kartu detail di modal.
- **Variasi khas:** `card-header` dengan `border-left:4px solid #00bc8c` + judul weight 700 — untuk kartu detail (pekerjaan, personil).

### Tables
- `table-bordered table-striped table-sm` di dalam `.table-responsive`.
- Kolom aksi `width:1` atau `width:80` di ujung kanan; tombol edit berbentuk ikon.
- Badge status: `badge-ada` (hijau `#28a745`, putih) vs `badge-tidak` (merah `#dc3545`, putih); badge resiko KBLI: `danger`/`warning`/`success`.
- Baris kosong memakai `colspan` + teks muted "Belum ada data…".

### Inputs / Fields
- **Style:** background putih, border `#ced4da`, radius 6px, teks Ink.
- **Focus:** border/highlight Bootstrap (`#007bff`, `box-shadow 0 0 0 3px rgba(0,123,255,.25)`) — pola legacy yang tersebar.
- **Dropdown cari:** Tom Select dengan wrapper Bootstrap4, dropdown `z-index:1060` agar di atas modal (z 1050).

### Tabs
- `nav-tabs` Bootstrap untuk form bertab; `tab-pane` `.show.active` sesuai `?tab=` di URL.
- Dalam modal detail, tab berbentuk kartu pil (`border-radius:.5rem`, teks 13px weight600) — aktif terisi `#007bff` dengan `active-lift`, hover ber-ring biru.

### Navigation (Sidebar)
- Gradien `linear-gradient(180deg,#052e25 0%,#0a5c46 100%)`, teks `#d9fff2`.
- **Brand:** logo 40px persegi radius12 dengan ikon archive; "SI" (teal muda) + "Arsip" (merah `#e74c3c`), Plus Jakarta Sans 800.
- Nav-link radius 6–8px, margin vertikal kecil; `.active` dan submenu terbuka diberi tone lebih terang (`rgba(0,188,140,.22)` + ring teal 1px, bukan biru bawaan AdminLTE). Navbar atas putih bersih dengan dropdown user.

### Modals (Signature Component)
Modal Bootstrap `modal-lg` dengan header (judul berikon, tombol close), body form, footer 3 tombol (Batal `secondary`, aksi utama `primary`/`success`). Modal KBLI memakai sukses-banner kecil (`alert alert-success` 1.5s) sebagai umpan balik simpan-in-place. Kartu detail di dalam modal memakai `detail-field` (label uppercase 11px teal di atas nilai weight600) dan `detail-file-item` (ikon 42px bulat-sudut dengan latar teal 12%).

## Do's and Don'ts

### Do:
- **Do** gunakan `#00bc8c` hanya untuk aksi & identitas; simpan permukaan dalam keluarga netral.
- **Do** pakai Plus Jakarta Sans untuk heading dan Inter untuk data — jangan tukar peran.
- **Do** pertahankan pola seragam `card-header` + `card-tools` + tabel `table-bordered` di setiap halaman CRUD baru.
- **Do** pakai layering tone + border untuk pemisahan statis; simpan bayangan untuk state interaktif.
- **Do** gunakan bahasa Indonesia untuk semua copy antarmuka.

### Don't:
- **Don't** tambah warna aksen baru di luar skala teal + aksen merah; badge hijau/merah Bootstrap hanya untuk status semantik.
- **Don't** memakai radius besar/pill pada tombol atau kartu — bahasa bentuknya solid dan kecil.
- **Don't** menambah bayangan permanen pada kartu statis.
- **Don't** mencampur font ketiga atau memakai font display untuk isi tabel.
- **Don't** menambahkan klaim faktual, testimoni, atau data contoh ke antarmuka tanpa konfirmasi — ini arsip data produksi.
