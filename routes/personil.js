const express = require('express');
const router = express.Router();
const db = require('../config/database');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { buildLokasiDisplayMap } = require('../helpers/lokasiDisplay');
const { UPLOAD_LIMITS, withLimitTag } = require('../helpers/uploadLimits');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

// Multer config untuk upload berkas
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
    limits: { fileSize: UPLOAD_LIMITS.personil }, // 50MB
    fileFilter: (req, file, cb) => {
        const extname = path.extname(file.originalname || '').toLowerCase();
        // Gambar tanda tangan (TTD) hanya boleh berupa gambar, bukan dokumen.
        if (file.fieldname === 'ttd_files') {
            const isImage = /\.(jpe?g|png|webp|gif)$/.test(extname) && /^image\//.test(file.mimetype || '');
            if (isImage) return cb(null, true);
            const err = new Error('Berkas tanda tangan harus berupa gambar (JPG, PNG, WEBP, GIF)!');
            err.isUploadFilterError = true;
            return cb(err);
        }
        const allowed = /pdf|doc|docx|jpg|jpeg|png/;
        const ext = allowed.test(extname);
        const mime = allowed.test(file.mimetype);
        if (ext || mime) return cb(null, true);
        cb(new Error('Hanya file PDF, DOC, DOCX, JPG, PNG yang diizinkan!'));
    }
});

// Middleware upload dengan penanda limit agar pesan error menampilkan batas yang benar.
// memakai .any() karena satu form dapat memuat berkas KTP/NPWP (berkas_ktp, berkas_npwp)
// sekaligus berkas tiap baris sertifikat (sertifikat_berkas_<key>).
// berkas_personil tetap diterima karena masih diunggah dari form buat-personil di halaman Pekerjaan.
const uploadBerkas = withLimitTag(upload.any(), UPLOAD_LIMITS.personil);

// Helper: ambil satu file_upload berdasarkan nama field
function pickFile(req, fieldname) {
    const files = req.files || [];
    return files.find(f => f.fieldname === fieldname) || null;
}

// Helper: kumpulkan file sertifikat.upload berdasarkan key baris.
// Field name: sertifikat_berkas_<key> -> { key: file }
function collectSertifikatFiles(req) {
    const map = {};
    (req.files || []).forEach(f => {
        const m = /^sertifikat_berkas_(.+)$/.exec(f.fieldname || '');
        if (m) map[m[1]] = f;
    });
    return map;
}

// Helper: kumpulkan file informal.upload berdasarkan key baris.
// Field name: informal_berkas_<key> -> { key: file }
function collectInformalFiles(req) {
    const map = {};
    (req.files || []).forEach(f => {
        const m = /^informal_berkas_(.+)$/.exec(f.fieldname || '');
        if (m) map[m[1]] = f;
    });
    return map;
}

// Helper: kumpulkan file pendidikan.upload berdasarkan key baris.
// Field name: pendidikan_berkas_<key> -> { key: file }
function collectPendidikanFiles(req) {
    const map = {};
    (req.files || []).forEach(f => {
        const m = /^pendidikan_berkas_(.+)$/.exec(f.fieldname || '');
        if (m) map[m[1]] = f;
    });
    return map;
}

// Helper: hapus berkas fisik dari folder uploads (dipakai saat berkas diganti)
function hapusBerkas(namaBerkas) {
    if (!namaBerkas) return;
    try {
        const oldPath = path.join(__dirname, '..', 'public', 'uploads', namaBerkas);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch (err) {
        // File yang gagal dihapus tidak boleh menggagalkan penyimpanan data
    }
}

// Helper: kumpulkan gambar TTD (field ttd_files, bisa lebih dari satu file).
function collectTtdFiles(req) {
    return (req.files || []).filter(f => f.fieldname === 'ttd_files');
}

// Helper: daftar gambar TTD milik personil.
async function loadTtd(idPersonil) {
    const [rows] = await db.query(
        'SELECT id, berkas_ttd, nama_berkas_ttd FROM personil_ttd WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC',
        [idPersonil]
    );
    return rows;
}

// Helper: simpan gambar TTD yang diunggah (multiple) ke tabel personil_ttd.
async function saveTtdUploads(idPersonil, files) {
    for (const file of (files || [])) {
        await db.query(
            'INSERT INTO personil_ttd (id_personil, berkas_ttd, nama_berkas_ttd) VALUES (?, ?, ?)',
            [idPersonil, file.filename, file.originalname || null]
        );
    }
}

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM nama_personil WHERE deleted_at IS NULL ORDER BY id DESC');

        // Fetch related data for each personil
        for (const person of rows) {
            const [pendidikan] = await db.query('SELECT * FROM pendidikan WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC', [person.id]);
            const [informal] = await db.query('SELECT * FROM informal WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC', [person.id]);
            const [sertifikat] = await db.query('SELECT s.*, DATE_FORMAT(s.tanggal_berlaku, "%Y-%m-%d") AS tanggal_berlaku, ks.nama AS nama_kualifikasi FROM sertifikat_keahlian s LEFT JOIN kualifikasi_ska ks ON s.id_kualifikasi_ska = ks.id WHERE s.id_personil = ? AND s.deleted_at IS NULL ORDER BY s.id DESC', [person.id]);
            // Jika ada kualifikasi SKA yang sama, tampilkan yang punya tanggal berlaku terbaru
            const sertifikatMap = new Map();
            for (const s of sertifikat) {
                const key = s.id_kualifikasi_ska || s.nama_kualifikasi || s.id;
                if (!sertifikatMap.has(key)) {
                    sertifikatMap.set(key, s);
                    continue;
                }
                const existing = sertifikatMap.get(key);
                const curTgl = s.tanggal_berlaku ? new Date(s.tanggal_berlaku) : null;
                const exTgl = existing.tanggal_berlaku ? new Date(existing.tanggal_berlaku) : null;
                if (curTgl && exTgl) {
                    if (curTgl.getTime() > exTgl.getTime()) {
                        sertifikatMap.set(key, s);
                    }
                } else if (curTgl && !exTgl) {
                    sertifikatMap.set(key, s);
                } else if (!curTgl && exTgl) {
                    // keep existing
                } else {
                    // both null, keep existing or could keep latest by id
                    if (s.id > existing.id) {
                        sertifikatMap.set(key, s);
                    }
                }
            }
            const sertifikatFiltered = Array.from(sertifikatMap.values()).sort((a, b) => b.id - a.id);

            // Fetch pekerjaan terkait untuk pencarian
            const [pekerjaan] = await db.query(`
                SELECT p.nama AS nama_pekerjaan
                FROM pekerjaan_personil pp
                JOIN pekerjaan p ON pp.id_pekerjaan = p.id
                WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
                ORDER BY p.id DESC
            `, [person.id]);

            person.pendidikan = pendidikan;
            person.informal = informal;
            person.sertifikat = sertifikatFiltered;
            person.pekerjaan = pekerjaan;
            person.jml_pengalaman = pekerjaan.length
            person.tanggal_lahir = toDateInputStr(person.tanggal_lahir);

            // Status KTP/NPWP pada daftar & modal detail mengikuti berkas yang benar-benar
            // terunggah (kolom berkas_ktp / berkas_npwp), bukan kolom status yang bisa
            // tertinggal tidak sinkron. Ada berkas -> 'ada', tidak ada berkas -> 'tidak'.
            person.tgl_ktp = person.berkas_ktp ? 'ada' : 'tidak';
            person.npwp = person.berkas_npwp ? 'ada' : 'tidak';

            // Ada berkas yang bisa digabung menjadi PDF (dipakai kolom "Berkas" di daftar)
            person.punya_berkas = !!(person.berkas_personil || person.berkas_ktp || person.berkas_npwp ||
                pendidikan.some(p => p.berkas_pendidikan) ||
                sertifikat.some(s => s.berkas_sertifikat) ||
                informal.some(i => i.berkas_informal));
        }

        // Urutkan daftar: personil "utama" di depan, lalu yang paling banyak
        // pengalaman (riwayat pekerjaan) di atas. Seri dipecah dengan id terbaru.
        const statusRank = { utama: 0, cadangan: 1, pendukung: 2 };
        rows.sort((a, b) => {
            const sa = statusRank[a.status_personil] !== undefined ? statusRank[a.status_personil] : 3;
            const sb = statusRank[b.status_personil] !== undefined ? statusRank[b.status_personil] : 3;
            if (sa !== sb) return sa - sb;
            if (b.jml_pengalaman !== a.jml_pengalaman) return b.jml_pengalaman - a.jml_pengalaman;
            return b.id - a.id;
        });

        // Enrich lokasi (tempat lahir) menjadi teks tampilan:
        // 'nasional' -> Republik Indonesia; id lokasi -> kabupaten_kota; selain itu -> 'Provinsi X'
        const lokasiIds = rows
            .map(p => p.lokasi)
            .filter(v => v !== null && v !== undefined && v !== '' && !isNaN(Number(v)))
            .map(v => Number(v));
        const lokasiMap = {};
        if (lokasiIds.length) {
            const [lok] = await db.query('SELECT id, kabupaten_kota FROM lokasi WHERE id IN (?)', [lokasiIds]);
            lok.forEach(l => { lokasiMap[l.id] = l.kabupaten_kota; });
        }
        rows.forEach(p => {
            const v = p.lokasi;
            if (v === null || v === undefined || v === '') p.lokasi_text = null;
            else if (String(v).toLowerCase() === 'nasional') p.lokasi_text = 'Republik Indonesia';
            else if (lokasiMap[Number(v)]) p.lokasi_text = lokasiMap[Number(v)];
            else p.lokasi_text = 'Provinsi ' + v;
        });

        res.render('pages/personil/index', { title: 'Data Personil', personil: rows });
    } catch (err) {
        res.render('pages/personil/index', { title: 'Data Personil', personil: [], error: err.message });
    }
});

