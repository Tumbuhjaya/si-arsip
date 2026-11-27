const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM klbi WHERE deleted_at IS NULL ORDER BY kode ASC');
        res.render('pages/klbi/index', { title: 'Data KBLI', klbi: rows });
    } catch (err) {
        res.render('pages/klbi/index', { title: 'Data KBLI', klbi: [], error: err.message });
    }
});

router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/klbi/form', { title: 'Tambah KBLI', klbi: null, error: null });
});

// Tambah KBLI via AJAX (dipakai dari modal Tambah KBLI di halaman perusahaan)
router.post('/tambah-ajax', isAuthenticated, async (req, res) => {
    const { kode, judul } = req.body;
    if (!kode || !judul) {
        return res.status(400).json({ success: false, error: 'Kode dan Judul wajib diisi!' });
    }
    try {
        const kodeTrim = (kode || '').trim();
        const judulTrim = (judul || '').trim();
        // Cek duplikat kode
        const [existing] = await db.query('SELECT id FROM klbi WHERE kode = ? AND deleted_at IS NULL', [kodeTrim]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, error: 'Kode KBLI "' + kodeTrim + '" sudah terdaftar.' });
        }
        const [result] = await db.query('INSERT INTO klbi (kode, judul) VALUES (?, ?)', [kodeTrim, judulTrim]);
        res.json({ success: true, id: result.insertId, kode: kodeTrim, judul: judulTrim });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { kode, judul } = req.body;
    if (!kode || !judul) {
        return res.render('pages/klbi/form', { title: 'Tambah KBLI', klbi: null, error: 'Kode dan Judul wajib diisi!' });
    }
    try {
        await db.query('INSERT INTO klbi (kode, judul) VALUES (?, ?)', [kode, judul]);
        res.redirect('/klbi');
    } catch (err) {
        res.render('pages/klbi/form', { title: 'Tambah KBLI', klbi: null, error: err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM klbi WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/klbi');
        res.render('pages/klbi/form', { title: 'Edit KBLI', klbi: rows[0], error: null });
    } catch (err) {
        res.redirect('/klbi');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { kode, judul } = req.body;
    if (!kode || !judul) {
        return res.render('pages/klbi/form', { title: 'Edit KBLI', klbi: { id: req.params.id, ...req.body }, error: 'Kode dan Judul wajib diisi!' });
    }
    try {
        await db.query('UPDATE klbi SET kode=?, judul=? WHERE id=?', [kode, judul, req.params.id]);
        res.redirect('/klbi');
    } catch (err) {
        res.render('pages/klbi/form', { title: 'Edit KBLI', klbi: { id: req.params.id, ...req.body }, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE klbi SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/klbi');
    } catch (err) {
        res.redirect('/klbi');
    }
});

module.exports = router;
