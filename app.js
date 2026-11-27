const express = require('express');
const session = require('express-session');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const indexRouter = require('./routes/index');
const dinasRouter = require('./routes/dinas');
const personilRouter = require('./routes/personil');
const klasifikasiRouter = require('./routes/klasifikasi');
const subKlasifikasiRouter = require('./routes/sub_klasifikasi');
const perusahaanRouter = require('./routes/perusahaan');
const jurusanRouter = require('./routes/jurusan');
const universitasRouter = require('./routes/universitas');
const kualifikasiSkaRouter = require('./routes/kualifikasi_ska');
const pekerjaanRouter = require('./routes/pekerjaan');
const pejabatRouter = require('./routes/pejabat');
const ijinUsahaRouter = require('./routes/ijin_usaha');
const klbiRouter = require('./routes/klbi');
const sbuNonKonstruksiRouter = require('./routes/sbu_non_konstruksi');
const cvRouter = require('./routes/cv');
const masterCvRouter = require('./routes/master_cv');
const sumberDanaRouter = require('./routes/sumber_dana');
const usersRouter = require('./routes/users');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Session
app.use(session({
    secret: process.env.SESSION_SECRET || 'siarsip_secret',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// Global variables untuk view
app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.currentPath = req.path;
    res.locals.role = req.session.user ? req.session.user.posisi : null;
    next();
});

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Routes
app.use('/', indexRouter);
app.use('/dinas', dinasRouter);
app.use('/personil', personilRouter);
app.use('/klasifikasi', klasifikasiRouter);
app.use('/sub-klasifikasi', subKlasifikasiRouter);
app.use('/perusahaan', perusahaanRouter);
app.use('/jurusan', jurusanRouter);
app.use('/universitas', universitasRouter);
app.use('/kualifikasi-ska', kualifikasiSkaRouter);
app.use('/pekerjaan', pekerjaanRouter);
app.use('/dinas/pejabat', pejabatRouter);
app.use('/ijin-usaha', ijinUsahaRouter);
app.use('/klbi', klbiRouter);
app.use('/sbu-non-konstruksi', sbuNonKonstruksiRouter);
app.use('/cv', cvRouter);
app.use('/master-cv', masterCvRouter);
app.use('/sumber-dana', sumberDanaRouter);
app.use('/users', usersRouter);

// 404 handler
app.use((req, res) => {
    res.status(404).render('pages/404', { title: 'Halaman Tidak Ditemukan' });
});

// Global error handler (termasuk error upload/multer)
app.use((err, req, res, next) => {
    if (err && err.code && String(err.code).startsWith('LIMIT_')) {
        let msg;
        if (err.code === 'LIMIT_FILE_SIZE') {
            var limitBytes = err.limit || null;
            var limitLabel = limitBytes ? Math.round(limitBytes / (1024 * 1024)) + 'MB' : 'yang diizinkan';
            msg = 'Ukuran file melebihi batas maksimal ' + limitLabel + '. Simpan dibatalkan, data tidak tersimpan.';
        }
        else if (err.code === 'LIMIT_UNEXPECTED_FILE') msg = 'Field file tidak dikenal: ' + (err.field || '') + '. Simpan dibatalkan.';
        else msg = 'Terjadi kesalahan saat mengunggah file: ' + err.message;
        return res.status(400).send(
            '<div style="font-family:sans-serif;max-width:600px;margin:50px auto;padding:20px;border:1px solid #dc3545;border-radius:6px;background:#fff5f5;color:#721c24">' +
            '<h3>Upload Gagal</h3><p>' + msg + '</p>' +
            '<p>Silakan <a href="javascript:history.back()">kembali</a>, perkecil file, lalu simpan ulang.</p></div>'
        );
    }
    // File ditolak oleh filter tipe berkas (mis. gambar TTD bukan berupa gambar)
    if (err && err.isUploadFilterError) {
        return res.status(400).send(
            '<div style="font-family:sans-serif;max-width:600px;margin:50px auto;padding:20px;border:1px solid #dc3545;border-radius:6px;background:#fff5f5;color:#721c24">' +
            '<h3>Upload Gagal</h3><p>' + (err.message || 'Tipe berkas tidak diizinkan.') + '</p>' +
            '<p>Silakan <a href="javascript:history.back()">kembali</a> dan pilih berkas yang sesuai.</p></div>'
        );
    }
    console.error(err);
    res.status(500).send('Terjadi kesalahan pada server.');
});

app.listen(PORT, () => {
    console.log(`🚀 Aplikasi SI Arsip berjalan di http://localhost:${PORT}`);
});
