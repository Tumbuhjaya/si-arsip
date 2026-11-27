const express = require('express');
const router = express.Router();
const db = require('../config/database');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// Multer config untuk upload tanda tangan
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, path.join(__dirname, '..', 'public', 'uploads'));
    },
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 100 * 1024 * 1024, fieldSize: 50 * 1024 * 1024 }, // 100MB file, 50MB field size
    fileFilter: (req, file, cb) => {
        const allowed = /pdf|doc|docx|jpg|jpeg|png/;
        const ext = allowed.test(path.extname(file.originalname).toLowerCase());
        const mime = allowed.test(file.mimetype);
        if (ext || mime) return cb(null, true);
        cb(new Error('Hanya file PDF, DOC, DOCX, JPG, PNG yang diizinkan!'));
    }
});

// Helper: simpan image base64 ke disk
function saveBase64Image(base64Data) {
    if (!base64Data || typeof base64Data !== 'string' || !base64Data.startsWith('data:image')) return null;
    const mimeMatch = base64Data.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
    if (!mimeMatch) return null;
    const rawExt = mimeMatch[1].toLowerCase();
    const ext = (rawExt === 'jpeg' || rawExt === 'jpg') ? 'jpg' : 'png';
    const base64Str = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(base64Str, 'base64');
    const filename = Date.now() + '-' + Math.round(Math.random() * 1E9) + '.' + ext;
    const filePath = path.join(__dirname, '..', 'public', 'uploads', filename);
    fs.writeFileSync(filePath, buffer);
    return filename;
}

