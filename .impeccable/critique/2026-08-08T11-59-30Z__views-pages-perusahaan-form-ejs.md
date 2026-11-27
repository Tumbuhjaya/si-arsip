---
target: views/pages/perusahaan/form.ejs
total_score: 15
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 2
timestamp: 2026-08-08T11-59-30Z
slug: views-pages-perusahaan-form-ejs
---
# Design Critique: Halaman Form Perusahaan (`views/pages/perusahaan/form.ejs`)

**Method:** dual-agent (A: design review · B: detector scan) — target `views-pages-perusahaan-form-ejs`, Operate surface (admin CRUD), bahasa Indonesia.

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 1 | "Simpan" redirect ke list tanpa sinyal sukses; edit NIB no-op senyap; upload file NIB kontrol mati |
| 2 | Match System / Real World | 2 | Istilah domain benar, tapi baris sub-klasifikasi muncul di tab Akta; dua metafora input NIB |
| 3 | User Control and Freedom | 2 | Hapus baris 1-klik tanpa konfirmasi/undo; "Simpan" KBLI me-reload & membuang edit form |
| 4 | Consistency and Standards | 1 | 5 pola persistensi beda di satu halaman; biru Bootstrap berdampingan badge teal inline |
| 5 | Error Prevention | 1 | "Simpan" soft-delete+reinsert semua baris; error re-render menghilangkan existingAkta (risiko kehilangan data permanen) |
| 6 | Recognition Rather Than Recall | 2 | Baris pending vs committed tak bisa dibedakan; alur 2-langkah NIB→KBLI tak dijelaskan |
| 7 | Flexibility and Efficiency | 2 | "Simpan dan Input Lagi" + Tom Select efisien; "Simpan" utama reload per baris, tanpa shortcut |
| 8 | Aesthetic and Minimalist Design | 2 | Rapi tapi generik; card bersarang putih-di-putih; h5 redundan; card 1-field |
| 9 | Error Recovery | 1 | `alert()` mentah ×12 padahal SweetAlert2 global; gagal simpan kembali ke tab default & tanpa data |
| 10 | Help and Documentation | 1 | Alur 2-langkah, arti "Simpan", dan validasi inline tak ada |
| **Total** | | **15/40** | **Poor — overhaul besar diperlukan** |

## Design Specificity Verdict

**LLM assessment:** Halaman ~95% scaffolding AdminLTE3/Bootstrap4 generik. Design system "The Trusted Vault" (teal `#00bc8c` sebagai kunci aksi yang langka, Plus Jakarta Sans/Inter, flat layering, micro-label teal uppercase) **nyaris tidak hadir** — satu-satunya teal adalah3 badge "Lihat" inline; tab, tombol primary, focus ring, dan icon memakai biru Bootstrap default; body type masih Source Sans Pro. Shell sidebar bilang "vault", isi konten bilang "admin generik". Spesifisitas domain hidup di model data (NIB→KBLI parent/child, badge resiko, kode KBLI) — bukan di bahasa visualnya. **Spesifik secara substansi, generik secara bentuk.**

**Deterministic scan (`detect.mjs`):** exit code 2, 5 temuan `design-system-color` (semua advisory). 3 di antaranya *false positive* (shorthand `#fff` ≡ `#ffffff` yang ter-dokumentasi; detector tak menormalisasi hex3-vs6-karakter). 2 temuan nyata tapi trivial (`#dee2e6` di luar palet; fix: ganti `#e3e9e7`/`#ced4da`). **Temuan manusia paling berharga di baliknya:** 3 salinan inline badge "Lihat" (`background-color:#00bc8c;color:#fff;...` pada baris158/202/298) adalah replikasi byte-untuk-byte dari `.badge-success` AdminLTE — yang `$success`-nya memang `#00bc8c`. Detector tak bisa melihat duplikasi class; ini justru yang perlu diperbaiki (DRY).

**Visual overlays:** tidak tersedia — semua route di belakang auth session; tanpa kredensial, rendering halaman tidak mungkin secara headless. Fallback: CLI scan di atas.

## Overall Impression

Formulir ini padat berfungsi dan data-model-nya cerdas (NIB→KBLI, badge resiko, tanggal Indonesia), tapi dibangun di atas5 model persistensi berbeda dan pola interaksi generik yang tidak memihak siapa pun — terutama operator yang menaruh dokumen legal produksi. Masalah terbesarnya bukan visual, melainkan **kepercayaan**: tombol "Simpan" adalah soft-delete-lalu-reinsert tanpa konfirmasi, dan kegagalan validasi bisa menghapus akta secara permanen. Peluang terbesar: satukan pola simpan + beri umpan balik yang jujur pada momen berisiko tinggi.

