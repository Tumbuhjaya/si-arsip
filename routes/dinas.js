const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM dinas WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/dinas/index', { title: 'Data Dinas', dinas: rows });
    } catch (err) {
        res.render('pages/dinas/index', { title: 'Data Dinas', dinas: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/dinas/form', { title: 'Tambah Dinas', dinas: null, isDuplicate: false, error: null });
});

// Create post
router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama, alamat, no_telp, no_fax } = req.body;
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));
    if (!nama) {
        if (wantsJson) return res.status(400).json({ error: 'Nama dinas wajib diisi!' });
        return res.render('pages/dinas/form', { title: 'Tambah Dinas', dinas: null, isDuplicate: false, error: 'Nama dinas wajib diisi!' });
    }
    try {
        const [result] = await db.query('INSERT INTO dinas (nama, alamat, no_telp, no_fax) VALUES (?, ?, ?, ?)',
            [nama, alamat || null, no_telp || null, no_fax || null]);
        if (wantsJson) return res.status(200).json({ success: true, id: result.insertId, nama });
        res.redirect('/dinas');
    } catch (err) {
        if (wantsJson) return res.status(500).json({ error: err.message });
        res.render('pages/dinas/form', { title: 'Tambah Dinas', dinas: null, isDuplicate: false, error: err.message });
    }
});

// Duplicate form — copy data dari record lama, simpan sebagai record BARU (bisa diedit)
router.get('/duplikat/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM dinas WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/dinas');
        // Salin data, buang id agar diperlakukan sebagai record baru
        const copy = { ...rows[0] };
        delete copy.id;
        res.render('pages/dinas/form', { title: 'Duplikat Dinas', dinas: copy, isDuplicate: true, error: null });
    } catch (err) {
        res.redirect('/dinas');
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM dinas WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/dinas');
        res.render('pages/dinas/form', { title: 'Edit Dinas', dinas: rows[0], isDuplicate: false, error: null });
    } catch (err) {
        res.redirect('/dinas');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama, alamat, no_telp, no_fax } = req.body;
    if (!nama) {
        return res.render('pages/dinas/form', { title: 'Edit Dinas', dinas: { id: req.params.id, ...req.body }, isDuplicate: false, error: 'Nama dinas wajib diisi!' });
    }
    try {
        await db.query('UPDATE dinas SET nama=?, alamat=?, no_telp=?, no_fax=? WHERE id=?',
            [nama, alamat || null, no_telp || null, no_fax || null, req.params.id]);
        res.redirect('/dinas');
    } catch (err) {
        res.render('pages/dinas/form', { title: 'Edit Dinas', dinas: { id: req.params.id, ...req.body }, isDuplicate: false, error: err.message });
    }
});

// Delete
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE dinas SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/dinas');
    } catch (err) {
        res.redirect('/dinas');
    }
});

module.exports = router;
