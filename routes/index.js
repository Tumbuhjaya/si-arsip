const express = require('express');
const router = express.Router();
const db = require('../config/database');
const bcrypt = require('bcryptjs');

// Middleware auth
function isAuthenticated(req, res, next) {
    if (req.session.user) {
        return next();
    }
    res.redirect('/login');
}

// Halaman Login
router.get('/login', (req, res) => {
    if (req.session.user) {
        return res.redirect('/');
    }
    res.render('pages/login', { title: 'Login', error: null });
});

// Halaman Register
router.get('/register', (req, res) => {
    if (req.session.user) {
        return res.redirect('/');
    }
    res.render('pages/register', { title: 'Daftar', error: null });
});

router.post('/register', async (req, res) => {
    const { nama_lengkap, username, password, password2 } = req.body;

    if (!nama_lengkap || !username || !password) {
        return res.render('pages/register', { title: 'Daftar', error: 'Semua field wajib diisi!', nama_lengkap, username });
    }

    if (password.length < 6) {
        return res.render('pages/register', { title: 'Daftar', error: 'Kata sandi minimal 6 karakter!', nama_lengkap, username });
    }

    if (password !== password2) {
        return res.render('pages/register', { title: 'Daftar', error: 'Konfirmasi kata sandi tidak cocok!', nama_lengkap, username });
    }

    try {
        const [existing] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
        if (existing.length > 0) {
            return res.render('pages/register', { title: 'Daftar', error: 'Nama pengguna sudah digunakan!', nama_lengkap, username });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        await db.query('INSERT INTO users (username, password, nama_lengkap, posisi) VALUES (?, ?, ?, ?)', [username, hashedPassword, nama_lengkap, 'user']);
        res.redirect('/login?registered=1');
    } catch (err) {
        res.render('pages/register', { title: 'Daftar', error: 'Terjadi kesalahan, silakan coba lagi.', nama_lengkap, username });
    }
});

router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const [rows] = await db.query(
            'SELECT * FROM users WHERE username = ? AND deleted_at IS NULL',
            [username]
        );
        const user = rows[0];
        if (!user) {
            return res.render('pages/login', { title: 'Login', error: 'Username atau password salah!' });
        }
        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return res.render('pages/login', { title: 'Login', error: 'Username atau password salah!' });
        }
        req.session.user = {
            id: user.id,
            username: user.username,
            nama_lengkap: user.nama_lengkap,
            posisi: user.posisi,
        };
        return res.redirect('/');
    } catch (err) {
        res.render('pages/login', { title: 'Login', error: 'Terjadi kesalahan, silakan coba lagi.' });
    }
});

// Ganti Password
router.get('/ganti-password', isAuthenticated, (req, res) => {
    res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: null, success: null });
});

router.post('/ganti-password', isAuthenticated, async (req, res) => {
    const { password_lama, password_baru, password_baru2 } = req.body;
    const userId = req.session.user.id;
    try {
        const [rows] = await db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [userId]);
        const user = rows[0];
        if (!user) return res.redirect('/login');
        if (!password_lama || !password_baru) {
            return res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: 'Semua field wajib diisi!', success: null });
        }
        if (password_baru.length < 6) {
            return res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: 'Kata sandi baru minimal 6 karakter!', success: null });
        }
        if (password_baru !== password_baru2) {
            return res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: 'Konfirmasi kata sandi baru tidak cocok!', success: null });
        }
        const match = await bcrypt.compare(password_lama, user.password);
        if (!match) {
            return res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: 'Kata sandi lama salah!', success: null });
        }
        const hashed = await bcrypt.hash(password_baru, 10);
        await db.query('UPDATE users SET password = ? WHERE id = ?', [hashed, userId]);
        res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: null, success: 'Kata sandi berhasil diubah!' });
    } catch (err) {
        res.render('pages/ganti_password', { title: 'Ganti Kata Sandi', error: err.message, success: null });
    }
});

