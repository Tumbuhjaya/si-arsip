const express = require('express');
const router = express.Router();
const db = require('../config/database');
const bcrypt = require('bcryptjs');

function isAdministrator(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

function isAdministrator(req, res, next) {
    if (req.session.user && req.session.user.posisi === 'administrator') return next();
    return res.status(403).render('pages/404', { title: 'Akses Ditolak', message: 'Halaman ini hanya dapat diakses oleh Administrator.' });
}

// List
router.get('/', isAdministrator, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, username, nama_lengkap, posisi, created_at FROM users WHERE deleted_at IS NULL ORDER BY id DESC');
        res.render('pages/users/index', { title: 'Manajemen User', users: rows });
    } catch (err) {
        res.render('pages/users/index', { title: 'Manajemen User', users: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAdministrator, (req, res) => {
    res.render('pages/users/form', { title: 'Tambah User', user: { posisi: 'user' }, error: null });
});

// Create post
router.post('/tambah', isAdministrator, async (req, res) => {
    const { username, password, password2, nama_lengkap, posisi } = req.body;
    if (!username || !password || !nama_lengkap) {
        return res.render('pages/users/form', { title: 'Tambah User', user: { posisi: posisi || 'user' }, error: 'Semua field wajib diisi!' });
    }
    if (password.length < 6) {
        return res.render('pages/users/form', { title: 'Tambah User', user: { posisi: posisi || 'user' }, error: 'Kata sandi minimal 6 karakter!' });
    }
    if (password !== password2) {
        return res.render('pages/users/form', { title: 'Tambah User', user: { posisi: posisi || 'user' }, error: 'Konfirmasi kata sandi tidak cocok!' });
    }
    try {
        const [existing] = await db.query('SELECT id FROM users WHERE username = ? AND deleted_at IS NULL', [username]);
        if (existing.length > 0) {
            return res.render('pages/users/form', { title: 'Tambah User', user: { posisi: posisi || 'user' }, error: 'Username sudah digunakan!' });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        await db.query('INSERT INTO users (username, password, nama_lengkap, posisi) VALUES (?, ?, ?, ?)', [username, hashedPassword, nama_lengkap, posisi || 'user']);
        res.redirect('/users');
    } catch (err) {
        res.render('pages/users/form', { title: 'Tambah User', user: { posisi: posisi || 'user' }, error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAdministrator, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/users');
        res.render('pages/users/form', { title: 'Edit User', user: rows[0], error: null });
    } catch (err) {
        res.redirect('/users');
    }
});

// Update
router.post('/edit/:id', isAdministrator, async (req, res) => {
    const { username, password, password2, nama_lengkap, posisi } = req.body;
    if (!username || !nama_lengkap) {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        return res.render('pages/users/form', { title: 'Edit User', user: rows[0] || { id: req.params.id, ...req.body }, error: 'Username dan nama lengkap wajib diisi!' });
    }
    // Password opsional saat edit — kosong = tidak diubah
    if (password && password.length < 6) {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        return res.render('pages/users/form', { title: 'Edit User', user: rows[0] || { id: req.params.id, ...req.body }, error: 'Kata sandi minimal 6 karakter!' });
    }
    if (password && password !== password2) {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        return res.render('pages/users/form', { title: 'Edit User', user: rows[0] || { id: req.params.id, ...req.body }, error: 'Konfirmasi kata sandi tidak cocok!' });
    }
    try {
        const [existing] = await db.query('SELECT id FROM users WHERE username = ? AND id != ? AND deleted_at IS NULL', [username, req.params.id]);
        if (existing.length > 0) {
            const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
            return res.render('pages/users/form', { title: 'Edit User', user: rows[0] || { id: req.params.id, ...req.body }, error: 'Username sudah digunakan user lain!' });
        }
        if (password) {
            const hashedPassword = await bcrypt.hash(password, 10);
            await db.query('UPDATE users SET username=?, password=?, nama_lengkap=?, posisi=? WHERE id=?', [username, hashedPassword, nama_lengkap, posisi || 'user', req.params.id]);
        } else {
            await db.query('UPDATE users SET username=?, nama_lengkap=?, posisi=? WHERE id=?', [username, nama_lengkap, posisi || 'user', req.params.id]);
        }
        res.redirect('/users');
    } catch (err) {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        res.render('pages/users/form', { title: 'Edit User', user: rows[0] || { id: req.params.id, ...req.body }, error: err.message });
    }
});

// Hapus
router.get('/hapus/:id', isAdministrator, async (req, res) => {
    try {
        // Cegah hapus diri sendiri
        if (String(req.session.user.id) === String(req.params.id)) {
            return res.redirect('/users?error=cannot_delete_self');
        }
        await db.query('UPDATE users SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/users');
    } catch (err) {
        res.redirect('/users');
    }
});

module.exports = router;
