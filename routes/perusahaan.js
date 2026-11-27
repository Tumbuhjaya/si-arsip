const express = require('express');
const router = express.Router();
const db = require('../config/database');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}


// Multer config untuk upload dokumen sub klasifikasi
const storage = multer.diskStorage({
    destination: function(req, file, cb) {
        cb(null, path.join(__dirname, '..', 'public', 'uploads'));
    },
    filename: function(req, file, cb) {
        var uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const uploadDokumen = multer({
    storage: storage,
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
    fileFilter: function(req, file, cb) {
        var allowed = /pdf|doc|docx|jpg|jpeg|png/;
        var ext = allowed.test(path.extname(file.originalname).toLowerCase());
        var mime = allowed.test(file.mimetype);
        if (ext || mime) return cb(null, true);
        cb(new Error('Hanya file PDF, DOC, DOCX, JPG, PNG yang diizinkan!'));
    }
}).fields([
    { name: 'subklas_dokumen_file[]', maxCount: 20 },
    { name: 'dokumen', maxCount: 1 },
    { name: 'nib_dokumen_baru', maxCount: 1 }
]);

// Helper: load sub klasifikasi dengan nama klasifikasi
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

// Helper: load ijin usaha
async function loadIjinUsaha() {
    const [rows] = await db.query('SELECT id, jenis FROM ijin_usaha WHERE deleted_at IS NULL ORDER BY jenis ASC');
    return rows;
}

// Helper: load KBLI
async function loadKBLI() {
    const [rows] = await db.query('SELECT id, kode, judul FROM klbi WHERE deleted_at IS NULL ORDER BY kode ASC');
    return rows;
}

// Helper: load master SBU Non Konstruksi (bidang / sub_bidang / layanan)
async function loadSbuNonKonstruksi() {
    const [rows] = await db.query(`
        SELECT * FROM sbu_non_konstruksi WHERE deleted_at IS NULL
        ORDER BY bidang ASC, sub_bidang ASC, layanan ASC
    `);
    return rows;
}

// Helper: ambil teks layanan dari master (fallback sub_layanan / sub_bidang / bidang)
function sbuNkLayananLabel(row) {
    if (!row) return null;
    let sub = row.sub_layanan || '';
    if (sub) {
        try {
            const parsed = JSON.parse(sub);
            if (Array.isArray(parsed) && parsed.length && parsed[0] && parsed[0].sub_layanan) {
                sub = parsed[0].sub_layanan;
            }
        } catch (e) { /* nilai legacy string */ }
    }
    return (sub || row.layanan || row.sub_bidang || row.bidang || '').trim() || null;
}

// Helper: lookup master berdasarkan id
async function getSbuNonKonstruksiById(id) {
    if (!id) return null;
    const [rows] = await db.query('SELECT * FROM sbu_non_konstruksi WHERE id = ? AND deleted_at IS NULL', [id]);
    return rows[0] || null;
}

// Helper: unique sub_layanan + kode_sub_layanan from master for dropdowns (dari JSON sub_layanan atau nilai flat)
async function loadSbuNkSubLayananOptions() {
    const [rows] = await db.query(`
        SELECT sub_layanan, kode_sub_layanan FROM sbu_non_konstruksi
        WHERE deleted_at IS NULL AND sub_layanan IS NOT NULL AND sub_layanan <> ''
    `);
    const map = new Map();
    rows.forEach((r) => {
        let items = [];
        try {
            const parsed = JSON.parse(r.sub_layanan);
            if (Array.isArray(parsed)) items = parsed;
        } catch (e) { /* nilai legacy string */ }
        if (!items.length) items = [{ sub_layanan: r.sub_layanan, kode: r.kode_sub_layanan || '' }];
        items.forEach((it) => {
            const name = (it && it.sub_layanan) ? String(it.sub_layanan).trim() : '';
            if (name && !map.has(name)) map.set(name, (it && it.kode) ? String(it.kode) : '');
        });
    });
    return Array.from(map.entries())
        .map(([sub_layanan, kode_sub_layanan]) => ({ sub_layanan, kode_sub_layanan }))
        .sort((a, b) => a.sub_layanan.localeCompare(b.sub_layanan));
}

// Helper: load akta perusahaan
async function loadAktaPerusahaan(idPerusahaan) {
    const [rows] = await db.query(`
        SELECT *,
               DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal_input,
               DATE_FORMAT(tanggal, '%d %M %Y') AS tanggal_fmt
        FROM akta_perusahaan
        WHERE id_perusahaan = ? AND deleted_at IS NULL
        ORDER BY tanggal ASC, id ASC
    `, [idPerusahaan]);
    return rows;
}

// Helper: load single akta perusahaan
async function loadAktaPerusahaanById(id) {
    const [rows] = await db.query(`
        SELECT *,
               DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal_input
        FROM akta_perusahaan
        WHERE id = ? AND deleted_at IS NULL
    `, [id]);
    return rows[0] || null;
}

// Helper: save akta perusahaan (UPDATE/INSERT by id — tidak pernah menghapus baris yang tidak dikirim ulang)
async function saveAktaPerusahaan(idPerusahaan, body) {
    const [existingRows] = await db.query('SELECT id FROM akta_perusahaan WHERE id_perusahaan = ? AND deleted_at IS NULL', [idPerusahaan]);

    const ids = body.akta_id || [];
    const tanggals = body.akta_tanggal || [];
    const nomors = body.akta_nomor || [];
    const notariss = body.akta_notaris || [];
    const dokumenLama = body.akta_dokumen_lama || [];

    const idArr = Array.isArray(ids) ? ids : [ids];
    const tglArr = Array.isArray(tanggals) ? tanggals : [tanggals];
    const nomArr = Array.isArray(nomors) ? nomors : [nomors];
    const notArr = Array.isArray(notariss) ? notariss : [notariss];
    const dokLama = Array.isArray(dokumenLama) ? dokumenLama : [dokumenLama];

    const submittedIds = new Set();
    for (let i = 0; i < idArr.length; i++) {
        const hasData = tglArr[i] || nomArr[i] || notArr[i] || dokLama[i];
        if (idArr[i]) {
            submittedIds.add(String(idArr[i]));
            if (hasData) {
                await db.query(
                    'UPDATE akta_perusahaan SET tanggal=?, nomor=?, nama_notaris=?, dokumen=? WHERE id=? AND deleted_at IS NULL',
                    [(tglArr[i] || '').trim() || null, (nomArr[i] || '').trim() || null, (notArr[i] || '').trim() || null, dokLama[i] || null, idArr[i]]
                );
            } else {
                // Baris dikirim tanpa data — anggap dihapus oleh pengguna
                await db.query('UPDATE akta_perusahaan SET deleted_at = NOW() WHERE id=? AND deleted_at IS NULL', [idArr[i]]);
            }
        } else if (hasData) {
            await db.query(
                'INSERT INTO akta_perusahaan (id_perusahaan, tanggal, nomor, nama_notaris, dokumen) VALUES (?, ?, ?, ?, ?)',
                [idPerusahaan, (tglArr[i] || '').trim() || null, (nomArr[i] || '').trim() || null, (notArr[i] || '').trim() || null, dokLama[i] || null]
            );
        }
    }

    // Baris existing yang tidak lagi dikirim = dihapus pengguna di form
    for (const row of existingRows) {
        if (!submittedIds.has(String(row.id))) {
            await db.query('UPDATE akta_perusahaan SET deleted_at = NOW() WHERE id=? AND deleted_at IS NULL', [row.id]);
        }
    }
}

// Helper: load NIB perusahaan dengan detail
async function loadNibPerusahaan(idPerusahaan) {
    const [nibs] = await db.query(`
        SELECT * FROM nib_perusahaan
        WHERE id_perusahaan = ? AND deleted_at IS NULL
        ORDER BY id ASC
    `, [idPerusahaan]);

    for (const nib of nibs) {
        const [details] = await db.query(`
            SELECT * FROM nib_perusahaan_detail
            WHERE id_nib = ? AND deleted_at IS NULL
            ORDER BY id ASC
        `, [nib.id]);
        nib.details = details;
    }
    return nibs;
}

// Helper: load single NIB
async function loadNibById(id) {
    const [rows] = await db.query('SELECT * FROM nib_perusahaan WHERE id = ? AND deleted_at IS NULL', [id]);
    return rows[0] || null;
}

// Helper: load NIB detail
async function loadNibDetail(idNib) {
    const [rows] = await db.query('SELECT * FROM nib_perusahaan_detail WHERE id_nib = ? AND deleted_at IS NULL ORDER BY id ASC', [idNib]);
    return rows;
}

// Helper: load riwayat alamat perusahaan
async function loadRiwayatAlamat(idPerusahaan) {
    if (!idPerusahaan) return [];
    const [rows] = await db.query(
        'SELECT * FROM perusahaan_alamat WHERE id_perusahaan = ? AND deleted_at IS NULL ORDER BY tahun ASC, id ASC',
        [idPerusahaan]
    );
    return rows;
}

// Helper: save riwayat alamat perusahaan
async function saveRiwayatAlamat(idPerusahaan, body) {
    if (!idPerusahaan) return;
    let tahunArr = body.alamat_tahun || [];
    let teksArr = body.alamat_teks || [];
    if (!Array.isArray(tahunArr)) tahunArr = [tahunArr];
    if (!Array.isArray(teksArr)) teksArr = [teksArr];

    await db.query('UPDATE perusahaan_alamat SET deleted_at = NOW() WHERE id_perusahaan = ? AND deleted_at IS NULL', [idPerusahaan]);

    for (let i = 0; i < Math.max(tahunArr.length, teksArr.length); i++) {
        const tahunVal = parseInt(tahunArr[i], 10);
        const teksVal = (teksArr[i] || '').trim();
        if (tahunVal && teksVal) {
            await db.query(
                'INSERT INTO perusahaan_alamat (id_perusahaan, tahun, alamat) VALUES (?, ?, ?)',
                [idPerusahaan, tahunVal, teksVal]
            );
        }
    }
}

// Helper: muat seluruh konteks data form perusahaan (dipakai GET & re-render error agar data tidak hilang)
async function loadFormData(idPerusahaan) {
    const subKlasifikasi = await loadSubKlasifikasi();
    const ijinUsahaList = await loadIjinUsaha();
    const kbliList = await loadKBLI();
    const sbuNonKonstruksi = await loadSbuNonKonstruksi();
    const existingSubKlasifikasi = await loadPerusahaanSubKlasifikasi(idPerusahaan);
    const existingAkta = await loadAktaPerusahaan(idPerusahaan);
    const existingNib = await loadNibPerusahaan(idPerusahaan);
    const riwayatAlamat = await loadRiwayatAlamat(idPerusahaan);
    return { subKlasifikasi, ijinUsahaList, kbliList, sbuNonKonstruksi, existingSubKlasifikasi, existingAkta, existingNib, riwayatAlamat };
}

// ===== Session pending per-perusahaan =====
// Data "pending" (akta/ijin yang diisi lewat halaman tambah-ijin lalu dibawa ke form)
// di-scope per id perusahaan agar tidak bocor antar perusahaan. Tanpa scope, mengedit
// perusahaan B akan menampilkan pending milik perusahaan A.
function pendingScope(scope) {
    return scope || 'baru';
}

function getPending(req, scope) {
    const s = pendingScope(scope);
    return {
        pendingIjin: req.session['pendingIjin_' + s] || [],
        pendingAkta: req.session['pendingAkta_' + s] || [],
        pendingNib: req.session['pendingNib_' + s] || []
    };
}

function pushPending(req, scope, kind, entry) {
    const s = pendingScope(scope);
    const key = 'pending' + kind + '_' + s; // kind: 'Ijin' | 'Akta'
    if (!req.session[key]) req.session[key] = [];
    req.session[key].push(entry);
}

function clearPending(req, scope) {
    const s = pendingScope(scope);
    delete req.session['pendingIjin_' + s];
    delete req.session['pendingAkta_' + s];
    delete req.session['pendingNib_' + s];
}

// Helper: save NIB perusahaan dengan detail
async function saveNibPerusahaan(idPerusahaan, body, files) {
    const nibNomorBaru = (body.nib_nomor_baru || '').trim();

    // Get uploaded file for NIB parent (dari modal Input/Edit NIB)
    var nibDokumen = null;
    if (files && files.nib_dokumen_baru && files.nib_dokumen_baru[0]) {
        nibDokumen = files.nib_dokumen_baru[0].filename;
    }

    // Kasus EDIT NIB parent (dari modal Edit NIB)
    const existingNibId = (body.existing_nib_id || '').trim();
    if (existingNibId) {
        const [rows] = await db.query('SELECT dokumen FROM nib_perusahaan WHERE id = ?', [existingNibId]);
        const existingDokumen = rows.length > 0 ? rows[0].dokumen : null;
        // Hapus file lama hanya jika benar-benar diganti dengan file baru
        if (nibDokumen && existingDokumen && existingDokumen !== nibDokumen) {
            const oldPath = path.join(__dirname, '..', 'public', 'uploads', existingDokumen);
            if (fs.existsSync(oldPath)) {
                try { fs.unlinkSync(oldPath); } catch (e) { /* abaikan */ }
            }
        }
        const finalDokumen = nibDokumen || existingDokumen;
        if (nibNomorBaru || finalDokumen) {
            await db.query('UPDATE nib_perusahaan SET nomor=?, dokumen=? WHERE id=? AND deleted_at IS NULL',
                [nibNomorBaru || null, finalDokumen, existingNibId]);
        }
        return;
    }

    // Check if NIB already exists for this perusahaan
    const [existingNibs] = await db.query('SELECT id FROM nib_perusahaan WHERE id_perusahaan = ? AND deleted_at IS NULL', [idPerusahaan]);

    if (existingNibs.length > 0) {
        // NIB already exists - don't delete, just update details if needed
        // The NIB parent is managed separately (via tambah-ijin page)
        return;
    }

    // No NIB exists yet - save new NIB parent from form
    const nibDokumenLama = body.nib_dokumen_lama || [];

    // Insert NIB parent (only if nomor is provided)
    if (nibNomorBaru) {
        var [nibResult] = await db.query(
            'INSERT INTO nib_perusahaan (id_perusahaan, nomor, dokumen) VALUES (?, ?, ?)',
            [idPerusahaan, nibNomorBaru, nibDokumen]
        );

        // Get detail data (arrays) - in case user adds details on same form
        const kodeKblis = body.nib_kode_kbli || [];
        const judulKblis = body.nib_judul_kbli || [];
        const lokasiUsahas = body.nib_lokasi_usaha || [];
        const tingkatResikos = body.nib_tingkat_resiko || [];
        const statuses = body.nib_status || [];
        const keterangans = body.nib_keterangan || [];

        const kodeArr = Array.isArray(kodeKblis) ? kodeKblis : [kodeKblis];
        const judulArr = Array.isArray(judulKblis) ? judulKblis : [judulKblis];
        const lokasiArr = Array.isArray(lokasiUsahas) ? lokasiUsahas : [lokasiUsahas];
        const tingkatArr = Array.isArray(tingkatResikos) ? tingkatResikos : [tingkatResikos];
        const statusArr = Array.isArray(statuses) ? statuses : [statuses];
        const keteranganArr = Array.isArray(keterangans) ? keterangans : [keterangans];

        // Insert NIB details
        for (let i = 0; i < kodeArr.length; i++) {
            if (kodeArr[i] || judulArr[i]) {
                await db.query(
                    'INSERT INTO nib_perusahaan_detail (id_nib, kode_kbli, judul_kbli, lokasi_usaha, tingkat_resiko, status, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [nibResult.insertId, (kodeArr[i]||'').trim()||null, (judulArr[i]||'').trim()||null, (lokasiArr[i]||'').trim()||null, (tingkatArr[i]||'').trim()||null, (statusArr[i]||'').trim()||null, (keteranganArr[i]||'').trim()||null]
                );
            }
        }
    }
}

// Helper: load sub klasifikasi perusahaan
async function loadPerusahaanSubKlasifikasi(idPerusahaan) {
    const [rows] = await db.query(`
        SELECT psk.*, sk.nama AS nama_sub_klasifikasi, sk.kode AS kode_sub_klasifikasi,
               k.nama AS nama_klasifikasi, iu.jenis AS nama_ijin_usaha,
               DATE_FORMAT(psk.tgl_berlaku, '%Y-%m-%d') AS tgl_berlaku_input
        FROM perusahaan_sub_klasifikasi psk
        LEFT JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id AND sk.deleted_at IS NULL
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id AND k.deleted_at IS NULL
        LEFT JOIN ijin_usaha iu ON psk.id_ijin_usaha = iu.id AND iu.deleted_at IS NULL
        WHERE psk.id_perusahaan = ? AND psk.deleted_at IS NULL
        ORDER BY k.nama ASC, sk.nama ASC
    `, [idPerusahaan]);
    return rows;
}

// Helper: load satu sub klasifikasi perusahaan (dipakai form edit SBU / Ijin Usaha)
async function loadPerusahaanSubKlasifikasiById(id) {
    const [rows] = await db.query(`
        SELECT psk.*, sk.nama AS nama_sub_klasifikasi, sk.kode AS kode_sub_klasifikasi,
               k.nama AS nama_klasifikasi, iu.jenis AS nama_ijin_usaha,
               DATE_FORMAT(psk.tgl_berlaku, '%Y-%m-%d') AS tgl_berlaku_input
        FROM perusahaan_sub_klasifikasi psk
        LEFT JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id AND sk.deleted_at IS NULL
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id AND k.deleted_at IS NULL
        LEFT JOIN ijin_usaha iu ON psk.id_ijin_usaha = iu.id AND iu.deleted_at IS NULL
        WHERE psk.id = ? AND psk.deleted_at IS NULL
    `, [id]);
    return rows[0] || null;
}

// Helper: save sub klasifikasi perusahaan (UPDATE/INSERT by id + pertahankan jenis_dokumen agar baris tetap di tab yang benar)
async function savePerusahaanSubKlasifikasi(idPerusahaan, body, files) {
    const [existingRows] = await db.query('SELECT id FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = ? AND deleted_at IS NULL', [idPerusahaan]);

    const ids = body.subklas_id || [];
    const jenisList = body.subklas_jenis || [];
    const ijinIds = body.subklas_ijin_id || [];
    const subIds = body.subklas_sub_id || [];
    const nomors = body.subklas_nomor || [];
    const tgls = body.subklas_tgl || [];
    const dokumenLama = body.subklas_dokumen_lama || [];

    const idArr = Array.isArray(ids) ? ids : [ids];
    const jenisArr = Array.isArray(jenisList) ? jenisList : [jenisList];
    const ijinArr = Array.isArray(ijinIds) ? ijinIds : [ijinIds];
    const idsubArr = Array.isArray(subIds) ? subIds : [subIds];
    const nomArr = Array.isArray(nomors) ? nomors : [nomors];
    const tglArr = Array.isArray(tgls) ? tgls : [tgls];
    const dokLama = Array.isArray(dokumenLama) ? dokumenLama : [dokumenLama];

    const submittedIds = new Set();
    for (let i = 0; i < idArr.length; i++) {
        const hasData = ijinArr[i] || idsubArr[i] || nomArr[i] || tglArr[i] || dokLama[i] || (files && files[i]);
        // File: upload baru > existing > null
        var fileName = null;
        if (files && files[i]) {
            fileName = files[i].filename;
            // Hapus file lama hanya jika diganti
            if (dokLama[i]) {
                var oldPath = path.join(__dirname, '..', 'public', 'uploads', dokLama[i]);
                if (fs.existsSync(oldPath)) {
                    try { fs.unlinkSync(oldPath); } catch(e) {}
                }
            }
        } else if (dokLama[i]) {
            fileName = dokLama[i];
        }

        const jenisDok = (jenisArr[i] || 'legalitas_lainnya').trim() || 'legalitas_lainnya';
        if (idArr[i]) {
            submittedIds.add(String(idArr[i]));
            if (hasData) {
                await db.query(
                    'UPDATE perusahaan_sub_klasifikasi SET jenis_dokumen=?, id_ijin_usaha=?, id_sub_klasifikasi=?, nomor=?, tgl_berlaku=?, dokumen=? WHERE id=? AND deleted_at IS NULL',
                    [jenisDok, ijinArr[i] ? parseInt(ijinArr[i], 10) : null, idsubArr[i] ? parseInt(idsubArr[i], 10) : null, (nomArr[i] || '').trim() || null, (tglArr[i] || '').trim() || null, fileName, idArr[i]]
                );
            } else {
                // Baris dikirim tanpa data — anggap dihapus oleh pengguna
                await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id=? AND deleted_at IS NULL', [idArr[i]]);
            }
        } else if (hasData) {
            await db.query(
                'INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, id_ijin_usaha, id_sub_klasifikasi, nomor, tgl_berlaku, dokumen) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [idPerusahaan, jenisDok, ijinArr[i] ? parseInt(ijinArr[i], 10) : null, idsubArr[i] ? parseInt(idsubArr[i], 10) : null, (nomArr[i] || '').trim() || null, (tglArr[i] || '').trim() || null, fileName]
            );
        }
    }

    // Baris existing yang tidak lagi dikirim = dihapus pengguna di form
    for (const row of existingRows) {
        if (!submittedIds.has(String(row.id))) {
            await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id=? AND deleted_at IS NULL', [row.id]);
        }
    }
}

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM perusahaan WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/perusahaan/index', { title: 'Data Perusahaan', perusahaan: rows });
    } catch (err) {
        res.render('pages/perusahaan/index', { title: 'Data Perusahaan', perusahaan: [], error: err.message });
    }
});

