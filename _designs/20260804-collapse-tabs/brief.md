# Brief: Detail Pekerjaan — Tab Collapse Antara Personil & Berkas

## Objective
Ubah tampilan section "Personil" dan "Berkas Terkait" di modal Detail Pekerjaan (`#modalDetailPekerjaan` di `views/pages/pekerjaan/index.ejs`) dari layout card bertumpuk menjadi **tab/nav-pills tab-collapse** — memakai AdminLTE 3.2.0 + Bootstrap 4.6.2.

## Perubahan yang diinginkan

### Layout baru (di dalam modal-body, DI BAWAH card "Data Pekerjaan"):

1. **Nav-pills/tabs** dengan 2 tab:
   - Tab "Personil" (`#tabPersonilDetail`) — default aktif
   - Tab "Berkas Terkait" (`#tabBerkasDetail`)

2. **Tab-content** dengan pane untuk masing-masing:
   - Pane Personil: tabel personil (menggunakan `#detPersonilContainer` yang sudah ada)
   - Pane Berkas: list berkas (menggunakan markup `detail-file-list` yang sudah ada)

3. **Data Pekerjaan** tetap sebagai card biasa (diluar tab), tampil selalu.

### Data flow
- **Personil**: data masih dari `data-personil` attribute tombol trigger (JSON array). Populate via JS seperti yang sudah ada.
- **Berkas**: markup `#detKontrakStatus`, `#detRefStatus`, dsb. tetap ada di pane berkas. Populate JS tetap sama.

### CSS
- Tambah nav-pills styling untuk `#modalDetailPekerjaan`
- Tab transition via Bootstrap `.fade` + `.show`
- Sertakan `nav-pills` custom color sesuai brand: active tab pakai `bg-primary text-white`

### ID yang WAJIB dipertahankan:
- detPersonilContainer, detKontrakStatus, detRefStatus, detBastStatus, detPajakStatus, detPotongStatus
- detKontrakLink, detRefLink, detBastLink, detPajakLink, detPotongLink
- detEditLink
- Semua data-* attribute pada tombol trigger

### ID baru yang ditambahkan:
- tabPersonilDetail, tabBerkasDetail
- tabPersonilDetail-tab, tabBerkasDetail-tab

### Constraint
- Data Pekerjaan tetap visible (tidak collapsible)
- Responsive: tabs sejajar di desktop, vertikal di mobile
- Hanya ubah HTML modal + tambah CSS scoping. JS yang populate tetap sama (tidak diubah kecuali tambah logic untuk show/hide awal tab).

## File yang diubah
- `views/pages/pekerjaan/index.ejs` — modal HTML only
- `views/partials/header.ejs` — tambah CSS scoped `#modalDetailPekerjaan` untuk nav-pills
