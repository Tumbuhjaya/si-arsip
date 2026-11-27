const express = require('express');
const router = express.Router();
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM jurusan WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/jurusan/index', { title: 'Data Jurusan', jurusan: rows });
    } catch (err) {
        res.render('pages/jurusan/index', { title: 'Data Jurusan', jurusan: [], error: err.message });
    }
});

router.get('/tambah', isAuthenticated, (req, res) => {
    res.render('pages/jurusan/form', { title: 'Tambah Jurusan', jurusan: null, error: null });
});

router.post('/tambah', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(400).json({ error: 'Nama jurusan wajib diisi!' });
        }
        return res.render('pages/jurusan/form', { title: 'Tambah Jurusan', jurusan: null, error: 'Nama jurusan wajib diisi!' });
    }
    try {
        const [result] = await db.query('INSERT INTO jurusan (nama) VALUES (?)', [nama]);
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(200).json({ success: true, id: result.insertId, nama });
        }
        res.redirect('/jurusan');
    } catch (err) {
        if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(500).json({ error: err.message });
        }
        res.render('pages/jurusan/form', { title: 'Tambah Jurusan', jurusan: null, error: err.message });
    }
});

router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM jurusan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/jurusan');
        res.render('pages/jurusan/form', { title: 'Edit Jurusan', jurusan: rows[0], error: null });
    } catch (err) {
        res.redirect('/jurusan');
    }
});

router.post('/edit/:id', isAuthenticated, async (req, res) => {
    const { nama } = req.body;
    if (!nama) {
        return res.render('pages/jurusan/form', { title: 'Edit Jurusan', jurusan: { id: req.params.id, ...req.body }, error: 'Nama jurusan wajib diisi!' });
    }
    try {
        await db.query('UPDATE jurusan SET nama=? WHERE id=?', [nama, req.params.id]);
        res.redirect('/jurusan');
    } catch (err) {
        res.render('pages/jurusan/form', { title: 'Edit Jurusan', jurusan: { id: req.params.id, ...req.body }, error: err.message });
    }
});

router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        // Soft delete: data tetap tersimpan, hanya ditandai deleted_at
        await db.query('UPDATE jurusan SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/jurusan');
    } catch (err) {
        res.redirect('/jurusan');
    }
});

module.exports = router;