// Daftar Kualifikasi Perusahaan (view only)
router.get('/kualifikasi', isAuthenticated, async (req, res) => {
    try {
        const [perusahaanRows] = await db.query(`
            SELECT DISTINCT pr.id AS id_perusahaan, pr.nama AS nama_perusahaan
            FROM perusahaan pr WHERE pr.deleted_at IS NULL ORDER BY pr.nama ASC
        `);
        for (const p of perusahaanRows) {
            const [kualifikasi] = await db.query(`
                SELECT pk.id, ks.id AS id_kualifikasi, ks.nama AS nama_kualifikasi,
                       pk.tingkat, pk.jenjang,
                       DATE_FORMAT(pk.tanggal_berlaku, '%d %M %Y') AS tanggal_berlaku_fmt,
                       pk.tanggal_berlaku AS tanggal_berlaku_raw
                FROM perusahaan_kualifikasi pk
                LEFT JOIN kualifikasi_ska ks ON pk.id_kualifikasi_ska = ks.id AND ks.deleted_at IS NULL
                WHERE pk.id_perusahaan = ? AND pk.deleted_at IS NULL
                ORDER BY ks.nama ASC
            `, [p.id_perusahaan]);
            p.kualifikasi = kualifikasi;
        }
        res.render('pages/perusahaan/kualifikasi', { title: 'Daftar Kualifikasi Perusahaan', perusahaanKualifikasi: perusahaanRows });
    } catch (err) {
        res.render('pages/perusahaan/kualifikasi', { title: 'Daftar Kualifikasi Perusahaan', perusahaanKualifikasi: [], error: err.message });
    }
});

