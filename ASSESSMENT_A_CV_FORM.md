# Assessment A — Design Review: CV Pekerjaan Form (`views/pages/cv/form.ejs`)

---

## 1. Design Specificity Verdict

**Verdict: ⚠️ Generic AdminLTE — Not Authored for SI Arsip**

The form follows Bootstrap 4 / AdminLTE patterns faithfully but carries **zero SI Arsip design DNA**. It looks like any default AdminLTE CRUD form. Specific failures:

- **Typography**: Uses `Source Sans Pro` (from global header) for body copy — DESIGN.md mandates **Inter** for all operational data. Page title `h1` uses default Bootstrap styling, not **Plus Jakarta Sans 800**.
- **Color**: Primary button correctly inherits overridden `.btn-primary` → `#00bc8c` (good), but form controls use Bootstrap blue focus rings (`#007bff` via `.form-control:focus` in header.css line 477-479) instead of teal focus rings (`rgba(0,188,140,.5)`).
- **Card**: Standard `card` with border `#e3e9e7` — missing the **4px teal left-border** on `card-header` that marks SI Arsip detail/section cards (DESIGN.md §Components → Cards: "border-left:4px solid #00bc8c").
- **Labels**: Plain `<label>` — missing **Label voice** (Inter 700, 11px, uppercase, letter-spacing .4px, color `#00bc8c`) per DESIGN.md §Typography Hierarchy.
- **Multi-selects**: Tom Select initialized with default Bootstrap 4 theme — no brand styling (placeholder text, selected pills, dropdown items).
- **Spacing**: Relies on Bootstrap `form-group` / `row` / `col` gutter defaults — no SI Arsip spacing scale (xs/sm/md/lg = 4/8/16/24px) applied intentionally.

**Conclusion**: The form is *functionally complete* but *design-anonymous*. An operator could not identify this as "SI Arsip" by sight alone.

---

## 2. Nielsen's 10 Heuristics (Score 0–4)

| # | Heuristic | Score | Evidence |
|---|-----------|-------|----------|
| 1 | Visibility of System Status | **2** | No inline validation feedback; submit is only signal. Tom Select shows selected chips but no "saving…" state. |
| 2 | Match Between System & Real World | **3** | Labels in Indonesian ("Nama Pekerjaan", "Ijin Usaha", "Lokasi") — domain-appropriate. Optgroup labels ("SBU Konstruksi", "Provinsi X") mirror regulations. |
| 3 | User Control & Freedom | **2** | No "Batal" button alongside "Simpan" — only "Kembali" link (navigation, not form reset). No undo after submit. |
| 4 | Consistency & Standards | **2** | Inconsistent with SI Arsip design system (see §1). Internally consistent with AdminLTE pattern. |
| 5 | Error Prevention | **1** | Required only on `nama_pekerjaan`. No client-side validation for multi-selects (business rule: at least one sub_klasifikasi? lokasi?). No duplicate detection. |
| 6 | Recognition Rather Than Recall | **2** | Multi-selects with 5–6 optgroups each — heavy recall burden. No search hint, no "recently used", no grouping count. Tom Select search helps but placeholder only. |
| 7 | Flexibility & Efficiency of Use | **2** | Power-user affordances absent: no keyboard shortcuts, no bulk-select (Shift/Ctrl), no "Select All per Group", no default pre-fill from last entry. |
| 8 | Aesthetic & Minimalist Design | **2** | Dense, utilitarian. No visual hierarchy beyond Bootstrap defaults. Teal used only on primary button (≤10% rule met by accident). |
| 9 | Help Users Recognize, Diagnose, Recover from Errors | **1** | Server-side error only renders as `alert alert-danger` at top — no field-level inline errors, no scroll-to-field, no Tom Select error styling. |
|10 | Help & Documentation | **0** | No inline help, no tooltips for "Ijin Usaha" categories, no "?" icons, no link to classification guide. |

**Average: 1.9 / 4** — Below threshold for operate-first interface.

---

## 3. Cognitive Load Checklist (8 Items)

