const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM sbu_non_konstruksi WHERE deleted_at IS NULL ORDER BY bidang ASC, sub_bidang ASC');
        res.render('pages/sbu_non_konstruksi/index', { title: 'Data SBU Non Konstruksi', sbuNonKonstruksi: rows });
    } catch (err) {
        res.render('pages/sbu_non_konstruksi/index', { title: 'Data SBU Non Konstruksi', sbuNonKonstruksi: [], error: err.message });
    }
});

// Helper: load unique bidang values for dropdown
async function loadBidangOptions() {
    const [rows] = await db.query(
        'SELECT DISTINCT bidang FROM sbu_non_konstruksi WHERE deleted_at IS NULL AND bidang IS NOT NULL AND bidang <> \'\' ORDER BY bidang ASC'
    );
    return rows.map(r => r.bidang);
}

router.get('/tambah', isAuthenticated, async (req, res) => {
    const bidangOptions = await loadBidangOptions();
    res.render('pages/sbu_non_konstruksi/form', { title: 'Tambah SBU Non Konstruksi', sbuNonKonstruksi: null, bidangOptions, error: null });
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { bidang, sub_layanan, keterangan, kode } = req.body;
    if (!bidang || !sub_layanan) {
        const bidangOptions = await loadBidangOptions();
        return res.render('pages/sbu_non_konstruksi/form', { title: 'Tambah SBU Non Konstruksi', sbuNonKonstruksi: null, bidangOptions, error: 'Bidang dan Sub Layanan wajib diisi!' });
    }
    try {
        // Model flat: satu record = satu bidang + satu sub layanan + keterangan + kode
        // sub_bidang mengikuti bidang (kolom NOT NULL); kode disimpan di kode_sub_layanan
        await db.query(
            'INSERT INTO sbu_non_konstruksi (bidang, sub_bidang, sub_layanan, keterangan, kode_sub_layanan) VALUES (?, ?, ?, ?, ?)',
            [bidang, bidang, sub_layanan, keterangan || null, kode || null]
        );
        res.redirect('/sbu-non-konstruksi');
    } catch (err) {
        const bidangOptions = await loadBidangOptions();
        res.render('pages/sbu_non_konstruksi/form', { title: 'Tambah SBU Non Konstruksi', sbuNonKonstruksi: null, bidangOptions, error: err.message });
    }
});

// Tambah SBU Non Konstruksi via AJAX (modal pada form perusahaan) — nama sub layanan + bidang
router.post('/tambah-ajax', isAuthenticated, async (req, res) => {
    const { layanan, bidang } = req.body;
    const name = (layanan || '').trim();
    if (!name) {
        return res.status(400).json({ success: false, message: 'Nama Sub Layanan wajib diisi!' });
    }
    // Bidang default "Umum" bila tidak dikirim (mis. pemanggilan API langsung) agar kolom NOT NULL terpenuhi
    const bd = (bidang || '').trim() || 'Umum';
    try {
        const [ins] = await db.query('INSERT INTO sbu_non_konstruksi (bidang, sub_bidang, sub_layanan) VALUES (?, ?, ?)',
            [bd, bd, name]);
        res.json({
            success: true,
            id: ins.insertId,
            layanan: name,
            text: name,
            detail: { bidang: bd, kode_bidang: '', sub_bidang: bd, kode_sub_bidang: '', sub_layanan: name, kode_sub_layanan: '', keterangan: '' }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Gagal menyimpan data: ' + err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM sbu_non_konstruksi WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/sbu-non-konstruksi');
        const bidangOptions = await loadBidangOptions();
        res.render('pages/sbu_non_konstruksi/form', { title: 'Edit SBU Non Konstruksi', sbuNonKonstruksi: rows[0], bidangOptions, error: null });
    } catch (err) {
        res.redirect('/sbu-non-konstruksi');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { bidang, sub_layanan, keterangan, kode } = req.body;
    if (!bidang || !sub_layanan) {
        const bidangOptions = await loadBidangOptions();
        return res.render('pages/sbu_non_konstruksi/form', { title: 'Edit SBU Non Konstruksi', sbuNonKonstruksi: { id: req.params.id, ...req.body }, bidangOptions, error: 'Bidang dan Sub Layanan wajib diisi!' });
    }
    try {
        await db.query(
            'UPDATE sbu_non_konstruksi SET bidang=?, sub_bidang=?, sub_layanan=?, keterangan=?, kode_sub_layanan=? WHERE id=?',
            [bidang, bidang, sub_layanan, keterangan || null, kode || null, req.params.id]
        );
        res.redirect('/sbu-non-konstruksi');
    } catch (err) {
        const bidangOptions = await loadBidangOptions();
        res.render('pages/sbu_non_konstruksi/form', { title: 'Edit SBU Non Konstruksi', sbuNonKonstruksi: { id: req.params.id, ...req.body }, bidangOptions, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/sbu-non-konstruksi');
    } catch (err) {
        res.redirect('/sbu-non-konstruksi');
    }
});

module.exports = router;