// Daftar Sub Klasifikasi Perusahaan (view)
router.get('/sub-klasifikasi', isAuthenticated, async (req, res) => {
    try {
        const [perusahaanRows] = await db.query(`
            SELECT DISTINCT pr.id AS id_perusahaan, pr.nama AS nama_perusahaan
            FROM perusahaan pr WHERE pr.deleted_at IS NULL ORDER BY pr.nama ASC
        `);
        for (const p of perusahaanRows) {
            const [subKlasifikasi] = await db.query(`
                SELECT psk.id, sk.id AS id_sub_klasifikasi, sk.nama AS nama_sub_klasifikasi,
                       sk.kode AS kode_sub_klasifikasi, k.nama AS nama_klasifikasi,
                       psk.nomor, psk.dokumen,
                       DATE_FORMAT(psk.tgl_berlaku, '%d %M %Y') AS tgl_berlaku_fmt,
                       psk.tgl_berlaku AS tgl_berlaku_raw
                FROM perusahaan_sub_klasifikasi psk
                LEFT JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id AND sk.deleted_at IS NULL
                LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id AND k.deleted_at IS NULL
                WHERE psk.id_perusahaan = ? AND psk.deleted_at IS NULL
                ORDER BY k.nama ASC, sk.nama ASC
            `, [p.id_perusahaan]);
            p.subKlasifikasi = subKlasifikasi;
        }
        res.render('pages/perusahaan/sub_klasifikasi', { title: 'Daftar Sub Klasifikasi Perusahaan', perusahaanSubKlasifikasi: perusahaanRows });
    } catch (err) {
        res.render('pages/perusahaan/sub_klasifikasi', { title: 'Daftar Sub Klasifikasi Perusahaan', perusahaanSubKlasifikasi: [], error: err.message });
    }
});

