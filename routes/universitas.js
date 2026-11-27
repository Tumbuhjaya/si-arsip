const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM universitas WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/universitas/index', { title: 'Data Universitas/Sekolah', universitas: rows });
    } catch (err) {
        res.render('pages/universitas/index', { title: 'Data Universitas/Sekolah', universitas: [], error: err.message });
    }
});

router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/universitas/form', { title: 'Tambah Universitas/Sekolah', universitas: null, error: null });
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(400).json({ error: 'Nama universitas/sekolah wajib diisi!' });
        }
        return res.render('pages/universitas/form', { title: 'Tambah Universitas/Sekolah', universitas: null, error: 'Nama universitas/sekolah wajib diisi!' });
    }
    try {
        const jenis = (req.body && req.body.jenis) ? String(req.body.jenis).trim() : '';
        const jenisVal = jenis === 'sekolah' ? 'sekolah' : 'universitas';
        const [result] = await db.query('INSERT INTO universitas (nama, jenis) VALUES (?, ?)', [nama, jenisVal]);
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(200).json({ success: true, id: result.insertId, nama });
        }
        res.redirect('/universitas');
    } catch (err) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(500).json({ error: err.message });
        }
        res.render('pages/universitas/form', { title: 'Tambah Universitas/Sekolah', universitas: null, error: err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM universitas WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/universitas');
        res.render('pages/universitas/form', { title: 'Edit Universitas/Sekolah', universitas: rows[0], error: null });
    } catch (err) {
        res.redirect('/universitas');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        return res.render('pages/universitas/form', { title: 'Edit Universitas/Sekolah', universitas: { id: req.params.id, ...req.body }, error: 'Nama universitas/sekolah wajib diisi!' });
    }
    try {
        await db.query('UPDATE universitas SET nama=? WHERE id=?', [nama, req.params.id]);
        res.redirect('/universitas');
    } catch (err) {
        res.render('pages/universitas/form', { title: 'Edit Universitas/Sekolah', universitas: { id: req.params.id, ...req.body }, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE universitas SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/universitas');
    } catch (err) {
        res.redirect('/universitas');
    }
});

module.exports = router;