// Logout
router.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// Dashboard
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [dinas] = await db.query('SELECT COUNT(*) as total FROM dinas WHERE deleted_at IS NULL');
        const [personil] = await db.query('SELECT COUNT(*) as total FROM nama_personil WHERE deleted_at IS NULL');
        const [klasifikasi] = await db.query('SELECT COUNT(*) as total FROM klasifikasi WHERE deleted_at IS NULL');
        const [subKlasifikasi] = await db.query('SELECT COUNT(*) as total FROM sub_klasifikasi WHERE deleted_at IS NULL');
        const [perusahaan] = await db.query('SELECT COUNT(*) as total FROM perusahaan WHERE deleted_at IS NULL');
        const [jurusan] = await db.query('SELECT COUNT(*) as total FROM jurusan WHERE deleted_at IS NULL');
        const [universitas] = await db.query('SELECT COUNT(*) as total FROM universitas WHERE deleted_at IS NULL');
        const [kualifikasi] = await db.query('SELECT COUNT(*) as total FROM kualifikasi_ska WHERE deleted_at IS NULL');

        // Data pendukung visual dashboard. Dipisah agar kegagalan satu query
        // tidak menggagalkan seluruh halaman.
        let totalPekerjaan = 0;
        let pekerjaanPerTahun = [];
        try {
            const [pekerjaanRows] = await db.query('SELECT COUNT(*) as total FROM pekerjaan WHERE deleted_at IS NULL');
            totalPekerjaan = Number(pekerjaanRows[0] && pekerjaanRows[0].total) || 0;

            // Grafik "Pekerjaan per Tahun" membandingkan dua perusahaan.
            // Tumbuh Jaya Desain memiliki dua entitas (PT & CV) — digabung.
            const hrvIds = [1];          // CV. HRV Planner Consultant
            const tumbuhIds = [11, 110]; // PT. + CV. Tumbuh Jaya Desain
            const [perTahunRows] = await db.query(`
                SELECT YEAR(COALESCE(tgl_kontrak, tgl_selesai)) AS tahun,
                       SUM(CASE WHEN id_perusahaan IN (?) THEN 1 ELSE 0 END) AS hrv,
                       SUM(CASE WHEN id_perusahaan IN (?) THEN 1 ELSE 0 END) AS tumbuh
                FROM pekerjaan
                WHERE deleted_at IS NULL
                  AND id_perusahaan IN (?)
                  AND COALESCE(tgl_kontrak, tgl_selesai) IS NOT NULL
                GROUP BY tahun
                ORDER BY tahun DESC
                LIMIT 8
            `, [hrvIds, tumbuhIds, hrvIds.concat(tumbuhIds)]);
            pekerjaanPerTahun = perTahunRows
                .filter(r => r.tahun)
                .reverse()
                .map(r => ({
                    tahun: Number(r.tahun),
                    hrv: Number(r.hrv) || 0,
                    tumbuh: Number(r.tumbuh) || 0,
                    total: (Number(r.hrv) || 0) + (Number(r.tumbuh) || 0)
                }));
        } catch (extraErr) {
            console.error('Dashboard extra data error:', extraErr);
        }

        res.render('pages/dashboard', {
            title: 'Dashboard',
            counts: {
                dinas: dinas[0].total,
                personil: personil[0].total,
                klasifikasi: klasifikasi[0].total,
                subKlasifikasi: subKlasifikasi[0].total,
                perusahaan: perusahaan[0].total,
                jurusan: jurusan[0].total,
                universitas: universitas[0].total,
                kualifikasi: kualifikasi[0].total,
                pekerjaan: totalPekerjaan
            },
            pekerjaanPerTahun: pekerjaanPerTahun
        });
    } catch (err) {
        console.error('Dashboard error:', err);
        res.render('pages/dashboard', {
            title: 'Dashboard',
            counts: {},
            pekerjaanPerTahun: []
        });
    }
});

module.exports = router;