// Tambah - form
router.get('/tambah', isAuthenticated, async (req, res) => {
    const subKlasifikasi = await loadSubKlasifikasi();
    const ijinUsahaList = await loadIjinUsaha();
    const kbliList = await loadKBLI();
    const sbuNonKonstruksi = await loadSbuNonKonstruksi();
    const { pendingIjin, pendingAkta, pendingNib } = getPending(req, 'baru');
    const tab = req.query.tab || 'akta_perusahaan';
    res.render('pages/perusahaan/form', { title: 'Tambah Perusahaan', perusahaan: null, subKlasifikasi, ijinUsahaList, kbliList, sbuNonKonstruksi, pendingIjin, pendingAkta, pendingNib, existingAkta: [], existingNib: [], tab, error: null });
});

// Tambah Ijin Usaha / Akta / NIB - form
router.get('/tambah-ijin', isAuthenticated, async (req, res) => {
    const subKlasifikasi = await loadSubKlasifikasi();
    const ijinUsahaList = await loadIjinUsaha();
    const kbliList = await loadKBLI();
    const jenis = req.query.jenis || 'akta_perusahaan';
    const perusahaanId = req.query.perusahaan_id || '';
    const nibId = req.query.nib_id || '';
    const pendingNib = getPending(req, perusahaanId).pendingNib;

    // Load NIB data if nib_id is provided
    var nibData = null;
    if (nibId) {
        nibData = await loadNibById(nibId);
    }

    res.render('pages/perusahaan/tambah_ijin', { title: 'Tambah Dokumen', subKlasifikasi, ijinUsahaList, kbliList, jenis, perusahaanId, nibId, nibData, pendingNib, error: null });
});

