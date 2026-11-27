const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM ijin_usaha WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/ijin_usaha/index', { title: 'Data Ijin Usaha', ijinUsaha: rows });
    } catch (err) {
        res.render('pages/ijin_usaha/index', { title: 'Data Ijin Usaha', ijinUsaha: [], error: err.message });
    }
});

router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/ijin_usaha/form', { title: 'Tambah Ijin Usaha', ijinUsaha: null, error: null });
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { jenis } = req.body;
    if (!jenis) {
        return res.render('pages/ijin_usaha/form', { title: 'Tambah Ijin Usaha', ijinUsaha: null, error: 'Jenis ijin wajib diisi!' });
    }
    try {
        await db.query('INSERT INTO ijin_usaha (jenis) VALUES (?)', [jenis]);
        res.redirect('/ijin-usaha');
    } catch (err) {
        res.render('pages/ijin_usaha/form', { title: 'Tambah Ijin Usaha', ijinUsaha: null, error: err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM ijin_usaha WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/ijin-usaha');
        res.render('pages/ijin_usaha/form', { title: 'Edit Ijin Usaha', ijinUsaha: rows[0], error: null });
    } catch (err) {
        res.redirect('/ijin-usaha');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { jenis } = req.body;
    if (!jenis) {
        return res.render('pages/ijin_usaha/form', { title: 'Edit Ijin Usaha', ijinUsaha: { id: req.params.id, ...req.body }, error: 'Jenis ijin wajib diisi!' });
    }
    try {
        await db.query('UPDATE ijin_usaha SET jenis=? WHERE id=?', [jenis, req.params.id]);
        res.redirect('/ijin-usaha');
    } catch (err) {
        res.render('pages/ijin_usaha/form', { title: 'Edit Ijin Usaha', ijinUsaha: { id: req.params.id, ...req.body }, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE ijin_usaha SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/ijin-usaha');
    } catch (err) {
        res.redirect('/ijin-usaha');
    }
});

module.exports = router;
