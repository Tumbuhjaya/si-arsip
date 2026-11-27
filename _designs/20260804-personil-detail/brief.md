# Brief: Detail Personil — Redesign + Tab Pekerjaan Terkait

## Objective
Redesign the Detail Personil modal in `views/pages/personil/index.ejs` and add a new **"Pekerjaan Terkait"** tab that shows pekerjaan/jobs linked to the personil via the `pekerjaan_personil` junction table.

## Target Audience
Indonesian government admin staff managing construction/infrastructure project archives.

## Content Structure (new layout)

### 1. Modal Header (keep existing)
- `modal-header bg-primary text-white` with user icon + title "Detail Personil"
- Close button

### 2. Data Personil Section (refined)
Keep the existing card with data fields but improve styling:
- Name (bold), Alamat, KTP badge, NPWP badge, Berkas download
- Use `detail-field` pattern (label-above-value) from the pekerjaan detail modal redesign

### 3. Nav-Tabs (4 tabs, expanded)
Add **"Pekerjaan Terkait"** as a new tab alongside the existing 3:
1. **Pekerjaan Terkait** (`#tabPekerjaanDetail`) — NEW, default active
2. **Pendidikan** (`#tabPendidikanDetail`)
3. **Informal** (`#tabInformalDetail`)
4. **Sertifikat** (`#tabSertifikatDetail`)

### 4. Tab: Pekerjaan Terkait (NEW)
- Table with columns: No, Nama Pekerjaan, Dinas, Posisi Personil, Keterangan, Nilai Kontrak, Tgl. Kontrak
- Data fetched via AJAX from a new endpoint
- Each row shows the personil's role (posisi, keterangan) in that pekerjaan
- Empty state: "Belum ada pekerjaan terkait"
- Keterangan rendered as colored badge (same pattern as pekerjaan detail)

### 5. Existing Tabs (Pendidikan, Informal, Sertifikat)
Keep as-is with existing AJAX endpoints and rendering logic.

## New Backend Endpoint Required

### `GET /personil/api/pekerjaan/:id`
Returns JSON array of pekerjaan linked to personil ID via `pekerjaan_personil`.

Query logic:
```sql
SELECT p.id, p.nama, d.nama AS nama_dinas, pp.posisi, pp.keterangan,
       p.nilai, DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
FROM pekerjaan_personil pp
JOIN pekerjaan p ON pp.id_pekerjaan = p.id
LEFT JOIN dinas d ON p.id_dinas = d.id
WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
ORDER BY p.id DESC
```

Add this endpoint to `routes/personil.js`.

## Files to Modify

### `routes/personil.js`
Add new API endpoint `GET /personil/api/pekerjaan/:id` BEFORE the existing API endpoints (line ~400).

### `views/pages/personil/index.ejs`
1. Replace the modal HTML (lines 106-227) with new tabbed layout
2. Add "Pekerjaan Terkait" tab + table structure
3. Update JS: add `fetchPekerjaan(id)` AJAX call + `renderPekerjaan(data)` function
4. Add the new tab to the nav-tabs
5. Preserve ALL existing IDs: detailNama, detailAlamat, detailKtp, detailNpwp, detailBerkas, detailBerkasLink, detailBerkasText, detailEditLink, detailTbodyPendidikan, detailTbodyInformal, detailTbodySertifikat, detailTabPendidikan, detailTabInformal, detailTabSertifikat, detailContentPendidikan, detailContentInformal, detailContentSertifikat, detailTabs

### `views/partials/header.ejs`
Add scoped CSS for `#modalDetailPersonil` (similar to the pekerjaan modal design).

## Design Tokens (from existing project)
- AdminLTE 3.2.0 + Bootstrap 4.6.2
- Brand: green `#00bc8c`, red `#e74c3c`
- Source Sans Pro font
- Badge colors: success `#28a745` (Ada), secondary `#6c757d` (Tidak)
- Modal: `bg-primary` header, `bg-light` card headers
- Keterangan badges: success (Asli), warning (Super), danger (KW)
- Detail-field pattern: label-above-value with teal accent
- Nav-tabs: existing `.detail-tabs` CSS from header.ejs for consistency

## Key Constraints
- Bootstrap 4 nav-pills/nav-tabs convention
- All existing IDs preserved exactly
- AJAX endpoints must return JSON arrays
- Empty states for tables with "Belum ada data" message
- Responsive layout
- Indonesian language for all UI text