// Tambah Ijin Usaha / Akta - simpan ke session
router.post('/tambah-ijin', isAuthenticated, uploadDokumen, async (req, res) => {
    const { jenis_dokumen, perusahaan_id } = req.body;
    // Handle both array and object file uploads
    var dokumen = null;
    if (req.files) {
        if (req.files.dokumen && req.files.dokumen[0]) {
            dokumen = req.files.dokumen[0].filename;
        } else if (Array.isArray(req.files) && req.files[0]) {
            dokumen = req.files[0].filename;
        }
    }

    // Determine redirect URL
    var redirectUrl = perusahaan_id ? '/perusahaan/edit/' + perusahaan_id : '/perusahaan/tambah';

    if (jenis_dokumen === 'akta_perusahaan') {
        // Simpan akta perusahaan ke session
        const { tanggal, nomor, nama_notaris } = req.body;
        const entry = {
            tanggal: tanggal || '',
            tanggal_fmt: tanggal ? formatTanggalIndo(tanggal) : '-',
            nomor: nomor || '',
            nama_notaris: nama_notaris || '',
            dokumen: dokumen
        };
        pushPending(req, perusahaan_id, 'Akta', entry);
    } else if (jenis_dokumen === 'nib') {
        // Simpan NIB detail langsung ke database
        const existingNibId = req.body.existing_nib_id || '';
        const { nomor, nib_kode_kbli, nib_judul_kbli, nib_lokasi_usaha, nib_tingkat_resiko, nib_status, nib_keterangan } = req.body;

        if (existingNibId) {
            // Update NIB parent (nomor + dokumen)
            var nibDokumen = null;
            if (req.files && req.files.dokumen && req.files.dokumen[0]) {
                nibDokumen = req.files.dokumen[0].filename;
                // Delete old file if exists
                const [oldNib] = await db.query('SELECT dokumen FROM nib_perusahaan WHERE id = ?', [existingNibId]);
                if (oldNib.length > 0 && oldNib[0].dokumen) {
                    const oldPath = path.join(__dirname, '..', 'public', 'uploads', oldNib[0].dokumen);
                    if (fs.existsSync(oldPath)) {
                        try { fs.unlinkSync(oldPath); } catch(e) {}
                    }
                }
            }
            // Update nomor and dokumen
            if (nomor || nibDokumen) {
                await db.query(
                    'UPDATE nib_perusahaan SET nomor=?, dokumen=? WHERE id=?',
                    [(nomor || '').trim() || null, nibDokumen || null, existingNibId]
                );
            }

            // Save detail directly to database
            const kodeArr = Array.isArray(nib_kode_kbli) ? nib_kode_kbli : [nib_kode_kbli || ''];
            const judulArr = Array.isArray(nib_judul_kbli) ? nib_judul_kbli : [nib_judul_kbli || ''];
            const lokasiArr = Array.isArray(nib_lokasi_usaha) ? nib_lokasi_usaha : [nib_lokasi_usaha || ''];
            const tingkatArr = Array.isArray(nib_tingkat_resiko) ? nib_tingkat_resiko : [nib_tingkat_resiko || ''];
            const statusArr = Array.isArray(nib_status) ? nib_status : [nib_status || ''];
            const ketArr = Array.isArray(nib_keterangan) ? nib_keterangan : [nib_keterangan || ''];

            // Delete existing details and re-insert
            await db.query('UPDATE nib_perusahaan_detail SET deleted_at = NOW() WHERE id_nib = ?', [existingNibId]);

            for (let i = 0; i < kodeArr.length; i++) {
                if (kodeArr[i] || judulArr[i]) {
                    await db.query(
                        'INSERT INTO nib_perusahaan_detail (id_nib, kode_kbli, judul_kbli, lokasi_usaha, tingkat_resiko, status, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [existingNibId, (kodeArr[i]||'').trim()||null, (judulArr[i]||'').trim()||null, (lokasiArr[i]||'').trim()||null, (tingkatArr[i]||'').trim()||null, (statusArr[i]||'').trim()||null, (ketArr[i]||'').trim()||null]
                    );
                }
            }
        }
    } else if (jenis_dokumen === 'sbu_konstruksi' || jenis_dokumen === 'sbu_non_konstruksi') {
        // Simpan SBU ke perusahaan_sub_klasifikasi (agar tampil di tab SBU form perusahaan)
        const { nomor, id_sub_klasifikasi, tgl_berlaku, layanan } = req.body;
        if (perusahaan_id) {
            await db.query(
                'INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, id_sub_klasifikasi, nomor, layanan, tgl_berlaku, dokumen) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [perusahaan_id, jenis_dokumen, id_sub_klasifikasi || null, nomor || null, layanan || null, tgl_berlaku || null, dokumen]
            );
        }
    } else {
        // Simpan ijin usaha lainnya ke session
        const { id_ijin_usaha, id_sub_klasifikasi, nomor, tgl_berlaku } = req.body;
        const subKlasifikasi = await loadSubKlasifikasi();
        const ijinUsahaList = await loadIjinUsaha();

        const ijinOpt = id_ijin_usaha ? ijinUsahaList.find(i => i.id == id_ijin_usaha) : null;
        const subOpt = id_sub_klasifikasi ? subKlasifikasi.find(s => s.id == id_sub_klasifikasi) : null;

        const entry = {
            jenis_dokumen: jenis_dokumen,
            id_ijin_usaha: id_ijin_usaha || '',
            nama_ijin: ijinOpt ? ijinOpt.jenis : '-',
            id_sub_klasifikasi: id_sub_klasifikasi || '',
            nama_sub: subOpt ? subOpt.nama : '',
            kode_sub: subOpt ? subOpt.kode : '',
            nomor: nomor || '',
            tgl_berlaku: tgl_berlaku || '',
            dokumen: dokumen
        };
        pushPending(req, perusahaan_id, 'Ijin', entry);
    }

    res.redirect(redirectUrl + '?tab=' + (jenis_dokumen || 'akta_perusahaan'));
});