## What's Working

1. **"Simpan dan Input Lagi" + banner sukses in-modal** (baris479, `kblSimpanOk`) — pola batch-entry yang tepat: modal tetap terbuka, field direset, "KBLI berhasil disimpan" berkedip, fokus kembali.
2. **Empty states Indonesia yang actionable** — "Input NIB" memberi satu CTA jelas; "Belum ada data. Klik 'Tambah'…" jujur dan bertindak.
3. **Tampilan resiko KBLI berbasis domain** — badge Tinggi=danger/Menengah=warning/Rendah=success membuat profil resiko ter-scan, dan pemformatan tanggal "Berlaku Seumur Hidup" menghormati prinsip kelengkapan terlacak.

## Priority Issues

### P0-1 — "Simpan" adalah rewrite destruktif tanpa konfirmasi; error re-render memperparahnya
- **What:** "Simpan" menjalankan `UPDATE … SET deleted_at = NOW()` lalu re-insert dari hidden inputs untuk akta & sub-klasifikasi (routes91–94,220–223); error re-render menghilangkan `existingAkta`/`existingNib`/`kbliList` (routes552,586,609).
- **Why:** kegagalan validasi mengosongkan tabel akta secara visual; user yang hanya memperbaiki nama lalu submit ulang **permanen menghapus akta perusahaan**.
- **Fix:** kirim dataset existing lengkap di setiap error re-render; konfirmasi dengan ringkasan "yang akan berubah" sebelum Simpan, atau beralih ke write per-record.
- **Command:** `/impeccable audit` (audit jalur Simpan untuk semantik rewrite destruktif & kehilangan data saat error).

### P0-2 — Tab SBU tak bisa menampilkan data yang diklaim dikelolanya
- **What:** "Tambah" pada tab SBU (baris130) POST ke `/perusahaan/tambah-ijin` yang insert ke `perusahaan_sbu` (route431–439), tapi halaman form hanya merender `perusahaan_sub_klasifikasi` + data session; fallback `(d.jenis_dokumen || 'akta_perusahaan')` (baris288) melempar semua baris sub-klasifikasi ke tab **Akta**.
- **Why:** operator melihat "Belum ada data" di tab SBU padahal record-nya ada di tab Akta; SBU yang ditambah lewat tombol sendiri tak pernah muncul. Tab adalah cermin, bukan permukaan.
- **Fix:** baca `perusahaan_sbu` di halaman form; beri `jenis_dokumen` nyata pada baris sub-klasifikasi; hapus fallback `|| 'akta_perusahaan'`.
- **Command:** `/impeccable layout` (telusuri kemana tiap tab mem-persist & me-render; buat tombol Tambah mendarat di tempat record akan terlihat).

### P1-3 — Modal NIB punya upload mati dan edit no-op senyap
- **What:** file input (baris372–376) tanpa `name`, di luar `<form>`, dan `simpanNIB()` hanya append hidden inputs — file terpilih tak pernah dikirim. Edit NIB (baris206) lewat `/edit/:id` di mana `saveNibPerusahaan` return awal bila NIB sudah ada (route150–156) — mengedit nomor NIB = no-op senyap.
- **Why:** user percaya sudah upload/edit dokumen produksi; arsip diam-diam tetap salah.
- **Fix:** beri `name` pada input + tangani di route (atau append File di `simpanNIB`); arahkan Edit-NIB ke jalur update `tambah-ijin` yang benar-benar mem-persist.
- **Command:** `/impeccable harden` (verifikasi modal NIB benar-benar bisa upload dokumen & persist nomor yang diedit).

### P1-4 — KBLI "Simpan" me-reload penuh halaman dan membuang edit form yang belum tersimpan
- **What:** `simpanKBLI` fetch lalu `keTabNib()` → `window.location.href` (baris604–611) — reload penuh tiap simpan KBLI.
- **Why:** edit di form raksasa (nama perusahaan, hapus baris tersusun) hilang senyap + posisi scroll hilang.
- **Fix:** pola in-place "Simpan dan Input Lagi" sudah terbukti — "Simpan" utama harus mengupdate tabel via AJAX, bukan navigasi.
- **Command:** `/impeccable distill` (buat tambah/edit KBLI update tabel di tempat tanpa navigasi halaman).