// Helper: ambil daftar dinas untuk dropdown
async function listDinas() {
    const [rows] = await db.query('SELECT id, nama FROM dinas WHERE deleted_at IS NULL ORDER BY nama ASC');
    return rows;
}

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.*, d.nama AS nama_dinas
            FROM pejabat p
            LEFT JOIN dinas d ON p.id_dinas = d.id
            WHERE p.deleted_at IS NULL
            ORDER BY p.id DESC
        `);

        // Pekerjaan per pejabat: dinas + tahun mulai (tgl_kontrak)
        const [pk] = await db.query(`
            SELECT pk.id_pejabat, d.nama AS dinas_pekerjaan, YEAR(pk.tgl_kontrak) AS tahun
            FROM pekerjaan pk
            LEFT JOIN dinas d ON pk.id_dinas = d.id
            WHERE pk.id_pejabat IS NOT NULL AND pk.tgl_kontrak IS NOT NULL AND pk.deleted_at IS NULL
        `);
        const pkByPejabat = {};
        pk.forEach(x => {
            if (!pkByPejabat[x.id_pejabat]) pkByPejabat[x.id_pejabat] = [];
            pkByPejabat[x.id_pejabat].push(x);
        });

        // Format dinas: "Nama Dinas (Periode)" per baris (manual + akumulasi pekerjaan)
        rows.forEach(r => {
            const lines = [];
            const seen = new Set();
            const dinasWithPekerjaan = new Set();
            const add = (dinas, periode) => {
                const key = (dinas || '') + '|' + (periode || '');
                if (seen.has(key)) return;
                seen.add(key);
                if (dinas) {
                    lines.push(periode ? dinas + ' (' + periode + ')' : dinas);
                }
            };

            // Akumulasi dari Data Pekerjaan: kelompokkan per dinas, ambil rentang tahun
            const dinasGroups = {};
            (pkByPejabat[r.id] || []).forEach(x => {
                if (!x.dinas_pekerjaan || !x.tahun) return;
                if (!dinasGroups[x.dinas_pekerjaan]) dinasGroups[x.dinas_pekerjaan] = [];
                dinasGroups[x.dinas_pekerjaan].push(x.tahun);
                dinasWithPekerjaan.add(x.dinas_pekerjaan);
            });
            const sortedDinas = Object.keys(dinasGroups).sort((a, b) => {
                return Math.min.apply(null, dinasGroups[a]) - Math.min.apply(null, dinasGroups[b]);
            });
            sortedDinas.forEach(dinas => {
                const years = dinasGroups[dinas].sort((a, b) => a - b);
                const uniqueYears = [...new Set(years)];
                const periode = uniqueYears.join(', ');
                add(dinas, periode);
            });

            // Manual dari pejabat: hanya tampilkan jika tidak ada pekerjaan dengan dinas yang sama
            if (r.nama_dinas && !dinasWithPekerjaan.has(r.nama_dinas)) {
                add(r.nama_dinas, r.periode);
            }

            r.dinas_list = lines;
        });

        res.render('pages/pejabat/index', { title: 'Data Pejabat', pejabat: rows });
    } catch (err) {
        res.render('pages/pejabat/index', { title: 'Data Pejabat', pejabat: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, async (req, res) => {
    const dinas = await listDinas();
    res.render('pages/pejabat/form', { title: 'Tambah Pejabat', pejabat: null, dinas: dinas, error: null });
});

// Create post
router.post('/tambah', isAuthenticated, upload.single('tanda_tangan'), async (req, res) => {
    const { nama, nip, id_dinas, periode, pasted_image } = req.body;
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));
    if (!nama) {
        if (wantsJson) return res.status(400).json({ error: 'Nama pejabat wajib diisi!' });
        const dinas = await listDinas();
        return res.render('pages/pejabat/form', { title: 'Tambah Pejabat', pejabat: null, dinas: dinas, error: 'Nama pejabat wajib diisi!' });
    }
    try {
        let tandaTangan = req.file ? req.file.filename : null;
        if (!tandaTangan && pasted_image) {
            tandaTangan = saveBase64Image(pasted_image);
        }
        const [result] = await db.query('INSERT INTO pejabat (nama, id_dinas, nip, periode, tanda_tangan) VALUES (?, ?, ?, ?, ?)',
            [nama, id_dinas || null, nip || null, periode || null, tandaTangan]);
        if (wantsJson) return res.status(200).json({ success: true, id: result.insertId, nama });
        res.redirect('/dinas/pejabat');
    } catch (err) {
        if (wantsJson) return res.status(500).json({ error: err.message });
        const dinas = await listDinas();
        res.render('pages/pejabat/form', { title: 'Tambah Pejabat', pejabat: null, dinas: dinas, error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM pejabat WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/dinas/pejabat');
        const dinas = await listDinas();
        const pejabat = rows[0];

        // Derive periode dari tahun tgl_kontrak (tanggal mulai) data pekerjaan pejabat ini
        const [pekerjaan] = await db.query(
            'SELECT tgl_kontrak FROM pekerjaan WHERE id_pejabat = ? AND tgl_kontrak IS NOT NULL AND deleted_at IS NULL ORDER BY tgl_kontrak ASC',
            [req.params.id]
        );
        const years = [];
        pekerjaan.forEach(p => {
            const t = new Date(p.tgl_kontrak);
            if (!isNaN(t.getTime())) years.push(t.getFullYear());
        });
        years.sort((a, b) => a - b);
        let derivedPeriode = '';
        if (years.length === 1) {
            derivedPeriode = String(years[0]);
        } else if (years.length > 1) {
            derivedPeriode = years[0] === years[years.length - 1]
                ? String(years[0])
                : years[0] + ' - ' + years[years.length - 1];
        }

        // Isi otomatis periode jika masih kosong
        if (!pejabat.periode) pejabat.periode = derivedPeriode;

        res.render('pages/pejabat/form', { title: 'Edit Pejabat', pejabat: pejabat, dinas: dinas, error: null });
    } catch (err) {
        res.redirect('/dinas/pejabat');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, upload.single('tanda_tangan'), async (req, res) => {
    const { nama, nip, id_dinas, periode, pasted_image } = req.body;
    try {
        const [existing] = await db.query('SELECT * FROM pejabat WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (existing.length === 0) return res.redirect('/dinas/pejabat');
        const old = existing[0];

        let tandaTangan = req.file ? req.file.filename : old.tanda_tangan;
        if (req.file) {
            // file upload prioritas
        } else if (pasted_image) {
            const pastedFilename = saveBase64Image(pasted_image);
            if (pastedFilename) tandaTangan = pastedFilename;
        }

        await db.query('UPDATE pejabat SET nama=?, id_dinas=?, nip=?, periode=?, tanda_tangan=? WHERE id=?',
            [nama, id_dinas || null, nip || null, periode || null, tandaTangan, req.params.id]);

        // Hapus file lama jika diganti (baik oleh upload file baru maupun paste baru)
        if ((req.file || (pasted_image && tandaTangan !== old.tanda_tangan)) && old.tanda_tangan) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', old.tanda_tangan);
            if (fs.existsSync(filePath)) {
                try { fs.unlinkSync(filePath); } catch (e) {}
            }
        }

        res.redirect('/dinas/pejabat');
    } catch (err) {
        const [rows] = await db.query('SELECT * FROM pejabat WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        const dinas = await listDinas();
        res.render('pages/pejabat/form', { title: 'Edit Pejabat', pejabat: rows[0] || { id: req.params.id, ...req.body }, dinas: dinas, error: err.message });
    }
});

// Hapus
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        // Soft delete: data tetap tersimpan, file tidak dihapus
        await db.query('UPDATE pejabat SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/dinas/pejabat');
    } catch (err) {
        res.redirect('/dinas/pejabat');
    }
});

// Download tanda tangan
router.get('/download/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT tanda_tangan FROM pejabat WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].tanda_tangan) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].tanda_tangan);
            res.download(filePath);
        } else {
            res.redirect('/dinas/pejabat');
        }
    } catch (err) {
        res.redirect('/dinas/pejabat');
    }
});

module.exports = router;