// Helper: muat master jurusan, universitas & kualifikasi SKA
async function loadMasterData() {
    const [jurusan] = await db.query('SELECT id, nama FROM jurusan WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [universitas] = await db.query('SELECT id, nama, jenis FROM universitas WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [kualifikasiSka] = await db.query('SELECT id, nama FROM kualifikasi_ska WHERE deleted_at IS NULL ORDER BY nama ASC');
    // Load semua lokasi (provinsi + kabupaten_kota) untuk dropdown
    const [lokasiRows] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi ORDER BY provinsi ASC, kabupaten_kota ASC');
    return { jurusan, universitas, kualifikasiSka, lokasiRows };
}

// Helper: lokasi (tempat lahir) yang sudah dipilih untuk sebuah personil.
// Disimpan langsung pada kolom nama_personil.lokasi sebagai nilai opsi form
// ('nasional' | nama provinsi | id lokasi). Single-select.
async function loadSelectedLokasi(idPersonil) {
    const [rows] = await db.query('SELECT lokasi FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [idPersonil]);
    const val = rows[0] ? rows[0].lokasi : null;
    if (val === null || val === undefined || val === '') return [];
    if (String(val).toLowerCase() === 'nasional') return ['nasional'];
    return [String(val)];
}

// Helper: simpan lokasi (tempat lahir) personil ke kolom nama_personil.lokasi.
// selectedValues: array nilai opsi form; dipakai elemen pertama (single-select).
async function saveLokasi(idPersonil, selectedValues) {
    const raw = (selectedValues && selectedValues.length > 0) ? String(selectedValues[0]).trim() : '';
    const val = raw !== '' ? raw : null;
    await db.query('UPDATE nama_personil SET lokasi = ? WHERE id = ?', [val, idPersonil]);
}

// Helper: nilai lokasi 'nasional' -> penanda lokasiType untuk form.
function deriveLokasiType(val) {
    if (val === null || val === undefined) return undefined;
    return String(val).toLowerCase() === 'nasional' ? 'nasional' : undefined;
}

// Helper: normalisasi DATE dari mysql2 (objek Date) menjadi 'YYYY-MM-DD'
// agar cocok untuk <input type="date"> dan tampilan tabel.
function toDateInputStr(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'string') return val.slice(0, 10);
    const d = new Date(val);
    if (isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

// Helper: ubah nilai form tunggal/ganda menjadi array
function asArray(value) {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
}

// Helper: parsing data pendidikan dari body form
function parsePendidikanBody(body) {
    const ids = asArray(body.pendidikan_id);
    const tingkat = asArray(body.pendidikan_tingkat);
    const jurusan = asArray(body.pendidikan_jurusan);
    const universitas = asArray(body.pendidikan_universitas);
    const noIjazah = asArray(body.pendidikan_no_ijazah);
    const tahunLulus = asArray(body.pendidikan_tahun_lulus);
    const keys = asArray(body.pendidikan_key);

    const total = Math.max(ids.length, tingkat.length, jurusan.length, universitas.length, noIjazah.length, tahunLulus.length, keys.length);
    const result = [];
    for (let i = 0; i < total; i++) {
        const row = {
            id: (ids[i] || '').trim(),
            key: (keys[i] || '').trim(),
            tingkat_pendidikan: (tingkat[i] || '').trim(),
            jurusan: (jurusan[i] || '').trim(),
            universitas: (universitas[i] || '').trim(),
            no_ijazah: (noIjazah[i] || '').trim(),
            tahun_lulus: (tahunLulus[i] || '').trim()
        };
        // Lewati baris kosong
        if (!row.tingkat_pendidikan && !row.jurusan && !row.universitas && !row.no_ijazah && !row.tahun_lulus) continue;
        result.push(row);
    }
    return result;
}

// Helper: parsing data informal dari body form
function parseInformalBody(body) {
    const ids = asArray(body.informal_id);
    const informal = asArray(body.informal_nama);
    const tahun = asArray(body.informal_tahun);
    const keys = asArray(body.informal_key);

    const total = Math.max(ids.length, informal.length, tahun.length, keys.length);
    const result = [];
    for (let i = 0; i < total; i++) {
        const row = {
            id: (ids[i] || '').trim(),
            key: (keys[i] || '').trim(),
            informal: (informal[i] || '').trim(),
            tahun: (tahun[i] || '').trim()
        };
        // Lewati baris kosong
        if (!row.informal && !row.tahun) continue;
        result.push(row);
    }
    return result;
}

// Helper: simpan riwayat informal (insert/update/delete) 1:N
// fileMap: { key: file } dari collectInformalFiles(req) untuk dokumen per baris
async function saveInformal(idPersonil, data, fileMap) {
    const submittedIds = data.filter(p => p.id).map(p => parseInt(p.id, 10));

    if (submittedIds.length > 0) {
        const placeholders = submittedIds.map(() => '?').join(',');
        await db.query(`UPDATE informal SET deleted_at = NOW() WHERE id_personil = ? AND id NOT IN (${placeholders}) AND deleted_at IS NULL`,
            [idPersonil, ...submittedIds]);
    } else {
        await db.query('UPDATE informal SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [idPersonil]);
    }

    for (const p of data) {
        const values = [p.informal, p.tahun];
        const file = (fileMap && p.key) ? fileMap[p.key] : null;
        if (p.id) {
            if (file) {
                // Berkas diganti: simpan yang baru, lalu hapus berkas lama
                const [old] = await db.query('SELECT berkas_informal FROM informal WHERE id = ? AND id_personil = ?', [p.id, idPersonil]);
                await db.query(
                    'UPDATE informal SET informal=?, tahun=?, berkas_informal=?, nama_berkas_informal=? WHERE id=? AND id_personil=?',
                    [...values, file.filename, file.originalname || null, p.id, idPersonil]
                );
                if (old[0] && old[0].berkas_informal) hapusBerkas(old[0].berkas_informal);
            } else {
                await db.query(
                    'UPDATE informal SET informal=?, tahun=? WHERE id=? AND id_personil=?',
                    [...values, p.id, idPersonil]
                );
            }
        } else {
            await db.query(
                'INSERT INTO informal (id_personil, informal, tahun, berkas_informal, nama_berkas_informal) VALUES (?, ?, ?, ?, ?)',
                [idPersonil, ...values, file ? file.filename : null, file ? (file.originalname || null) : null]
            );
        }
    }
}

// Helper: parsing data sertifikat keahlian dari body form
function parseSertifikatBody(body) {
    const ids = asArray(body.sertifikat_id);
    const tingkat = asArray(body.sertifikat_tingkat);
    const kualifikasi = asArray(body.sertifikat_kualifikasi);
    const jenjang = asArray(body.sertifikat_jenjang);
    const tanggal = asArray(body.sertifikat_tanggal_berlaku);
    const keys = asArray(body.sertifikat_key);

    const total = Math.max(ids.length, tingkat.length, kualifikasi.length, jenjang.length, tanggal.length, keys.length);
    const result = [];
    for (let i = 0; i < total; i++) {
        const row = {
            id: (ids[i] || '').trim(),
            key: (keys[i] || '').trim(),
            tingkat: (tingkat[i] || '').trim(),
            id_kualifikasi_ska: (kualifikasi[i] || '').trim(),
            jenjang: (jenjang[i] || '').trim(),
            tanggal_berlaku: (tanggal[i] || '').trim()
        };
        // Lewati baris kosong
        if (!row.tingkat && !row.id_kualifikasi_ska && !row.jenjang && !row.tanggal_berlaku) continue;
        result.push(row);
    }
    return result;
}

// Helper: simpan riwayat sertifikat keahlian (insert/update/delete) 1:N
// fileMap: { key: file } dari collectSertifikatFiles(req) untuk berkas per baris
async function saveSertifikat(idPersonil, data, fileMap) {
    const submittedIds = data.filter(p => p.id).map(p => parseInt(p.id, 10));

    if (submittedIds.length > 0) {
        const placeholders = submittedIds.map(() => '?').join(',');
        await db.query(`UPDATE sertifikat_keahlian SET deleted_at = NOW() WHERE id_personil = ? AND id NOT IN (${placeholders}) AND deleted_at IS NULL`,
            [idPersonil, ...submittedIds]);
    } else {
        await db.query('UPDATE sertifikat_keahlian SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [idPersonil]);
    }

    for (const p of data) {
        // Kualifikasi SKA: nilai numerik = ID lama; nilai teks = nama baru yang diketik bebas (find-or-create)
        let idKualifikasi = null;
        const rawKual = String(p.id_kualifikasi_ska || '').trim();
        if (rawKual) {
            if (/^\d+$/.test(rawKual)) {
                idKualifikasi = parseInt(rawKual, 10);
            } else {
                const [rows] = await db.query('SELECT id FROM kualifikasi_ska WHERE nama = ? AND deleted_at IS NULL', [rawKual]);
                if (rows.length) {
                    idKualifikasi = rows[0].id;
                } else {
                    const [ins] = await db.query('INSERT INTO kualifikasi_ska (nama) VALUES (?)', [rawKual]);
                    idKualifikasi = ins.insertId;
                }
            }
        }
        const values = [p.tingkat, idKualifikasi, p.jenjang, p.tanggal_berlaku || null];
        const file = (fileMap && p.key) ? fileMap[p.key] : null;
        if (p.id) {
            if (file) {
                // Berkas diganti: simpan yang baru, lalu hapus berkas lama
                const [old] = await db.query('SELECT berkas_sertifikat FROM sertifikat_keahlian WHERE id = ? AND id_personil = ?', [p.id, idPersonil]);
                await db.query(
                    'UPDATE sertifikat_keahlian SET tingkat=?, id_kualifikasi_ska=?, jenjang=?, tanggal_berlaku=?, berkas_sertifikat=?, nama_berkas_sertifikat=? WHERE id=? AND id_personil=?',
                    [...values, file.filename, file.originalname || null, p.id, idPersonil]
                );
                if (old[0] && old[0].berkas_sertifikat) hapusBerkas(old[0].berkas_sertifikat);
            } else {
                await db.query(
                    'UPDATE sertifikat_keahlian SET tingkat=?, id_kualifikasi_ska=?, jenjang=?, tanggal_berlaku=? WHERE id=? AND id_personil=?',
                    [...values, p.id, idPersonil]
                );
            }
        } else {
            await db.query(
                'INSERT INTO sertifikat_keahlian (id_personil, tingkat, id_kualifikasi_ska, jenjang, tanggal_berlaku, berkas_sertifikat, nama_berkas_sertifikat) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [idPersonil, ...values, file ? file.filename : null, file ? (file.originalname || null) : null]
            );
        }
    }
}

// Helper: simpan riwayat pendidikan (insert/update/delete) 1:N
// fileMap: { key: file } dari collectPendidikanFiles(req) untuk dokumen per baris
async function savePendidikan(idPersonil, data, fileMap) {
    const submittedIds = data.filter(p => p.id).map(p => parseInt(p.id, 10));

    if (submittedIds.length > 0) {
        const placeholders = submittedIds.map(() => '?').join(',');
        await db.query(`UPDATE pendidikan SET deleted_at = NOW() WHERE id_personil = ? AND id NOT IN (${placeholders}) AND deleted_at IS NULL`,
            [idPersonil, ...submittedIds]);
    } else {
        await db.query('UPDATE pendidikan SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [idPersonil]);
    }

    for (const p of data) {
        const values = [p.tingkat_pendidikan, p.jurusan, p.universitas, p.no_ijazah, p.tahun_lulus];
        const file = (fileMap && p.key) ? fileMap[p.key] : null;
        if (p.id) {
            if (file) {
                // Berkas diganti: simpan yang baru, lalu hapus berkas lama
                const [old] = await db.query('SELECT berkas_pendidikan FROM pendidikan WHERE id = ? AND id_personil = ?', [p.id, idPersonil]);
                await db.query(
                    'UPDATE pendidikan SET tingkat_pendidikan=?, jurusan=?, universitas=?, no_ijazah=?, tahun_lulus=?, berkas_pendidikan=?, nama_berkas_pendidikan=? WHERE id=? AND id_personil=?',
                    [...values, file.filename, file.originalname || null, p.id, idPersonil]
                );
                if (old[0] && old[0].berkas_pendidikan) hapusBerkas(old[0].berkas_pendidikan);
            } else {
                await db.query(
                    'UPDATE pendidikan SET tingkat_pendidikan=?, jurusan=?, universitas=?, no_ijazah=?, tahun_lulus=? WHERE id=? AND id_personil=?',
                    [...values, p.id, idPersonil]
                );
            }
        } else {
            await db.query(
                'INSERT INTO pendidikan (id_personil, tingkat_pendidikan, jurusan, universitas, no_ijazah, tahun_lulus, berkas_pendidikan, nama_berkas_pendidikan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [idPersonil, ...values, file ? file.filename : null, file ? (file.originalname || null) : null]
            );
        }
    }
}

// Helper: simpan jurusan/universitas baru yang diketik bebas (free-text TomSelect)
// Nilai yang diketik langsung menjadi data master tanpa membuka modal.
async function saveNewMasterData(pendidikan) {
    const jurusanNames = [];
    const universitasNames = [];
    for (const p of (pendidikan || [])) {
        if (p.jurusan) jurusanNames.push(String(p.jurusan).trim());
        if (p.universitas) universitasNames.push(String(p.universitas).trim());
    }
    async function insertMissing(table, names) {
        const unique = [];
        const seen = new Set();
        for (const n of names) {
            const key = n.toLowerCase();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            unique.push(n);
        }
        if (!unique.length) return;
        const [rows] = await db.query('SELECT nama FROM ' + table + ' WHERE deleted_at IS NULL');
        const existing = new Set(rows.map(r => String(r.nama).toLowerCase()));
        for (const n of unique) {
            if (existing.has(n.toLowerCase())) continue;
            await db.query('INSERT INTO ' + table + ' (nama) VALUES (?)', [n]);
        }
    }
    await insertMissing('jurusan', jurusanNames);
    await insertMissing('universitas', universitasNames);
}

// Create form
router.get('/tambah', isAuthenticated, async (req, res) => {
    try {
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData();
        res.render('pages/personil/form', { title: 'Tambah Personil', personil: null, pendidikan: [], informal: [], sertifikat: [], ttdList: [], jurusan, universitas, kualifikasiSka, lokasiRows, lokasiType: undefined, error: null });
    } catch (err) {
        res.render('pages/personil/form', { title: 'Tambah Personil', personil: null, pendidikan: [], informal: [], sertifikat: [], ttdList: [], jurusan: [], universitas: [], kualifikasiSka: [], lokasiRows: [], lokasiType: undefined, error: err.message });
    }
});

// Create post
router.post('/tambah', isAuthenticated, uploadBerkas, async (req, res) => {
    const { nama, alamat, lokasi, tanggal_lahir, tgl_ktp, npwp, status_personil } = req.body;
    const pendidikan = parsePendidikanBody(req.body);
    const informal = parseInformalBody(req.body);
    const sertifikat = parseSertifikatBody(req.body);
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'));

    if (!nama) {
        if (wantsJson) return res.status(400).json({ error: 'Nama personil wajib diisi!' });
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData().catch(() => ({ jurusan: [], universitas: [], kualifikasiSka: [], lokasiRows: [] }));
        return res.render('pages/personil/form', {
            title: 'Tambah Personil', personil: null, pendidikan, informal, sertifikat, ttdList: [], jurusan, universitas, kualifikasiSka, lokasiRows, lokasiType: deriveLokasiType(lokasi), selectedLokasi: asArray(lokasi), error: 'Nama personil wajib diisi!'
        });
    }
    const berkasFile = pickFile(req, 'berkas_personil');
    const berkas = berkasFile ? berkasFile.filename : null;
    const berkasKtpFile = pickFile(req, 'berkas_ktp');
    const berkasNpwpFile = pickFile(req, 'berkas_npwp');
    const sertifikatFiles = collectSertifikatFiles(req);
    const informalFiles = collectInformalFiles(req);
    const pendidikanFiles = collectPendidikanFiles(req);
    try {
        // Status KTP/NPWP: 'ada' bila dokumennya diunggah, atau bila form mengirim nilai
        // (mis. dari form buat personil di halaman pekerjaan). Tanpa keduanya -> 'tidak'.
        const nilaiTglKtp = berkasKtpFile ? 'ada' : (tgl_ktp || 'tidak');
        const nilaiNpwp = berkasNpwpFile ? 'ada' : (npwp || 'tidak');
        const [result] = await db.query('INSERT INTO nama_personil (nama, alamat, tanggal_lahir, tgl_ktp, npwp, status_personil, berkas_personil, berkas_ktp, nama_berkas_ktp, berkas_npwp, nama_berkas_npwp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [nama, alamat || null, tanggal_lahir || null, nilaiTglKtp, nilaiNpwp, status_personil || 'utama', berkas,
                berkasKtpFile ? berkasKtpFile.filename : null, berkasKtpFile ? (berkasKtpFile.originalname || null) : null,
                berkasNpwpFile ? berkasNpwpFile.filename : null, berkasNpwpFile ? (berkasNpwpFile.originalname || null) : null]);
        await saveNewMasterData(pendidikan);
        await savePendidikan(result.insertId, pendidikan, pendidikanFiles);
        await saveInformal(result.insertId, informal, informalFiles);
        await saveSertifikat(result.insertId, sertifikat, sertifikatFiles);
        await saveLokasi(result.insertId, asArray(lokasi));
        await saveTtdUploads(result.insertId, collectTtdFiles(req));
        if (wantsJson) return res.status(200).json({ success: true, id: result.insertId, nama });
        res.redirect('/personil');
    } catch (err) {
        if (wantsJson) return res.status(500).json({ error: err.message });
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData().catch(() => ({ jurusan: [], universitas: [], kualifikasiSka: [], lokasiRows: [] }));
        res.render('pages/personil/form', { title: 'Tambah Personil', personil: null, pendidikan, informal, sertifikat, ttdList: [], jurusan, universitas, kualifikasiSka, lokasiRows, lokasiType: deriveLokasiType(lokasi), selectedLokasi: asArray(lokasi), error: err.message });
    }
});

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/personil');
        rows[0].tanggal_lahir = toDateInputStr(rows[0].tanggal_lahir);
        const [pendidikan] = await db.query('SELECT * FROM pendidikan WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC', [req.params.id]);
        const [informal] = await db.query('SELECT * FROM informal WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC', [req.params.id]);
        const [sertifikat] = await db.query('SELECT s.*, DATE_FORMAT(s.tanggal_berlaku, "%Y-%m-%d") AS tanggal_berlaku, ks.nama AS nama_kualifikasi FROM sertifikat_keahlian s LEFT JOIN kualifikasi_ska ks ON s.id_kualifikasi_ska = ks.id WHERE s.id_personil = ? AND s.deleted_at IS NULL ORDER BY s.id ASC', [req.params.id]);
        const ttdList = await loadTtd(req.params.id);
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData();
        const selectedLokasi = await loadSelectedLokasi(req.params.id);
        res.render('pages/personil/form', { title: 'Edit Personil', personil: rows[0], pendidikan, informal, sertifikat, ttdList, lokasiRows, selectedLokasi, lokasiType: deriveLokasiType(rows[0].lokasi), jurusan, universitas, kualifikasiSka, error: null });
    } catch (err) {
        res.redirect('/personil');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, uploadBerkas, async (req, res) => {
    const { nama, alamat, lokasi, tanggal_lahir, tgl_ktp, npwp, status_personil } = req.body;
    const pendidikan = parsePendidikanBody(req.body);
    const informal = parseInformalBody(req.body);
    const sertifikat = parseSertifikatBody(req.body);

    if (!nama) {
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData().catch(() => ({ jurusan: [], universitas: [], kualifikasiSka: [], lokasiRows: [] }));
        const ttdList = await loadTtd(req.params.id).catch(() => []);
        return res.render('pages/personil/form', {
            title: 'Edit Personil', personil: { id: req.params.id, ...req.body }, pendidikan, informal, sertifikat, ttdList, jurusan, universitas, kualifikasiSka, lokasiRows, lokasiType: deriveLokasiType(lokasi), selectedLokasi: asArray(lokasi), error: 'Nama personil wajib diisi!'
        });
    }
    const berkasFile = pickFile(req, 'berkas_personil');
    const berkasKtpFile = pickFile(req, 'berkas_ktp');
    const berkasNpwpFile = pickFile(req, 'berkas_npwp');
    const sertifikatFiles = collectSertifikatFiles(req);
    const informalFiles = collectInformalFiles(req);
    const pendidikanFiles = collectPendidikanFiles(req);
    try {
        // Berkas personil / KTP / NPWP hanya ditimpa bila ada file baru yang diunggah,
        // sehingga berkas lama tetap tersimpan saat form disimpan tanpa mengunggah ulang.
        const [oldRows] = await db.query('SELECT berkas_personil, berkas_ktp, berkas_npwp, tgl_ktp, npwp FROM nama_personil WHERE id = ?', [req.params.id]);
        const old = oldRows[0] || {};

        // Status KTP/NPWP tidak lagi dipilih lewat radio button di form personil.
        // Nilainya: 'ada' bila dokumen diunggah, atau bila request mengirim nilai,
        // selain itu nilai lama di database dipertahankan (tidak di-reset ke 'tidak').
        const nilaiTglKtp = berkasKtpFile ? 'ada' : (tgl_ktp || old.tgl_ktp || 'tidak');
        const nilaiNpwp = berkasNpwpFile ? 'ada' : (npwp || old.npwp || 'tidak');

        const sets = ['nama=?', 'alamat=?', 'tanggal_lahir=?', 'tgl_ktp=?', 'npwp=?', 'status_personil=?'];
        const vals = [nama, alamat || null, tanggal_lahir || null, nilaiTglKtp, nilaiNpwp, status_personil || 'utama'];

        if (berkasFile) {
            sets.push('berkas_personil=?');
            vals.push(berkasFile.filename);
        }
        if (berkasKtpFile) {
            sets.push('berkas_ktp=?', 'nama_berkas_ktp=?');
            vals.push(berkasKtpFile.filename, berkasKtpFile.originalname || null);
        }
        if (berkasNpwpFile) {
            sets.push('berkas_npwp=?', 'nama_berkas_npwp=?');
            vals.push(berkasNpwpFile.filename, berkasNpwpFile.originalname || null);
        }
        vals.push(req.params.id);
        await db.query(`UPDATE nama_personil SET ${sets.join(', ')} WHERE id=?`, vals);

        // Berkas lama hanya dihapus setelah data berhasil disimpan
        if (berkasFile && old.berkas_personil) hapusBerkas(old.berkas_personil);
        if (berkasKtpFile && old.berkas_ktp) hapusBerkas(old.berkas_ktp);
        if (berkasNpwpFile && old.berkas_npwp) hapusBerkas(old.berkas_npwp);

        await saveNewMasterData(pendidikan);
        await savePendidikan(req.params.id, pendidikan, pendidikanFiles);
        await saveInformal(req.params.id, informal, informalFiles);
        await saveSertifikat(req.params.id, sertifikat, sertifikatFiles);
        await saveLokasi(req.params.id, asArray(lokasi));
        await saveTtdUploads(req.params.id, collectTtdFiles(req));
        res.redirect('/personil');
    } catch (err) {
        const { jurusan, universitas, kualifikasiSka, lokasiRows } = await loadMasterData().catch(() => ({ jurusan: [], universitas: [], kualifikasiSka: [], lokasiRows: [] }));
        const ttdList = await loadTtd(req.params.id).catch(() => []);
        res.render('pages/personil/form', {
            title: 'Edit Personil', personil: { id: req.params.id, ...req.body }, pendidikan, informal, sertifikat, ttdList, jurusan, universitas, kualifikasiSka, lokasiRows, lokasiType: deriveLokasiType(lokasi), selectedLokasi: asArray(lokasi), error: err.message
        });
    }
});

// Delete
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        // Soft delete: data tetap tersimpan, file tidak dihapus
        await db.query('UPDATE nama_personil SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        await db.query('UPDATE pendidikan SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [req.params.id]);
        await db.query('UPDATE informal SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [req.params.id]);
        await db.query('UPDATE sertifikat_keahlian SET deleted_at = NOW() WHERE id_personil = ? AND deleted_at IS NULL', [req.params.id]);
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Download berkas
router.get('/download/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_personil FROM nama_personil WHERE id = ?', [req.params.id]);
        if (rows[0] && rows[0].berkas_personil) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].berkas_personil);
            res.download(filePath);
        } else {
            res.redirect('/personil');
        }
    } catch (err) {
        res.redirect('/personil');
    }
});

