const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../config/database');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// Multer config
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
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (file.fieldname === 'template_docx') {
            if (ext === '.docx') return cb(null, true);
            return cb(new Error('Template Word harus berformat .docx!'));
        }
        const allowed = /jpg|jpeg|png|svg|gif/;
        const extOk = allowed.test(ext);
        const mimeOk = allowed.test(file.mimetype);
        if (extOk || mimeOk) return cb(null, true);
        cb(new Error('Hanya file JPG, JPEG, PNG, SVG, GIF yang diizinkan!'));
    }
});

// Middleware untuk upload logo + template docxtemplater (.docx)
const uploadFiles = upload.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'template_docx', maxCount: 1 }
]);

// Helper: ambil nama file dari req.files untuk field tertentu (undefined jika tidak ada upload)
function getUploadedFile(req, field) {
    if (req.files && req.files[field] && req.files[field][0]) {
        return req.files[field][0].filename;
    }
    return undefined;
}

// Helper: hapus file yang baru ter-upload di req.files
function cleanupUploads(req) {
    if (req.files) {
        Object.keys(req.files).forEach((field) => {
            req.files[field].forEach((f) => {
                const p = path.join(__dirname, '..', 'public', 'uploads', f.filename);
                if (fs.existsSync(p)) fs.unlinkSync(p);
            });
        });
    }
}