| # | Check | Pass/Fail | Notes |
|---|-------|-----------|-------|
| 1 | **Single primary action per view** | ⚠️ Partial | "Simpan" is primary; "Kembali" styled as secondary button (good), but no visual distinction from destructive actions elsewhere. |
| 2 | **Progressive disclosure** | ❌ Fail | All 4 field groups visible at once. Sub_klasifikasi + Lokasi each 100+ options — should be collapsible or stepped. |
| 3 | **Chunking / Grouping** | ⚠️ Partial | Fields grouped by row (Dinas|Perusahaan), but multi-selects unchunked — 5 optgroups × ~20 items each = wall of options. |
| 4 | **Default values / Smart defaults** | ❌ Fail | No defaults. `id_dinas` / `id_perusahaan` could default to user's dinas/perusahaan. Last-used sub_klasifikasi not remembered. |
| 5 | **Inline validation (prevent errors)** | ❌ Fail | Only `required` on textarea. No client-side checks for multi-select min-count, format, duplicates. |
| 6 | **Clear affordances** | ⚠️ Partial | Tom Select pills signal "multi" but placeholder text "Pilih Ijin Usaha" disappears on focus — no persistent hint. |
| 7 | **Minimize modes** | ✅ Pass | Single mode (create/edit). No tabbed sub-forms, no modal steps. |
| 8 | **Undo / Recovery** | ❌ Fail | No draft autosave, no "Kembali" confirmation if dirty, no undo toast after submit. |

**Failures: 5/8** — High cognitive load for operators doing repetitive entry.

---

## 4. Operate Mode Principles

| Principle | Assessment |
|-----------|------------|
| **Familiarity** | Uses AdminLTE patterns operators know (card, form-group, Tom Select) — ✅ |
| **Consistency** | **Fails** SI Arsip internal consistency: label voice, card border-left, focus rings, typography, spacing scale all diverge from design system. |
| **Standard Affordances** | Tom Select provides search + multi-select + pills — standard and learned. But no keyboard shortcuts (Enter to save, Esc to cancel) — ❌ for power users. |
| **Density with Breathing Room** | Form is dense (4 sections stacked). No `clamp(20px,3vw,36px)` page padding per DESIGN.md §Layout. Card body uses Bootstrap defaults. |
| **Data-First Hierarchy** | Labels and inputs equal weight. No visual priority for required field (`nama_pekerjaan`). Teal only on submit button. |

---

## 5. DESIGN.md Rule Compliance

| Rule | Status | Details |
|------|--------|---------|
| **Teal Rarity Rule** (≤10% per screen) | ✅ Pass (accidental) | Only primary button uses `#00bc8c`. But this is *under-use* — teal should mark *active/key* elements (required field label, focus ring, card border-left). |
| **Two-Voice Rule** (Plus Jakarta Sans → headings, Inter → data) | ❌ Fail | Page `h1` uses default font (Source Sans Pro from header). Labels use default. Body uses Source Sans Pro. |
| **Interaction-Only Shadows** | ⚠️ N/A | No shadows used (flat by default) — compliant by omission. But hover/focus states on fields use Bootstrap blue shadow, not teal `hover-soft` (`rgba(0,188,140,.08)`). |
| **Flat by Default** | ✅ Pass | Card is flat, no permanent shadow. |
| **One-Tone Rule** (no non-teal greens except status badges) | ✅ Pass | No rogue greens. |
| **Border-Left 4px Teal on Section Cards** | ❌ Fail | `card-header` has no left border. |
| **Label Voice** (Inter 700, 11px, uppercase, LS .4px, `#00bc8c`) | ❌ Fail | Labels are plain `<label>` ~14px normal weight, ink color. |
| **Input Focus Ring** (teal `rgba(0,188,140,.25)`) | ❌ Fail | Uses Bootstrap blue `rgba(0,123,255,.25)`. |

---

## 6. Strengths (2–3)

1. **Tom Select Integration** — Properly initialized for all 4 selects with plugins (`remove_button`, `clear_button`), placeholders, `maxOptions: 200`. Multi-select UX is solid for high-option-count fields.
2. **Optgroup Structure** — Sub_klasifikasi and Lokasi optgroups reflect real regulatory hierarchy (Master/NIB/KLBI/SBU; Nasional/Provinsi/Kabupaten). Domain-correct grouping reduces search time.
3. **Server-Side Edit/Create Unification** — Single form handles both modes via `<%= cv ? ... %>`, with selected values pre-populated correctly for all field types (including multi-select arrays).

---

## 7. Priority Issues (P0–P3) with Concrete Fixes