// Helper: kirim berkas KTP/NPWP (atau berkas lain) untuk dilihat langsung di browser.
// PDF & gambar ditampilkan inline, tipe lain diunduh sebagai octet-stream.
function kirimBerkasInline(res, namaTersimpan, namaAsli) {
    const filePath = path.join(__dirname, '..', 'public', 'uploads', namaTersimpan);
    if (!fs.existsSync(filePath)) return res.redirect('/personil');
    const ext = path.extname(namaTersimpan).toLowerCase();
    const mimeTypes = {
        '.pdf': 'application/pdf',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp'
    };
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(namaAsli || namaTersimpan) + '"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(path.resolve(filePath));
}

// Lihat dokumen KTP personil
router.get('/ktp/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_ktp, nama_berkas_ktp FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_ktp) {
            return kirimBerkasInline(res, rows[0].berkas_ktp, rows[0].nama_berkas_ktp);
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Lihat dokumen NPWP personil
router.get('/npwp/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_npwp, nama_berkas_npwp FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_npwp) {
            return kirimBerkasInline(res, rows[0].berkas_npwp, rows[0].nama_berkas_npwp);
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Daftar gambar TTD milik personil (JSON) — dipakai picker pada form CV.
router.get('/api/ttd/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, nama_berkas_ttd FROM personil_ttd WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC',
            [req.params.id]
        );
        res.json({
            success: true,
            ttd: rows.map(r => ({
                id: r.id,
                nama: r.nama_berkas_ttd || ('TTD ' + r.id),
                url: '/personil/ttd/' + r.id + '/download'
            }))
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lihat gambar tanda tangan (TTD) personil
router.get('/ttd/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_ttd, nama_berkas_ttd FROM personil_ttd WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_ttd) {
            return kirimBerkasInline(res, rows[0].berkas_ttd, rows[0].nama_berkas_ttd);
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Hapus satu gambar TTD (dipanggil via AJAX dari form personil).
// Soft delete: baris ditandai terhapus, berkas fisik tetap disimpan.
router.post('/ttd/:id/hapus', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id FROM personil_ttd WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (!rows.length) return res.status(404).json({ error: 'Gambar TTD tidak ditemukan' });
        await db.query('UPDATE personil_ttd SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Download / lihat dokumen sertifikat keahlian
router.get('/sertifikat/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_sertifikat, nama_berkas_sertifikat FROM sertifikat_keahlian WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_sertifikat) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].berkas_sertifikat);
            if (!fs.existsSync(filePath)) return res.redirect('/personil');
        const ext = path.extname(rows[0].berkas_sertifikat).toLowerCase();
        // Tampilkan inline di new tab (buka langsung, bukan unduh)
        if (ext === '.pdf') {
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(rows[0].nama_berkas_sertifikat || rows[0].berkas_sertifikat) + '"');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.sendFile(path.resolve(filePath));
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(rows[0].nama_berkas_sertifikat || rows[0].berkas_sertifikat) + '"');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.sendFile(path.resolve(filePath));
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Download / lihat dokumen ijazah (riwayat pendidikan)
router.get('/pendidikan/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_pendidikan, nama_berkas_pendidikan FROM pendidikan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_pendidikan) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].berkas_pendidikan);
            if (!fs.existsSync(filePath)) return res.redirect('/personil');
            const ext = path.extname(rows[0].berkas_pendidikan).toLowerCase();
            // Tampilkan inline di new tab (buka langsung, bukan unduh)
            if (ext === '.pdf') {
                res.setHeader('Content-Type', 'application/pdf');
            } else {
                res.setHeader('Content-Type', 'application/octet-stream');
            }
            res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(rows[0].nama_berkas_pendidikan || rows[0].berkas_pendidikan) + '"');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.sendFile(path.resolve(filePath));
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Download / lihat dokumen pelatihan informal
router.get('/informal/:id/download', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT berkas_informal, nama_berkas_informal FROM informal WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].berkas_informal) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].berkas_informal);
            if (!fs.existsSync(filePath)) return res.redirect('/personil');
            const ext = path.extname(rows[0].berkas_informal).toLowerCase();
            // Tampilkan inline di new tab (buka langsung, bukan unduh)
            if (ext === '.pdf') {
                res.setHeader('Content-Type', 'application/pdf');
            } else {
                res.setHeader('Content-Type', 'application/octet-stream');
            }
            res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(rows[0].nama_berkas_informal || rows[0].berkas_informal) + '"');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.sendFile(path.resolve(filePath));
        }
        res.redirect('/personil');
    } catch (err) {
        res.redirect('/personil');
    }
});