// Tambah SBU Non Konstruksi via modal (AJAX) - simpan langsung ke DB
router.post('/tambah-sbu-nk-ajax', isAuthenticated, uploadDokumen, async (req, res) => {
    try {
        const { perusahaan_id, nomor, layanan, tgl_berlaku, id_sbu_non_konstruksi } = req.body;
        const idPerusahaan = (perusahaan_id || '').trim();
        if (!idPerusahaan) {
            return res.status(400).json({ success: false, message: 'Perusahaan belum dipilih!' });
        }
        const noSert = (nomor || '').trim();
        const tgl = (tgl_berlaku || '').trim();
        // Jika pilih master SBU Non Konstruksi, ambil teks layanan dari master (fallback sub_bidang/bidang)
        const masterId = id_sbu_non_konstruksi ? parseInt(id_sbu_non_konstruksi, 10) : null;
        const master = masterId ? await getSbuNonKonstruksiById(masterId) : null;
        const lyan = master ? sbuNkLayananLabel(master) : (layanan || '').trim();
        if (!noSert && !lyan) {
            return res.status(400).json({ success: false, message: 'Nomor atau Layanan wajib diisi!' });
        }
        var dokumen = null;
        if (req.files && req.files.dokumen && req.files.dokumen[0]) {
            dokumen = req.files.dokumen[0].filename;
        }
        await db.query(
            "INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, id_sbu_non_konstruksi, nomor, layanan, tgl_berlaku, dokumen) VALUES (?, 'sbu_non_konstruksi', ?, ?, ?, ?, ?)",
            [idPerusahaan, masterId, noSert || null, lyan || null, tgl || null, dokumen]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[TAMBAH-SBU-NK-AJAX]', err);
        res.status(500).json({ success: false, message: 'Terjadi kesalahan saat menyimpan.' });
    }
});

// Helper format tanggal Indonesia
function formatTanggalIndo(tgl) {
    if (!tgl) return '-';
    const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    const parts = tgl.split('-');
    if (parts.length !== 3) return '-';
    return parseInt(parts[2]) + ' ' + bulan[parseInt(parts[1]) - 1] + ' ' + parts[0];
}

// Edit Akta Perusahaan - form
router.get('/edit-akta/:id', isAuthenticated, async (req, res) => {
    try {
        const akta = await loadAktaPerusahaanById(req.params.id);
        if (!akta) return res.redirect('/perusahaan');
        // Get perusahaan_id from akta
        const [perusahaan] = await db.query('SELECT id FROM perusahaan WHERE id = ? AND deleted_at IS NULL', [akta.id_perusahaan]);
        if (perusahaan.length === 0) return res.redirect('/perusahaan');
        res.render('pages/perusahaan/edit_akta', { title: 'Edit Akta Perusahaan', akta, perusahaanId: akta.id_perusahaan, error: null });
    } catch (err) {
        res.redirect('/perusahaan');
    }
});

// Edit Akta Perusahaan - simpan
router.post('/edit-akta/:id', isAuthenticated, uploadDokumen, async (req, res) => {
    try {
        const { tanggal, nomor, nama_notaris, perusahaan_id } = req.body;
        const dokumenLama = req.body.dokumen_lama || '';

        // Get existing dokumen
        const [existing] = await db.query('SELECT dokumen FROM akta_perusahaan WHERE id = ?', [req.params.id]);
        let dokumen = existing.length > 0 ? existing[0].dokumen : null;

        // Update dokumen if new file uploaded
        if (req.files && req.files.dokumen && req.files.dokumen[0]) {
            // Delete old file
            if (dokumen) {
                const oldPath = path.join(__dirname, '..', 'public', 'uploads', dokumen);
                if (fs.existsSync(oldPath)) {
                    try { fs.unlinkSync(oldPath); } catch(e) {}
                }
            }
            dokumen = req.files.dokumen[0].filename;
        }

        await db.query(
            'UPDATE akta_perusahaan SET tanggal=?, nomor=?, nama_notaris=?, dokumen=? WHERE id=?',
            [(tanggal || '').trim() || null, (nomor || '').trim() || null, (nama_notaris || '').trim() || null, dokumen, req.params.id]
        );

        res.redirect('/perusahaan/edit/' + perusahaan_id + '?tab=akta_perusahaan');
    } catch (err) {
        res.redirect('/perusahaan');
    }
});

// Edit SBU / Ijin Usaha (perusahaan_sub_klasifikasi) - form
router.get('/edit-sbu/:id', isAuthenticated, async (req, res) => {
    try {
        const data = await loadPerusahaanSubKlasifikasiById(req.params.id);
        if (!data) return res.redirect('/perusahaan');
        const subKlasifikasi = await loadSubKlasifikasi();
        const ijinUsahaList = await loadIjinUsaha();
        const sbuNonKonstruksi = await loadSbuNonKonstruksi();
        const sbuNkSubLayananOptions = await loadSbuNkSubLayananOptions();
        res.render('pages/perusahaan/edit_sbu', { title: 'Edit Dokumen Perusahaan', data, subKlasifikasi, ijinUsahaList, sbuNonKonstruksi, sbuNkSubLayananOptions, perusahaanId: data.id_perusahaan, error: null });
    } catch (err) {
        res.redirect('/perusahaan');
    }
});

// Edit SBU / Ijin Usaha (perusahaan_sub_klasifikasi) - simpan
router.post('/edit-sbu/:id', isAuthenticated, uploadDokumen, async (req, res) => {
    try {
        const { id_ijin_usaha, id_sub_klasifikasi, nomor, tgl_berlaku, perusahaan_id, jenis_dokumen, dokumen_lama, layanan, id_sbu_non_konstruksi, sub_layanan } = req.body;
        const tab = (jenis_dokumen || 'sbu_konstruksi').trim();
        const targetPerusahaan = (perusahaan_id || '').trim();

        // Jika pilih master SBU Non Konstruksi, ambil teks layanan dari master (fallback sub_bidang/bidang)
        const masterId = id_sbu_non_konstruksi ? parseInt(id_sbu_non_konstruksi, 10) : null;
        const master = masterId ? await getSbuNonKonstruksiById(masterId) : null;
        const lyan = master ? sbuNkLayananLabel(master) : ((layanan || '').trim() || null);

        // Sub Layanan mendukung banyak nilai (array dari repeater, atau string tunggal legacy)
        // Catatan: body-parser (qs) mengubah 'sub_layanan[]=A' menjadi key 'sub_layanan' bernilai array.
        const rawSub = req.body.sub_layanan;
        const subArr = Array.isArray(rawSub) ? rawSub : (rawSub === undefined ? [] : [rawSub]);
        const rawKode = req.body.sub_layanan_kode;
        const kodeArr = Array.isArray(rawKode) ? rawKode : (rawKode === undefined ? [] : [rawKode]);
        // Kualifikasi (K/M/B) menggantikan keterangan teks; kompatibel dgn data lama yang masih berkey keterangan
        const rawKual = req.body.sub_layanan_kualifikasi !== undefined ? req.body.sub_layanan_kualifikasi : req.body.sub_layanan_keterangan;
        const kualArr = Array.isArray(rawKual) ? rawKual : (rawKual === undefined ? [] : [rawKual]);
        const subLyans = [];
        for (let i = 0; i < subArr.length; i++) {
            const nama = (subArr[i] || '').trim();
            if (!nama) continue; // baris kosong dilewati
            subLyans.push({
                sub_layanan: nama,
                kode: String(kodeArr[i] || '').trim() || '',
                kualifikasi: String(kualArr[i] || '').trim() || ''
            });
        }
        const subLyan = subLyans.length ? JSON.stringify(subLyans) : null;

        // Dokumen: pertahankan file lama jika tidak ada upload baru
        const [existing] = await db.query('SELECT dokumen FROM perusahaan_sub_klasifikasi WHERE id = ?', [req.params.id]);
        let dokumen = existing.length > 0 ? existing[0].dokumen : null;
        if (req.files && req.files.dokumen && req.files.dokumen[0]) {
            if (dokumen) {
                const oldPath = path.join(__dirname, '..', 'public', 'uploads', dokumen);
                if (fs.existsSync(oldPath)) {
                    try { fs.unlinkSync(oldPath); } catch(e) {}
                }
            }
            dokumen = req.files.dokumen[0].filename;
        }

        await db.query(
            'UPDATE perusahaan_sub_klasifikasi SET id_ijin_usaha=?, id_sub_klasifikasi=?, id_sbu_non_konstruksi=?, nomor=?, layanan=?, sub_layanan=?, tgl_berlaku=?, dokumen=? WHERE id=? AND deleted_at IS NULL',
            [
                id_ijin_usaha ? parseInt(id_ijin_usaha, 10) : null,
                id_sub_klasifikasi ? parseInt(id_sub_klasifikasi, 10) : null,
                masterId,
                (nomor || '').trim() || null,
                lyan,
                subLyan,
                (tgl_berlaku || '').trim() || null,
                dokumen,
                req.params.id
            ]
        );

        res.redirect('/perusahaan/edit/' + (targetPerusahaan || '') + '?tab=' + tab);
    } catch (err) {
        console.error('[EDIT-SBU]', err);
        res.redirect('/perusahaan');
    }
});

// Tambah - simpan
router.post('/tambah', isAuthenticated, function(req, res) {
    uploadDokumen(req, res, async function(err) {
        const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));
        if (err) {
            console.error('[PERUSAHAAN] Upload error:', err.message);
            if (wantsJson) return res.status(400).json({ error: err.message });
            const subKlasifikasi = await loadSubKlasifikasi();
            const ijinUsahaList = await loadIjinUsaha();
            const kbliList = await loadKBLI();
            return res.render('pages/perusahaan/form', { title: 'Tambah Perusahaan', perusahaan: null, subKlasifikasi, ijinUsahaList, kbliList, pendingIjin: [], pendingAkta: [], pendingNib: [], existingAkta: [], existingNib: [], tab: req.body.tab || 'akta_perusahaan', error: err.message });
        }
        const { nama, nama_directur } = req.body;
        if (!nama) {
            if (wantsJson) return res.status(400).json({ error: 'Nama perusahaan wajib diisi!' });
            const subKlasifikasi = await loadSubKlasifikasi();
            const ijinUsahaList = await loadIjinUsaha();
            const kbliList = await loadKBLI();
            return res.render('pages/perusahaan/form', { title: 'Tambah Perusahaan', perusahaan: null, subKlasifikasi, ijinUsahaList, kbliList, pendingIjin: [], pendingAkta: [], pendingNib: [], existingAkta: [], existingNib: [], tab: req.body.tab || 'akta_perusahaan', error: 'Nama perusahaan wajib diisi!' });
        }
        try {
            const [result] = await db.query('INSERT INTO perusahaan (nama, nama_directur) VALUES (?, ?)', [nama, nama_directur || null]);
            console.log('[PERUSAHAAN] Created:', result.insertId, nama);
            await savePerusahaanSubKlasifikasi(result.insertId, req.body, req.files);
            await saveAktaPerusahaan(result.insertId, req.body);
            await saveRiwayatAlamat(result.insertId, req.body);
            clearPending(req, 'baru');
            console.log('[PERUSAHAAN] All data saved');
            if (wantsJson) return res.status(200).json({ success: true, id: result.insertId, nama });
            res.redirect('/perusahaan');
        } catch (err) {
            console.error('[PERUSAHAAN] Save error:', err.message);
            if (wantsJson) return res.status(500).json({ error: err.message });
            const subKlasifikasi = await loadSubKlasifikasi();
            const ijinUsahaList = await loadIjinUsaha();
            const kbliList = await loadKBLI();
            res.render('pages/perusahaan/form', { title: 'Tambah Perusahaan', perusahaan: null, subKlasifikasi, ijinUsahaList, kbliList, pendingIjin: [], pendingAkta: [], pendingNib: [], existingAkta: [], existingNib: [], tab: req.body.tab || 'akta_perusahaan', error: err.message });
        }
    });
});

