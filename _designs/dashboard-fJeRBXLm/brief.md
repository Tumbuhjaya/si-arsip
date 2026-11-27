# Dashboard Redesign — SI Arsip

## Objective
Redesign the main dashboard page (`views/pages/dashboard.ejs`) for the SI Arsip (Sistem Informasi Arsip) application. This is the first page users see after login. It must feel modern, welcoming, and informative — matching the premium aesthetic already established by the login page (`views/pages/login.ejs`).

**This is a real application page**, not a mockup. Output the complete EJS template to:
`C:\laragon\www\siarsip\views\pages\dashboard.ejs`

## Target Audience
Government/institutional staff managing digital archives. The UI must be clear and professional while feeling modern.

## Existing Layout Shell (MUST be preserved)
The dashboard uses the AdminLTE 3.2 layout shell. The EJS file must begin and end with these includes:
```ejs
<%- include('../partials/header') %>
<%- include('../partials/navbar') %>
<%- include('../partials/sidebar') %>

<!-- Content Wrapper -->
<div class="content-wrapper">
  ... DASHBOARD CONTENT HERE ...
</div>

<%- include('../partials/footer') %>
```

The `content-wrapper` div is already styled with `margin-top: 57px` and `min-height: calc(100vh - 57px)` in the header partial. The page must work within this existing AdminLTE3 layout structure.

## Data Available (from Express route)
The EJS template receives `counts` object with these keys:
- `counts.dinas` — Data Dinas (organizations)
- `counts.personil` — Data Personil (personnel)
- `counts.klasifikasi` — Klasifikasi (classifications)
- `counts.subKlasifikasi` — Sub Klasifikasi (sub-classifications)
- `counts.perusahaan` — Perusahaan (companies)
- `counts.jurusan` — Jurusan (departments)
- `counts.universitas` — Universitas (universities)
- `counts.kualifikasi` — Kualifikasi SKA (certifications)

All counts are numbers. Access pattern: `typeof counts.X !== 'undefined' ? counts.X : 0`

## Links (MUST be preserved)
Each stat card links to its respective page:
- /dinas, /personil, /klasifikasi, /sub-klasifikasi, /perusahaan, /jurusan, /universitas, /kualifikasi-ska

## Aesthetic Direction
The login page establishes a premium, modern design language. The dashboard MUST match it. Key elements:

### Color Palette (from login CSS variables)
```css
--teal:        #00bc8c;
--teal-bright: #00a67d;
--teal-mid:    #0e7a5f;
--teal-dark:   #0a5c46;
--teal-deep:   #052e25;
--red:         #e74c3c;
--ink:         #102A43;
--ink-deep:    #0F2233;
--muted:       #5b6b7a;
--muted-2:     #64748b;
--surface:     #f7f9f8;
--border:      #e3e9e7;
```

### Typography
- Display: `'Plus Jakarta Sans', sans-serif` — for headings, numbers
- Body: `'Inter', sans-serif` — for labels, descriptions

### Design Language
- Border-radius: 12-16px on cards
- Shadows: soft, layered (e.g., `0 1px 3px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.04)`)
- Gradient accents: teal gradient on important elements
- Glass-morphism hints: subtle background with slight transparency where appropriate
- Transitions: 0.2s ease on hover states
- Spacing: generous padding, clean whitespace

### Google Fonts to load (in this page's inline <style>, since header.ejs uses Source Sans Pro):
The header partial loads Source Sans Pro. We should ADD our fonts via a link tag at the very top of the page BEFORE the header include, or define them in the inline <style> block. Since the header.ejs already handles <head>, we can add a <style> block after the content-wrapper that uses @font-face or just use CSS variables with the fonts loaded via the header's <head>. Actually — the header.ejs handles the full <head> and <body> opening. The dashboard.ejs content goes INSIDE the body.

**Solution**: Add a `<link>` tag for Google Fonts (Plus Jakarta Sans + Inter) directly after the first header include, or define the font family stack using system fonts as fallback since the login page already loads these fonts via Google Fonts. Actually — for the dashboard, since it's the main app shell, we should add the Google Fonts link to the header.ejs `<head>` section. BUT we should NOT modify header.ejs in this design — so instead, include a `<style>` block at the top of the dashboard content that defines @import or uses the font stack.

**Practical approach**: Since header.ejs already loads Source Sans Pro and AdminLTE CSS, and we can't change header.ejs, define all dashboard-specific styles in a `<style>` block at the top of the dashboard content section. Use `@import` for Google Fonts inside that style block. The font definitions override AdminLTE's Source Sans Pro for dashboard content only.

## Content Structure

### 1. Welcome Section
A welcoming greeting banner at the top — teal gradient background with white text, showing "Selamat Datang, {username}" (use `user.nama_lengkap`), plus a brief subtitle. This adds a personal touch that's currently missing.

### 2. Quick Stats Grid (8 cards, 2 rows × 4 columns)
Replace the AdminLTE `small-box` cards with custom-styled cards that match the login aesthetic. Each card:
- White background, 16px border-radius, soft shadow
- Top accent line (different color per category)
- Large number in Plus Jakarta Sans (count), with teal or accent color
- Label below in Inter (the category name)
- Icon on the left or right side in a subtle colored circle
- Hover effect: slight lift + deeper shadow
- Link: entire card clickable to the respective page

**Color assignments** (keep existing AdminLTE colors but refined):
1. Dinas — Teal (#00bc8c)
2. Personil — Emerald green (#10b981)
3. Klasifikasi — Blue (#3b82f6)
4. Sub Klasifikasi — Indigo (#6366f1)
5. Perusahaan — Amber (#f59e0b)
6. Jurusan — Rose (#f43f5e)
7. Universitas — Purple (#8b5cf6)
8. Kualifikasi SKA — Cyan (#06b6d4)

### 3. Quick Navigation Section (optional but recommended)
A small "Akses Cepat" section below the stats, showing the sidebar navigation items as horizontal clickable chips/pills for quick access. This reinforces navigation.

## Constraints
- The page MUST use EJS syntax (not plain HTML)
- All 8 stat cards with their counts and links must be preserved
- Must be responsive: 4 columns on desktop, 2 on tablet, 1 on mobile
- All styles should be in a `<style>` block within the page (inline, not external CSS)
- Do NOT modify header.ejs, navbar.ejs, sidebar.ejs, or footer.ejs
- The page must work within the AdminLTE 3.2 layout (sidebar-mini, navbar-fixed)
- Content inside `<div class="content-wrapper">` only
- Add a small `<script>` block at the bottom (before footer include) if needed for any JS interactions (e.g., greeting time logic)
- Keep the `#back-to-top` button from footer.ejs working (no conflicts)
- Use Font Awesome 5.15.4 icons (already loaded by header.ejs)
- The existing AdminLTE CSS and Bootstrap 4 classes are available — use them where they help, but don't be constrained by them
- Do NOT load any additional CDN resources except Google Fonts (via @import in style block)

## Image Needs
None — all visuals are CSS-only (icons, gradients, shadows, shapes). No images needed.

## Known AdminLTE Classes Available
- Grid: `container-fluid`, `row`, `col-lg-*`, `col-md-*`, `col-sm-*`, `col-*`
- Cards: `card`, `card-header`, `card-body`
- Utilities: `text-center`, `mb-*`, `mt-*`, `p-*`, `shadow-*`
- The content-wrapper is already styled — work within it

## Output
Write the complete EJS file to:
`C:\laragon\www\siarsip\views\pages\dashboard.ejs`