### P2-5 — Hapus destruktif 1-klik & Simpan berisiko tinggi tanpa konfirmasi
- **What:** tombol hapus baris (baris172,316) menghapus `<tr>` instan via handler 801–803 — tanpa SweetAlert2 confirm (helper sudah global), tanpa undo, tanpa indikator bahwa penghapusan baru tersusun sampai "Simpan".
- **Why:** di arsip dokumen legal produksi, satu misklik menghapus record dari set-simpan; committed vs tersusun tak bisa dibedakan.
- **Fix:** konfirmasi dengan helper `confirmDelete` yang ada; dan/atau banner sticky "3 perubahan belum disimpan".
- **Command:** `/impeccable polish` (konfirmasi + indikator perubahan-tersusun yang terlihat untuk aksi tabel destruktif).

## Persona Red Flags

**Alex (power user, menambah3 baris KBLI):** menemukan "Simpan dan Input Lagi" pada akhirnya, tapi jalur "Simpan" default me-reload seluruh halaman per baris (baris604–611); jika ia mengedit nama perusahaan dulu, edit itu terhapus senyap. Tak bisa membedakan baris committed vs session-pending (keduanya identik, baris20–34). Tidak ada akselerator; select resiko/status butuh mouse.

**Jordan (pemula, "Tambah Perusahaan"):** melihat satu field "Nama Perusahaan" lalu lima tab nyaris kosong. Di tab NIB ia klik "Input NIB", pilih PDF untuk kolom dokumen (baris372–376) — file itu **dibuang senyap** — dan "Simpan" membuat perusahaan lalu melemparnya ke list. Untuk menambah KBLI ia harus buka ulang record di Edit. Alur "Tambah Perusahaan" diam-diam jadi dua-langkah save-then-edit tanpa panduan.

**Operator sibuk (melengkapi record yang ada):** membuka tab SBU Konstruksi dan melihat "Belum ada data" padahal perusahaan punya sub-klasifikasi (dirender di tab Akta, baris288). Ia klik "Tambah", isi, simpan, kembali ke `?tab=sbu_konstruksi` — tetap kosong, karena record masuk `perusahaan_sbu` yang tak pernah dibaca halaman. Tak bisa tahu: sistem rusak atau data hilang? Dan "Simpan" yang akhirnya ia tekan adalah delete-and-reinsert dari semua hal lain di halaman.

## Minor Observations

- Tom Select dimuat dua kali: `form.ejs` baris5–6 dan `footer.ejs` baris18–19.
- "Resiko" bukan baku Bahasa Indonesia ("risiko").
- Modal kurang `aria-labelledby`/`aria-describedby` (baris355,391); edit NIB memakai interpolasi `onclick` inline (baris206) — rapuh & inkonsisten.
- KBLI punya Edit tapi tanpa Delete; NIB tanpa delete maupun jalur instance kedua — sekali salah input, permanen dari UI.
- `alert()` dipakai ~12× padahal app sudah punya SweetAlert2 global + helper `confirmDelete`.
- Card "Data Perusahaan" satu field selebar penuh — puncak form terasa halaman kosong.
- Status KBLI ("Telah Terverifikasi"/"Belum") — sinyal kelengkapan terkuat — tampil sebagai teks polos tanpa badge, sementara resiko dapat badge warna.
- `pending*` session hanya dibersihkan saat sukses simpan; alur gagal/ditinggalkan membuat data tertinggal dan **tercampur antar-perusahaan** berikutnya.
- Error re-render juga menghilangkan `tab` query — gagal simpan di tab NIB muncul kembali di Akta.

## Questions to Consider

1. Jika tab SBU tak bisa menampilkan apa yang dibuat tombol "Tambah"-nya sendiri, apakah card 5-tab masih IA yang tepat — atau form ini lima halaman yang dilas jadi satu dengan tiga model persistensi?
2. Modal KBLI sudah bicara langsung ke server — lalu kenapa menambah KBLI masih butuh perusahaan & NIB disimpan dulu, memaksa full form submit + reload di antaranya?
3. Dokumen mana yang jadi kebenaran produk: DESIGN.md "Trusted Vault" (teal, flat, two-voice) atau halaman yang terkirim (biru AdminLTE, Source Sans Pro)? Mereka kini mendeskripsikan dua produk berbeda dengan nama yang sama.
4. Saat "Simpan" diimplementasikan sebagai delete-then-reinsert dari hidden inputs, apa definisi sebenarnya dari *tersimpan* — dan maukah Anda mempercayakan mekanisme yang sama pada data produksi Anda sendiri?