// Edit - form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM perusahaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/perusahaan');
        const data = await loadFormData(req.params.id);
        const { pendingIjin, pendingAkta, pendingNib } = getPending(req, req.params.id);
        // Don't delete session - keep data for multiple adds
        const tab = req.query.tab || 'akta_perusahaan';
        res.render('pages/perusahaan/form', { title: 'Edit Perusahaan', perusahaan: rows[0], ...data, pendingIjin, pendingAkta, pendingNib, tab, error: null });
    } catch (err) {
        res.redirect('/perusahaan');
    }
});

// Edit - simpan
router.post('/edit/:id', isAuthenticated, function(req, res) {
    uploadDokumen(req, res, async function(err) {
        if (err) {
            const data = await loadFormData(req.params.id);
            const { pendingIjin, pendingAkta, pendingNib } = getPending(req, req.params.id);
            return res.render('pages/perusahaan/form', { title: 'Edit Perusahaan', perusahaan: { id: req.params.id, ...req.body }, ...data, pendingIjin, pendingAkta, pendingNib, tab: req.body.tab || 'akta_perusahaan', error: err.message });
        }
        const { nama, nama_directur } = req.body;
        if (!nama) {
            const data = await loadFormData(req.params.id);
            const { pendingIjin, pendingAkta, pendingNib } = getPending(req, req.params.id);
            return res.render('pages/perusahaan/form', { title: 'Edit Perusahaan', perusahaan: { id: req.params.id, ...req.body }, ...data, pendingIjin, pendingAkta, pendingNib, tab: req.body.tab || 'akta_perusahaan', error: 'Nama perusahaan wajib diisi!' });
        }
        try {
            await db.query('UPDATE perusahaan SET nama=?, nama_directur=? WHERE id=?', [nama, nama_directur || null, req.params.id]);
            await savePerusahaanSubKlasifikasi(req.params.id, req.body, req.files);
            await saveAktaPerusahaan(req.params.id, req.body);
            await saveNibPerusahaan(req.params.id, req.body, req.files);
            await saveRiwayatAlamat(req.params.id, req.body);
            // Clear session pending perusahaan ini setelah tersimpan
            clearPending(req, req.params.id);
            res.redirect('/perusahaan');
        } catch (err) {
            const data = await loadFormData(req.params.id);
            const { pendingIjin, pendingAkta, pendingNib } = getPending(req, req.params.id);
            res.render('pages/perusahaan/form', { title: 'Edit Perusahaan', perusahaan: { id: req.params.id, ...req.body }, ...data, pendingIjin, pendingAkta, pendingNib, tab: req.body.tab || 'akta_perusahaan', error: err.message });
        }
    });
});

