const express = require('express');
const router = express.Router();
const db = require('../config/database');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { buildResumeDocx } = require('../helpers/resumeDocx');
const { buildMasterCvDocx, resolveDesign, loadTandaTanganImage } = require('../helpers/cvMasterDocx');
const { buildLokasiDisplayMap, formatLokasiLabels } = require('../helpers/lokasiDisplay');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

function isAdministrator(req, res, next) {
    if (req.session.user && req.session.user.posisi === 'administrator') return next();
    // Redirect ke dashboard dengan error atau halaman 403
    return res.status(403).render('pages/404', { title: 'Akses Ditolak', message: 'Halaman ini hanya dapat diakses oleh Administrator.' });
}

// ===== MULTER (upload file Word hasil personil) =====
const wordStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, path.join(__dirname, '..', 'public', 'uploads'));
    },
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const uploadWord = multer({
    storage: wordStorage,
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
    fileFilter: (req, file, cb) => {
        const allowed = /doc|docx/;
        const ext = allowed.test(path.extname(file.originalname).toLowerCase());
        const mime = allowed.test(file.mimetype);
        if (ext || mime) return cb(null, true);
        cb(new Error('Hanya file DOC, DOCX yang diizinkan!'));
    }
});

// Helper: hapus file lama dari disk jika ada
function removeFileIfExists(filename) {
    if (!filename) return;
    const p = path.join(__dirname, '..', 'public', 'uploads', filename);
    if (fs.existsSync(p)) fs.unlinkSync(p);
}

// ===== HELPER FUNCTIONS =====

// Helper: load all CV with related data
async function loadCVData() {
    const [rows] = await db.query(`
        SELECT c.*, d.nama AS nama_dinas, p.nama AS nama_perusahaan,
               DATE_FORMAT(c.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak_raw,
               DATE_FORMAT(c.tgl_selesai, '%d-%m-%Y') AS tgl_selesai_raw,
               c.link_lpse,
               c.cv_template
        FROM cv c
        LEFT JOIN dinas d ON c.id_dinas = d.id
        LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
        WHERE c.deleted_at IS NULL
        ORDER BY c.id DESC
    `);

    const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    // Cek CV yang sudah dicopy ke tabel pekerjaan
    const [copied] = await db.query('SELECT DISTINCT id_cv_source FROM pekerjaan WHERE id_cv_source IS NOT NULL AND deleted_at IS NULL');
    const copiedSet = new Set(copied.map(r => String(r.id_cv_source)));
    for (const r of rows) {
        r.tgl_kontrak_fmt = formatTanggalIndo(r.tgl_kontrak_raw, BULAN);
        r.tgl_selesai_fmt = formatTanggalIndo(r.tgl_selesai_raw, BULAN);
        r.sub_klasifikasi = await loadSubKlasifikasiNames(r.id);
        r.lokasi = await loadLokasiNames(r.id, r.lokasi_type);
        // Label Lokasi bertingkat: kabupaten/kota, atau "Provinsi X", atau "Republik Indonesia"
        r.lokasiLabels = formatLokasiLabels(r.lokasi);
        r.has_pekerjaan = copiedSet.has(String(r.id));
    }
    return rows;
}

// Helper: load single CV by ID with all relations
async function loadCVById(id) {
    const [rows] = await db.query(`
        SELECT c.*, d.nama AS nama_dinas, p.nama AS nama_perusahaan, c.cv_template
        FROM cv c
        LEFT JOIN dinas d ON c.id_dinas = d.id
        LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
        WHERE c.id = ? AND c.deleted_at IS NULL
    `, [id]);
    if (rows.length === 0) return null;

    const cv = rows[0];
    cv.sub_klasifikasi = await loadSubKlasifikasiNames(cv.id);
    cv.lokasi = await loadLokasiNames(cv.id, cv.lokasi_type);
    cv.lokasiLabels = formatLokasiLabels(cv.lokasi);
    cv.selectedLokasiIds = await loadSelectedLokasiIds(cv.id);
    cv.selectedPersonil = await loadSelectedPersonil(cv.id);
    return cv;
}

// Nama bulan Indonesia (untuk format tanggal)
const BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// Helper: format "dd-mm-yyyy" menjadi "dd mmmm yyyy" (Indonesia)
function formatTanggalIndo(raw, bulan) {
    if (!raw) return '';
    const parts = raw.split('-');
    if (parts.length !== 3) return raw;
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    if (!day || !month) return raw;
    return day + ' ' + bulan[month - 1] + ' ' + parts[2];
}

// Helper: tampilkan nilai lokasi (tempat lahir) personil menjadi teks.
// 'nasional' -> 'Republik Indonesia'; id lokasi -> kabupaten_kota; selain itu nilai apa adanya.
async function resolveTempatLahir(val) {
    if (val === null || val === undefined || val === '') return '';
    if (String(val).toLowerCase() === 'nasional') return 'Republik Indonesia';
    if (!isNaN(Number(val))) {
        const [rows] = await db.query('SELECT kabupaten_kota FROM lokasi WHERE id = ?', [Number(val)]);
        if (rows[0] && rows[0].kabupaten_kota) return rows[0].kabupaten_kota;
    }
    return String(val);
}

// Helper: ubah isi rich text (HTML CKEditor) menjadi daftar baris untuk sel Word.
// Setiap elemen: { text, bullet?: true, level?: number }
//   - <ul><li>  -> baris bullet (di-render sebagai bullet Word sungguhan)
//   - <ol><li>  -> baris bernomor ("1. teks")
//   - paragraf biasa (<p>, <br>, heading, dll) -> baris biasa
function htmlToDocxLines(html) {
    if (!html) return [];
    let s = String(html);
    s = s.replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");

    const lines = [];
    const stack = [];   // frame <ul>/<ol>/<li>/<p>/dst
    let listLevel = 0;
    let buffer = [];

    const flushLine = () => {
        const text = buffer.join('').replace(/\s+/g, ' ').trim();
        buffer = [];
        if (!text) return;
        let li = null;
        for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].type === 'li') { li = stack[i]; break; }
        }
        if (li && li.ordered) {
            lines.push({ text: li.num + '. ' + text, level: li.level });
        } else if (li) {
            lines.push({ text: text, bullet: true, level: li.level });
        } else {
            lines.push({ text: text });
        }
    };

    const tagRe = /<[^>]+>|[^<]+/g;
    let m;
    while ((m = tagRe.exec(s)) !== null) {
        const tok = m[0];
        if (tok[0] !== '<') { buffer.push(tok); continue; }
        const lower = tok.toLowerCase();
        if (/^<br\b/.test(lower)) { flushLine(); continue; }
        if (/^<(ul|ol)\b/.test(lower)) {
            flushLine();
            stack.push({ type: lower.slice(1, 3), count: 0 });
            listLevel++;
            continue;
        }
        if (/^<\/(ul|ol)\s*>/.test(lower)) {
            flushLine();
            stack.pop();
            listLevel = Math.max(0, listLevel - 1);
            continue;
        }
        if (/^<li\b/.test(lower)) {
            flushLine();
            const parent = stack[stack.length - 1];
            if (parent && (parent.type === 'ul' || parent.type === 'ol')) {
                parent.count++;
                stack.push({ type: 'li', level: Math.max(0, listLevel - 1), ordered: parent.type === 'ol', num: parent.count });
            } else {
                stack.push({ type: 'li', level: 0, ordered: false, num: 0 });
            }
            continue;
        }
        if (/^<\/li\s*>/.test(lower)) { flushLine(); if (stack.length) stack.pop(); continue; }
        if (/^<(p|div|h[1-6]|blockquote|table|tr|td|th)\b/.test(lower)) {
            flushLine();
            stack.push({ type: 'block' });
            continue;
        }
        if (/^<\/(p|div|h[1-6]|blockquote|table|tr|td|th)\s*>/.test(lower)) {
            flushLine();
            if (stack.length) stack.pop();
            continue;
        }
        // tag lain (span, b, i, a, ...) diabaikan, teksnya tetap terbaca
    }
    flushLine();

    // buang baris kosong di awal/akhir
    while (lines.length && !lines[0].text) lines.shift();
    while (lines.length && !lines[lines.length - 1].text) lines.pop();
    return lines;
}

// Helper: susun identitas CV (Tempat/Tanggal Lahir, Pendidikan, Pendidikan Non Formal)
// "Sesuai dengan Data personil": dari kolom teks nama_personil bila terisi, jika tidak
// dirakit dari tabel pendidikan (1:N) dan informal (1:N).
//   - Tempat/Tanggal Lahir : "Kudus, 5 Desember 1966"
//   - Pendidikan           : "S1 Teknik Sipil, Universitas Diponegoro, 1991" (satu baris per gelar)
//   - Pendidikan Non Formal: "Seminar ..., 2007" (satu baris per kegiatan)
async function buildPersonilIdentity(idPersonil) {
    const [pRows] = await db.query(
        `SELECT tempat_tanggal_lahir, pendidikan, pendidikan_nonformal,
                lokasi, DATE_FORMAT(tanggal_lahir, '%d-%m-%Y') AS tgl_lahir_dmy
         FROM nama_personil WHERE id = ?`,
        [idPersonil]
    );
    const p = pRows[0] || {};

    // 4. Tempat / Tanggal Lahir
    let tempatTanggalLahir = (p.tempat_tanggal_lahir || '').trim();
    if (!tempatTanggalLahir) {
        const tempat = await resolveTempatLahir(p.lokasi);
        const tanggal = formatTanggalIndo(p.tgl_lahir_dmy, BULAN_ID);
        tempatTanggalLahir = [tempat, tanggal].filter(Boolean).join(', ');
    }

    // 5. Pendidikan
    let pendidikan = (p.pendidikan || '').trim();
    if (!pendidikan) {
        const [edus] = await db.query(
            `SELECT tingkat_pendidikan, jurusan, universitas, tahun_lulus
             FROM pendidikan WHERE id_personil = ? AND deleted_at IS NULL
             ORDER BY id ASC`,
            [idPersonil]
        );
        pendidikan = edus.map(e => {
            const gelar = [e.tingkat_pendidikan, e.jurusan].map(s => (s || '').trim()).filter(Boolean).join(' ');
            return [gelar, (e.universitas || '').trim(), (e.tahun_lulus || '').trim()].filter(Boolean).join(', ');
        }).filter(Boolean).join('\n');
    }

    // 6. Pendidikan Non Formal
    let pendidikanNonformal = (p.pendidikan_nonformal || '').trim();
    if (!pendidikanNonformal) {
        const [inf] = await db.query(
            `SELECT informal, tahun FROM informal WHERE id_personil = ? AND deleted_at IS NULL
             ORDER BY id ASC`,
            [idPersonil]
        );
        pendidikanNonformal = inf.map(i => {
            const nm = (i.informal || '').trim();
            const th = (i.tahun || '').trim();
            return [nm, th].filter(Boolean).join(', ');
        }).filter(Boolean).join('\n');
    }

    return { tempatTanggalLahir, pendidikan, pendidikanNonformal };
}

