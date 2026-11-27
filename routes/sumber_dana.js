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
        const [rows] = await db.query('SELECT * FROM master_sumber_dana WHERE deleted_at IS NULL ORDER BY nama ASC');
        res.render('pages/sumber_dana/index', { title: 'Master Sumber Dana', sumberDana: rows });
    } catch (err) {
        res.render('pages/sumber_dana/index', { title: 'Master Sumber Dana', sumberDana: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/sumber_dana/form', { title: 'Tambah Sumber Dana', sumberDana: null, error: null });
});

// Create post
router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));
    if (!nama) {
        if (wantsJson) return res.status(400).json({ error: 'Nama sumber dana wajib diisi!' });
        return res.render('pages/sumber_dana/form', { title: 'Tambah Sumber Dana', sumberDana: null, error: 'Nama sumber dana wajib diisi!' });
    }
    try {
        const [result] = await db.query('INSERT INTO master_sumber_dana (nama) VALUES (?)', [nama]);
        if (wantsJson) return res.status(200).json({ success: true, id: result.insertId, nama });
        res.redirect('/sumber_dana');
    } catch (err) {
        if (wantsJson) return res.status(500).json({ error: err.message });
        res.render('pages/sumber_dana/form', { title: 'Tambah Sumber Dana', sumberDana: null, error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM master_sumber_dana WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/sumber_dana');
        res.render('pages/sumber_dana/form', { title: 'Edit Sumber Dana', sumberDana: rows[0], error: null });
    } catch (err) {
        res.redirect('/sumber_dana');
    }
});

// Edit post
router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));
    if (!nama) {
        if (wantsJson) return res.status(400).json({ error: 'Nama sumber dana wajib diisi!' });
        return res.render('pages/sumber_dana/form', { title: 'Edit Sumber Dana', sumberDana: null, error: 'Nama sumber dana wajib diisi!' });
    }
    try {
        await db.query('UPDATE master_sumber_dana SET nama = ? WHERE id = ?', [nama, req.params.id]);
        if (wantsJson) return res.status(200).json({ success: true, id: req.params.id, nama });
        res.redirect('/sumber_dana');
    } catch (err) {
        if (wantsJson) return res.status(500).json({ error: err.message });
        res.render('pages/sumber_dana/form', { title: 'Edit Sumber Dana', sumberDana: null, error: err.message });
    }
});

// Delete (soft delete)
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE master_sumber_dana SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/sumber_dana');
    } catch (err) {
        res.redirect('/sumber_dana');
    }
});

module.exports = router;