| Priority | Issue | Concrete Fix |
|----------|-------|--------------|
| **P0** | **Focus rings use Bootstrap blue, not SI Arsip teal** | In `form.ejs` inline script or a shared CSS: override `.form-control:focus`, `.ts-control:focus`, `.ts-dropdown .active` to use `rgba(0,188,140,.25)` ring + `rgba(0,188,140,.5)` border. |
| **P0** | **No field-level validation / error mapping** | Add client-side validation: (a) `nama_pekerjaan` min 5 chars, (b) `sub_klasifikasi` at least 1 selected, (c) `lokasi` at least 1 selected. On submit, scroll to first invalid, add `.is-invalid` to field + Tom Select control, show `.invalid-feedback` under each. |
| **P1** | **Typography violates Two-Voice Rule** | Add to `form.ejs` `<style>` block: `h1 { font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; } label { font-family: 'Inter', sans-serif; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; color: #00bc8c; margin-bottom: 6px; }` Ensure Inter is loaded (already in header). |
| **P1** | **Card missing 4px teal left border (section card signature)** | Add to card: `<div class="card" style="border-left: 4px solid #00bc8c;">` or CSS `.cv-form-card { border-left: 4px solid #00bc8c; }` on wrapper. |
| **P1** | **Multi-selects unchunked — cognitive overload** | Wrap each multi-select in collapsible card: `<div class="card mb-3"><div class="card-header py-2" data-toggle="collapse" data-target="#subKlasifikasiCollapse">Ijin Usaha <small class="float-right">(<span id="skCount">0</span> dipilih)</small></div><div class="collapse show" id="subKlasifikasiCollapse"><div class="card-body p-0">[select here]</div></div></div>` Tom Select `onChange` updates count badge. |
| **P2** | **No smart defaults / last-used memory** | In controller: pass `default_dinas = user.dinas_id`, `default_perusahaan = last_perusahaan_id`. In form: pre-select if `!cv && default`. For multi-selects, store last 5 used per user in session, pre-check on create. |
| **P2** | **No keyboard shortcuts (Enter=Save, Esc=Cancel)** | Add: `document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) document.querySelector('button[type=submit]').click(); if (e.key === 'Escape') window.location.href = '/cv'; });` |
| **P3** | **Placeholder disappears on focus — no persistent hint** | Tom Select: `placeholder: 'Pilih Ijin Usaha (minimal 1)'` and add static help text below: `<small class="form-text text-muted">Pilih minimal 1. Ketik untuk mencari. Kategori: Master, NIB, KLBI, SBU Konstruksi, SBU Non Konstruksi.</small>` |
| **P3** | **No "dirty form" protection on navigate away** | Add: `let dirty = false; $('form').on('input change', () => dirty = true); window.onbeforeunload = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };` |

---

## 8. Persona Red Flags (Operate Interface Types)

| Persona | Red Flag | Why It Matters |
|---------|----------|----------------|
| **Alex (Power User)** | **No keyboard efficiency** — Tab order works but no Enter-to-save, Esc-to-cancel, Shift+Enter for new line in textarea, no bulk-select shortcuts in Tom Select. Alex enters 20+ CVs/day; every mouse reach costs seconds. | High-frequency operators need zero-friction flow. Missing shortcuts = ~5–10s wasted per record = hours/week. |
| **Sam (Accessibility)** | **Focus indicator broken (blue not teal) + no field-level error association** — Screen reader user hears "Nama Pekerjaan, edit text" but error at top of page not linked via `aria-describedby`. Tom Select dropdown `z-index:1060` traps focus but no `aria-label` on multi-select pills. | Violates WCAG 2.1 AA: 2.4.7 Focus Visible, 3.3.1 Error Identification, 4.1.2 Name/Role/Value. |
| **Riley (Stress Tester)** | **No client validation → server round-trip on every mistake** — Submit with empty multi-selects returns full page reload with top alert. No debounce, no optimistic UI. On slow network, Riley sees 2–3s delay per error cycle. | Operate-first means "input → confirm → next" in <1s. Current path breaks flow under load. |

---

## Summary

The CV form is **functionally complete but design-anonymous**. It passes AdminLTE familiarity but fails SI Arsip brand rules (typography, color, card signature, label voice), cognitive load thresholds (5/8 failures), and operate-mode efficiency (no shortcuts, no smart defaults, no inline validation).

**Top 3 fixes to ship first (P0/P1):**
1. Teal focus rings + field-level validation (P0)
2. Two-Voice typography + 4px teal card border (P1)
3. Collapsible multi-select cards with selection count (P1)

These three changes would move the form from "generic AdminLTE" to "recognizably SI Arsip" while cutting cognitive load and error rate.