// Helper: daftar sub klasifikasi master (dengan nama klasifikasi untuk grouping)
async function loadSubKlasifikasi() {
    const [rows] = await db.query(`
        SELECT sk.id, sk.nama, sk.kode, k.nama AS nama_klasifikasi
        FROM sub_klasifikasi sk
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
        WHERE sk.deleted_at IS NULL
        ORDER BY k.nama ASC, sk.nama ASC
    `);
    return rows;
}

// Helper: load master data for forms
async function loadMasterData() {
    const [dinas] = await db.query('SELECT id, nama FROM dinas WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [perusahaan] = await db.query(`
        SELECT id, nama 
        FROM perusahaan 
        WHERE deleted_at IS NULL 
        ORDER BY 
            CASE 
                WHEN nama LIKE '%HRV Planner Consultant%' THEN 1
                WHEN nama LIKE '%Tumbuh Jaya Desain%' THEN 2
                ELSE 3 
            END, nama ASC
    `);
    const [lokasiRows] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi ORDER BY provinsi ASC, kabupaten_kota ASC');
    const [personil] = await db.query('SELECT id, nama FROM nama_personil WHERE deleted_at IS NULL ORDER BY nama ASC');
    const subKlasifikasi = await loadSubKlasifikasi();
    const subKlasifikasiOptionsObj = await loadSubKlasifikasiOptions();
    // Flatten to array for legacy template usage
    const subKlasifikasiOptions = [];
    subKlasifikasiOptionsObj.master.forEach(m => subKlasifikasiOptions.push({ value: 'master:' + m.id, label: (m.kode ? m.kode + ' - ' : '') + m.nama + (m.nama_klasifikasi ? ' (' + m.nama_klasifikasi + ')' : '') }));
    subKlasifikasiOptionsObj.nib.forEach(n => subKlasifikasiOptions.push({ value: 'nib:' + n.id, label: 'NIB: ' + n.kode_kbli + ' - ' + n.judul_kbli + ' (' + n.nama_perusahaan + ')' }));
    subKlasifikasiOptionsObj.klbi.forEach(k => subKlasifikasiOptions.push({ value: 'klbi:' + k.id, label: 'KLBI: ' + k.kode + ' - ' + k.judul }));
    subKlasifikasiOptionsObj.sbu_konstruksi.forEach(s => subKlasifikasiOptions.push({ value: 'sbu_konstruksi:' + s.id, label: 'SBU-K: ' + s.nama }));
    subKlasifikasiOptionsObj.sbu_non_konstruksi.forEach(s => subKlasifikasiOptions.push({ value: 'sbu_non_konstruksi:' + s.id, label: 'SBU-NK: ' + s.sub_layanan + (s.kode_sub_layanan ? ' (' + s.kode_sub_layanan + ')' : '') }));
    return { dinas, perusahaan, lokasiRows, personil, subKlasifikasi, subKlasifikasiOptions, subKlasifikasiOptionsObj };
}

// Helper: sub klasifikasi options from all sources
async function loadSubKlasifikasiOptions() {
    const [master] = await db.query(`
        SELECT sk.id, sk.nama, sk.kode, k.nama AS nama_klasifikasi
        FROM sub_klasifikasi sk
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
        WHERE sk.deleted_at IS NULL
        ORDER BY k.nama ASC, sk.nama ASC
    `);

    const [nib] = await db.query(`
        SELECT n.id, n.kode_kbli, n.judul_kbli, np.id AS id_perusahaan, pr.nama AS nama_perusahaan
        FROM nib_perusahaan_detail n
        JOIN nib_perusahaan np ON n.id_nib = np.id
        JOIN perusahaan pr ON np.id_perusahaan = pr.id
        WHERE n.deleted_at IS NULL AND np.deleted_at IS NULL AND pr.deleted_at IS NULL AND n.kode_kbli IS NOT NULL
        ORDER BY n.kode_kbli ASC, pr.nama ASC
    `);

    const [klbi] = await db.query(`
        SELECT id, kode, judul
        FROM klbi
        WHERE deleted_at IS NULL
        ORDER BY kode ASC
    `);

    const masterIds = new Set(master.map(m => m.id));
    const [sbuKonstruksiRaw] = await db.query(`
        SELECT sk.id, sk.nama, sk.kode
        FROM perusahaan_sub_klasifikasi psk
        JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id
        WHERE psk.jenis_dokumen = 'sbu_konstruksi' AND psk.deleted_at IS NULL AND sk.deleted_at IS NULL
        GROUP BY sk.id
        ORDER BY sk.nama ASC
    `);
    const sbuKonstruksi = sbuKonstruksiRaw.filter(sk => !masterIds.has(sk.id));

    const [sbuNonKonstruksi] = await db.query(`
        SELECT id, sub_layanan, kode_sub_layanan
        FROM sbu_non_konstruksi
        WHERE deleted_at IS NULL AND sub_layanan IS NOT NULL AND sub_layanan <> ''
        ORDER BY sub_layanan ASC
    `);

    return { master, nib, klbi, sbu_konstruksi: sbuKonstruksi, sbu_non_konstruksi: sbuNonKonstruksi };
}

// Helper: sub klasifikasi yang sudah dipilih untuk sebuah CV
async function loadSubKlasifikasiNames(idCV) {
    const [rows] = await db.query(`
        SELECT sk.nama, sk.kode, k.nama AS nama_klasifikasi, csk.sumber
        FROM cv_sub_klasifikasi csk
        JOIN sub_klasifikasi sk ON csk.id_sub_klasifikasi = sk.id
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
        WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber IN ('master', 'sbu_konstruksi') AND sk.deleted_at IS NULL
        ORDER BY k.nama ASC, sk.nama ASC
    `, [idCV]);
    const [nibRows] = await db.query(`
        SELECT n.kode_kbli, n.judul_kbli, pr.nama AS nama_perusahaan, csk.sumber
        FROM cv_sub_klasifikasi csk
        JOIN nib_perusahaan_detail n ON csk.id_sumber = n.id
        JOIN nib_perusahaan np ON n.id_nib = np.id
        JOIN perusahaan pr ON np.id_perusahaan = pr.id
        WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'nib' AND n.deleted_at IS NULL AND np.deleted_at IS NULL AND pr.deleted_at IS NULL
        ORDER BY n.kode_kbli ASC
    `, [idCV]);
    const [klbiRows] = await db.query(`
        SELECT kl.kode, kl.judul, csk.sumber
        FROM cv_sub_klasifikasi csk
        JOIN klbi kl ON csk.id_sumber = kl.id
        WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'klbi' AND kl.deleted_at IS NULL
        ORDER BY kl.kode ASC
    `, [idCV]);
    const [nkRows] = await db.query(`
        SELECT s.sub_layanan, s.kode_sub_layanan, csk.sumber
        FROM cv_sub_klasifikasi csk
        JOIN sbu_non_konstruksi s ON csk.id_sumber = s.id
        WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'sbu_non_konstruksi' AND s.deleted_at IS NULL
        ORDER BY s.sub_layanan ASC
    `, [idCV]);
    const result = [];
    for (const r of rows) {
        result.push({ sumber: r.sumber, nama: r.nama, kode: r.kode, label: (r.kode ? r.kode + ' - ' : '') + r.nama });
    }
    for (const r of nibRows) {
        result.push({ sumber: r.sumber, nama: r.judul_kbli, kode: r.kode_kbli, label: 'NIB: ' + r.kode_kbli + ' - ' + r.judul_kbli + ' (' + r.nama_perusahaan + ')' });
    }
    for (const r of klbiRows) {
        result.push({ sumber: r.sumber, nama: r.judul, kode: r.kode, label: 'KLBI: ' + r.kode + ' - ' + r.judul });
    }
    for (const r of nkRows) {
        result.push({ sumber: r.sumber, nama: r.sub_layanan, kode: r.kode_sub_layanan, label: 'SBU-NK: ' + r.sub_layanan + (r.kode_sub_layanan ? ' (' + r.kode_sub_layanan + ')' : '') });
    }
    return result;
}

// Helper: sub klasifikasi values for form (sumber:id format)
async function loadSelectedSubKlasifikasi(idCV) {
    const [rows] = await db.query(
        'SELECT sumber, id_sumber FROM cv_sub_klasifikasi WHERE id_cv = ? AND deleted_at IS NULL',
        [idCV]
    );
    return rows
        .filter(r => r.sumber && r.id_sumber != null)
        .map(r => r.sumber + ':' + r.id_sumber);
}

// Helper: lokasi yang sudah dipilih untuk sebuah CV
async function loadLokasiNames(idCV, lokasiType) {
    if (lokasiType === 'nasional') return [{ provinsi: 'Republik Indonesia', kabupaten_kota: '' }];
    const [allLokasi] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi ORDER BY provinsi ASC, kabupaten_kota ASC');
    const [plRows] = await db.query('SELECT DISTINCT id_lokasi FROM cv_lokasi WHERE id_cv = ? AND deleted_at IS NULL', [idCV]);
    const selectedIds = new Set(plRows.map(r => r.id_lokasi));
    const byProv = {};
    allLokasi.forEach(l => {
        if (!byProv[l.provinsi]) byProv[l.provinsi] = [];
        byProv[l.provinsi].push(l);
    });
    const result = [];
    Object.keys(byProv).forEach(prov => {
        const list = byProv[prov];
        const allSelected = list.every(l => selectedIds.has(l.id));
        if (allSelected) {
            result.push({ provinsi: prov, kabupaten_kota: '' });
        } else {
            list.forEach(l => {
                if (selectedIds.has(l.id)) result.push({ provinsi: prov, kabupaten_kota: l.kabupaten_kota });
            });
        }
    });
    return result;
}

// Helper: selected lokasi IDs for form
async function loadSelectedLokasiIds(idCV) {
    const [rows] = await db.query('SELECT id_lokasi FROM cv_lokasi WHERE id_cv = ? AND deleted_at IS NULL', [idCV]);
    return rows.map(r => String(r.id_lokasi));
}

// Helper: personil yang sudah dipilih untuk sebuah CV
async function loadSelectedPersonil(idCV) {
    const [rows] = await db.query(`
        SELECT cp.id, cp.id_personil, np.nama AS nama_personil, cp.posisi, cp.referensi, cp.keterangan
        FROM cv_personil cp
        LEFT JOIN nama_personil np ON cp.id_personil = np.id
        WHERE cp.id_cv = ? AND cp.deleted_at IS NULL
        ORDER BY cp.id ASC
    `, [idCV]);
    return rows;
}

// Helper: pekerjaan yang sudah dipilih untuk sebuah cv_personil (seleksi per pekerjaan_personil)
async function loadSelectedPekerjaanForCvPersonil(idCvPersonil) {
    const [rows] = await db.query(
        'SELECT id_pp FROM cv_personil_pekerjaan WHERE id_cv_personil = ? AND deleted_at IS NULL AND id_pp IS NOT NULL',
        [idCvPersonil]
    );
    return rows.map(r => r.id_pp);
}

// Helper: simpan relasi cv_personil <-> pekerjaan (soft delete yang lama, upsert yang dipilih)
// Seleksi resume disimpan per sumber pekerjaan_personil (id_pp), bukan per pekerjaan.id:
// Satu pekerjaan bisa muncul beberapa baris di tab "Tambah Pekerjaan" (tiap baris = personil lain
// yang terlibat); simpan id_pp supaya baris yang benar dirender centang saat diedit ulang.
// CATATAN: tabel punya UNIQUE(id_cv_personil, id_pp) & soft-delete label, jadi dipakai upsert
// supaya relasi yang sama yang disimpan ulang "dihidupkan" lagi (deleted_at = NULL) alih-alih
// menabrak unique key.
async function savePekerjaanForCvPersonil(idCvPersonil, ppIds) {
    await db.query(
        'UPDATE cv_personil_pekerjaan SET deleted_at = NOW() WHERE id_cv_personil = ? AND deleted_at IS NULL',
        [idCvPersonil]
    );
    if (ppIds && ppIds.length > 0) {
        for (const rawIdPp of ppIds) {
            const idPp = parseInt(rawIdPp, 10);
            if (!isNaN(idPp)) {
                const [src] = await db.query(
                    'SELECT id_pekerjaan FROM pekerjaan_personil WHERE id = ? AND deleted_at IS NULL',
                    [idPp]
                );
                if (src.length === 0) continue;
                await db.query(
                    'INSERT INTO cv_personil_pekerjaan (id_cv_personil, id_pekerjaan, id_pp) VALUES (?, ?, ?) ' +
                    'ON DUPLICATE KEY UPDATE deleted_at = NULL, id_pekerjaan = VALUES(id_pekerjaan)',
                    [idCvPersonil, src[0].id_pekerjaan, idPp]
                );
            }
        }
    }
}

// Helper: simpan relasi CV <-> personil
async function savePersonil(idCV, items) {
    await db.query('UPDATE cv_personil SET deleted_at = NOW() WHERE id_cv = ? AND deleted_at IS NULL', [idCV]);
    if (items && items.length > 0) {
        for (const item of items) {
            if (!item.id_personil) continue;
            await db.query(
                'INSERT INTO cv_personil (id_cv, id_personil, posisi, referensi, keterangan) VALUES (?, ?, ?, ?, ?)',
                [idCV, item.id_personil, item.posisi || null, item.referensi || null, item.keterangan || null]
            );
        }
    }
}

// Helper: simpan relasi CV <-> sub klasifikasi
async function saveSubKlasifikasi(idCV, items) {
    await db.query('UPDATE cv_sub_klasifikasi SET deleted_at = NOW() WHERE id_cv = ? AND deleted_at IS NULL', [idCV]);
    if (items && items.length > 0) {
        for (const raw of items) {
            const parts = String(raw).split(':');
            const sumber = parts[0] || 'master';
            const idSumber = parseInt(parts[1], 10);
            if (!idSumber) continue;
            // master & sbu_konstruksi menunjuk ke sub_klasifikasi; lainnya tidak
            const idSubKlasifikasi = (sumber === 'master' || sumber === 'sbu_konstruksi') ? idSumber : null;
            await db.query(
                'INSERT INTO cv_sub_klasifikasi (id_cv, id_sub_klasifikasi, sumber, id_sumber) VALUES (?, ?, ?, ?)',
                [idCV, idSubKlasifikasi, sumber, idSumber]
            );
        }
    }
}

// Helper: simpan relasi CV <-> lokasi
async function saveLokasi(idCV, selectedValues) {
    await db.query('UPDATE cv_lokasi SET deleted_at = NOW() WHERE id_cv = ? AND deleted_at IS NULL', [idCV]);
    if (selectedValues.indexOf('nasional') !== -1) {
        // nasional handled by lokasi_type field in cv table
        return;
    }
    if (selectedValues.length === 0) return;
    for (const val of selectedValues) {
        const numId = parseInt(val, 10);
        if (!isNaN(numId)) {
            await db.query('INSERT INTO cv_lokasi (id_cv, id_lokasi) VALUES (?, ?)', [idCV, numId]);
        } else {
            // nama provinsi → insert semua id_lokasi untuk provinsi ini
            const [lokasiRows] = await db.query('SELECT id FROM lokasi WHERE provinsi = ?', [val]);
            for (const row of lokasiRows) {
                await db.query('INSERT INTO cv_lokasi (id_cv, id_lokasi) VALUES (?, ?)', [idCV, row.id]);
            }
        }
    }
}

// Helper: ubah nilai form tunggal/ganda menjadi array
function asArray(value) {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
}

// ===== ROUTES =====

// List
router.get('/', isAdministrator, async (req, res) => {
    try {
        const rows = await loadCVData();
        res.render('pages/cv/index', { title: 'CV Pekerjaan', cv: rows, query: req.query });
    } catch (err) {
        res.render('pages/cv/index', { title: 'CV Pekerjaan', cv: [], error: err.message, query: req.query });
    }
});

// Create form
router.get('/tambah', isAdministrator, async (req, res) => {
    try {
        const master = await loadMasterData();
        res.render('pages/cv/form', {
            title: 'Tambah CV',
            cv: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            lokasiRows: master.lokasiRows,
            personil: master.personil,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            subKlasifikasiOptionsObj: master.subKlasifikasiOptionsObj,
            selectedSubKlasifikasi: [],
            selectedLokasiIds: [],
            selectedPersonil: [],
            error: null
        });
    } catch (err) {
        res.redirect('/cv');
    }
});

// Create post
router.post('/tambah', isAdministrator, async (req, res) => {
    const { nama_pekerjaan, id_dinas, id_perusahaan, link_lpse } = req.body;
    // express.urlencoded({ extended: true }) memakai parser qs, sehingga nama field
    // "sub_klasifikasi[]"/"lokasi[]" menjadi req.body.sub_klasifikasi / req.body.lokasi
    // (tanpa tanda kurung). Membaca kunci ber-tanda-kurung selalu undefined.
    const subKlasifikasi = asArray(req.body.sub_klasifikasi || req.body['sub_klasifikasi[]']);
    const lokasi = asArray(req.body.lokasi || req.body['lokasi[]']);
    const personilItems = buildPersonilItems(req.body);

    if (!nama_pekerjaan) {
        const master = await loadMasterData();
        return res.render('pages/cv/form', {
            title: 'Tambah CV',
            cv: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            lokasiRows: master.lokasiRows,
            personil: master.personil,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            subKlasifikasiOptionsObj: master.subKlasifikasiOptionsObj,
            selectedSubKlasifikasi: subKlasifikasi,
            selectedLokasiIds: lokasi,
            selectedPersonil: personilItems,
            error: 'Nama pekerjaan wajib diisi!'
        });
    }

    try {
        const [result] = await db.query(
            `INSERT INTO cv (nama_pekerjaan, id_dinas, id_perusahaan, link_lpse)
              VALUES (?, ?, ?, ?)`,
            [nama_pekerjaan, id_dinas || null, id_perusahaan || null, link_lpse ? link_lpse.trim() : null]
        );
        await saveSubKlasifikasi(result.insertId, subKlasifikasi);
        await saveLokasi(result.insertId, lokasi);
        await savePersonil(result.insertId, personilItems);
        res.redirect('/cv');
    } catch (err) {
        const master = await loadMasterData();
        res.render('pages/cv/form', {
            title: 'Tambah CV',
            cv: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            lokasiRows: master.lokasiRows,
            personil: master.personil,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            subKlasifikasiOptionsObj: master.subKlasifikasiOptionsObj,
            selectedSubKlasifikasi: subKlasifikasi,
            selectedLokasiIds: lokasi,
            selectedPersonil: personilItems,
            error: err.message
        });
    }
});

// Helper: build personil items from form body
function buildPersonilItems(body) {
    const ids = asArray(body.personil_id);
    const posisi = asArray(body.personil_posisi);
    const items = [];
    for (let i = 0; i < ids.length; i++) {
        if (ids[i]) {
            items.push({
                id_personil: ids[i],
                posisi: posisi[i] || '',
                referensi: '',
                keterangan: ''
            });
        }
    }
    return items;
}

// ===== PERSONIL CV ROUTES =====
// These routes must be defined BEFORE /edit/:id and /hapus/:id to avoid route conflicts

// Helper: load CV with basic info
async function loadCVBasic(id) {
    const [rows] = await db.query('SELECT id, nama_pekerjaan, id_perusahaan FROM cv WHERE id = ? AND deleted_at IS NULL', [id]);
    return rows[0] || null;
}

// Helper: rangkuman CV + personil untuk card di form personil
// (Nama Pekerjaan, Dinas, Perusahaan, Nama Personil, Posisi)
async function loadCVSummary(cvId, idPersonil) {
    const [rows] = await db.query(`
        SELECT c.nama_pekerjaan, d.nama AS nama_dinas, p.nama AS nama_perusahaan
        FROM cv c
        LEFT JOIN dinas d ON c.id_dinas = d.id
        LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
        WHERE c.id = ? AND c.deleted_at IS NULL
    `, [cvId]);
    const summary = rows[0] || {};

    // Posisi: dari cv_personil (input form) bila diisi, selain itu posisi penugasan pada
    // pekerjaan_personil personil ini (konsisten dengan sumber tab Pekerjaan Terkait).
    const [posRows] = await db.query(`
        SELECT cp.posisi,
               (SELECT pp.posisi FROM pekerjaan_personil pp
                WHERE pp.id_personil = ? AND pp.posisi IS NOT NULL AND pp.posisi != '' AND pp.deleted_at IS NULL
                ORDER BY pp.id DESC LIMIT 1) AS posisi_pekerjaan
        FROM cv_personil cp
        WHERE cp.id = ? AND cp.deleted_at IS NULL
    `, [idPersonil, idPersonil]);
    if (posRows.length > 0) {
        const row = posRows[0];
        if ((!row.posisi || !row.posisi.trim()) && row.posisi_pekerjaan) {
            summary.posisi_pekerjaan = row.posisi_pekerjaan;
        }
    }
    return summary;
}

// Helper: load master_cv files (PDF + Word) untuk perusahaan CV tertentu (tab Hasil).
// Cocokkan via id_perusahaan; bila tidak cocok, fallback ke nama perusahaan yang sama
// (mengatasi baris perusahaan duplikat dengan nama sama, mis. PT. Tumbuh Jaya Desain).
async function loadMasterCvFiles(idPerusahaan) {
    if (!idPerusahaan) return [];
    const [rows] = await db.query(`
        SELECT mc.*, p.nama AS nama_perusahaan
        FROM master_cv mc
        LEFT JOIN perusahaan p ON mc.id_perusahaan = p.id
        LEFT JOIN perusahaan cvc ON cvc.id = ?
        WHERE mc.deleted_at IS NULL
          AND (mc.id_perusahaan = ? OR (cvc.nama IS NOT NULL AND p.nama = cvc.nama))
        ORDER BY mc.id DESC
    `, [idPerusahaan, idPerusahaan]);
    return rows;
}

// ===== Resume (untuk generate Word) — me-replikasi logika tab Resume di sisi server =====

// "DD-MM-YYYY" -> timestamp; 0 jika tidak valid
function parseResumeTanggal(str) {
    if (!str) return 0;
    const parts = String(str).split('-');
    if (parts.length !== 3) return 0;
    const thn = parseInt(parts[2], 10);
    const bln = parseInt(parts[1], 10);
    const tgl = parseInt(parts[0], 10);
    if (!thn || !bln || !tgl) return 0;
    return new Date(thn, bln - 1, tgl).getTime();
}

function hitungLamaKerja(startTs, endTs) {
    if (!startTs || !endTs || endTs < startTs) return null;
    const d1 = new Date(startTs);
    const d2 = new Date(endTs);
    let tahun = d2.getFullYear() - d1.getFullYear();
    let bulan = d2.getMonth() - d1.getMonth();
    let hari = d2.getDate() - d1.getDate();
    if (hari < 0) {
        bulan--;
        hari += new Date(d2.getFullYear(), d2.getMonth(), 0).getDate();
    }
    if (bulan < 0) {
        tahun--;
        bulan += 12;
    }
    return { tahun, bulan, hari };
}

// Label keterangan mengikuti tab Resume (asli/super/kw/dc)
function ketLabelResume(kt) {
    const k = String(kt || 'asli').toLowerCase();
    return k === 'super' ? 'Super' : (k === 'kw' ? 'KW' : (k === 'dc' ? 'DC' : 'Asli'));
}

// Raw terkait + lainnya, bentuk sama dengan API yang dipakai tab Resume
async function loadResumeRowsForPersonil(idPersonil) {
    const [terkait] = await db.query(`
        SELECT pp.id, pp.id AS id_pp, p.id AS id_pekerjaan, p.nama, d.nama AS nama_dinas,
               pp.posisi, pp.keterangan, pp.referensi,
               DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
               DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
        FROM pekerjaan_personil pp
        JOIN pekerjaan p ON pp.id_pekerjaan = p.id
        LEFT JOIN dinas d ON p.id_dinas = d.id
        WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
        ORDER BY pp.id DESC
    `, [idPersonil]);

    const [linkedRows] = await db.query(
        'SELECT id_pekerjaan FROM pekerjaan_personil WHERE id_personil = ? AND deleted_at IS NULL',
        [idPersonil]
    );
    const linkedIds = linkedRows.map(r => r.id_pekerjaan);

    let query = `
        SELECT p.nama AS pekerjaan_nama, d.nama AS nama_dinas, np.nama AS personil_nama,
               pp2.posisi AS personil_posisi, pp2.id AS pp_id, pp2.keterangan AS personil_keterangan,
               pp2.referensi AS personil_referensi,
               DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
               DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
        FROM pekerjaan p
        LEFT JOIN dinas d ON p.id_dinas = d.id
        LEFT JOIN pekerjaan_personil pp ON p.id = pp.id_pekerjaan AND pp.id_personil = ? AND pp.deleted_at IS NULL
        JOIN pekerjaan_personil pp2 ON p.id = pp2.id_pekerjaan AND pp2.id_personil != ? AND pp2.deleted_at IS NULL
        JOIN nama_personil np ON pp2.id_personil = np.id AND np.deleted_at IS NULL
        WHERE p.deleted_at IS NULL AND pp.id IS NULL
    `;
    const params = [idPersonil, idPersonil];
    if (linkedIds.length > 0) {
        const placeholders = linkedIds.map(() => '?').join(',');
        query += ` AND p.id NOT IN (${placeholders})`;
        params.push(...linkedIds);
    }
    query += ` ORDER BY p.id DESC, np.nama ASC`;
    const [lainnya] = await db.query(query, params);

    return { terkait, lainnya };
}

// Helper: load single cv_personil
async function loadCvPersonilById(id) {
    const [rows] = await db.query(`
        SELECT cp.*, np.nama AS nama_personil, np.tempat_tanggal_lahir, np.pendidikan, np.pendidikan_nonformal
        FROM cv_personil cp
        LEFT JOIN nama_personil np ON cp.id_personil = np.id
        WHERE cp.id = ? AND cp.deleted_at IS NULL
    `, [id]);
    return rows[0] || null;
}

// Helper: daftar gambar TTD aktif milik personil (untuk picker di form CV)
async function loadTtdPersonil(idPersonil) {
    if (!idPersonil) return [];
    const [rows] = await db.query(
        'SELECT id, nama_berkas_ttd FROM personil_ttd WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC',
        [idPersonil]
    );
    return rows.map(r => ({ id: r.id, nama: r.nama_berkas_ttd || ('TTD ' + r.id) }));
}

// Helper: validasi pilihan TTD (harus milik personil & belum dihapus)
async function validateTtdSelection(idTtd, idPersonil) {
    const n = parseInt(idTtd, 10);
    if (!n || !idPersonil) return null;
    const [rows] = await db.query(
        'SELECT id FROM personil_ttd WHERE id = ? AND id_personil = ? AND deleted_at IS NULL',
        [n, idPersonil]
    );
    return rows.length ? n : null;
}

// Helper: nama berkas TTD yang dipakai pada Word CV.
// Bila id_ttd dipilih dan valid → pakai itu; selain itu pakai TTD aktif terbaru.
async function resolveTtdFileForCv(idPersonil, idTtd) {
    if (!idPersonil) return null;
    if (idTtd) {
        const [rows] = await db.query(
            'SELECT berkas_ttd FROM personil_ttd WHERE id = ? AND id_personil = ? AND deleted_at IS NULL',
            [idTtd, idPersonil]
        );
        if (rows.length && rows[0].berkas_ttd) return rows[0].berkas_ttd;
    }
    const [latest] = await db.query(
        'SELECT berkas_ttd FROM personil_ttd WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1',
        [idPersonil]
    );
    return latest.length ? latest[0].berkas_ttd : null;
}

// Form tambah personil untuk CV
router.get('/:cvId/personil/tambah', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const cv = await loadCVBasic(cvId);
        if (!cv) return res.redirect('/cv?error=CV tidak ditemukan');

        const master = await loadMasterData();
        res.render('pages/cv/personil-form', {
            title: 'Tambah Personil CV',
            cvId: cvId,
            cv: cv,
            cvPersonil: null,
            personil: master.personil,
            savedPekerjaanIds: [],
            ttdList: [],
            masterCvFiles: await loadMasterCvFiles(cv.id_perusahaan),
            error: null
        });
    } catch (err) {
        res.redirect('/cv?error=' + encodeURIComponent(err.message));
    }
});

// POST tambah personil untuk CV
router.post('/:cvId/personil/tambah', isAdministrator, uploadWord.single('file_word'), async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const { personilId, posisi, referensi, keterangan } = req.body;

        if (!personilId) {
            removeFileIfExists(req.file && req.file.filename);
            const cv = await loadCVBasic(cvId);
            const master = await loadMasterData();
            return res.render('pages/cv/personil-form', {
                title: 'Tambah Personil CV',
                cvId: cvId,
                cv: cv,
                cvPersonil: null,
                personil: master.personil,
                savedPekerjaanIds: [],
                ttdList: [],
                masterCvFiles: await loadMasterCvFiles(cv.id_perusahaan),
                error: 'Personil wajib dipilih!'
            });
        }

         const idTtd = await validateTtdSelection(req.body.id_ttd, personilId);
         const [result] = await db.query(
             'INSERT INTO cv_personil (id_cv, id_personil, posisi, referensi, keterangan, id_ttd) VALUES (?, ?, ?, ?, ?, ?)',
             [cvId, personilId, posisi || null, referensi || null, keterangan || null, idTtd]
         );
         if (req.file) {
             await db.query('UPDATE cv_personil SET file_word = ? WHERE id = ?', [req.file.filename, result.insertId]);
         }
         // Update personil master data (nama_personil) with the submitted fields
         await db.query(
             'UPDATE nama_personil SET tempat_tanggal_lahir = ?, pendidikan = ?, pendidikan_nonformal = ? WHERE id = ?',
             [req.body.tempat_tanggal_lahir || null, req.body.pendidikan || null, req.body.pendidikan_nonformal || null, personilId]
         );

        res.redirect('/cv/edit/' + cvId);
    } catch (err) {
        removeFileIfExists(req.file && req.file.filename);
        const cv = await loadCVBasic(cvId);
        const master = await loadMasterData();
        res.render('pages/cv/personil-form', {
            title: 'Tambah Personil CV',
            cvId: cvId,
            cv: cv,
            cvPersonil: null,
            personil: master.personil,
            savedPekerjaanIds: [],
            ttdList: await loadTtdPersonil(personilId).catch(() => []),
            masterCvFiles: await loadMasterCvFiles(cv.id_perusahaan),
            error: err.message
        });
    }
});

// Helper: load pekerjaan terkait untuk personil
async function loadPekerjaanTerkait(idPersonil) {
    const [rows] = await db.query(`
        SELECT p.id, p.nama, d.nama AS nama_dinas, pp.posisi, pp.keterangan, pp.id AS id_pp, pp.referensi,
               DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
               DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
        FROM pekerjaan_personil pp
        JOIN pekerjaan p ON pp.id_pekerjaan = p.id
        LEFT JOIN dinas d ON p.id_dinas = d.id
        WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
        ORDER BY p.id DESC
    `, [idPersonil]);
    return rows;
}

// Form edit personil untuk CV
router.get('/:cvId/personil/edit/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cv = await loadCVBasic(cvId);
        if (!cv) return res.redirect('/cv?error=CV tidak ditemukan');

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.redirect('/cv/edit/' + cvId + '?error=Personil CV tidak ditemukan');
        }

        const master = await loadMasterData();

        // Rangkuman CV + personil untuk card di atas wizard
        const cvSummary = await loadCVSummary(cvId, cvPersonil.id_personil);
        cv.nama_dinas = cvSummary.nama_dinas || null;
        cv.nama_perusahaan = cvSummary.nama_perusahaan || null;
        cvPersonil.posisi_pekerjaan = cvSummary.posisi_pekerjaan || null;

        // Load pekerjaan terkait untuk personil ini
        const pekerjaanTerkait = await loadPekerjaanTerkait(cvPersonil.id_personil);

        // Seleksi yang tersimpan utk cv_personil ini (persistensi resume, per sumber pekerjaan_personil)
        const [savedPKRows] = await db.query(
            'SELECT id_pp FROM cv_personil_pekerjaan WHERE id_cv_personil = ? AND deleted_at IS NULL AND id_pp IS NOT NULL',
            [personilId]
        );
        const savedPekerjaanIds = savedPKRows.map(r => r.id_pp);

        // Tampilkan identitas dari data personil (Tempat/Tanggal Lahir, Pendidikan, Non Formal)
        const identity = await buildPersonilIdentity(cvPersonil.id_personil);
        cvPersonil.tempat_tanggal_lahir = identity.tempatTanggalLahir;
        cvPersonil.pendidikan = identity.pendidikan;
        cvPersonil.pendidikan_nonformal = identity.pendidikanNonformal;

        res.render('pages/cv/personil-form', {
            title: 'Edit Personil CV',
            cvId: cvId,
            cv: cv,
            cvPersonil: cvPersonil,
            personil: master.personil,
            pekerjaanTerkait: pekerjaanTerkait,
            savedPekerjaanIds: savedPekerjaanIds,
            ttdList: await loadTtdPersonil(cvPersonil.id_personil),
            masterCvFiles: await loadMasterCvFiles(cv.id_perusahaan),
            error: null
        });
    } catch (err) {
        res.redirect('/cv?error=' + encodeURIComponent(err.message));
    }
});

// POST edit personil untuk CV
router.post('/:cvId/personil/edit/:personilId', isAdministrator, uploadWord.single('file_word'), async (req, res) => {
    const cvId = req.params.cvId;
    try {
        const personilId = req.params.personilId;
        const { posisi, referensi, keterangan, pp_ids } = req.body || {};

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            removeFileIfExists(req.file && req.file.filename);
            return res.redirect('/cv/edit/' + cvId + '?error=Personil CV tidak ditemukan');
        }

        // File Word hasil personil: ganti bila ada upload baru, pertahankan bila tidak ada
        let newWord = cvPersonil.file_word || null;
        if (req.file) {
            removeFileIfExists(cvPersonil.file_word);
            newWord = req.file.filename;
        }

         const idTtd = await validateTtdSelection(req.body.id_ttd, cvPersonil.id_personil);
         await db.query(
             'UPDATE cv_personil SET posisi=?, referensi=?, keterangan=?, file_word=?, id_ttd=? WHERE id=?',
             [posisi || null, referensi || null, keterangan || null, newWord, idTtd, personilId]
         );

         // Data identitas (Tempat/Tanggal Lahir, Pendidikan, Non Formal) TIDAK disimpan di sini:
         // tidak ada input pada form CV personil, dan nilai lama selalu NULL sehingga UPDATE
         // akan menimpa data personil. Sumbernya adalah data personil (tabel pendidikan/informal
         // serta kolom lokasi & tanggal_lahir pada nama_personil).

        // Simpan seleksi resume per sumber pekerjaan_personil (cv_personil_pekerjaan)
        const ppIdList = String(pp_ids || '')
            .split(',')
            .map(s => parseInt(s, 10))
            .filter(n => !isNaN(n));
        await savePekerjaanForCvPersonil(personilId, ppIdList);

        res.redirect('/cv/edit/' + cvId);
    } catch (err) {
        removeFileIfExists(req.file && req.file.filename);
        res.redirect('/cv/edit/' + cvId + '?error=' + encodeURIComponent(err.message));
    }
});

// View referensi personil CV (buka di tab baru, serve file)
router.get('/:cvId/personil/view-referensi/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.redirect('/cv?error=Personil CV tidak ditemukan');
        }

        if (cvPersonil.referensi) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', cvPersonil.referensi);
            res.sendFile(filePath);
        } else {
            res.redirect('/cv/edit/' + cvId);
        }
    } catch (err) {
        res.redirect('/cv?error=' + encodeURIComponent(err.message));
    }
});

// Helper route resolver: lihat/download file pada cv_personil (field = file_word | resume_word)
function servePersonilFile(field, label) {
    return (isDownload) => {
        return async (req, res) => {
            try {
                const cvId = req.params.cvId;
                const personilId = req.params.personilId;

                const cvPersonil = await loadCvPersonilById(personilId);
                if (!cvPersonil || cvPersonil.id_cv != cvId) {
                    return res.redirect('/cv?error=Personil CV tidak ditemukan');
                }
                const fname = cvPersonil[field];
                if (!fname) {
                    return res.status(404).send(label + ' tidak ditemukan');
                }
                const filePath = path.join(__dirname, '..', 'public', 'uploads', fname);
                if (!fs.existsSync(filePath)) {
                    return res.status(404).send(label + ' tidak ditemukan di server');
                }
                if (isDownload) {
                    // Nama unduhan: "Posisi - Nama Personil" (file_word = Word CV)
                    let dlName = fname;
                    if (field === 'file_word') {
                        const base = [cvPersonil.posisi, cvPersonil.nama_personil]
                            .map(s => String(s || '').trim()).filter(Boolean).join(' - ')
                            .replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim();
                        if (base) dlName = base + (path.extname(fname) || '.docx');
                    }
                    return res.download(filePath, dlName);
                }
                res.sendFile(filePath);
            } catch (err) {
                res.redirect('/cv?error=' + encodeURIComponent(err.message));
            }
        };
    };
}

// Lihat / download file Word hasil personil
router.get('/:cvId/personil/lihat-word/:personilId', isAdministrator, servePersonilFile('file_word', 'File Word')(false));
router.get('/:cvId/personil/download-word/:personilId', isAdministrator, servePersonilFile('file_word', 'File Word')(true));

// Lihat / download file Word Resume (hasil generate)
router.get('/:cvId/personil/lihat-resume/:personilId', isAdministrator, servePersonilFile('resume_word', 'File Word Resume')(false));
router.get('/:cvId/personil/download-resume/:personilId', isAdministrator, servePersonilFile('resume_word', 'File Word Resume')(true));

// Generate Word Resume: gabungkan seleksi pekerjaan (replikasi tab Resume) menjadi .docx
router.post('/:cvId/personil/generate-resume/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.status(404).json({ error: 'Personil CV tidak ditemukan' });
        }

        // Seleksi: dari body (seleksi live tab resume) atau dari cv_personil_pekerjaan (tersimpan)
        let ppSet;
        if (req.body.pp_ids) {
            const list = String(req.body.pp_ids)
                .split(',')
                .map(s => parseInt(s, 10))
                .filter(n => !isNaN(n));
            ppSet = new Set(list.map(String));
        } else {
            const [rows] = await db.query(
                'SELECT id_pp FROM cv_personil_pekerjaan WHERE id_cv_personil = ? AND deleted_at IS NULL',
                [personilId]
            );
            ppSet = new Set(rows.map(r => String(r.id_pp)));
        }

        const raw = await loadResumeRowsForPersonil(cvPersonil.id_personil);

        // Map terkait + lainnya, disaring seleksi (id_pp)
        const items = [];
        raw.terkait.forEach(r => {
            if (ppSet.has(String(r.id))) {
                items.push({
                    nama: r.nama, dinas: r.nama_dinas, posisi: r.posisi,
                    tgl_kontrak: r.tgl_kontrak, tgl_selesai: r.tgl_selesai,
                    keterangan: ketLabelResume(r.keterangan)
                });
            }
        });
        raw.lainnya.forEach(r => {
            if (ppSet.has(String(r.pp_id))) {
                items.push({
                    nama: r.pekerjaan_nama, dinas: r.nama_dinas, posisi: r.personil_posisi,
                    tgl_kontrak: r.tgl_kontrak, tgl_selesai: r.tgl_selesai,
                    keterangan: ketLabelResume(r.personil_keterangan)
                });
            }
        });

        // Urutkan seperti tab Resume: tahun terkini dulu, dalam satu tahun tanggal paling lama dulu
        items.sort((a, b) => {
            const ta = parseResumeTanggal(a.tgl_kontrak);
            const tb = parseResumeTanggal(b.tgl_kontrak);
            if (ta === 0 && tb === 0) return 0;
            if (ta === 0) return 1;
            if (tb === 0) return -1;
            const da = new Date(ta), db2 = new Date(tb);
            if (db2.getFullYear() !== da.getFullYear()) return db2.getFullYear() - da.getFullYear();
            return ta - tb;
        });

        // Total lama kerja (normalisasi 30 hari = 1 bulan, 12 bulan = 1 tahun)
        let totalTahun = 0, totalBulan = 0, totalHari = 0;
        items.forEach(row => {
            const dur = hitungLamaKerja(parseResumeTanggal(row.tgl_kontrak), parseResumeTanggal(row.tgl_selesai));
            if (dur) {
                totalTahun += dur.tahun;
                totalBulan += dur.bulan;
                totalHari += dur.hari;
            }
        });
        totalBulan += Math.floor(totalHari / 30);
        totalHari = totalHari % 30;
        totalTahun += Math.floor(totalBulan / 12);
        totalBulan = totalBulan % 12;
        const totalStr = (totalTahun > 0 || totalBulan > 0 || totalHari > 0)
            ? totalTahun + ' Tahun ' + totalBulan + ' Bulan ' + totalHari + ' Hari'
            : '';

        const docItems = items.map((it, idx) => ({
            no: idx + 1,
            nama: it.nama,
            dinas: it.dinas || '-',
            posisi: it.posisi || '-',
            periode: (it.tgl_kontrak || '-') + ' s/d ' + (it.tgl_selesai || '-'),
            keterangan: it.keterangan
        }));

         // Identitas CV & personil
         const personilRows = [{
             nama: cvPersonil.nama_personil,
             tempat_tanggal_lahir: cvPersonil.tempat_tanggal_lahir,
             pendidikan: cvPersonil.pendidikan,
             pendidikan_nonformal: cvPersonil.pendidikan_nonformal
         }];
         const [cvRows] = await db.query(`
             SELECT c.nama_pekerjaan, d.nama AS nama_dinas, p.nama AS nama_perusahaan
             FROM cv c
             LEFT JOIN dinas d ON c.id_dinas = d.id
             LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
             WHERE c.id = ? AND c.deleted_at IS NULL
         `, [cvId]);

        // Determine template from master_cv based on company
        let templateName = 'corporate'; // default
        if (cvRows.length > 0 && cvRows[0].id_perusahaan) {
            const [masterCvRows] = await db.query(
                'SELECT template FROM master_cv WHERE id_perusahaan = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1',
                [cvRows[0].id_perusahaan]
            );
            if (masterCvRows.length > 0 && masterCvRows[0].template) {
                templateName = masterCvRows[0].template;
            }
        }

        // Identitas (Tempat/Tanggal Lahir, Pendidikan, Pendidikan Non Formal) dari data personil
        const identity = await buildPersonilIdentity(cvPersonil.id_personil);

        const buffer = await buildResumeDocx({
            namaPersonil: cvPersonil.nama_personil || '',
            namaPekerjaan: cvRows.length ? cvRows[0].nama_pekerjaan : '',
            namaPerusahaan: cvRows.length ? cvRows[0].nama_perusahaan : '',
            namaDinas: cvRows.length ? cvRows[0].nama_dinas : '',
            posisi: cvPersonil.posisi || '',
            tempatTanggalLahir: identity.tempatTanggalLahir,
            pendidikan: identity.pendidikan,
            pendidikanNonformal: identity.pendidikanNonformal,
            items: docItems,
            totalLamaKerja: totalStr
        }, templateName);

        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + '.docx';
        fs.writeFileSync(path.join(__dirname, '..', 'public', 'uploads', uniqueName), buffer);

        // Hapus file generate lama, perbarui kolom resume_word
        removeFileIfExists(cvPersonil.resume_word);
        await db.query('UPDATE cv_personil SET resume_word = ? WHERE id = ?', [uniqueName, personilId]);

         res.json({ success: true, file_word: uniqueName, count: docItems.length, totalLamaKerja: totalStr });
     } catch (err) {
         console.error('Generate resume error:', err);
         res.status(500).json({ error: err.message });
     }
 });

// Generate Word CV dengan format khusus seperti contoh
router.post('/:cvId/personil/generate-word-cv/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.status(404).json({ error: 'Personil CV tidak ditemukan' });
        }

        // Seleksi: dari body (seleksi live tab Resume) BILA dikirim, selain itu dari
        // cv_personil_pekerjaan (tersimpan). Selaras dengan tab Resume (generate-resume).
        const bodyHasPpIds = req.body && Object.prototype.hasOwnProperty.call(req.body, 'pp_ids');
        let ppSet;
        if (bodyHasPpIds) {
            const list = String(req.body.pp_ids || '')
                .split(',')
                .map(s => parseInt(s, 10))
                .filter(n => !isNaN(n));
            ppSet = new Set(list.map(String));
        } else {
            const [selRows] = await db.query(
                'SELECT id_pp FROM cv_personil_pekerjaan WHERE id_cv_personil = ? AND deleted_at IS NULL AND id_pp IS NOT NULL',
                [personilId]
            );
            ppSet = new Set(selRows.map(r => String(r.id_pp)));
        }

        // Ambil detail pekerjaan lengkap untuk SEMUA baris terpilih (id_pp). Termasuk baris
        // "tambahan" milik personil lain agar isi Word CV sama dengan tab Resume.
        const itemSelect = `
            SELECT
                pp.id AS id_pp,
                p.id AS id_pekerjaan,
                p.nama AS nama_proyek,
                p.uraian,
                YEAR(COALESCE(p.tgl_selesai, p.tgl_kontrak)) AS tahun,
                DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak,
                DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
                d.nama AS pengguna_jasa,
                per.nama AS nama_perusahaan,
                p.id_perusahaan AS id_perusahaan,
                pp.posisi AS posisi_penugasan,
                pp.keterangan,
                pp.referensi
            FROM pekerjaan_personil pp
            JOIN pekerjaan p ON pp.id_pekerjaan = p.id
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan per ON p.id_perusahaan = per.id
        `;
        const itemOrder = ' ORDER BY tahun DESC, p.tgl_kontrak ASC, p.nama ASC';

        let rows;
        if (bodyHasPpIds || ppSet.size > 0) {
            // Hormati seleksi persis (seleksi live kosong → tanpa baris)
            const ids = Array.from(ppSet).map(s => parseInt(s, 10)).filter(n => !isNaN(n));
            if (ids.length > 0) {
                [rows] = await db.query(
                    itemSelect +
                    ` WHERE pp.id IN (${ids.map(() => '?').join(',')}) AND pp.deleted_at IS NULL AND p.deleted_at IS NULL` +
                    itemOrder,
                    ids
                );
            } else {
                rows = [];
            }
        } else {
            // Belum ada seleksi tersimpan → semua pekerjaan milik personil ini
            [rows] = await db.query(
                itemSelect +
                ' WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL' +
                itemOrder,
                [cvPersonil.id_personil]
            );
        }

        // Identitas CV (dipakai juga untuk menilai Status Kepegawaian per proyek)
        const [cvRows] = await db.query(`
            SELECT c.nama_pekerjaan, c.id_perusahaan, d.nama AS nama_dinas, p.nama AS nama_perusahaan,
                   p.nama_directur AS nama_direktur
            FROM cv c
            LEFT JOIN dinas d ON c.id_dinas = d.id
            LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
            WHERE c.id = ? AND c.deleted_at IS NULL
        `, [cvId]);
        const companyName = cvRows.length ? (cvRows[0].nama_perusahaan || '') : '';
        const namaDirektur = cvRows.length ? (cvRows[0].nama_direktur || '') : '';
        const cvCompanyId = cvRows.length ? cvRows[0].id_perusahaan : null;

        // Field b "Lokasi Proyek" mengikuti aturan tampilan lokasi (kab/kota / Provinsi X / Republik Indonesia)
        const lokasiMap = await buildLokasiDisplayMap(db, rows.map(r => r.id_pekerjaan));
        rows.forEach(r => { r.lokasi_proyek = lokasiMap[r.id_pekerjaan] || ''; });

        // Field h "Status Kepegawaian pada Perusahaan":
        //   "Tetap" bila perusahaan proyek SAMA dengan perusahaan CV, selain itu "Tidak Tetap".
        const isSameCompany = (r) =>
            cvCompanyId != null && r.id_perusahaan != null &&
            String(r.id_perusahaan) === String(cvCompanyId);

        // Field c "Uraian Tugas" mengikuti uraian Master CV milik perusahaan CV.
        // Rich text CKEditor dipetakan per baris: <ul><li> -> bullet Word sungguhan,
        // <ol><li> -> nomor "1. teks", paragraf biasa -> baris biasa.
        let masterUraian = [];
        let masterLogo = null;      // { file, width, height, type }
        let masterLogoPosition = 'center';  // left | center | right | full
        let masterFont = null;      // nama font (string)
        let masterFontSize = null;  // dalam pt (number)
        if (cvCompanyId != null) {
            const [mcRows] = await db.query(
                `SELECT uraian, logo, logo_position, font, font_size FROM master_cv
                 WHERE id_perusahaan = ? AND deleted_at IS NULL
                 ORDER BY id DESC LIMIT 1`,
                [cvCompanyId]
            );
            if (mcRows.length > 0) {
                const mc = mcRows[0];
                masterUraian = htmlToDocxLines(mc.uraian);
                if (mc.logo) {
                    const logoPath = path.join(__dirname, '..', 'public', 'uploads', mc.logo);
                    if (fs.existsSync(logoPath)) {
                        const ext = path.extname(logoPath).toLowerCase().replace('.', '');
                        let type = 'jpg';
                        if (ext === 'png') type = 'png';
                        else if (ext === 'gif') type = 'gif';
                        else if (ext === 'bmp') type = 'bmp';
                        else if (ext === 'tiff' || ext === 'tif') type = 'tiff';
                        else if (ext === 'svg') type = 'svg';
                        // Ukuran default untuk logo yang diupload (bisa disesuaikan nanti)
                        masterLogo = { file: logoPath, width: 200, height: 100, type };
                    }
                }
                if (mc.logo_position) masterLogoPosition = mc.logo_position;
                if (mc.font) masterFont = mc.font;
                if (mc.font_size) masterFontSize = parseInt(mc.font_size, 10);
            }
        }

        const items = rows.map(r => {
            const mulai = formatTanggalIndo(r.tgl_kontrak, BULAN_ID);
            const selesai = formatTanggalIndo(r.tgl_selesai, BULAN_ID);
            const waktu = (mulai && selesai) ? (mulai + ' - ' + selesai) : (mulai || selesai || '');
            return {
                tahun: r.tahun ? String(r.tahun) : '-',
                namaProyek: r.nama_proyek || '',
                lokasiProyek: r.lokasi_proyek || '',
                penggunaJasa: r.pengguna_jasa || '',
                namaPerusahaan: r.nama_perusahaan || '-',
                uraianTugas: (masterUraian.length > 0 ? masterUraian : (r.uraian || '')),
                waktuPelaksanaan: waktu,
                posisiPenugasan: r.posisi_penugasan || '',
                statusKepegawaian: isSameCompany(r) ? 'Tetap' : 'Tidak Tetap',
                suratReferensi: r.referensi ? 'Ada' : 'Tidak Ada'
            };
        });

        // Identitas personil (Tempat/Tanggal Lahir, Pendidikan, Non Formal)
        const identity = await buildPersonilIdentity(cvPersonil.id_personil);

        // Gambar tanda tangan: pilihan cv_personil.id_ttd, atau TTD aktif terbaru.
        const ttdFileForCv = await resolveTtdFileForCv(cvPersonil.id_personil, cvPersonil.id_ttd);
        const tandaTangan = ttdFileForCv
            ? loadTandaTanganImage(path.join(__dirname, '..', 'public', 'uploads', ttdFileForCv))
            : null;

        // Desain seragam + override dari Master CV (logo unggahan, font, ukuran, posisi logo)
        const design = resolveDesign(companyName);
        if (masterLogo) {
            design.logos = [masterLogo];
        }
        if (masterLogoPosition) design.logoPosition = masterLogoPosition;
        // Format HRV/TJD (meniru file contoh) mengunci font & ukuran; selain itu ikut Master CV
        if (masterFont && !design.lockFont) design.font = masterFont;
        if (masterFontSize && !design.lockFont) design.bodySize = masterFontSize * 2; // pt -> half-points

        const buffer = await buildMasterCvDocx({
            design: design,
            namaPersonil: cvPersonil.nama_personil || '',
            posisi: cvPersonil.posisi || '',
            namaPerusahaan: companyName,
            namaDirektur: namaDirektur,
            tempatTanggalLahir: identity.tempatTanggalLahir,
            pendidikan: identity.pendidikan,
            pendidikanNonformal: identity.pendidikanNonformal,
            items: items,
            tandaTangan: tandaTangan
        });

        // Simpan ke server & database (kolom file_word), hapus hasil generate lama
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + '.docx';
        fs.writeFileSync(path.join(__dirname, '..', 'public', 'uploads', uniqueName), buffer);
        removeFileIfExists(cvPersonil.file_word);
        await db.query('UPDATE cv_personil SET file_word = ? WHERE id = ?', [uniqueName, personilId]);

        // Sekaligus dikirim sebagai unduhan. Format nama file: "Posisi - Nama Personil"
        const safeName = [cvPersonil.posisi, cvPersonil.nama_personil]
            .map(s => String(s || '').trim()).filter(Boolean).join(' - ')
            .replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim() || 'CV';
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition',
            `attachment; filename="CV.docx"; filename*=UTF-8''${encodeURIComponent(safeName)}.docx`);
        res.send(buffer);
    } catch (err) {
        console.error('Generate Word CV error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Generate combined PDF of references
router.post('/:cvId/personil/generate-ref-pdf/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.status(404).json({ error: 'Personil CV tidak ditemukan' });
        }

        // Get selected pp_ids from body (live selection from Resume tab) or from db
        const bodyHasPpIds = req.body && Object.prototype.hasOwnProperty.call(req.body, 'pp_ids');
        let ppSet;
        if (bodyHasPpIds) {
            const list = String(req.body.pp_ids || '')
                .split(',')
                .map(s => parseInt(s, 10))
                .filter(n => !isNaN(n));
            ppSet = new Set(list.map(String));
        } else {
            const [selRows] = await db.query(
                'SELECT id_pp FROM cv_personil_pekerjaan WHERE id_cv_personil = ? AND deleted_at IS NULL AND id_pp IS NOT NULL',
                [personilId]
            );
            ppSet = new Set(selRows.map(r => String(r.id_pp)));
        }

        // If no references are explicitly selected, use all available references for this personil
        if (ppSet.size === 0) {
            const [allRefRows] = await db.query(
                'SELECT id FROM pekerjaan_personil WHERE id_personil = ? AND deleted_at IS NULL AND referensi IS NOT NULL AND referensi != ""',
                [cvPersonil.id_personil]
            );
            ppSet = new Set(allRefRows.map(r => String(r.id)));
            
            // If still no references, return error
            if (ppSet.size === 0) {
                return res.status(400).json({ error: 'Tidak ada referensi yang tersedia untuk personil ini' });
            }
        }

        // Collect PDF paths for selected references, ordered like in resume/Word CV
        let pdfPaths = [];
        
        if (ppSet.size > 0) {
            const ids = Array.from(ppSet).map(s => parseInt(s, 10)).filter(n => !isNaN(n));
            if (ids.length > 0) {
                const [refRows] = await db.query(
                    `SELECT pp.id, pp.referensi 
                     FROM pekerjaan_personil pp
                     JOIN pekerjaan p ON pp.id_pekerjaan = p.id
                     WHERE pp.id IN (${ids.map(() => '?').join(',')}) 
                       AND pp.deleted_at IS NULL 
                       AND pp.referensi IS NOT NULL 
                       AND pp.referensi != ""
                     ORDER BY YEAR(p.tgl_kontrak) DESC, p.tgl_kontrak ASC, p.nama ASC`,
                    ids
                );
                
                for (const row of refRows) {
                    const pdfPath = path.join(__dirname, '..', 'public', 'uploads', row.referensi);
                    if (fs.existsSync(pdfPath)) {
                        pdfPaths.push(pdfPath);
                    }
                }
            }
        }

        if (pdfPaths.length === 0) {
            return res.status(400).json({ error: 'Tidak ada file PDF referensi yang ditemukan' });
        }

        // Combine PDFs
        const { combinePdfs } = require('../helpers/pdfMerge');
        const outputName = Date.now() + '-' + Math.round(Math.random() * 1E9) + '.pdf';
        const outputPath = path.join(__dirname, '..', 'public', 'uploads', outputName);
        await combinePdfs(pdfPaths, outputPath);

        // Update cv_personil with pdf_word
        removeFileIfExists(cvPersonil.pdf_word);
        await db.query('UPDATE cv_personil SET pdf_word = ? WHERE id = ?', [outputName, personilId]);

        res.json({ success: true, pdf_word: outputName, count: pdfPaths.length });
    } catch (err) {
        console.error('Generate REF PDF error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Hapus personil dari CV
router.get('/:cvId/personil/hapus/:personilId', isAdministrator, async (req, res) => {
    try {
        const cvId = req.params.cvId;
        const personilId = req.params.personilId;

        const cvPersonil = await loadCvPersonilById(personilId);
        if (!cvPersonil || cvPersonil.id_cv != cvId) {
            return res.redirect('/cv/edit/' + cvId + '?error=Personil CV tidak ditemukan');
        }

        // Soft delete cv_personil
        await db.query('UPDATE cv_personil SET deleted_at = NOW() WHERE id = ?', [personilId]);
        // Also soft delete related cv_personil_pekerjaan
        await db.query('UPDATE cv_personil_pekerjaan SET deleted_at = NOW() WHERE id_cv_personil = ? AND deleted_at IS NULL', [personilId]);

        res.redirect('/cv/edit/' + cvId);
    } catch (err) {
        res.redirect('/cv/edit/' + cvId + '?error=' + encodeURIComponent(err.message));
    }
});

// API: Simpan pekerjaan terpilih untuk cv_personil
router.post('/personil/:cvId/personil/:cvPersonilId/pekerjaan', isAdministrator, async (req, res) => {
    try {
        const cvPersonilId = parseInt(req.params.cvPersonilId, 10);
        if (isNaN(cvPersonilId)) {
            return res.status(400).json({ error: 'ID cv_personil tidak valid' });
        }

        // Verify cv_personil exists and belongs to the CV
        const [cpRows] = await db.query(
            'SELECT id FROM cv_personil WHERE id = ? AND id_cv = ? AND deleted_at IS NULL',
            [cvPersonilId, req.params.cvId]
        );
        if (cpRows.length === 0) {
            return res.status(404).json({ error: 'cv_personil tidak ditemukan' });
        }

        // Seleksi disimpan per pekerjaan_personil (id_pp) agar centang pulih per baris.
        const ppIds = Array.isArray(req.body.pp_ids) ? req.body.pp_ids : [];
        await savePekerjaanForCvPersonil(cvPersonilId, ppIds);

        res.json({ success: true });
    } catch (err) {
        console.error('Save selected pekerjaan error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Personil CV - collect all CVs and Pekerjaan for a personil
router.get('/personil/:id', isAdministrator, async (req, res) => {
    try {
        const personilId = req.params.id;

        // Get personil info
        const [personilRows] = await db.query('SELECT * FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [personilId]);
        if (personilRows.length === 0) return res.redirect('/cv');
        const personil = personilRows[0];

        // Get CVs where this personil is involved
        const [cvRows] = await db.query(`
            SELECT c.*, cp.posisi AS cv_posisi, cp.referensi AS cv_referensi, cp.keterangan AS cv_keterangan,
                   d.nama AS nama_dinas, p.nama AS nama_perusahaan,
                   DATE_FORMAT(c.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak_raw,
                   DATE_FORMAT(c.tgl_selesai, '%d-%m-%Y') AS tgl_selesai_raw
            FROM cv c
            JOIN cv_personil cp ON c.id = cp.id_cv
            LEFT JOIN dinas d ON c.id_dinas = d.id
            LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
            WHERE cp.id_personil = ? AND cp.deleted_at IS NULL AND c.deleted_at IS NULL
            ORDER BY c.id DESC
        `, [personilId]);

        const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

        // Process CVs
        for (const cv of cvRows) {
            cv.tgl_kontrak_fmt = formatTanggalIndo(cv.tgl_kontrak_raw, BULAN);
            cv.tgl_selesai_fmt = formatTanggalIndo(cv.tgl_selesai_raw, BULAN);

            // Load selected pekerjaan for each cv_personil in this CV
            cv.selectedPekerjaan = {};
            const [cvPersonilRows] = await db.query(
                'SELECT id FROM cv_personil WHERE id_cv = ? AND deleted_at IS NULL',
                [cv.id]
            );
            for (const cp of cvPersonilRows) {
                cv.selectedPekerjaan[cp.id] = await loadSelectedPekerjaanForCvPersonil(cp.id);
            }

            // Get sub klasifikasi for this CV
            const [subKl] = await db.query(`
                SELECT sk.nama, sk.kode, k.nama AS nama_klasifikasi, csk.sumber
                FROM cv_sub_klasifikasi csk
                JOIN sub_klasifikasi sk ON csk.id_sub_klasifikasi = sk.id
                LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
                WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber IN ('master', 'sbu_konstruksi') AND sk.deleted_at IS NULL
            `, [cv.id]);
            const [nibRows] = await db.query(`
                SELECT n.kode_kbli, n.judul_kbli, pr.nama AS nama_perusahaan, csk.sumber
                FROM cv_sub_klasifikasi csk
                JOIN nib_perusahaan_detail n ON csk.id_sumber = n.id
                JOIN nib_perusahaan np ON n.id_nib = np.id
                JOIN perusahaan pr ON np.id_perusahaan = pr.id
                WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'nib' AND n.deleted_at IS NULL AND np.deleted_at IS NULL AND pr.deleted_at IS NULL
            `, [cv.id]);
            const [klbiRows] = await db.query(`
                SELECT kl.kode, kl.judul, csk.sumber
                FROM cv_sub_klasifikasi csk
                JOIN klbi kl ON csk.id_sumber = kl.id
                WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'klbi' AND kl.deleted_at IS NULL
            `, [cv.id]);
            const [nkRows] = await db.query(`
                SELECT s.sub_layanan, s.kode_sub_layanan, csk.sumber
                FROM cv_sub_klasifikasi csk
                JOIN sbu_non_konstruksi s ON csk.id_sumber = s.id
                WHERE csk.id_cv = ? AND csk.deleted_at IS NULL AND csk.sumber = 'sbu_non_konstruksi' AND s.deleted_at IS NULL
            `, [cv.id]);

            cv.sub_klasifikasi = [];
            for (const r of subKl) {
                cv.sub_klasifikasi.push({ sumber: r.sumber, nama: r.nama, kode: r.kode, label: (r.kode ? r.kode + ' - ' : '') + r.nama });
            }
            for (const r of nibRows) {
                cv.sub_klasifikasi.push({ sumber: r.sumber, nama: r.judul_kbli, kode: r.kode_kbli, label: 'NIB: ' + r.kode_kbli + ' - ' + r.judul_kbli + ' (' + r.nama_perusahaan + ')' });
            }
            for (const r of klbiRows) {
                cv.sub_klasifikasi.push({ sumber: r.sumber, nama: r.judul, kode: r.kode, label: 'KLBI: ' + r.kode + ' - ' + r.judul });
            }
            for (const r of nkRows) {
                cv.sub_klasifikasi.push({ sumber: r.sumber, nama: r.sub_layanan, kode: r.kode_sub_layanan, label: 'SBU-NK: ' + r.sub_layanan + (r.kode_sub_layanan ? ' (' + r.kode_sub_layanan + ')' : '') });
            }

            // Get lokasi for this CV (bertingkat: kabupaten/kota, "Provinsi X", atau "Republik Indonesia")
            cv.lokasi = await loadLokasiNames(cv.id, cv.lokasi_type);
            cv.lokasiLabels = formatLokasiLabels(cv.lokasi);
        }

        // Get Pekerjaan where this personil is involved
        const [pekerjaanRows] = await db.query(`
            SELECT p.*, pp.id AS id_pp, pp.posisi AS pp_posisi, pp.referensi AS pp_referensi, pp.keterangan AS pp_keterangan,
                   d.nama AS nama_dinas, pr.nama AS nama_perusahaan,
                   DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak_raw,
                   DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai_raw
            FROM pekerjaan p
            JOIN pekerjaan_personil pp ON p.id = pp.id_pekerjaan
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
            WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
            ORDER BY p.id DESC
        `, [personilId]);

        for (const pk of pekerjaanRows) {
            pk.tgl_kontrak_fmt = formatTanggalIndo(pk.tgl_kontrak_raw, BULAN);
            pk.tgl_selesai_fmt = formatTanggalIndo(pk.tgl_selesai_raw, BULAN);

            // Get sub klasifikasi for this Pekerjaan
            const [subKlPk] = await db.query(`
                SELECT sk.nama, sk.kode, k.nama AS nama_klasifikasi
                FROM pekerjaan_sub_klasifikasi psk
                JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id
                LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
                WHERE psk.id_pekerjaan = ? AND psk.deleted_at IS NULL AND sk.deleted_at IS NULL
            `, [pk.id]);
            pk.sub_klasifikasi = subKlPk.map(r => ({ nama: r.nama, kode: r.kode, label: (r.kode ? r.kode + ' - ' : '') + r.nama }));

            // Get lokasi for this Pekerjaan
            const [lokasiPk] = await db.query('SELECT * FROM pekerjaan_lokasi WHERE id_pekerjaan = ? AND deleted_at IS NULL', [pk.id]);
            pk.lokasi = [];
            if (lokasiPk.length > 0) {
                const [allLokasi] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi');
                const lokasiMap = {};
                allLokasi.forEach(l => { lokasiMap[l.id] = l; });
                for (const loc of lokasiPk) {
                    if (lokasiMap[loc.id_lokasi]) {
                        pk.lokasi.push(lokasiMap[loc.id_lokasi]);
                    }
                }
            }
        }

        // Label Lokasi bertingkat (kabupaten/kota, "Provinsi X", atau "Republik Indonesia")
        const lokasiPkMap = await buildLokasiDisplayMap(db, pekerjaanRows.map(p => p.id));
        pekerjaanRows.forEach(p => { p.lokasiLabels = lokasiPkMap[p.id] ? lokasiPkMap[p.id].split(', ') : []; });

        res.render('pages/cv/personil-cv', {
            title: 'CV Personil - ' + personil.nama,
            personil: personil,
            cvs: cvRows,
            pekerjaan: pekerjaanRows,
            query: req.query
        });
    } catch (err) {
        console.error('Personil CV error:', err);
        res.redirect('/cv?error=' + encodeURIComponent(err.message));
    }
});

// Edit form
router.get('/edit/:id', isAdministrator, async (req, res) => {
    try {
        const cv = await loadCVById(req.params.id);
        if (!cv) return res.redirect('/cv');

        const master = await loadMasterData();
        res.render('pages/cv/form', {
            title: 'Edit CV',
            cv: cv,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            lokasiRows: master.lokasiRows,
            personil: master.personil,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            subKlasifikasiOptionsObj: master.subKlasifikasiOptionsObj,
            selectedSubKlasifikasi: await loadSelectedSubKlasifikasi(cv.id),
            selectedLokasiIds: cv.selectedLokasiIds,
            selectedPersonil: cv.selectedPersonil || [],
            error: null
        });
    } catch (err) {
        res.redirect('/cv');
    }
});

// Update
router.post('/edit/:id', isAdministrator, async (req, res) => {
    const { nama_pekerjaan, id_dinas, id_perusahaan, link_lpse } = req.body;
    // Lihat catatan pada POST /tambah: parser qs menghapus tanda kurung pada nama field.
    const subKlasifikasi = asArray(req.body.sub_klasifikasi || req.body['sub_klasifikasi[]']);
    const lokasi = asArray(req.body.lokasi || req.body['lokasi[]']);
    const personilItems = buildPersonilItems(req.body);

    try {
        await db.query(
            `UPDATE cv SET
                 nama_pekerjaan=?, id_dinas=?, id_perusahaan=?, link_lpse=?
              WHERE id=?`,
            [nama_pekerjaan, id_dinas || null, id_perusahaan || null, link_lpse ? link_lpse.trim() : null, req.params.id]
        );
        await saveSubKlasifikasi(req.params.id, subKlasifikasi);
        await saveLokasi(req.params.id, lokasi);
        await savePersonil(req.params.id, personilItems);
        res.redirect('/cv');
    } catch (err) {
        const cv = await loadCVById(req.params.id);
        const master = await loadMasterData();
        res.render('pages/cv/form', {
            title: 'Edit CV',
            cv: cv || { id: req.params.id, ...req.body },
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            lokasiRows: master.lokasiRows,
            personil: master.personil,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            subKlasifikasiOptionsObj: master.subKlasifikasiOptionsObj,
            selectedSubKlasifikasi: subKlasifikasi,
            selectedLokasiIds: lokasi,
            selectedPersonil: personilItems,
            error: err.message
        });
    }
});

// Delete
router.get('/hapus/:id', isAdministrator, async (req, res) => {
    try {
        await db.query('UPDATE cv SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        await db.query('UPDATE cv_sub_klasifikasi SET deleted_at = NOW() WHERE id_cv = ? AND deleted_at IS NULL', [req.params.id]);
        await db.query('UPDATE cv_lokasi SET deleted_at = NOW() WHERE id_cv = ? AND deleted_at IS NULL', [req.params.id]);
        res.redirect('/cv');
    } catch (err) {
        res.redirect('/cv');
    }
});

// Menang - copy CV to Pekerjaan
router.get('/menang/:id', isAdministrator, async (req, res) => {
    try {
        const [cvRows] = await db.query(`
            SELECT c.*, d.nama AS nama_dinas, p.nama AS nama_perusahaan
            FROM cv c
            LEFT JOIN dinas d ON c.id_dinas = d.id
            LEFT JOIN perusahaan p ON c.id_perusahaan = p.id
            WHERE c.id = ? AND c.deleted_at IS NULL
        `, [req.params.id]);

        if (cvRows.length === 0) {
            return res.redirect('/cv?error=CV tidak ditemukan');
        }

        const cv = cvRows[0];

        // Load sub_klasifikasi for this CV
        const [subKl] = await db.query(`
            SELECT sk.* FROM sub_klasifikasi sk
            JOIN cv_sub_klasifikasi csk ON sk.id = csk.id_sub_klasifikasi
            WHERE csk.id_cv = ? AND csk.deleted_at IS NULL
        `, [req.params.id]);

        // Load lokasi for this CV
        const [lokasi] = await db.query(`
            SELECT * FROM cv_lokasi WHERE id_cv = ? AND deleted_at IS NULL
        `, [req.params.id]);

        // Map lokasi_type from CV (nasional/provinsi/kabupaten) to Pekerjaan (nasional/provinsi)
        const lokasiTypeMap = { 'nasional': 'nasional', 'provinsi': 'provinsi', 'kabupaten': 'provinsi' };
        const lokasiType = lokasiTypeMap[cv.lokasi_type] || 'provinsi';

        // Create Pekerjaan
        const [result] = await db.query(`
            INSERT INTO pekerjaan (nama, id_dinas, id_perusahaan, no_kontrak, tgl_kontrak, tgl_selesai, uraian, nilai, lokasi_type, id_cv_source)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            cv.nama_pekerjaan,
            cv.id_dinas || null,
            cv.id_perusahaan || null,
            cv.no_kontrak || null,
            cv.tgl_kontrak || null,
            cv.tgl_selesai || null,
            cv.uraian || null,
            cv.nilai || null,
            lokasiType,
            req.params.id
        ]);

        const pekerjaanId = result.insertId;

        // Copy sub_klasifikasi
        if (subKl.length > 0) {
            for (const sk of subKl) {
                await db.query(
                    'INSERT INTO pekerjaan_sub_klasifikasi (id_pekerjaan, id_sub_klasifikasi) VALUES (?, ?)',
                    [pekerjaanId, sk.id]
                );
            }
        }

        // Copy lokasi
        if (lokasi.length > 0) {
            for (const loc of lokasi) {
                await db.query(
                    'INSERT INTO pekerjaan_lokasi (id_pekerjaan, id_lokasi) VALUES (?, ?)',
                    [pekerjaanId, loc.id_lokasi || null]
                );
            }
        }

        // Copy personil
        const [personilCV] = await db.query(`
            SELECT id_personil, posisi, referensi, keterangan FROM cv_personil
            WHERE id_cv = ? AND deleted_at IS NULL
        `, [req.params.id]);

        if (personilCV.length > 0) {
            for (const p of personilCV) {
                await db.query(
                    'INSERT INTO pekerjaan_personil (id_pekerjaan, id_personil, posisi, referensi, keterangan) VALUES (?, ?, ?, ?, ?)',
                    [pekerjaanId, p.id_personil || null, p.posisi || null, p.referensi || null, p.keterangan || null]
                );
            }
        }

        res.redirect('/pekerjaan?success=CV berhasil di-copy ke Pekerjaan');
    } catch (err) {
        console.error('Menang error:', err);
        res.redirect('/cv?error=Gagal men-copy CV ke Pekerjaan: ' + encodeURIComponent(err.message));
    }
});

// AJAX: Create personil (nama_personil) for CV modal
router.post('/personil/tambah', isAdministrator, async (req, res) => {
    try {
        const { nama } = req.body;
        if (!nama || !nama.trim()) {
            return res.status(400).json({ success: false, error: 'Nama personil wajib diisi!' });
        }
        const [result] = await db.query('INSERT INTO nama_personil (nama) VALUES (?)', [nama.trim()]);
        res.json({ success: true, personil: { id: result.insertId, nama: nama.trim() } });
    } catch (err) {
        console.error('Create personil error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;