// Hapus
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE perusahaan SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/perusahaan');
    } catch (err) {
        res.redirect('/perusahaan');
    }
});

// Edit KBLI detail (via modal, AJAX - in-place, tanpa reload)
router.post('/edit-kbl/:id', isAuthenticated, async (req, res) => {
    try {
        const { detail_id, nib_id, kode_kbli, judul_kbli, tingkat_resiko, status, keterangan } = req.body;
        await db.query(
            'UPDATE nib_perusahaan_detail SET kode_kbli=?, judul_kbli=?, tingkat_resiko=?, status=?, keterangan=? WHERE id=?',
            [(kode_kbli||'').trim()||null, (judul_kbli||'').trim()||null, (tingkat_resiko||'').trim()||null, (status||'').trim()||null, (keterangan||'').trim()||null, detail_id || req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[PERUSAHAAN] Edit KBLI error:', err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Tambah KBLI detail (via modal, AJAX - in-place, tanpa reload)
router.post('/tambah-kbl', isAuthenticated, async (req, res) => {
    try {
        const { nib_id, kode_kbli, judul_kbli, tingkat_resiko, status, keterangan } = req.body;
        if (!nib_id) {
            return res.status(400).json({ success: false, error: 'NIB tidak ditemukan' });
        }
        const [result] = await db.query(
            'INSERT INTO nib_perusahaan_detail (id_nib, kode_kbli, judul_kbli, tingkat_resiko, status, keterangan) VALUES (?, ?, ?, ?, ?, ?)',
            [nib_id, (kode_kbli||'').trim()||null, (judul_kbli||'').trim()||null, (tingkat_resiko||'').trim()||null, (status||'').trim()||null, (keterangan||'').trim()||null]
        );
        res.json({ success: true, id: result.insertId });
    } catch (err) {
        console.error('[PERUSAHAAN] Tambah KBLI error:', err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
