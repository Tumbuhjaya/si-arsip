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
        const [rows] = await db.query('SELECT * FROM klasifikasi WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/klasifikasi/index', { title: 'Data Klasifikasi', klasifikasi: rows });
    } catch (err) {
        res.render('pages/klasifikasi/index', { title: 'Data Klasifikasi', klasifikasi: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/klasifikasi/form', { title: 'Tambah Klasifikasi', klasifikasi: null, error: null });
});

// Create post
router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama, kode } = req.body;
    if (!nama || !kode) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(400).json({ error: 'Nama dan kode wajib diisi!' });
        }
        return res.render('pages/klasifikasi/form', { title: 'Tambah Klasifikasi', klasifikasi: null, error: 'Nama dan kode wajib diisi!' });
    }
    try {
        const [result] = await db.query('INSERT INTO klasifikasi (nama, kode) VALUES (?, ?)', [nama, kode]);
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(200).json({ success: true, id: result.insertId, nama, kode });
        }
        res.redirect('/klasifikasi');
    } catch (err) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(500).json({ error: err.message });
        }
        res.render('pages/klasifikasi/form', { title: 'Tambah Klasifikasi', klasifikasi: null, error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM klasifikasi WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/klasifikasi');
        res.render('pages/klasifikasi/form', { title: 'Edit Klasifikasi', klasifikasi: rows[0], error: null });
    } catch (err) {
        res.redirect('/klasifikasi');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama, kode } = req.body;
    if (!nama || !kode) {
        return res.render('pages/klasifikasi/form', { title: 'Edit Klasifikasi', klasifikasi: { id: req.params.id, ...req.body }, error: 'Nama dan kode wajib diisi!' });
    }
    try {
        await db.query('UPDATE klasifikasi SET nama=?, kode=? WHERE id=?', [nama, kode, req.params.id]);
        res.redirect('/klasifikasi');
    } catch (err) {
        res.render('pages/klasifikasi/form', { title: 'Edit Klasifikasi', klasifikasi: { id: req.params.id, ...req.body }, error: err.message });
    }
});

// Delete
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE klasifikasi SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/klasifikasi');
    } catch (err) {
        res.redirect('/klasifikasi');
    }
});

module.exports = router;
