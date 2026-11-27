const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// List with join
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT sub_klasifikasi.*, klasifikasi.nama as nama_klasifikasi, klasifikasi.kode as kode_klasifikasi
            FROM sub_klasifikasi
            LEFT JOIN klasifikasi ON sub_klasifikasi.id_klasifikasi = klasifikasi.id
            WHERE sub_klasifikasi.deleted_at IS NULL
            ORDER BY sub_klasifikasi.id DESC
        `);
        res.render('pages/sub_klasifikasi/index', { title: 'Data Sub Klasifikasi', subKlasifikasi: rows });
    } catch (err) {
        res.render('pages/sub_klasifikasi/index', { title: 'Data Sub Klasifikasi', subKlasifikasi: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, async (req, res) => {
    try {
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        res.render('pages/sub_klasifikasi/form', { title: 'Tambah Sub Klasifikasi', subKlasifikasi: null, klasifikasi, error: null });
    } catch (err) {
        res.redirect('/sub-klasifikasi');
    }
});

// Create post
router.post('/tambah', isAuthenticated, async (req, res) => {
    const { id_klasifikasi, nama, kode } = req.body;
    if (!id_klasifikasi || !nama || !kode) {
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        return res.render('pages/sub_klasifikasi/form', { title: 'Tambah Sub Klasifikasi', subKlasifikasi: null, klasifikasi, error: 'Semua field wajib diisi!' });
    }
    try {
        await db.query('INSERT INTO sub_klasifikasi (id_klasifikasi, nama, kode) VALUES (?, ?, ?)', [id_klasifikasi, nama, kode]);
        res.redirect('/sub-klasifikasi');
    } catch (err) {
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        res.render('pages/sub_klasifikasi/form', { title: 'Tambah Sub Klasifikasi', subKlasifikasi: null, klasifikasi, error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM sub_klasifikasi WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/sub-klasifikasi');
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        res.render('pages/sub_klasifikasi/form', { title: 'Edit Sub Klasifikasi', subKlasifikasi: rows[0], klasifikasi, error: null });
    } catch (err) {
        res.redirect('/sub-klasifikasi');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { id_klasifikasi, nama, kode } = req.body;
    if (!id_klasifikasi || !nama || !kode) {
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        return res.render('pages/sub_klasifikasi/form', { title: 'Edit Sub Klasifikasi', subKlasifikasi: { id: req.params.id, ...req.body }, klasifikasi, error: 'Semua field wajib diisi!' });
    }
    try {
        await db.query('UPDATE sub_klasifikasi SET id_klasifikasi=?, nama=?, kode=? WHERE id=?', [id_klasifikasi, nama, kode, req.params.id]);
        res.redirect('/sub-klasifikasi');
    } catch (err) {
        const [klasifikasi] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY nama ASC');
        res.render('pages/sub_klasifikasi/form', { title: 'Edit Sub Klasifikasi', subKlasifikasi: { id: req.params.id, ...req.body }, klasifikasi, error: err.message });
    }
});

// Delete
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/sub-klasifikasi');
    } catch (err) {
        res.redirect('/sub-klasifikasi');
    }
});

module.exports = router;
