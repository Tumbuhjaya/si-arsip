# Design Brief: Pekerjaan Detail Modal Redesign

## Objective
Redesign the Detail Pekerjaan modal (`#modalDetailPekerjaan`) in `views/pages/pekerjaan/index.ejs` to be more visually polished and informative while staying within the existing AdminLTE/Bootstrap 4.6 framework. The modal currently works but looks plain — improve visual hierarchy, spacing, and file status presentation.

## Target Audience
Indonesian government admin staff managing construction/infrastructure project archives. They are comfortable with admin dashboards.

## Aesthetic Direction
**Clean professional** with subtle visual enhancements:
- Keep the AdminLTE/Bootstrap 4.6 look and feel (card-based sections)
- Improve vertical rhythm and spacing between data points
- Make file status section more visually distinct (currently flat table)
- Use the existing brand palette: teal `#00bc8c`, red `#e74c3c`
- Use existing badge patterns: `badge-success` (green) / `badge-secondary` (gray)

## Content Structure (same data, better layout)
1. **Modal Header**: Keep `bg-primary` with briefcase icon + title + edit button
2. **Info Section** ("Data Pekerjaan"): Two-column grid with label-value pairs; improve spacing and visual weight
3. **Uraian Section**: Block text with light background box
4. **Berkas Terkait Section**: Replace flat table with card-style file items showing icon, name, status badge, and download button
5. **Modal Footer**: Tutup + Edit buttons

## Typography Direction
- Keep Source Sans Pro (from Google Fonts CDN, already loaded)
- Section headers: `h6` with icon (existing pattern)
- Data labels: `<strong>` with consistent `mb-2` spacing
- Uraian: pre-line style for multi-line text

## Color Direction
- Keep existing: `bg-primary` (header), `bg-light` (card headers)
- File status badges: `badge-success` for "Ada", `badge-secondary` for "Tidak" (existing)
- Download buttons: `btn-info btn-xs` (existing pattern)
- Keep the z-index: `z-index:1055` on modal

## Output Path
Modify the existing file: `C:\laragon\www\siarsip\views\pages\pejabat\index.ejs`

## Key Constraints
- Must use AdminLTE/Bootstrap 4 classes only (no external CSS)
- Must keep all existing `id` attributes (detNama, detDinas, detSubKlasifikasi, detPerusahaan, detNilai, detNoKontrak, detTglKontrak, detTglSelesai, detUraian, detKontrakStatus, detRefStatus, detBastStatus, detPajakStatus, detPotongStatus, detKontrakLink, detRefLink, detBastLink, detPajakLink, detPotongLink, detEditLink)
- Must keep the same data attributes on the trigger buttons
- Must keep the same JS populating logic
- Indonesian language for all UI text
- File upload fields in the form (Berkas/Kontrak/Referensi/BAST/Setor Pajak/Bukti Potong) — same files, same status logic
- Keep responsive: works on both desktop and mobile
- Inline styles should be minimal, prefer Bootstrap utility classes

## Specific Visual Improvements
1. **Header**: Add edit button IN the header (next to close button) with `btn-warning btn-sm` for quick access
2. **Info card**: Add subtle left border accent on card-header, or use a cleaner label-value layout with alternating subtle backgrounds
3. **File/Berkas section**: Replace the flat table with a cleaner file item list — each file as a card-like row with:
   - File type icon (e.g., `fas fa-file-pdf`, `fas fa-file-alt`, etc.)
   - File name (the label)
   - Status badge
   - Download button (always visible but styled consistently)
4. **Uraian block**: Keep it but add a subtle background panel
5. **Footer**: Keep Tutup + Edit

## Image Needs
None — all icons are Font Awesome (already loaded).