// Helper: hapus file lama dari disk jika ada
function removeFileIfExists(filename) {
    if (!filename) return;
    const p = path.join(__dirname, '..', 'public', 'uploads', filename);
    if (fs.existsSync(p)) fs.unlinkSync(p);
}

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT mc.*, p.nama AS nama_perusahaan
            FROM master_cv mc
            LEFT JOIN perusahaan p ON mc.id_perusahaan = p.id
            WHERE mc.deleted_at IS NULL
            ORDER BY mc.id DESC
        `);
        res.render('pages/master_cv/index', { title: 'Master CV', masterCv: rows });
    } catch (err) {
        res.render('pages/master_cv/index', { title: 'Master CV', masterCv: [], error: err.message });
    }
});

// Create form
router.get('/tambah', isAuthenticated, async (req, res) => {
    try {
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        res.render('pages/master_cv/form', { title: 'Tambah Master CV', masterCv: null, perusahaan, error: null });
    } catch (err) {
        res.redirect('/master-cv');
    }
});

// Create post
router.post('/tambah', isAuthenticated, uploadFiles, async (req, res) => {
    const { id_perusahaan } = req.body;

    const uraian = req.body.uraian || null;
    const logo = getUploadedFile(req, 'logo');
    const logo_position = req.body.logo_position || 'right';
    const font = req.body.font || null;
    const font_size = req.body.font_size ? parseInt(req.body.font_size, 10) : null;
    const template_docx = getUploadedFile(req, 'template_docx');
    if (!id_perusahaan) {
        cleanupUploads(req);
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        return res.render('pages/master_cv/form', {
            title: 'Tambah Master CV',
            masterCv: null,
            perusahaan,
            error: 'Perusahaan wajib diisi!'
        });
    }
    try {
        await db.query(
            'INSERT INTO master_cv (id_perusahaan, uraian, logo, logo_position, font, font_size, template_docx) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id_perusahaan, uraian, logo || null, logo_position, font, font_size, template_docx || null]
        );
        res.redirect('/master-cv');
    } catch (err) {
        cleanupUploads(req);
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        res.render('pages/master_cv/form', {
            title: 'Tambah Master CV',
            masterCv: null,
            perusahaan,
            error: err.message
        });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, id_perusahaan, uraian, logo, logo_position, template, template_docx, font, font_size FROM master_cv WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/master-cv');
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        res.render('pages/master_cv/form', { title: 'Edit Master CV', masterCv: rows[0], perusahaan, error: null });
    } catch (err) {
        res.redirect('/master-cv');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, uploadFiles, async (req, res) => {
    const { id_perusahaan } = req.body;

    if (!id_perusahaan) {
        cleanupUploads(req);
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        return res.render('pages/master_cv/form', {
            title: 'Edit Master CV',
            masterCv: { id: req.params.id, ...req.body },
            perusahaan,
            error: 'Perusahaan wajib diisi!'
        });
    }
    try {
        const [old] = await db.query('SELECT logo, template_docx FROM master_cv WHERE id = ?', [req.params.id]);
        const oldFile = old.length > 0 ? old[0] : null;

        const uraian = req.body.uraian || null;
        const logo = getUploadedFile(req, 'logo');
        if (logo) {
            removeFileIfExists(oldFile && oldFile.logo);
        }
        const template_docx = getUploadedFile(req, 'template_docx');
        if (template_docx) {
            removeFileIfExists(oldFile && oldFile.template_docx);
        }
        const logo_position = req.body.logo_position || 'right';
        const font = req.body.font || null;
        const font_size = req.body.font_size ? parseInt(req.body.font_size, 10) : null;

        if (req.body.hapus_template_docx === '1' && !template_docx) {
            removeFileIfExists(oldFile && oldFile.template_docx);
        }

        const finalTemplateDocx = template_docx !== undefined
            ? template_docx
            : (req.body.hapus_template_docx === '1' ? null : (oldFile ? oldFile.template_docx : null));

        await db.query(
            'UPDATE master_cv SET id_perusahaan=?, uraian=?, logo=?, logo_position=?, font=?, font_size=?, template_docx=? WHERE id=?',
            [
                id_perusahaan,
                uraian,
                logo !== undefined ? logo : (oldFile ? oldFile.logo : null),
                logo_position,
                font,
                font_size,
                finalTemplateDocx,
                req.params.id
            ]
        );
        res.redirect('/master-cv');
    } catch (err) {
        cleanupUploads(req);
        const [perusahaan] = await db.query('SELECT id, nama FROM perusahaan ORDER BY nama ASC');
        res.render('pages/master_cv/form', {
            title: 'Edit Master CV',
            masterCv: { id: req.params.id, ...req.body },
            perusahaan,
            error: err.message
        });
    }
});

// Delete (soft delete)
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        await db.query('UPDATE master_cv SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.redirect('/master-cv');
    } catch (err) {
        res.redirect('/master-cv');
    }
});

// Helper route resolver: lihat/download file (file atau file_word).
// Pilih kolom sesuai tipe (word -> file_word, pdf -> file); jika kolom target kosong,
// gunakan kolom lain yang berisi file (mis. template .doc yang diunggah di kolom file).
function serveMasterCvFile(isDownload) {
    return async (req, res) => {
        const isWord = req.params.type === 'word';
        const label = isWord ? 'File Word' : 'File PDF';
        try {
            const [rows] = await db.query('SELECT file, file_word FROM master_cv WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
            if (rows.length === 0) return res.status(404).send(label + ' tidak ditemukan');
            const fname = isWord
                ? (rows[0].file_word || rows[0].file)
                : (rows[0].file || rows[0].file_word);
            if (!fname) return res.status(404).send(label + ' tidak ditemukan');
            const filePath = path.join(__dirname, '..', 'public', 'uploads', fname);
            if (!fs.existsSync(filePath)) return res.status(404).send(label + ' tidak ditemukan di server');
            if (isDownload) return res.download(filePath, fname);
            res.sendFile(filePath);
        } catch (err) {
            res.redirect('/master-cv');
        }
    };
}

// View file PDF
router.get('/lihat/:type/:id', isAuthenticated, serveMasterCvFile(false));
// Download file
router.get('/download/:type/:id', isAuthenticated, serveMasterCvFile(true));

// Download template docxtemplater (.docx) milik Master CV
router.get('/template/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT template_docx FROM master_cv WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        const fname = rows.length ? rows[0].template_docx : null;
        if (!fname) return res.status(404).send('Template tidak ditemukan');
        const filePath = path.join(__dirname, '..', 'public', 'uploads', fname);
        if (!fs.existsSync(filePath)) return res.status(404).send('Template tidak ditemukan di server');
        res.download(filePath, fname);
    } catch (err) {
        res.redirect('/master-cv');
    }
});

module.exports = router;