// Gabungkan seluruh berkas personil menjadi satu berkas PDF.
// Urutan: Pendidikan, Sertifikat Keahlian (yang masih berlaku), KTP, NPWP, Informal.
router.get('/berkas/gabung/:id', isAuthenticated, async (req, res) => {
    try {
        const id = req.params.id;
        const [pRows] = await db.query(
            'SELECT id, nama, berkas_ktp, nama_berkas_ktp, berkas_npwp, nama_berkas_npwp FROM nama_personil WHERE id = ? AND deleted_at IS NULL',
            [id]
        );
        if (!pRows.length) return res.status(404).send('Personil tidak ditemukan');
        const personil = pRows[0];

        const [pendidikan] = await db.query(
            'SELECT id, tingkat_pendidikan, jurusan, universitas, tahun_lulus, berkas_pendidikan, nama_berkas_pendidikan FROM pendidikan WHERE id_personil = ? AND deleted_at IS NULL AND berkas_pendidikan IS NOT NULL AND berkas_pendidikan != \'\' ORDER BY id ASC',
            [id]
        );
        // Sertifikat keahlian hanya yang masih berlaku (tanggal berlaku kosong dianggap masih berlaku)
        const [sertifikat] = await db.query(
            'SELECT s.id, s.tingkat, s.jenjang, ks.nama AS nama_kualifikasi, DATE_FORMAT(s.tanggal_berlaku, "%d-%m-%Y") AS tanggal_berlaku, s.berkas_sertifikat, s.nama_berkas_sertifikat FROM sertifikat_keahlian s LEFT JOIN kualifikasi_ska ks ON s.id_kualifikasi_ska = ks.id WHERE s.id_personil = ? AND s.deleted_at IS NULL AND s.berkas_sertifikat IS NOT NULL AND s.berkas_sertifikat != \'\' AND (s.tanggal_berlaku IS NULL OR s.tanggal_berlaku >= CURDATE()) ORDER BY s.id ASC',
            [id]
        );
        const [informal] = await db.query(
            'SELECT id, informal, tahun, berkas_informal, nama_berkas_informal FROM informal WHERE id_personil = ? AND deleted_at IS NULL AND berkas_informal IS NOT NULL AND berkas_informal != \'\' ORDER BY id ASC',
            [id]
        );

        const folderUploads = path.join(__dirname, '..', 'public', 'uploads');
        const daftar = [];

        pendidikan.forEach(row => {
            const bagian = ['Ijazah', row.tingkat_pendidikan, row.jurusan, row.universitas].filter(Boolean).join(' - ');
            daftar.push({
                kategori: 'Pendidikan',
                judul: row.tahun_lulus ? `${bagian} (Lulus ${row.tahun_lulus})` : bagian,
                namaBerkas: row.nama_berkas_pendidikan || row.berkas_pendidikan,
                path: path.join(folderUploads, row.berkas_pendidikan)
            });
        });

        sertifikat.forEach(row => {
            const bagian = ['Sertifikat', row.tingkat, row.nama_kualifikasi, row.jenjang].filter(Boolean).join(' - ');
            daftar.push({
                kategori: 'Sertifikat Keahlian',
                judul: row.tanggal_berlaku ? `${bagian} (Berlaku s.d. ${row.tanggal_berlaku})` : bagian,
                namaBerkas: row.nama_berkas_sertifikat || row.berkas_sertifikat,
                path: path.join(folderUploads, row.berkas_sertifikat)
            });
        });

        if (personil.berkas_ktp) {
            daftar.push({
                kategori: 'Dokumen KTP',
                judul: 'Dokumen KTP',
                namaBerkas: personil.nama_berkas_ktp || personil.berkas_ktp,
                path: path.join(folderUploads, personil.berkas_ktp)
            });
        }

        if (personil.berkas_npwp) {
            daftar.push({
                kategori: 'Dokumen NPWP',
                judul: 'Dokumen NPWP',
                namaBerkas: personil.nama_berkas_npwp || personil.berkas_npwp,
                path: path.join(folderUploads, personil.berkas_npwp)
            });
        }

        informal.forEach(row => {
            const bagian = ['Pelatihan', row.informal].filter(Boolean).join(' - ');
            daftar.push({
                kategori: 'Pendidikan Informal',
                judul: row.tahun ? `${bagian} (${row.tahun})` : bagian,
                namaBerkas: row.nama_berkas_informal || row.berkas_informal,
                path: path.join(folderUploads, row.berkas_informal)
            });
        });

        const { gabungBerkasPdf } = require('../helpers/gabungBerkas');
        const bytes = await gabungBerkasPdf({ daftar });

        const namaBerkas = `Berkas - ${(personil.nama || 'Personil').replace(/[^\w\s.-]/g, '').trim()} - ${new Date().toISOString().slice(0, 10)}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="' + encodeURIComponent(namaBerkas) + '"');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.send(Buffer.from(bytes));
    } catch (err) {
        console.error('Gabung berkas personil error:', err);
        return res.status(500).send('Gagal menggabungkan berkas: ' + err.message);
    }
});

// API: Get Pekerjaan Terkait by personil ID
router.get('/api/pekerjaan/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT pp.id, pp.id AS id_pp, p.id AS id_pekerjaan, p.nama, d.nama AS nama_dinas,
                   per.nama AS nama_perusahaan,
                   pp.posisi, pp.keterangan, pp.referensi,
                   DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
                   DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
            FROM pekerjaan_personil pp
            JOIN pekerjaan p ON pp.id_pekerjaan = p.id
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan per ON p.id_perusahaan = per.id AND per.deleted_at IS NULL
            WHERE pp.id_personil = ? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
            ORDER BY pp.id DESC
        `, [req.params.id]);

        // Teks lokasi sesuai inputan (kab/kota / Provinsi X / Republik Indonesia)
        const lokasiMap = await buildLokasiDisplayMap(db, rows.map(r => r.id_pekerjaan));
        rows.forEach(r => { r.lokasi = lokasiMap[r.id_pekerjaan] || ''; });

        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// API: Bulk Hapus Pekerjaan Terkait
router.post('/api/pekerjaan/bulk-hapus', isAuthenticated, async (req, res) => {
    try {
        const { id_personil, ids } = req.body;
        if (!id_personil || !ids || !Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ success: false, error: 'Parameter tidak valid' });
        }

        // Validasi: pastikan semua ID milik personil ini
        const placeholders = ids.map(() => '?').join(',');
        const [rows] = await db.query(`
            SELECT id FROM pekerjaan_personil
            WHERE id_personil = ? AND id IN (${placeholders}) AND deleted_at IS NULL
        `, [id_personil, ...ids]);

        if (rows.length === 0) {
            return res.json({ success: false, error: 'Tidak ada data yang cocok' });
        }

        const validIds = rows.map(r => r.id);
        await db.query(
            'UPDATE pekerjaan_personil SET deleted_at = NOW() WHERE id IN (' + validIds.map(() => '?').join(',') + ')',
            validIds
        );

        res.json({ success: true, message: validIds.length + ' data berhasil dihapus' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// API: Get Pekerjaan Lainnya (pekerjaan yang BELUM terhubung dengan personil ini)
// Returns 1 row per personil-job combination (each other personil working on the job)
router.get('/api/pekerjaan-lainnya/:id', isAuthenticated, async (req, res) => {
    try {
        const idPersonil = req.params.id;

        // Get IDs of pekerjaan already linked to this personil
        const [linkedRows] = await db.query(`
            SELECT id_pekerjaan FROM pekerjaan_personil
            WHERE id_personil = ? AND deleted_at IS NULL
        `, [idPersonil]);

        const linkedIds = linkedRows.map(r => r.id_pekerjaan);

        // Build query to get pekerjaan NOT linked to this personil
        // Return 1 row per personil-job combination (other personils working on the job)
        let query = `
            SELECT
                p.id AS pekerjaan_id,
                p.nama AS pekerjaan_nama,
                d.nama AS nama_dinas,
                per.nama AS nama_perusahaan,
                np.id AS personil_id,
                np.nama AS personil_nama,
                pp2.posisi AS personil_posisi,
                pp2.id AS pp_id,
                pp2.keterangan AS personil_keterangan,
                pp2.referensi AS personil_referensi,
                DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai,
                DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak
            FROM pekerjaan p
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan per ON p.id_perusahaan = per.id AND per.deleted_at IS NULL
            LEFT JOIN pekerjaan_personil pp ON p.id = pp.id_pekerjaan AND pp.id_personil = ? AND pp.deleted_at IS NULL
            JOIN pekerjaan_personil pp2 ON p.id = pp2.id_pekerjaan AND pp2.id_personil != ? AND pp2.deleted_at IS NULL
            JOIN nama_personil np ON pp2.id_personil = np.id AND np.deleted_at IS NULL
            WHERE p.deleted_at IS NULL AND pp.id IS NULL
        `;

        const params = [idPersonil, idPersonil];

        // If there are linked IDs, exclude them
        if (linkedIds.length > 0) {
            const placeholders = linkedIds.map(() => '?').join(',');
            query += ` AND p.id NOT IN (${placeholders})`;
            params.push(...linkedIds);
        }

        query += ` ORDER BY p.id DESC, np.nama ASC`;

        const [rows] = await db.query(query, params);
        // Teks lokasi sesuai inputan (kab/kota / Provinsi X / Republik Indonesia)
        const lokasiMap = await buildLokasiDisplayMap(db, rows.map(r => r.pekerjaan_id));
        rows.forEach(r => { r.lokasi = lokasiMap[r.pekerjaan_id] || ''; });
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// API: Bulk Tambah Pekerjaan ke Personil
// Accepts pp_ids (pekerjaan_personil IDs) to copy from other personils
router.post('/api/pekerjaan/bulk-tambah', isAuthenticated, async (req, res) => {
    try {
        const { id_personil, pp_ids } = req.body;
        if (!id_personil || !pp_ids || !Array.isArray(pp_ids) || pp_ids.length === 0) {
            return res.status(400).json({ success: false, error: 'Parameter tidak valid' });
        }

        // Validasi: pastikan personil ada
        const [personilRows] = await db.query('SELECT id FROM nama_personil WHERE id = ? AND deleted_at IS NULL', [id_personil]);
        if (personilRows.length === 0) {
            return res.status(404).json({ success: false, error: 'Personil tidak ditemukan' });
        }

        // Get the source pekerjaan_personil records to copy
        const placeholders = pp_ids.map(() => '?').join(',');
        const [sourceRows] = await db.query(`
            SELECT pp.id_pekerjaan, pp.posisi, pp.referensi, pp.keterangan
            FROM pekerjaan_personil pp
            WHERE pp.id IN (${placeholders}) AND pp.deleted_at IS NULL
        `, pp_ids);

        if (sourceRows.length === 0) {
            return res.json({ success: false, error: 'Tidak ada data pekerjaan personil yang valid' });
        }

        // Filter out jobs already linked to this personil
        const existingRows = await db.query(`
            SELECT id_pekerjaan FROM pekerjaan_personil
            WHERE id_personil = ? AND deleted_at IS NULL
        `, [id_personil]);
        const existingIds = new Set(existingRows[0].map(r => r.id_pekerjaan));

        const newEntries = sourceRows[0].filter(r => !existingIds.has(r.id_pekerjaan));

        if (newEntries.length === 0) {
            return res.json({ success: false, error: 'Semua pekerjaan sudah terhubung dengan personil ini' });
        }

        // Insert baru
        for (const entry of newEntries) {
            await db.query(
                'INSERT INTO pekerjaan_personil (id_personil, id_pekerjaan, posisi, referensi, keterangan) VALUES (?, ?, ?, ?, ?)',
                [id_personil, entry.id_pekerjaan, entry.posisi || '', entry.referensi || '', entry.keterangan || 'asli']
            );
        }

        res.json({ success: true, message: newEntries.length + ' pekerjaan berhasil ditambahkan ke personil' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// View referensi pekerjaan_personil (buka file di tab baru, sama seperti pekerjaan/view-personil)
router.get('/api/pekerjaan/view-referensi/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT referensi FROM pekerjaan_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0].referensi) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].referensi);
            res.sendFile(filePath);
        } else {
            res.status(404).send('Referensi tidak ditemukan');
        }
    } catch (err) {
        res.status(500).send('Error');
    }
});

// API: Get Pendidikan by personil ID
router.get('/api/pendidikan/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM pendidikan WHERE id_personil = ? AND deleted_at IS NULL ORDER BY id ASC', [req.params.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// API: Get Informal by personil ID
router.get('/api/informal/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM informal WHERE id_personil = ? ORDER BY id ASC', [req.params.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// API: Get Sertifikat by personil ID
router.get('/api/sertifikat/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT s.*, DATE_FORMAT(s.tanggal_berlaku, "%Y-%m-%d") AS tanggal_berlaku, ks.nama AS nama_kualifikasi FROM sertifikat_keahlian s LEFT JOIN kualifikasi_ska ks ON s.id_kualifikasi_ska = ks.id WHERE s.id_personil = ? ORDER BY s.id ASC', [req.params.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
