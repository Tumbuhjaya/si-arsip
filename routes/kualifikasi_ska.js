const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM kualifikasi_ska WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/kualifikasi_ska/index', { title: 'Data Kualifikasi SKA', kualifikasiSka: rows });
    } catch (err) {
        res.render('pages/kualifikasi_ska/index', { title: 'Data Kualifikasi SKA', kualifikasiSka: [], error: err.message });
    }
});

router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/kualifikasi_ska/form', { title: 'Tambah Kualifikasi SKA', kualifikasiSka: null, error: null });
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(400).json({ error: 'Nama kualifikasi SKA wajib diisi!' });
        }
        return res.render('pages/kualifikasi_ska/form', { title: 'Tambah Kualifikasi SKA', kualifikasiSka: null, error: 'Nama kualifikasi SKA wajib diisi!' });
    }
    try {
        const [result] = await db.query('INSERT INTO kualifikasi_ska (nama) VALUES (?)', [nama]);
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(200).json({ success: true, id: result.insertId, nama });
        }
        res.redirect('/kualifikasi-ska');
    } catch (err) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(500).json({ error: err.message });
        }
        res.render('pages/kualifikasi_ska/form', { title: 'Tambah Kualifikasi SKA', kualifikasiSka: null, error: err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM kualifikasi_ska WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/kualifikasi-ska');
        res.render('pages/kualifikasi_ska/form', { title: 'Edit Kualifikasi SKA', kualifikasiSka: rows[0], error: null });
    } catch (err) {
        res.redirect('/kualifikasi-ska');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        return res.render('pages/kualifikasi_ska/form', { title: 'Edit Kualifikasi SKA', kualifikasiSka: { id: req.params.id, ...req.body }, error: 'Nama kualifikasi SKA wajib diisi!' });
    }
    try {
        await db.query('UPDATE kualifikasi_ska SET nama=? WHERE id=?', [nama, req.params.id]);
        res.redirect('/kualifikasi-ska');
    } catch (err) {
        res.render('pages/kualifikasi_ska/form', { title: 'Edit Kualifikasi SKA', kualifikasiSka: { id: req.params.id, ...req.body }, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE kualifikasi_ska SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/kualifikasi-ska');
    } catch (err) {
        res.redirect('/kualifikasi-ska');
    }
});

module.exports = router;
