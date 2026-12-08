const express = require('express');
const router = express.Router();
const db = require('../config/database');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

function isAuthenticated(req, res, next) {
    if (req.session.user) return next();
    res.redirect('/login');
}

function isAdministrator(req, res, next) {
    if (req.session.user && req.session.user.posisi === 'administrator') return next();
    res.status(403).send('Akses ditolak. Hanya administrator yang dapat mengakses.');
}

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
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB per file
    fileFilter: (req, file, cb) => {
        const allowed = /pdf|doc|docx|jpg|jpeg|png/;
        const ext = allowed.test(path.extname(file.originalname).toLowerCase());
        const mime = allowed.test(file.mimetype);
        if (ext || mime) return cb(null, true);
        cb(new Error('Hanya file PDF, DOC, DOCX, JPG, PNG yang diizinkan!'));
    }
});

// Field upload yang ada di tabel pekerjaan
const UPLOAD_FIELDS = ['kontrak', 'referensi_perusahaan', 'bast', 'setor_pajak', 'bukti_potong', 'ijin_usaha'];
const uploadFieldsConfig = UPLOAD_FIELDS.map(f => ({ name: f, maxCount: 1 }));
// Nama tampilan tiap berkas (dipakai filter "Berkas hilang di server")
const BERKAS_LABEL = {
    kontrak: 'Kontrak', referensi_perusahaan: 'Referensi Perusahaan', bast: 'BAST',
    setor_pajak: 'Setor Pajak', bukti_potong: 'Bukti Potong', ijin_usaha: 'Ijin Usaha',
    personil: 'Referensi Personil'
};
uploadFieldsConfig.push({ name: 'personil_referensi', maxCount: 20 });
const uploadFiles = upload.fields(uploadFieldsConfig);

// Helper: ambil daftar pejabat berdasarkan dinas.
// Sumber relasi disamakan dengan halaman Data Pejabat (/dinas/pejabat):
// - relasi manual: pejabat.id_dinas, ATAU
// - riwayat pekerjaan: pejabat pernah menjadi pejabat pada pekerjaan dengan dinas tsb.
// Tanpa dinas (null/kosong) = tampilkan semua pejabat.
async function listPejabatByDinas(dinasId) {
    let query = 'SELECT DISTINCT p.id, p.nama FROM pejabat p';
    const params = [];
    if (dinasId) {
        query += `
            LEFT JOIN pekerjaan pk
                ON pk.id_pejabat = p.id
               AND pk.deleted_at IS NULL
               AND pk.id_dinas = ?`;
        params.push(dinasId);
    }
    query += ' WHERE p.deleted_at IS NULL';
    if (dinasId) {
        query += ' AND (p.id_dinas = ? OR pk.id IS NOT NULL)';
        params.push(dinasId);
    }
    query += ' ORDER BY p.nama ASC';
    const [rows] = await db.query(query, params);
    return rows;
}

// Helper: muat master dinas & perusahaan untuk dropdown
async function loadMasterData() {
    const [dinas] = await db.query('SELECT id, nama FROM dinas WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [perusahaan] = await db.query(`
        SELECT id, nama 
        FROM perusahaan 
        WHERE deleted_at IS NULL 
        ORDER BY 
            CASE 
                WHEN nama = 'CV. HRV Planner Consultant' THEN 1
                WHEN nama = 'CV. Tumbuh Jaya Desain' THEN 2
                WHEN nama = 'PT. Tumbuh Jaya Desain' THEN 3
                ELSE 4 
            END, nama ASC
    `);
    const [pejabat] = await db.query('SELECT id, nama, id_dinas FROM pejabat WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [personil] = await db.query('SELECT id, nama FROM nama_personil WHERE deleted_at IS NULL ORDER BY nama ASC');
    const [sumberDana] = await db.query('SELECT id, nama FROM master_sumber_dana WHERE deleted_at IS NULL ORDER BY nama ASC');
    const subKlasifikasi = await loadSubKlasifikasi();
    const subKlasifikasiOptions = await loadSubKlasifikasiOptions();
    // Load semua lokasi (provinsi + kabupaten_kota) untuk dropdown
    const [lokasiRows] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi ORDER BY provinsi ASC, kabupaten_kota ASC');
    return { dinas, perusahaan, pejabat, personil, sumberDana, subKlasifikasi, subKlasifikasiOptions, lokasiRows };
}

// Helper: daftar sub klasifikasi (dengan nama klasifikasi untuk grouping)
async function loadSubKlasifikasi() {
    const [rows] = await db.query(`
        SELECT sk.id, sk.nama, sk.kode, k.nama AS nama_klasifikasi
        FROM sub_klasifikasi sk
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
        WHERE sk.deleted_at IS NULL
        ORDER BY k.nama ASC, sk.nama ASC
    `);
    return rows;
}

// Helper: opsi sub klasifikasi dari semua sumber (global).
// master = master sub_klasifikasi; nib = KBLI dari NIB perusahaan;
// klbi = master KBLI (klasifikasi baku); sbu_konstruksi = sub_klasifikasi yang dipakai di SBU Konstruksi;
// sbu_non_konstruksi = bidang/layanan dari SBU Non Konstruksi.
async function loadSubKlasifikasiOptions() {
    const master = await loadSubKlasifikasi();

    // NIB perusahaan detail (KBLI dari NIB perusahaan yang sudah terdaftar)
    const [nib] = await db.query(`
        SELECT n.id, n.kode_kbli, n.judul_kbli, np.id AS id_perusahaan, p.nama AS nama_perusahaan
        FROM nib_perusahaan_detail n
        JOIN nib_perusahaan np ON n.id_nib = np.id
        JOIN perusahaan p ON np.id_perusahaan = p.id
        WHERE n.deleted_at IS NULL AND np.deleted_at IS NULL AND p.deleted_at IS NULL AND n.kode_kbli IS NOT NULL
        ORDER BY n.kode_kbli ASC, p.nama ASC
    `);

    // KLBI (master KBLI - klasifikasi baku lengkap)
    const [klbi] = await db.query(`
        SELECT id, kode, judul
        FROM klbi
        WHERE deleted_at IS NULL
        ORDER BY kode ASC
    `);

    // Ambil SBU Konstruksi, tapi EXCLUDE yang sudah ada di master (untuk hindari duplikat di dropdown)
    // karena sbu_konstruksi hanyalah subset dari master sub_klasifikasi
    const masterIds = new Set(master.map(m => m.id));
    const [sbuKonstruksiRaw] = await db.query(`
        SELECT sk.id, sk.nama, sk.kode
        FROM perusahaan_sub_klasifikasi psk
        JOIN sub_klasifikasi sk ON psk.id_sub_klasifikasi = sk.id
        WHERE psk.jenis_dokumen = 'sbu_konstruksi' AND psk.deleted_at IS NULL AND sk.deleted_at IS NULL
        GROUP BY sk.id
        ORDER BY sk.nama ASC
    `);
    const sbuKonstruksi = sbuKonstruksiRaw.filter(sk => !masterIds.has(sk.id));

    // SBU Non Konstruksi memakai katalog master — tampil sebagai "Sub Layanan (Kode)".
    const [sbuNonKonstruksi] = await db.query(`
        SELECT id, sub_layanan, kode_sub_layanan
        FROM sbu_non_konstruksi
        WHERE deleted_at IS NULL AND sub_layanan IS NOT NULL AND sub_layanan <> ''
        ORDER BY sub_layanan ASC
    `);

    return { master: master, nib: nib, klbi: klbi, sbu_konstruksi: sbuKonstruksi, sbu_non_konstruksi: sbuNonKonstruksi };
}

// Helper: sub klasifikasi yang sudah dipilih untuk sebuah pekerjaan.
// Mengembalikan array nilai ter-encode "sumber:id" agar sesuai dengan <option value> di form.
async function loadSelectedMitraIds(idPekerjaan) {
    const [rows] = await db.query(
        'SELECT id_perusahaan FROM pekerjaan_mitra WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    return rows.map(r => r.id_perusahaan);
}

async function saveMitraKerja(idPekerjaan, items) {
    await db.query(
        'UPDATE pekerjaan_mitra SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    if (items && items.length > 0) {
        for (const idPerusahaan of items) {
            const id = parseInt(idPerusahaan, 10);
            if (!id) continue;
            await db.query(
                'INSERT INTO pekerjaan_mitra (id_pekerjaan, id_perusahaan) VALUES (?, ?)',
                [idPekerjaan, id]
            );
        }
    }
}

async function loadSelectedSubKlasifikasi(idPekerjaan) {
    const [rows] = await db.query(
        'SELECT sumber, id_sumber FROM pekerjaan_sub_klasifikasi WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    return rows
        .filter(r => r.sumber && r.id_sumber != null)
        .map(r => r.sumber + ':' + r.id_sumber);
}

// Helper: simpan relasi pekerjaan <-> sub klasifikasi (soft delete yang lama, insert baru).
// items: array nilai "sumber:id" dari form (master, nib, klbi, sbu_konstruksi, sbu_non_konstruksi).
async function saveSubKlasifikasi(idPekerjaan, items) {
    await db.query(
        'UPDATE pekerjaan_sub_klasifikasi SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    if (items && items.length > 0) {
        for (const raw of items) {
            const parts = String(raw).split(':');
            const sumber = parts[0] || 'master';
            const idSumber = parseInt(parts[1], 10);
            if (!idSumber) continue;
            // master & sbu_konstruksi menunjuk ke sub_klasifikasi; nib, klbi & sbu_non_konstruksi tidak.
            const idSubKlasifikasi = (sumber === 'master' || sumber === 'sbu_konstruksi') ? idSumber : null;
            await db.query(
                'INSERT INTO pekerjaan_sub_klasifikasi (id_pekerjaan, id_sub_klasifikasi, sumber, id_sumber) VALUES (?, ?, ?, ?)',
                [idPekerjaan, idSubKlasifikasi, sumber, idSumber]
            );
        }
    }
}

// Helper: nama-nama sub klasifikasi untuk banyak pekerjaan sekaligus (batch).
// Mengembalikan Map id_pekerjaan -> array { sumber, nama, kode, label }.
// Dipakai halaman daftar agar tidak menjalankan query per baris (N+1).
async function loadSubKlasifikasiNamesBatch(ids) {
    const result = new Map();
    if (!ids.length) return result;

    const [masterRows] = await db.query(`
        SELECT ps.id_pekerjaan, sk.nama, sk.kode, k.nama AS nama_klasifikasi, ps.sumber
        FROM pekerjaan_sub_klasifikasi ps
        JOIN sub_klasifikasi sk ON ps.id_sub_klasifikasi = sk.id
        LEFT JOIN klasifikasi k ON sk.id_klasifikasi = k.id
        WHERE ps.id_pekerjaan IN (?) AND ps.deleted_at IS NULL AND ps.sumber IN ('master', 'sbu_konstruksi') AND sk.deleted_at IS NULL
        ORDER BY ps.id_pekerjaan ASC, k.nama ASC, sk.nama ASC
    `, [ids]);
    const [nibRows] = await db.query(`
        SELECT ps.id_pekerjaan, n.kode_kbli, n.judul_kbli, p.nama AS nama_perusahaan, ps.sumber
        FROM pekerjaan_sub_klasifikasi ps
        JOIN nib_perusahaan_detail n ON ps.id_sumber = n.id
        JOIN nib_perusahaan np ON n.id_nib = np.id
        JOIN perusahaan p ON np.id_perusahaan = p.id
        WHERE ps.id_pekerjaan IN (?) AND ps.deleted_at IS NULL AND ps.sumber = 'nib' AND n.deleted_at IS NULL AND np.deleted_at IS NULL AND p.deleted_at IS NULL
        ORDER BY ps.id_pekerjaan ASC, n.kode_kbli ASC
    `, [ids]);
    const [klbiRows] = await db.query(`
        SELECT ps.id_pekerjaan, kl.kode, kl.judul, ps.sumber
        FROM pekerjaan_sub_klasifikasi ps
        JOIN klbi kl ON ps.id_sumber = kl.id
        WHERE ps.id_pekerjaan IN (?) AND ps.deleted_at IS NULL AND ps.sumber = 'klbi' AND kl.deleted_at IS NULL
        ORDER BY ps.id_pekerjaan ASC, kl.kode ASC
    `, [ids]);
    const [nkRows] = await db.query(`
        SELECT ps.id_pekerjaan, s.sub_layanan, s.kode_sub_layanan, ps.sumber
        FROM pekerjaan_sub_klasifikasi ps
        JOIN sbu_non_konstruksi s ON ps.id_sumber = s.id
        WHERE ps.id_pekerjaan IN (?) AND ps.deleted_at IS NULL AND ps.sumber = 'sbu_non_konstruksi' AND s.deleted_at IS NULL
        ORDER BY ps.id_pekerjaan ASC, s.sub_layanan ASC
    `, [ids]);

    // Urutan tiap pekerjaan: master/sbu_konstruksi, lalu nib, klbi, sbu_non_konstruksi
    // (sama seperti versi per baris sebelumnya).
    function push(idPekerjaan, item) {
        if (!result.has(idPekerjaan)) result.set(idPekerjaan, []);
        result.get(idPekerjaan).push(item);
    }
    masterRows.forEach(r => push(r.id_pekerjaan, {
        sumber: r.sumber,
        nama: r.nama,
        kode: r.kode,
        label: (r.kode ? r.kode + ' - ' : '') + r.nama
    }));
    nibRows.forEach(r => push(r.id_pekerjaan, {
        sumber: r.sumber,
        nama: r.judul_kbli,
        kode: r.kode_kbli,
        label: 'NIB: ' + r.kode_kbli + ' - ' + r.judul_kbli + ' (' + r.nama_perusahaan + ')'
    }));
    klbiRows.forEach(r => push(r.id_pekerjaan, {
        sumber: r.sumber,
        nama: r.judul,
        kode: r.kode,
        label: 'KLBI: ' + r.kode + ' - ' + r.judul
    }));
    nkRows.forEach(r => push(r.id_pekerjaan, {
        sumber: r.sumber,
        nama: r.sub_layanan,
        kode: r.kode_sub_layanan,
        label: 'SBU-NK: ' + r.sub_layanan + (r.kode_sub_layanan ? ' (' + r.kode_sub_layanan + ')' : '')
    }));
    return result;
}

// Helper: lokasi yang sudah dipilih untuk sebuah pekerjaan
async function loadSelectedLokasi(idPekerjaan) {
    const [rows] = await db.query(
        'SELECT id_lokasi FROM pekerjaan_lokasi WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    const ids = rows.map(r => r.id_lokasi);
    if (ids.length === 0) return { provinsi: [], kabupaten_kota: [] };
    const placeholders = ids.map(() => '?').join(',');
    const [lokasiRows] = await db.query(`SELECT DISTINCT provinsi, kabupaten_kota FROM lokasi WHERE id IN (${placeholders})`, ids);
    const provinsi = [...new Set(lokasiRows.map(r => r.provinsi))];
    const kabupaten_kota = lokasiRows.map(r => r.kabupaten_kota);
    return { provinsi, kabupaten_kota };
}

// Helper: simpan relasi pekerjaan <-> lokasi (soft delete yang lama, insert baru)
// selectedValues: array of values — bisa 'nasional', nama provinsi, atau id_lokasi
async function saveLokasi(idPekerjaan, selectedValues) {
    // Hapus relasi lama
    await db.query(
        'UPDATE pekerjaan_lokasi SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL',
        [idPekerjaan]
    );
    // Jika 'nasional' dipilih
    if (selectedValues.indexOf('nasional') !== -1) {
        await db.query('UPDATE pekerjaan SET lokasi_type = ? WHERE id = ?', ['nasional', idPekerjaan]);
        return;
    }
    await db.query('UPDATE pekerjaan SET lokasi_type = ? WHERE id = ?', ['provinsi', idPekerjaan]);
    if (selectedValues.length === 0) return;
    // Insert: pisahkan antara nama provinsi dan id_lokasi
    for (const val of selectedValues) {
        const numId = parseInt(val, 10);
        if (!isNaN(numId)) {
            // Ini id_lokasi spesifik → insert langsung
            await db.query('INSERT INTO pekerjaan_lokasi (id_pekerjaan, id_lokasi) VALUES (?, ?)', [idPekerjaan, numId]);
        } else {
            // Ini nama provinsi → insert semua id_lokasi untuk provinsi ini
            const [lokasiRows] = await db.query('SELECT id FROM lokasi WHERE provinsi = ?', [val]);
            for (const row of lokasiRows) {
                await db.query('INSERT INTO pekerjaan_lokasi (id_pekerjaan, id_lokasi) VALUES (?, ?)', [idPekerjaan, row.id]);
            }
        }
    }
}

// Helper: tampilan lokasi untuk banyak pekerjaan sekaligus (batch, untuk index view).
// Tampilkan sesuai inputan: kabupaten/kota → tampil kab/kota; seluruh provinsi terpilih → tampil provinsi; nasional → Republik Indonesia
// Mengembalikan Map id_pekerjaan -> array { provinsi, kabupaten_kota }.
async function loadLokasiDisplayBatch(rows) {
    const result = new Map();
    if (!rows.length) return result;
    const ids = rows.map(r => r.id);

    const [allLokasi] = await db.query('SELECT id, provinsi, kabupaten_kota FROM lokasi ORDER BY provinsi ASC, kabupaten_kota ASC');
    const [plRows] = await db.query('SELECT id_pekerjaan, id_lokasi FROM pekerjaan_lokasi WHERE id_pekerjaan IN (?) AND deleted_at IS NULL', [ids]);

    const selectedByPekerjaan = new Map();
    plRows.forEach(r => {
        if (!selectedByPekerjaan.has(r.id_pekerjaan)) selectedByPekerjaan.set(r.id_pekerjaan, new Set());
        selectedByPekerjaan.get(r.id_pekerjaan).add(r.id_lokasi);
    });

    // Kelompokkan master lokasi per provinsi sekali saja
    const byProv = {};
    allLokasi.forEach(l => {
        if (!byProv[l.provinsi]) byProv[l.provinsi] = [];
        byProv[l.provinsi].push(l);
    });

    rows.forEach(r => {
        if (r.lokasi_type === 'nasional') {
            result.set(r.id, [{ provinsi: 'Republik Indonesia', kabupaten_kota: '' }]);
            return;
        }
        const selectedIds = selectedByPekerjaan.get(r.id) || new Set();
        const list = [];
        Object.keys(byProv).forEach(prov => {
            const provList = byProv[prov];
            const selectedInProv = provList.filter(l => selectedIds.has(l.id));
            // Deteksi "seluruh provinsi terpilih": semua kabupaten/kota provinsi ini terpilih.
            // Untuk pekerjaan lama, master lokasi bisa bertambah setelah data disimpan
            // (mis. satu kabupaten ditambahkan belakangan), sehingga seleksi lama
            // "seluruh provinsi" tampak kurang 1 entri. Toleransi ini hanya berlaku
            // untuk provinsi besar (>= 10 kabupaten/kota) agar provinsi kecil tidak
            // ikut terdeteksi sebagai seluruh provinsi.
            const isLargeProvince = provList.length >= 10;
            const allSelected = selectedInProv.length > 0 && (
                selectedInProv.length === provList.length ||
                (isLargeProvince && selectedInProv.length >= provList.length - 1)
            );
            if (allSelected) {
                // Seluruh provinsi terpilih → tampilkan nama provinsi
                list.push({ provinsi: prov, kabupaten_kota: '' });
            } else {
                // Hanya kabupaten/kota tertentu yang dipilih
                selectedInProv.forEach(l => list.push({ provinsi: prov, kabupaten_kota: l.kabupaten_kota }));
            }
        });
        result.set(r.id, list);
    });
    return result;
}

// Helper: personil yang sudah dipilih untuk sebuah pekerjaan
async function loadSelectedPersonil(idPekerjaan) {
    const [rows] = await db.query(`
        SELECT pp.id, pp.id_personil, pp.posisi, pp.keahlian, pp.jenis, pp.referensi, pp.keterangan, pp.jumlah_orang_bulan, pp.urutan, np.nama AS nama_personil
        FROM pekerjaan_personil pp
        LEFT JOIN nama_personil np ON pp.id_personil = np.id
        WHERE pp.id_pekerjaan = ? AND pp.deleted_at IS NULL
        ORDER BY pp.urutan ASC, pp.id ASC
    `, [idPekerjaan]);
    // Tandai referensi yang tercatat di database tetapi file fisiknya tidak ada di public/uploads
    const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
    rows.forEach(r => {
        r.referensi_hilang = !!(r.referensi && !fs.existsSync(path.join(uploadDir, String(r.referensi))));
    });
    return rows;
}

// Helper: personil untuk banyak pekerjaan sekaligus (batch, untuk index view).
// Mengembalikan Map id_pekerjaan -> array personil.
async function loadSelectedPersonilBatch(ids) {
    const result = new Map();
    if (!ids.length) return result;
    const [rows] = await db.query(`
        SELECT pp.id, pp.id_pekerjaan, pp.id_personil, pp.posisi, pp.keahlian, pp.jenis, pp.referensi, pp.keterangan, pp.jumlah_orang_bulan, pp.urutan, np.nama AS nama_personil
        FROM pekerjaan_personil pp
        LEFT JOIN nama_personil np ON pp.id_personil = np.id
        WHERE pp.id_pekerjaan IN (?) AND pp.deleted_at IS NULL
        ORDER BY pp.urutan ASC, pp.id ASC
    `, [ids]);
    rows.forEach(r => {
        const idPekerjaan = r.id_pekerjaan;
        delete r.id_pekerjaan; // id_pekerjaan hanya dipakai untuk grouping, bukan bagian data personil
        if (!result.has(idPekerjaan)) result.set(idPekerjaan, []);
        result.get(idPekerjaan).push(r);
    });
    return result;
}

// Helper: pastikan setiap baris bertanda "ada file baru" benar-benar mengirim file
function cekReferensiTerkirim(req) {
    const ditandai = asArray(req.body.personil_referensi_marker).filter(m => m === '1').length;
    const diterima = ((req.files && req.files.personil_referensi) || []).length;
    if (ditandai !== diterima) {
        throw new Error(`File referensi personil tidak terkirim lengkap (${diterima} dari ${ditandai}). Silakan pilih ulang file lalu simpan.`);
    }
}

// Helper: simpan relasi pekerjaan <-> personil
async function savePersonil(idPekerjaan, personilData, uploadedReferensi) {
    const ids = asArray(personilData.personil_id);
    const posisi = asArray(personilData.personil_posisi);
    const keahlian = asArray(personilData.personil_keahlian);
    const jenis = asArray(personilData.personil_jenis);
    const keterangan = asArray(personilData.personil_keterangan);
    const jumlahOrangBulan = asArray(personilData.personil_jumlah_orang_bulan);
    const existingIds = asArray(personilData.personil_existing_id);
    const referensiRemove = asArray(personilData.personil_referensi_remove);
    // Jangan hapus personil yang sudah ada jika form tidak mengirim personil sama sekali
    // if (!ids.some(function(id) { return id != null && id !== ''; })) return;
    // Soft delete HANYA baris yang tidak dikirim ulang (yang dikirim ulang di-update & tetap aktif)
    const submittedIds = existingIds.map(function(id) { return parseInt(id, 10); }).filter(function(n) { return !isNaN(n); });
    if (submittedIds.length > 0) {
        const placeholders = submittedIds.map(function() { return '?'; }).join(',');
        await db.query(
            'UPDATE pekerjaan_personil SET deleted_at = NOW() WHERE id_pekerjaan = ? AND id NOT IN (' + placeholders + ') AND deleted_at IS NULL',
            [idPekerjaan].concat(submittedIds)
        );
    } else {
        await db.query('UPDATE pekerjaan_personil SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL', [idPekerjaan]);
    }
    const total = Math.max(ids.length, posisi.length, keahlian.length, jenis.length, keterangan.length, jumlahOrangBulan.length);
    for (let i = 0; i < total; i++) {
        const idPersonilVal = (ids[i] != null && ids[i] !== '' && !isNaN(parseInt(ids[i], 10))) ? parseInt(ids[i], 10) : null;
        let referensi = (uploadedReferensi && uploadedReferensi[i]) ? uploadedReferensi[i] : (personilData.personil_referensi_existing ? asArray(personilData.personil_referensi_existing)[i] : null);
        // Handle hapus referensi
        if (referensiRemove[i] === '1') {
            referensi = null;
        }
        const jmlOB = parseFloat(jumlahOrangBulan[i]) || 0;
        const kh = (keahlian[i] || '').trim();
        const jn = (jenis[i] === 'pendukung' ? 'pendukung' : 'ahli');
        if (existingIds[i]) {
            await db.query(
                'UPDATE pekerjaan_personil SET id_personil=?, posisi=?, keahlian=?, jenis=?, referensi=?, keterangan=?, jumlah_orang_bulan=?, urutan=? WHERE id=? AND id_pekerjaan=?',
                [idPersonilVal, (posisi[i] || '').trim(), kh || null, jn, referensi || null, (keterangan[i] || 'asli').trim(), jmlOB, i, parseInt(existingIds[i], 10), idPekerjaan]
            );
        } else {
            await db.query(
                'INSERT INTO pekerjaan_personil (id_pekerjaan, id_personil, posisi, keahlian, jenis, referensi, keterangan, jumlah_orang_bulan, urutan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [idPekerjaan, idPersonilVal, (posisi[i] || '').trim(), kh || null, jn, referensi || null, (keterangan[i] || 'asli').trim(), jmlOB, i]
            );
        }
    }
}

// Helper: hapus berkas referensi personil
function deletePersonilFiles(rows) {
    rows.forEach(function(r) {
        if (r.referensi) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', r.referensi);
            if (fs.existsSync(filePath)) {
                try { fs.unlinkSync(filePath); } catch (e) {}
            }
        }
    });
}

// Helper: ekstrak nama file yang di-upload (per field), abaikan yang kosong
function uploadedFiles(req) {
    const result = {};
    if (!req.files) return result;
    UPLOAD_FIELDS.forEach(f => {
        if (req.files[f] && req.files[f][0]) {
            result[f] = req.files[f][0].filename;
        }
    });
    return result;
}

// Helper: hapus berkas dari folder upload
function deleteUploadedFiles(files) {
    UPLOAD_FIELDS.forEach(f => {
        if (files[f]) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', files[f]);
            if (fs.existsSync(filePath)) {
                try { fs.unlinkSync(filePath); } catch (e) {}
            }
        }
    });
}

// Helper: ubah HTML (WYSIWYG) menjadi teks biasa untuk PDF/Excel.
// - <ol> -> "1.", "2.", ... (per daftar, daftar bersarang mulai dari 1 lagi)
// - <ul> -> "•" (level 1) atau "–" (sub-daftar); marker ini dikenali penomoran otomatis sehingga dilewati
// - Teks lama yang masih plain text (tanpa tag HTML) tetap berfungsi seperti sebelumnya
function stripHtmlText(value) {
    let html = String(value == null ? '' : value);
    const stack = [];
    html = html.replace(/<\s*(\/?)\s*(ol|ul|li)\b[^>]*>/gi, (m, close, tag) => {
        tag = tag.toLowerCase();
        if (tag === 'ol' || tag === 'ul') {
            if (close) stack.pop(); else stack.push({ type: tag, n: 0 });
            return '\n';
        }
        if (close) return '\n';
        const top = stack[stack.length - 1];
        const indent = '  '.repeat(Math.max(0, stack.length - 1));
        if (top && top.type === 'ol') return '\n' + indent + (++top.n) + '. ';
        return '\n' + indent + (stack.length > 1 ? '\u2013 ' : '\u2022 ');
    });
    return html
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\s*\/?\s*(p|div|h[1-6]|tr|blockquote|pre)\b[^>]*>/gi, '\n')
        .replace(/<\s*\/\s*(td|th)\s*>/gi, ' ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

// Helper: bersihkan HTML uraian dari editor (cegah script/atribut berbahaya, terutama karena ada tombol Source).
// Butuh paket: npm install sanitize-html
const sanitizeHtml = require('sanitize-html');
function sanitizeUraian(value) {
    if (value == null || String(value).trim() === '') return null;
    const warna = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i, /^[a-z]+$/i];
    return sanitizeHtml(String(value), {
        allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'sub', 'sup', 'ul', 'ol', 'li',
            'blockquote', 'pre', 'code', 'span', 'div', 'font', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'table', 'thead', 'tbody', 'tr', 'td', 'th'],
        allowedAttributes: {
            '*': ['style'],
            a: ['href', 'target', 'rel'],
            font: ['color', 'face', 'size'],
            table: ['class'],
            td: ['colspan', 'rowspan'],
            th: ['colspan', 'rowspan']
        },
        allowedSchemes: ['http', 'https', 'mailto'],
        allowedStyles: {
            '*': {
                'margin-left': [/^\d+(\.\d+)?(px|em|rem|%)$/],
                'text-align': [/^(left|right|center|justify)$/],
                'color': warna,
                'background-color': warna,
                'font-family': [/^[\w\s,'"-]+$/],
                'font-size': [/^\d+(\.\d+)?(px|pt|em|rem|%)$/],
                'font-weight': [/^(normal|bold|\d{3})$/],
                'font-style': [/^(normal|italic)$/],
                'text-decoration': [/^(none|underline|line-through)( (underline|line-through))*$/]
            }
        }
    });
}

// Urutkan tenaga ahli untuk cover: Team Leader / Ketua Tim selalu di urutan pertama (nomor 1);
// sisanya tetap mengikuti urutan input. Nomor/huruf di depan teks posisi diabaikan saat pengecekan.
// Gabungkan tenaga ahli dengan posisi yang sama (berlaku untuk Tumbuh Jaya maupun HRV):
// cukup satu baris, jumlah orang bulannya dijumlahkan. Pembanding posisi mengabaikan
// nomor/huruf di depan, spasi berlebih, dan huruf besar/kecil.
function gabungPosisiSama(list) {
    const kunci = p => String((p && p.posisi) || '')
        .replace(/^\s*(\d+|[a-z])\s*[.)]\s*/i, '')
        .replace(/\s+/g, ' ').trim().toLowerCase();
    const map = new Map();
    const hasil = [];
    for (const p of list) {
        const k = kunci(p);
        if (!k || k === '-' || !map.has(k)) {
            const salinan = { ...p };
            hasil.push(salinan);
            if (k && k !== '-') map.set(k, salinan);
            continue;
        }
        const g = map.get(k);
        const a = parseFloat(g.orangBulan), b = parseFloat(p.orangBulan);
        if (!isNaN(a) || !isNaN(b)) g.orangBulan = (isNaN(a) ? 0 : a) + (isNaN(b) ? 0 : b);
        // Keahlian berbeda digabung (tanpa duplikat)
        const kh = String(p.keahlian || '').trim();
        if (kh && kh !== '-') {
            const ada = String(g.keahlian || '').split(',').map(s => s.trim().toLowerCase());
            if (!g.keahlian || g.keahlian === '-') g.keahlian = kh;
            else if (!ada.includes(kh.toLowerCase())) g.keahlian += ', ' + kh;
        }
    }
    return hasil;
}

function urutkanTeamLeader(list) {
    list = gabungPosisiSama(list);
    const isLeader = p => {
        const posisi = String((p && p.posisi) || '').replace(/^\s*(\d+|[a-z])\s*[.)]\s*/i, '').trim();
        return /^(team[\s_-]*leader|ketua\s*tim)\b/i.test(posisi);
    };
    return list.filter(isLeader).concat(list.filter(p => !isLeader(p)));
}

// API: Generate No Buku
// Daftar pejabat (bisa difilter per dinas) untuk dropdown berantai
router.get('/pejabat/dinas', isAuthenticated, async (req, res) => {
    try {
        const dinasId = req.query.dinas_id ? parseInt(req.query.dinas_id) : null;
        const pejabat = await listPejabatByDinas(dinasId);
        res.json({ pejabat });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/api/generate-no-buku', isAuthenticated, async (req, res) => {
    try {
        const { tgl_kontrak, id_perusahaan } = req.query;
        const noBuku = await generateNoBuku(tgl_kontrak, id_perusahaan);
        res.json({ no_buku: noBuku });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// List
router.get('/', isAuthenticated, async (req, res) => {
    try {
        const search = req.query.search ? req.query.search.trim() : '';
        const userRole = req.session.user ? req.session.user.posisi : null;
        // Admin dan editor melihat semua perusahaan; role lain (user, dll.) dibatasi ke 3 perusahaan.
        const filterByCompany = !['administrator', 'editor'].includes(userRole);
        const allowedCompanies = ['PT. Tumbuh Jaya Desain', 'CV. Tumbuh Jaya Desain', 'CV. HRV Planner Consultant'];
        const placeholders = allowedCompanies.map(() => '?').join(',');
        const companyFilterSql = filterByCompany ? `AND pr.nama IN (${placeholders})` : '';
        let query = `
            SELECT DISTINCT p.*, d.nama AS nama_dinas, pr.nama AS nama_perusahaan,
                   DATE_FORMAT(p.tgl_kontrak, '%d-%m-%Y') AS tgl_kontrak_raw,
                   DATE_FORMAT(p.tgl_selesai, '%d-%m-%Y') AS tgl_selesai_raw
            FROM pekerjaan p
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
            LEFT JOIN pekerjaan_lokasi pl ON p.id = pl.id_pekerjaan AND pl.deleted_at IS NULL
            LEFT JOIN lokasi lok ON pl.id_lokasi = lok.id
            LEFT JOIN pekerjaan_personil pp ON p.id = pp.id_pekerjaan AND pp.deleted_at IS NULL
            LEFT JOIN nama_personil np ON pp.id_personil = np.id AND np.deleted_at IS NULL
            WHERE p.deleted_at IS NULL
            ${companyFilterSql}
        `;
        let params = filterByCompany ? [...allowedCompanies] : [];
        let skorMap = null;

        if (search) {
            // Pencarian per kata (AND): setiap kata wajib cocok di salah satu field,
            // jadi makin banyak kata, hasil makin sedikit.
            const searchTerms = Array.from(new Set(search.toLowerCase().split(/\s+/).filter(t => t)));
            if (searchTerms.length > 0) {
                const fieldCond = `(p.nama LIKE ? OR p.no_buku LIKE ? OR d.nama LIKE ? OR pr.nama LIKE ? OR lok.provinsi LIKE ? OR lok.kabupaten_kota LIKE ? OR np.nama LIKE ?)`;
                const termParams = [];
                searchTerms.forEach(term => {
                    const wildcard = '%' + term + '%';
                    for (let i = 0; i < 7; i++) termParams.push(wildcard);
                });

                // Skor = jumlah kata yang cocok
                const skorExpr = searchTerms.map(() => `MAX(CASE WHEN ${fieldCond} THEN 1 ELSE 0 END)`).join(' + ');
                const anyCond = searchTerms.map(() => fieldCond).join(' OR ');

                const [skorRows] = await db.query(`
                    SELECT p.id, (${skorExpr}) AS skor
                    FROM pekerjaan p
                    LEFT JOIN dinas d ON p.id_dinas = d.id
                    LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
                    LEFT JOIN pekerjaan_lokasi pl ON p.id = pl.id_pekerjaan AND pl.deleted_at IS NULL
                    LEFT JOIN lokasi lok ON pl.id_lokasi = lok.id
                    LEFT JOIN pekerjaan_personil pp ON p.id = pp.id_pekerjaan AND pp.deleted_at IS NULL
                    LEFT JOIN nama_personil np ON pp.id_personil = np.id AND np.deleted_at IS NULL
                    WHERE p.deleted_at IS NULL 
                    ${filterByCompany ? `AND pr.nama IN (${placeholders})` : ''}
                    AND (${anyCond})
                    GROUP BY p.id
                    HAVING skor >= ${searchTerms.length}
                `, filterByCompany ? [...allowedCompanies, ...termParams] : [...termParams]);

                skorMap = new Map(skorRows.map(r => [r.id, Number(r.skor)]));
                if (skorMap.size === 0) {
                    query += ' AND 1 = 0';
                } else {
                    query += ' AND p.id IN (?)';
                    params.push(Array.from(skorMap.keys()));
                }
            }
        }

        if (skorMap) {
            query += ` ORDER BY FIELD(p.id, ${Array.from(skorMap.keys()).join(',')})`;
        } else {
            query += ` ORDER BY p.id DESC`;
        }
        console.log('Final query:', query);
        console.log('Final params:', params);
        const [rows] = await db.query(query, params);

        // Urutkan berdasarkan skor (jika ada search), lalu by id
        if (skorMap) {
            rows.sort((a, b) => {
                const skorA = skorMap.get(a.id) || 0;
                const skorB = skorMap.get(b.id) || 0;
                return (skorB - skorA) || (b.id - a.id);
            });
        }

        // Format tanggal Indonesia: dd mmmm yyyy
        const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

        // Muat relasi (sub klasifikasi, lokasi, personil) sekaligus dalam beberapa query,
        // bukan query per baris — daftar bisa berisi ratusan pekerjaan.
        const ids = rows.map(r => r.id);
        const [subKlasifikasiMap, lokasiMap, personilMap] = await Promise.all([
            loadSubKlasifikasiNamesBatch(ids),
            loadLokasiDisplayBatch(rows),
            loadSelectedPersonilBatch(ids)
        ]);

        // Berkas yang tercatat di database tetapi file fisiknya tidak ada di public/uploads
        const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
        const ada = (nama) => fs.existsSync(path.join(uploadDir, String(nama)));

        for (const r of rows) {
            r.tgl_kontrak_fmt = formatTanggalIndo(r.tgl_kontrak_raw, BULAN);
            r.tgl_selesai_fmt = formatTanggalIndo(r.tgl_selesai_raw, BULAN);
            r.sub_klasifikasi = subKlasifikasiMap.get(r.id) || [];
            r.lokasi = lokasiMap.get(r.id) || [];
            r.personil = personilMap.get(r.id) || [];
            r.is_checked_admin = r.is_checked_admin || 0;

            // Hanya administrator & editor yang melihat info berkas hilang
            r.berkas_hilang = [];
            if (userRole === 'administrator' || userRole === 'editor') {
                r.berkas_hilang = UPLOAD_FIELDS
                    .filter(f => r[f] && !ada(r[f]))
                    .map(f => BERKAS_LABEL[f] || f);
                if (r.personil.some(p => p.referensi && !ada(p.referensi))) r.berkas_hilang.push(BERKAS_LABEL.personil);
            }
        }

        res.render('pages/pekerjaan/index', { title: 'Data Pekerjaan', pekerjaan: rows, query: req.query, role: userRole });
    } catch (err) {
        res.render('pages/pekerjaan/index', { title: 'Data Pekerjaan', pekerjaan: [], error: err.message, query: req.query });
    }
});

// Perusahaan yang memakai No. Buku. Perusahaan lain selalu kosong.
// Nama "CV./PT. Tumbuh Jaya" juga cocok dengan "... Tumbuh Jaya Desain".
const NO_BUKU_COMPANIES = ['cv. tumbuh jaya', 'pt. tumbuh jaya', 'cv. hrv planner consultant'];

function isNoBukuCompany(nama) {
    const n = String(nama || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!n) return false;
    return NO_BUKU_COMPANIES.indexOf(n) !== -1 ||
        NO_BUKU_COMPANIES.indexOf(n.replace(/\s+desain$/, '')) !== -1;
}

async function getCompanyName(idPerusahaan) {
    if (!idPerusahaan) return '';
    const [rows] = await db.query('SELECT nama FROM perusahaan WHERE id = ?', [idPerusahaan]);
    return rows[0] ? String(rows[0].nama) : '';
}

// Helper: nomor buku otomatis "TAHUN/NO URUT" (contoh: 2026/001).
// Nomor urut berjalan per perusahaan dan per tahun (selalu mulai dari 001).
// Perusahaan dibandingkan berdasarkan nama (bukan ID) agar entri perusahaan
// yang terduplikasi/soft-deleted tetap memakai urutan buku yang sama.
// Mengembalikan null untuk perusahaan di luar daftar NO_BUKU_COMPANIES.
async function generateNoBuku(tglKontrak, idPerusahaan) {
    let year = new Date().getFullYear();
    if (tglKontrak) {
        const date = new Date(String(tglKontrak) + 'T00:00:00');
        if (!isNaN(date.getTime())) year = date.getFullYear();
    }
    let companyName = '';
    if (idPerusahaan) {
        const [companyRows] = await db.query('SELECT nama FROM perusahaan WHERE id = ?', [idPerusahaan]);
        if (companyRows[0]) companyName = String(companyRows[0].nama).trim().toLowerCase();
    }
    if (!isNoBukuCompany(companyName)) return null;
    // Cari no urut terkecil yang belum terpakai di tahun tersebut
    const [rows] = await db.query(
        `SELECT no_buku FROM pekerjaan
         WHERE no_buku LIKE ? AND deleted_at IS NULL
         AND LOWER(TRIM(COALESCE((SELECT nama FROM perusahaan WHERE id = pekerjaan.id_perusahaan), ''))) = ?`,
        [year + '/%', companyName]
    );

    const usedNumbers = rows.map(r => parseInt(String(r.no_buku).split('/')[1], 10)).filter(n => !isNaN(n));
    let nextNum = 1;
    while (usedNumbers.includes(nextNum)) {
        nextNum++;
    }

    return year + '/' + String(nextNum).padStart(3, '0');
}

// Helper: format "dd-mm-yyyy" menjadi "dd mmmm yyyy" (Indonesia)
function formatTanggalIndo(raw, bulan) {
    if (!raw) return '';
    const parts = raw.split('-'); // dd-mm-yyyy
    if (parts.length !== 3) return raw;
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    if (!day || !month) return raw;
    return day + ' ' + bulan[month - 1] + ' ' + parts[2];
}

// Create form
router.get('/tambah', isAuthenticated, async (req, res) => {
    try {
        const master = await loadMasterData();
        // Generate no buku
        const nextNo = await generateNoBuku(null, null);

        res.render('pages/pekerjaan/form', {
            title: 'Tambah Pekerjaan',
            pekerjaan: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            pejabat: master.pejabat,
            personil: master.personil,
            sumberDana: master.sumberDana,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            selectedSubKlasifikasi: [],
            lokasiRows: master.lokasiRows,
            selectedLokasiIds: [],
            selectedPersonil: [],
            nextNoBuku: nextNo,
            error: null
        });
    } catch (err) {
        console.error('ERROR tambah pekerjaan:', err.message);
        res.redirect('/pekerjaan');
    }
});

// Helper: resolve id_perusahaan — numerik = ID lama; teks = nama baru (free-text TomSelect)
// yang diketik langsung menjadi data perusahaan tanpa membuka modal.
async function resolvePerusahaanId(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return parseInt(raw, 10);
    const [rows] = await db.query('SELECT id, nama FROM perusahaan WHERE deleted_at IS NULL');
    const lower = raw.toLowerCase();
    const found = rows.find(r => String(r.nama).toLowerCase() === lower);
    if (found) return found.id;
    const [ins] = await db.query('INSERT INTO perusahaan (nama) VALUES (?)', [raw]);
    return ins.insertId;
}

// Create post
router.post('/tambah', isAuthenticated, uploadFiles, async (req, res) => {
    const { nama, id_dinas, id_pejabat, nilai, sumber_dana, id_perusahaan, no_kontrak, no_buku, tgl_kontrak, tgl_selesai, uraian, lokasi_type, ijin_usaha, is_checked_admin } = req.body;
    const subKlasifikasi = asArray(req.body.sub_klasifikasi);
    const lokasi = asArray(req.body.lokasi);
    if (!nama) {
        const master = await loadMasterData();
        return res.render('pages/pekerjaan/form', {
            title: 'Tambah Pekerjaan',
            pekerjaan: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            pejabat: master.pejabat,
            personil: master.personil,
            sumberDana: master.sumberDana,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            selectedSubKlasifikasi: subKlasifikasi,
            lokasiRows: master.lokasiRows,
            selectedLokasiIds: lokasi,
            selectedPersonil: [],
            error: 'Nama pekerjaan wajib diisi!'
        });
    }
    try {
        cekReferensiTerkirim(req);
        const up = uploadedFiles(req);
        const idPerusahaanFinal = await resolvePerusahaanId(id_perusahaan);
        // No. buku hanya diisi bila pengguna menekan tombol "Isi Otomatis".
        // Jika kosong, biarkan kosong (null).
        const noBukuFinal = (no_buku || '').trim() || null;
        const [result] = await db.query(
            `INSERT INTO pekerjaan (nama, id_dinas, id_pejabat, nilai, sumber_dana, id_perusahaan, no_kontrak, no_buku, tgl_kontrak, tgl_selesai, uraian, lokasi_type, ijin_usaha, is_checked_admin, kontrak, referensi_perusahaan, bast, setor_pajak, bukti_potong)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                nama,
                id_dinas || null,
                id_pejabat || null,
                nilai || null,
                sumber_dana || null,
                idPerusahaanFinal,
                no_kontrak || null,
                noBukuFinal,
                tgl_kontrak || null,
                tgl_selesai || null,
                sanitizeUraian(uraian),
                lokasi_type || 'provinsi',
                ijin_usaha || null,
                is_checked_admin ? 1 : 0,
                up.kontrak || null,
                up.referensi_perusahaan || null,
                up.bast || null,
                up.setor_pajak || null,
                up.bukti_potong || null
            ]
        );
        await saveSubKlasifikasi(result.insertId, subKlasifikasi);
        await saveMitraKerja(result.insertId, asArray(req.body['mitra_kerja']));
        await saveLokasi(result.insertId, lokasi);
        // Simpan personil (dengan upload referensi)
        var personilReferensi = {};
        if (req.files && req.files.personil_referensi) {
            // Selaraskan file referensi ke baris personil memakai penanda per-baris dari form
            const markers = asArray(req.body.personil_referensi_marker);
            let fileIdx = 0;
            markers.forEach(function(m, i) {
                if (m === '1' && req.files.personil_referensi[fileIdx]) {
                    personilReferensi[i] = req.files.personil_referensi[fileIdx++].filename;
                }
            });
        }
        await savePersonil(result.insertId, req.body, personilReferensi);
        res.redirect('/pekerjaan');
    } catch (err) {
        deleteUploadedFiles(uploadedFiles(req));
        const master = await loadMasterData();
        res.render('pages/pekerjaan/form', {
            title: 'Tambah Pekerjaan',
            pekerjaan: null,
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            pejabat: master.pejabat,
            personil: master.personil,
            sumberDana: master.sumberDana,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            selectedSubKlasifikasi: subKlasifikasi,
            lokasiRows: master.lokasiRows,
            selectedLokasiIds: lokasi,
            selectedPersonil: [],
            error: err.message
        });
    }
});

// Helper: ubah nilai form tunggal/ganda menjadi array
function asArray(value) {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
}

// Edit form
router.get('/edit/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM pekerjaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows.length === 0) return res.redirect('/pekerjaan');
        const master = await loadMasterData();
        const selectedSubKlasifikasi = await loadSelectedSubKlasifikasi(req.params.id);
        const selectedMitraIds = await loadSelectedMitraIds(req.params.id);
        const selectedLokasi = await loadSelectedLokasi(req.params.id);
        // Hitung selected IDs untuk dropdown lokasi
        var selectedLokasiIds = [];
        if (rows[0].lokasi_type === 'nasional') {
            selectedLokasiIds = ['nasional'];
        } else if (selectedLokasi.provinsi.length > 0 || selectedLokasi.kabupaten_kota.length > 0) {
            // Ambil id_lokasi yang dipilih
            const [plRows] = await db.query('SELECT id_lokasi FROM pekerjaan_lokasi WHERE id_pekerjaan = ? AND deleted_at IS NULL', [req.params.id]);
            selectedLokasiIds = plRows.map(r => String(r.id_lokasi));
            // Jika semua kabupaten_kota di suatu provinsi terpilih, ganti dengan provinsi saja
            var allLokasiByProv = {};
            master.lokasiRows.forEach(function(l) {
                if (!allLokasiByProv[l.provinsi]) allLokasiByProv[l.provinsi] = [];
                allLokasiByProv[l.provinsi].push(String(l.id));
            });
            var selectedSet = new Set(selectedLokasiIds);
            var refinedIds = [];
            selectedLokasiIds.forEach(function(id) {
                // Cari provinsi dari id ini
                var matchedProv = null;
                master.lokasiRows.forEach(function(l) { if (String(l.id) === id) matchedProv = l.provinsi; });
                if (matchedProv && allLokasiByProv[matchedProv]) {
                    var provIds = allLokasiByProv[matchedProv];
                    var selectedInProv = provIds.filter(function(pid) { return selectedSet.has(pid); }).length;
                    // Sama seperti tampilan daftar: master lokasi bisa bertambah setelah data
                    // disimpan, jadi provinsi besar tetap dianggap "seluruh provinsi" bila
                    // hanya kurang 1 kabupaten/kota.
                    var isLargeProvince = provIds.length >= 10;
                    var allSelected = selectedInProv > 0 && (
                        selectedInProv === provIds.length ||
                        (isLargeProvince && selectedInProv >= provIds.length - 1)
                    );
                    if (allSelected && refinedIds.indexOf(matchedProv) === -1) {
                        refinedIds.push(matchedProv); // Pakai nama provinsi sebagai value
                    } else if (!allSelected) {
                        refinedIds.push(id); // Pakai id_lokasi
                    }
                } else {
                    refinedIds.push(id);
                }
            });
            selectedLokasiIds = refinedIds;
        }
        const selectedPersonil = await loadSelectedPersonil(req.params.id);
        // Render awal: hanya pejabat yang sesuai dinas pekerjaan (sumber sama dengan
        // /dinas/pejabat: relasi manual + riwayat pekerjaan) + pejabat tersimpan,
        // supaya dropdown tidak sempat menampilkan seluruh pejabat sebelum filter AJAX jalan.
        let pejabatSesuaiDinas = rows[0].id_dinas
            ? await listPejabatByDinas(rows[0].id_dinas)
            : master.pejabat;
        if (rows[0].id_pejabat && !pejabatSesuaiDinas.some(p => String(p.id) === String(rows[0].id_pejabat))) {
            const savedPejabat = master.pejabat.find(p => String(p.id) === String(rows[0].id_pejabat));
            if (savedPejabat) pejabatSesuaiDinas = pejabatSesuaiDinas.concat([savedPejabat]);
        }
        res.render('pages/pekerjaan/form', {
            title: 'Edit Pekerjaan',
            pekerjaan: rows[0],
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            pejabat: pejabatSesuaiDinas,
            personil: master.personil,
            sumberDana: master.sumberDana,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            selectedSubKlasifikasi: selectedSubKlasifikasi,
            selectedMitraIds: selectedMitraIds,
            lokasiRows: master.lokasiRows,
            selectedLokasiIds: selectedLokasiIds,
            selectedPersonil: selectedPersonil,
            error: null
        });
    } catch (err) {
        res.redirect('/pekerjaan');
    }
});

// Update
router.post('/edit/:id', isAuthenticated, uploadFiles, async (req, res) => {
    const { nama, id_dinas, id_pejabat, nilai, sumber_dana, id_perusahaan, no_kontrak, no_buku, tgl_kontrak, tgl_selesai, uraian, lokasi_type, ijin_usaha, is_checked_admin } = req.body;
    const subKlasifikasi = asArray(req.body.sub_klasifikasi);
    const lokasi = asArray(req.body.lokasi);
    try {
        cekReferensiTerkirim(req);
        const [existing] = await db.query('SELECT * FROM pekerjaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (existing.length === 0) return res.redirect('/pekerjaan');
        const old = existing[0];

        const up = uploadedFiles(req);
        const idPerusahaanFinal = await resolvePerusahaanId(id_perusahaan);
        // No. buku hanya diisi bila pengguna menekan tombol "Isi Otomatis".
        // Jika kosong, biarkan kosong (null).
        const noBukuFinal = (no_buku || '').trim() || null;

        await db.query(
            `UPDATE pekerjaan SET
                nama=?, id_dinas=?, id_pejabat=?, nilai=?, sumber_dana=?, id_perusahaan=?, no_kontrak=?, no_buku=?,
                tgl_kontrak=?, tgl_selesai=?, uraian=?, lokasi_type=?,
                ijin_usaha=?, is_checked_admin=?,
                kontrak=?, referensi_perusahaan=?, bast=?, setor_pajak=?, bukti_potong=?
             WHERE id=?`,
            [
                nama,
                id_dinas || null,
                id_pejabat || null,
                nilai || null,
                sumber_dana || null,
                idPerusahaanFinal,
                no_kontrak || null,
                noBukuFinal,
                tgl_kontrak || null,
                tgl_selesai || null,
                sanitizeUraian(uraian),
                lokasi_type || 'provinsi',
                ijin_usaha || null,
                is_checked_admin ? 1 : 0,
                up.kontrak || old.kontrak,
                up.referensi_perusahaan || old.referensi_perusahaan,
                up.bast || old.bast,
                up.setor_pajak || old.setor_pajak,
                up.bukti_potong || old.bukti_potong,
                req.params.id
            ]
        );

        // Hapus file lama yang diganti
        UPLOAD_FIELDS.forEach(f => {
            if (up[f] && old[f]) {
                const filePath = path.join(__dirname, '..', 'public', 'uploads', old[f]);
                if (fs.existsSync(filePath)) {
                    try { fs.unlinkSync(filePath); } catch (e) {}
                }
            }
        });

        await saveSubKlasifikasi(req.params.id, subKlasifikasi);
        await saveMitraKerja(req.params.id, asArray(req.body['mitra_kerja']));
        await saveLokasi(req.params.id, lokasi);
        // Simpan personil (dengan upload referensi)
        var personilReferensi = {};
        if (req.files && req.files.personil_referensi) {
            // Selaraskan file referensi ke baris personil memakai penanda per-baris dari form
            const markers = asArray(req.body.personil_referensi_marker);
            let fileIdx = 0;
            markers.forEach(function(m, i) {
                if (m === '1' && req.files.personil_referensi[fileIdx]) {
                    personilReferensi[i] = req.files.personil_referensi[fileIdx++].filename;
                }
            });
        }
        await savePersonil(req.params.id, req.body, personilReferensi);
        res.redirect('/pekerjaan');
    } catch (err) {
        deleteUploadedFiles(uploadedFiles(req));
        const [rows] = await db.query('SELECT * FROM pekerjaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        const master = await loadMasterData();
        const selectedPersonil = await loadSelectedPersonil(req.params.id);
        res.render('pages/pekerjaan/form', {
            title: 'Edit Pekerjaan',
            pekerjaan: rows[0] || { id: req.params.id, ...req.body },
            dinas: master.dinas,
            perusahaan: master.perusahaan,
            pejabat: master.pejabat,
            personil: master.personil,
            sumberDana: master.sumberDana,
            subKlasifikasi: master.subKlasifikasi,
            subKlasifikasiOptions: master.subKlasifikasiOptions,
            selectedSubKlasifikasi: subKlasifikasi,
            lokasiRows: master.lokasiRows,
            selectedLokasiIds: lokasi,
            selectedPersonil: selectedPersonil,
            error: err.message
        });
    }
});

// Delete
router.get('/hapus/:id', isAuthenticated, async (req, res) => {
    try {
        // Soft delete: data tetap tersimpan, file tidak dihapus
        await db.query('UPDATE pekerjaan SET deleted_at = NOW() WHERE id = ?', [req.params.id]);
        await db.query('UPDATE pekerjaan_sub_klasifikasi SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL', [req.params.id]);
        await db.query('UPDATE pekerjaan_lokasi SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL', [req.params.id]);
        await db.query('UPDATE pekerjaan_personil SET deleted_at = NOW() WHERE id_pekerjaan = ? AND deleted_at IS NULL', [req.params.id]);
        res.redirect('/pekerjaan');
    } catch (err) {
        res.redirect('/pekerjaan');
    }
});

// Download berkas per field
router.get('/download/:id/:field', isAuthenticated, async (req, res) => {
    const field = req.params.field;
    if (!UPLOAD_FIELDS.includes(field)) return res.redirect('/pekerjaan');
    try {
        const [rows] = await db.query('SELECT ' + field + ' FROM pekerjaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0][field]) {
            const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0][field]);
            res.download(filePath);
        } else {
            res.redirect('/pekerjaan');
        }
    } catch (err) {
        res.redirect('/pekerjaan');
    }
});

// Hapus berkas per field
router.get('/delete-file/:id/:field', isAuthenticated, async (req, res) => {
    const field = req.params.field;
    if (!UPLOAD_FIELDS.includes(field)) return res.status(400).send('Field tidak valid');
    try {
        const [rows] = await db.query('SELECT ' + field + ' FROM pekerjaan WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (rows[0] && rows[0][field]) {
            const fileName = rows[0][field];
            const filePath = path.join(__dirname, '..', 'public', 'uploads', fileName);
            
            // Update database
            await db.query('UPDATE pekerjaan SET ' + field + ' = NULL WHERE id = ?', [req.params.id]);
            
            // Hapus file fisik jika ada
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            
            res.json({ success: true });
        } else {
            res.status(404).json({ error: 'File tidak ditemukan' });
        }
    } catch (err) {
        console.error('Delete file error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Download referensi personil (administrator only)
router.get('/download-personil/:id', isAdministrator, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT referensi FROM pekerjaan_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (!rows[0] || !rows[0].referensi) {
            return res.status(404).send('File referensi tidak ditemukan.');
        }
        const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].referensi);
        if (!fs.existsSync(filePath)) {
            return res.status(404).send('File referensi tidak ditemukan di server: ' + rows[0].referensi);
        }
        res.download(filePath, rows[0].referensi, (err) => {
            if (err && !res.headersSent) {
                res.status(500).send('Gagal download referensi: ' + err.message);
            }
        });
    } catch (err) {
        res.status(500).send('Gagal download referensi: ' + err.message);
    }
});

// View referensi personil (administrator & editor; user tidak bisa)
router.get('/view-personil/:id', (req, res, next) => {
    const posisi = req.session.user ? req.session.user.posisi : null;
    if (posisi === 'administrator' || posisi === 'editor') return next();
    return res.status(403).send('Akses ditolak.');
}, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT referensi FROM pekerjaan_personil WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
        if (!rows[0] || !rows[0].referensi) {
            return res.status(404).send('File referensi tidak ditemukan.');
        }
        const filePath = path.join(__dirname, '..', 'public', 'uploads', rows[0].referensi);
        if (!fs.existsSync(filePath)) {
            return res.status(404).send('File referensi tidak ditemukan di server: ' + rows[0].referensi);
        }
        res.sendFile(filePath);
    } catch (err) {
        res.status(500).send('Gagal menampilkan referensi: ' + err.message);
    }
});

// API: Get kabupaten_kota by selected provinsi
router.get('/api/lokasi/kabupaten', isAuthenticated, async (req, res) => {
    try {
        // Handle both array and comma-separated string
        var provinsiList = [];
        if (req.query.provinsi) {
            if (Array.isArray(req.query.provinsi)) {
                provinsiList = req.query.provinsi;
            } else {
                provinsiList = req.query.provinsi.split(',');
            }
        }
        provinsiList = provinsiList.filter(function(p) { return p && p.trim(); });
        if (provinsiList.length === 0) return res.json([]);
        const placeholders = provinsiList.map(() => '?').join(',');
        const [rows] = await db.query(
            `SELECT DISTINCT kabupaten_kota FROM lokasi WHERE provinsi IN (${placeholders}) ORDER BY kabupaten_kota ASC`,
            provinsiList
        );
        res.json(rows.map(r => r.kabupaten_kota));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// Cover "URAIAN PENGALAMAN KERJA SEJENIS" (desain mengikuti Excel)
// - A4, margin atas/bawah 2,5 cm, lebar tabel = lebar Excel (skala 100%, di tengah halaman)
// - Semua sel wrap text, tinggi baris dihitung otomatis
// - Kalau isi terlalu panjang untuk satu halaman, ukuran font diperkecil bertahap
// - HRV: Tahoma 10 pt, 7 kolom A..G persis template Uraian_Pengalaman_HRV.xlsx
// - TJD: Arial Narrow 12 pt, 7 kolom A..G persis template Uraian_Pengalaman_TJD.xlsx
// ============================================================
const COVER = {
    pageW: 595.28,
    pageH: 841.89,
    margin: 2.5 * 72 / 2.54,                 // 2,5 cm
    colRatio: [32, 24, 175, 19, 270, 52, 89],   // kolom A..G persis template Excel HRV & TJD (lebar 3,86 / 2,6 / 24,29 / 2 / 37,86 / 6,71 / 12 -> piksel)
    padX: 3,
    padY: 2.5,
    lineW: 0.5,
    fontSizes: [10, 9.5, 9, 8.5, 8, 7.5, 7],                                   // Helvetica
    fontSizesNarrow: [12, 11.5, 11, 10.5, 10, 9.5, 9, 8.5, 8, 7.5, 7]          // Arial Narrow (mulai 12 pt)
};

const _charSetCache = new WeakMap();
function coverSanitize(text, font) {
    let set = _charSetCache.get(font);
    if (!set) {
        set = new Set(font.getCharacterSet());
        _charSetCache.set(font, set);
    }
    let out = '';
    for (const ch of String(text == null ? '' : text).replace(/\t/g, ' ').replace(/\u00A0/g, ' ')) {
        if (ch === '\n' || ch === '\r' || set.has(ch.codePointAt(0))) out += ch;
        else out += '?';
    }
    return out;
}

// Wrap text per paragraf (\n dipertahankan), kata yang lebih lebar dari sel dipecah
function coverWrapText(text, font, size, maxW) {
    const out = [];
    for (const para of coverSanitize(text, font).split(/\r?\n/)) {
        const words = para.trim().split(/\s+/).filter(Boolean);
        if (!words.length) { out.push(''); continue; }
        let line = '';
        for (let word of words) {
            while (font.widthOfTextAtSize(word, size) > maxW && word.length > 1) {
                let i = 1;
                while (i < word.length && font.widthOfTextAtSize(word.slice(0, i + 1), size) <= maxW) i++;
                if (line) { out.push(line); line = ''; }
                out.push(word.slice(0, i));
                word = word.slice(i);
            }
            if (!word) continue;
            const test = line ? line + ' ' + word : word;
            if (font.widthOfTextAtSize(test, size) <= maxW) line = test;
            else { out.push(line); line = word; }
        }
        out.push(line);
    }
    return out;
}

function coverFmtNum(n) {
    const v = typeof n === 'number' ? n : (n === '-' || n == null || n === '' ? NaN : parseFloat(n));
    if (isNaN(v)) return String(n == null || n === '' ? '-' : n);
    // Jika integer, pakai ,00; jika desimal, format tetap
    return (v % 1 === 0 ? v.toFixed(2) : v.toFixed(2)).replace('.', ',');
}

// Susunan sel cover HRV: 7 kolom A..G persis template Uraian_Pengalaman_HRV.xlsx
// (0=A no, 1=B nomor/awal label, 2=C label, 3=D ":", 4=E isi, 5=F angka, 6=G satuan)
function coverBuildCellsHrv(d) {
    const cells = [];
    const add = (r1, c1, r2, c2, text, border, align, extra) =>
        cells.push(Object.assign({ r1, c1, r2, c2, text: String(text == null ? '' : text), border, align }, extra || {}));
    let r = 0;

    const simple = (no, label, value) => {
        add(r, 0, r, 0, no, 'LRTB', 'center');
        add(r, 1, r, 2, label, 'LRTB');
        add(r, 3, r, 3, ':', 'LRTB', 'center');
        add(r, 4, r, 6, value, 'LRTB');
        r++;
    };
    simple(1, 'Pengguna Jasa', d.penggunaJasa);
    simple(2, 'Lokasi Proyek', d.lokasi);
    simple(3, 'Nilai Kontrak', d.nilai);
    simple(4, 'No. Kontrak', d.noKontrak);
    simple(5, 'Periode', d.periode);

    // 6. Perusahaan utama (label tanpa garis horizontal antar baris, seperti Excel)
    add(r, 0, r + 4, 0, 6, 'LRTB', 'center');
    [['Nama Perusahaan Utama', d.perusahaan, 'LRT'], ['Alamat', d.alamat, 'LR'], ['Negara Asal', d.negara, 'LR']].forEach(function (x) {
        add(r, 1, r, 2, x[0], x[2]);
        add(r, 3, r, 3, ':', 'LRTB', 'center');
        add(r, 4, r, 6, x[1], 'LRTB');
        r++;
    });
    const totalOB = d.personil
        .filter(p => (p.jenis || 'ahli') === 'ahli')
        .reduce((s, p) => s + (parseFloat(p.orangBulan) || 0), 0);
    add(r, 1, r + 1, 2, 'Jumlah Tenaga Ahli', 'LRB');
    add(r, 3, r + 1, 3, ':', 'LRTB', 'center');
    add(r, 4, r, 4, 'Tenaga Ahli Asing', 'LRTB');
    add(r, 5, r, 5, coverFmtNum(d.omAsing), 'LRTB', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'LRTB'); r++;
    add(r, 4, r, 4, 'Tenaga Ahli Indonesia', 'LRTB');
    add(r, 5, r, 5, coverFmtNum(totalOB), 'LRTB', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'LRTB'); r++;

    // 7. Perusahaan mitra kerja
    add(r, 0, r + 3, 0, 7, 'LRTB', 'center');
    add(r, 1, r + 3, 2, 'Perusahaan Mitra Kerja', 'LRTB');
    add(r, 3, r + 3, 3, ':', 'LRTB', 'center');
    add(r, 4, r, 6, d.mitra.nama, 'LRTB'); r++;
    add(r, 4, r, 6, 'Jumlah Tenaga Ahli', 'LRTB', 'center'); r++;
    add(r, 4, r, 4, 'Asing', 'LRTB');
    add(r, 5, r, 5, coverFmtNum(d.mitra.asing), 'LRTB', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'LRTB'); r++;
    add(r, 4, r, 4, 'Indonesia', 'LRTB');
    add(r, 5, r, 5, coverFmtNum(d.mitra.indonesia), 'LRTB', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'LRTB'); r++;

    // 8. Tenaga ahli yang terlibat (nomor di kolom B, posisi di kolom C, kolom D kosong bergaris)
    const list = d.personil.length ? urutkanTeamLeader(d.personil) : [{ posisi: '-', keahlian: '-', orangBulan: '-' }];   // Team Leader / Ketua Tim selalu di atas
    add(r, 0, r + list.length + 1, 0, 8, 'LRTB', 'center');
    add(r, 1, r, 2, 'Tenaga Ahli yang Terlibat', 'LRTB');
    add(r, 3, r, 3, ':', 'LRTB', 'center');
    add(r, 4, r, 6, '', 'LRTB'); r++;
    add(r, 1, r, 2, 'Posisi', 'LRTB', 'center');
    add(r, 3, r, 3, '', 'LRTB');
    add(r, 4, r, 4, 'Keahlian', 'LRTB', 'center');
    add(r, 5, r, 6, 'Jumlah Orang Bulan', 'LRTB', 'center'); r++;
    list.forEach(function (p, i) {
        const posisi = String(p.posisi == null ? '-' : p.posisi);
        const m = posisi.match(/^\s*(\d+|[a-z])\s*\.\s*(.+)$/i);   // sudah ada nomor di teks posisi
        const no = m ? m[1] + '.' : (posisi === '-' ? '' : (i + 1) + '.');
        add(r, 1, r, 1, no, 'LTB', 'center');
        add(r, 2, r, 2, m ? m[2] : posisi, 'RTB');
        add(r, 3, r, 3, '', 'LRTB');
        add(r, 4, r, 4, p.keahlian, 'LRTB', 'center');
        add(r, 5, r, 5, coverFmtNum(p.orangBulan), 'LRTB', 'center');
        add(r, 6, r, 6, 'Orang Bulan', 'LRTB'); r++;
    });

    // 9. Uraian pekerjaan: judul, lalu daftar bernomor (nomor kolom B rata tengah, teks kolom C:G)
    add(r, 0, r + 1, 0, 9, 'LRTB', 'center');
    add(r, 1, r, 6, 'Uraian Pekerjaan :', 'LRT'); r++;
    const marker = /^(?:[\u2022\u00B7*\-\u2013]|\d+\s*[.)]|[a-z]\s*[.)])\s*/i;
    const lines = stripHtmlText(d.uraian).split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    let numCounter = 0;
    const listItems = lines.map((t) => {
      if (marker.test(t)) {
        return { num: '', text: t };
      } else {
        return { num: (++numCounter) + '.', text: t };
      }
    });
    add(r, 1, r, 6, '', 'RB', 'left', { list: listItems }); r++;

    return { cells: cells, rows: r };
}

// Susunan sel cover Tumbuh Jaya Desain: 7 kolom A..G persis template Uraian_Pengalaman_TJD.xlsx
// Hanya garis horizontal per blok (tanpa garis vertikal antar kolom), nomor huruf a., b., ...
function coverBuildCellsTjd(d) {
    const cells = [];
    const add = (r1, c1, r2, c2, text, border, align, extra) =>
        cells.push(Object.assign({ r1, c1, r2, c2, text: String(text == null ? '' : text), border, align }, extra || {}));
    const huruf = i => String.fromCharCode(97 + (i % 26)) + '.';
    let r = 0;

    const simple = (no, label, value) => {
        add(r, 0, r, 0, no, 'LTB', 'center');
        add(r, 1, r, 2, label, 'TB');
        add(r, 3, r, 3, ':', 'TB', 'center');
        add(r, 4, r, 6, value, 'RTB');
        r++;
    };
    simple(1, 'Pengguna Jasa', d.penggunaJasa);
    simple(2, 'Lokasi Proyek', d.lokasi);
    simple(3, 'Nilai Kontrak', d.nilai);
    simple(4, 'No. Kontrak', d.noKontrak);
    simple(5, 'Periode', d.periode);

    // 6. Perusahaan utama
    add(r, 0, r + 4, 0, 6, 'LTB', 'center');
    [['Nama Perusahaan Utama', d.perusahaan, 'T', 'RT'], ['Alamat', d.alamat, '', 'R'], ['Negara Asal', d.negara, '', 'R']].forEach(function (x) {
        add(r, 1, r, 2, x[0], x[2]);
        add(r, 3, r, 3, ':', x[2], 'center');
        add(r, 4, r, 6, x[1], x[3]);
        r++;
    });
    const totalOB = d.personil
        .filter(p => (p.jenis || 'ahli') === 'ahli')
        .reduce((s, p) => s + (parseFloat(p.orangBulan) || 0), 0);
    add(r, 1, r + 1, 2, 'Jumlah Tenaga Ahli', 'B');
    add(r, 3, r + 1, 3, ':', 'B', 'center');
    add(r, 4, r, 4, 'Tenaga Ahli Asing', '');
    add(r, 5, r, 5, coverFmtNum(d.omAsing), '', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'R'); r++;
    add(r, 4, r, 4, 'Tenaga Ahli Indonesia', 'B');
    add(r, 5, r, 5, coverFmtNum(totalOB), 'B', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'RB'); r++;

    // 7. Perusahaan mitra kerja
    add(r, 0, r + 3, 0, 7, 'LTB', 'center');
    add(r, 1, r + 3, 2, 'Perusahaan Mitra Kerja', 'TB');
    add(r, 3, r + 3, 3, ':', 'TB', 'center');
    add(r, 4, r, 6, d.mitra.nama, 'RT'); r++;
    add(r, 4, r, 6, 'Jumlah Tenaga Ahli', 'R', 'center'); r++;
    add(r, 4, r, 4, 'Asing', '');
    add(r, 5, r, 5, coverFmtNum(d.mitra.asing), '', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'R'); r++;
    add(r, 4, r, 4, 'Indonesia', '');
    add(r, 5, r, 5, coverFmtNum(d.mitra.indonesia), '', 'center');
    add(r, 6, r, 6, 'Orang Bulan', 'R'); r++;

    // 8. Tenaga ahli yang terlibat (huruf di kolom B, posisi di kolom C)
    const list = d.personil.length ? urutkanTeamLeader(d.personil) : [{ posisi: '-', keahlian: '-', orangBulan: '-' }];   // Team Leader / Ketua Tim selalu di atas
    add(r, 0, r + list.length + 1, 0, 8, 'LTB', 'center');
    add(r, 1, r, 2, 'Tenaga Ahli yang Terlibat', 'T');
    add(r, 3, r, 3, ':', 'T', 'center');
    add(r, 4, r, 6, '', 'RT'); r++;
    add(r, 1, r, 2, 'Posisi', '', 'center');
    add(r, 4, r, 4, 'Keahlian', '', 'center');
    add(r, 5, r, 6, 'Jumlah Orang Bulan', 'R', 'center'); r++;
    list.forEach(function (p, i) {
        const last = i === list.length - 1;
        const bb = last ? 'B' : '';
        const posisi = String(p.posisi == null ? '-' : p.posisi);
        const m = posisi.match(/^\s*(\d+|[a-z])\s*\.\s*(.+)$/i);   // sudah ada nomor/huruf di teks posisi
        const no = m ? m[1] + '.' : (posisi === '-' ? '' : huruf(i));
        add(r, 1, r, 1, no, bb, 'center');
        add(r, 2, r, 2, m ? m[2] : posisi, bb);
        if (last) add(r, 3, r, 3, '', 'B');
        add(r, 4, r, 4, p.keahlian, bb, 'center');
        add(r, 5, r, 5, coverFmtNum(p.orangBulan), bb, 'center');
        add(r, 6, r, 6, 'Orang Bulan', last ? 'RB' : 'R'); r++;
    });

    // 9. Uraian pekerjaan: judul, lalu daftar a., b., ... (huruf kolom B rata tengah, teks kolom C:G)
    add(r, 0, r + 1, 0, 9, 'LTB', 'center');
    add(r, 1, r, 6, 'Uraian Pekerjaan :', 'RT'); r++;
    const marker = /^(?:[\u2022\u00B7*\-\u2013]|\d+\s*[.)]|[a-z]\s*[.)])\s*/i;
    const lines = stripHtmlText(d.uraian).split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    let letterCounter = 0;
    const listItems = lines.map((t) => {
      if (marker.test(t)) {
        return { num: '', text: t };
      } else {
        return { num: huruf(letterCounter++), text: t };
      }
    });
    add(r, 1, r, 6, '', 'RB', 'left', { list: listItems }); r++;

    return { cells: cells, rows: r };
}

const COVER_BAR_H = 15.75;   // tinggi bar hitam di atas & di bawah tabel (format Tumbuh Jaya Desain; = tinggi baris default Excel)

function coverLayout(d, fonts, size) {
    const C = COVER;
    const tjd = d.format === 'tjd';
    const ratio = C.colRatio;
    // HRV: lebar tabel = lebar template Excel pada skala 100% (piksel x 0,75 pt), di tengah halaman,
    // supaya Tahoma 10 pt (HRV) / Arial Narrow 12 pt (TJD) muat seperti di Excel.
    const marginX = (C.pageW - ratio.reduce((a, b) => a + b, 0) * 0.75) / 2;
    const contentW = C.pageW - marginX * 2;
    const k = contentW / ratio.reduce((a, b) => a + b, 0);
    const colW = ratio.map(w => w * k);
    const colX = colW.map((w, i) => marginX + colW.slice(0, i).reduce((a, b) => a + b, 0));
    // HRV (Tahoma): tinggi baris 1 baris = 15 pt pada 10 pt, seperti Excel
    // TJD (Arial Narrow 12): tinggi baris 15,75 pt per baris teks, seperti Excel
    const lineH = tjd ? size * 1.3125 : size * 1.2;
    const padY = tjd ? 0 : size * 0.15;
    const minRowH = lineH + padY * 2;

    const built = tjd ? coverBuildCellsTjd(d) : coverBuildCellsHrv(d);
    const cells = built.cells;
    const rowH = Array(built.rows).fill(minRowH);
    cells.forEach(function (c) {
        const spanW = colW.slice(c.c1, c.c2 + 1).reduce((a, b) => a + b, 0);
        if (c.list) {
            // daftar bernomor: nomor di kolom pertama sel, teks di sisa lebar (hanging indent)
            const textW = spanW - colW[c.c1] - C.padX * 2;
            c.lines = []; c.numLines = [];
            c.list.forEach(function (it) {
                coverWrapText(it.text, fonts.regular, size, textW).forEach(function (t, j) {
                    c.lines.push(t);
                    c.numLines.push(j === 0 ? it.num : '');
                });
            });
        } else {
            c.lines = coverWrapText(c.text, fonts.regular, size, spanW - C.padX * 2);
        }
        c.need = c.lines.length * lineH + padY * 2;
    });
    cells.forEach(c => { if (c.r1 === c.r2) rowH[c.r1] = Math.max(rowH[c.r1], c.need); });
    cells.forEach(function (c) {
        if (c.r1 === c.r2) return;
        const have = rowH.slice(c.r1, c.r2 + 1).reduce((a, b) => a + b, 0);
        if (c.need > have) rowH[c.r2] += c.need - have;
    });

    const titleLines = coverWrapText(d.nama || '-', fonts.bold, size, contentW);
    // HRV : 1 judul, 1 kosong, nama pekerjaan, 1 kosong (sama dengan baris 1-4 di Excel)
    // TJD : 1 judul, 1 kosong, "Pekerjaan :", nama pekerjaan, 1 kosong, lalu bar hitam
    const headerH = tjd
        ? (1 + 1 + 1 + titleLines.length + 1) * lineH + COVER_BAR_H
        : (1 + 1 + titleLines.length + 1) * lineH;
    const tableH = rowH.reduce((a, b) => a + b, 0);
    const footerH = tjd ? COVER_BAR_H : 0;
    return { size, lineH, padY, marginX, colW, colX, contentW, cells, rowH, titleLines, headerH, tableH, footerH,
             fits: headerH + tableH + footerH <= C.pageH - C.margin * 2 };
}

function drawCoverPage(doc, fonts, d) {
    const C = COVER;
    const tjd = d.format === 'tjd';
    let L = null;
    for (const size of (fonts.narrow ? C.fontSizesNarrow : C.fontSizes)) {
        L = coverLayout(d, fonts, size);
        if (L.fits) break;
    }
    if (!L.fits) console.warn('Cover melebihi satu halaman walau font sudah dikecilkan:', d.nama);

    const page = doc.addPage([C.pageW, C.pageH]);
    const black = rgb(0, 0, 0);
    let y = C.pageH - C.margin;

    const centered = function (lines, font) {
        lines.forEach(function (t) {
            const w = font.widthOfTextAtSize(t, L.size);
            page.drawText(t, { x: L.marginX + (L.contentW - w) / 2, y: y - L.size, size: L.size, font: font, color: black });
            y -= L.lineH;
        });
    };
    const leftAligned = function (lines, font) {
        lines.forEach(function (t) {
            page.drawText(t, { x: L.marginX, y: y - L.size, size: L.size, font: font, color: black });
            y -= L.lineH;
        });
    };

    if (tjd) {
        leftAligned(['Uraian Pengalaman Perusahaan'], fonts.bold);
        y -= L.lineH;
        leftAligned(['Pekerjaan :'], fonts.bold);
        leftAligned(L.titleLines, fonts.bold);
        y -= L.lineH;
        page.drawRectangle({ x: L.marginX, y: y - COVER_BAR_H, width: L.contentW, height: COVER_BAR_H, color: black });
        y -= COVER_BAR_H;
    } else {
        centered(['Uraian Pengalaman Perusahaan'], fonts.bold);
        y -= L.lineH;
        y -= L.lineH;
        centered(L.titleLines, fonts.bold);
        y -= L.lineH;
    }

    const rowTop = L.rowH.map((h, i) => y - L.rowH.slice(0, i).reduce((a, b) => a + b, 0));
    const line = (x1, y1, x2, y2) =>
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: C.lineW, color: black });

    L.cells.forEach(function (c) {
        const x = L.colX[c.c1];
        const top = rowTop[c.r1];
        const w = L.colW.slice(c.c1, c.c2 + 1).reduce((a, b) => a + b, 0);
        const h = L.rowH.slice(c.r1, c.r2 + 1).reduce((a, b) => a + b, 0);
        const bottom = top - h;
        const b = c.border == null ? 'LRTB' : c.border;
        if (b.indexOf('L') >= 0) line(x, top, x, bottom);
        if (b.indexOf('R') >= 0) line(x + w, top, x + w, bottom);
        if (b.indexOf('T') >= 0) line(x, top, x + w, top);
        if (b.indexOf('B') >= 0) line(x, bottom, x + w, bottom);

        const textX = c.list ? x + L.colW[c.c1] + C.padX : x + C.padX;
        c.lines.forEach(function (t, i) {
            const ty = top - L.padY - (L.lineH - L.size) / 2 - L.size * 0.8 - i * L.lineH;
            if (c.list && c.numLines[i]) {   // nomor rata tengah di kolom pertama sel
                const nw = fonts.regular.widthOfTextAtSize(c.numLines[i], L.size);
                page.drawText(c.numLines[i], { x: x + (L.colW[c.c1] - nw) / 2, y: ty, size: L.size, font: fonts.regular, color: black });
            }
            if (!t) return;
            const tw = fonts.regular.widthOfTextAtSize(t, L.size);
            const tx = c.align === 'center' ? x + (w - tw) / 2 : textX;
            page.drawText(t, { x: tx, y: ty, size: L.size, font: fonts.regular, color: black });
        });
    });

    if (tjd) {   // bar hitam penutup di bawah tabel
        page.drawRectangle({ x: L.marginX, y: y - L.tableH - COVER_BAR_H, width: L.contentW, height: COVER_BAR_H, color: black });
    }
    return page;
}

// Tahun dari nilai tanggal (Date atau string "YYYY-MM-DD" / "dd-mm-yyyy"); null jika tidak valid
function tahunDariTanggal(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v.getFullYear();
    const m = String(v).match(/(\d{4})/);
    return m ? parseInt(m[1], 10) : null;
}

// Pilih alamat perusahaan yang sesuai tahun dari riwayat (perusahaan_alamat).
// rows terurut tahun ASC: dipakai alamat dengan tahun terbesar yang <= tahun pekerjaan
// (alamat berlaku sejak tahun tsb). Jika pekerjaan lebih lama dari semua riwayat,
// dipakai alamat paling awal. Jika tgl_kontrak kosong, dipakai alamat terbaru.
function pilihAlamatPerTahun(rows, tahun) {
    if (!rows || rows.length === 0) return null;
    if (!tahun) return rows[rows.length - 1].alamat;
    let pick = null;
    rows.forEach(r => { if (Number(r.tahun) <= tahun) pick = r; });
    return (pick || rows[0]).alamat;
}

// Font Arial Narrow untuk cover Tumbuh Jaya Desain.
// Arial Narrow berlisensi (tidak bisa disertakan di sini): salin file TTF-nya ke folder fonts/
// (di samping folder routes/), atau atur lewat env FONT_NARROW_REGULAR & FONT_NARROW_BOLD.
//   Windows : C:\Windows\Fonts\ARIALN.TTF  (regular)  dan  ARIALNB.TTF (bold)
// Alternatif gratis yang ukurannya sama: LiberationSansNarrow-Regular.ttf / -Bold.ttf
const NARROW_FONT_FILES = {
    regular: [process.env.FONT_NARROW_REGULAR, 'ARIALN.TTF', 'arialn.ttf', 'LiberationSansNarrow-Regular.ttf'],
    bold: [process.env.FONT_NARROW_BOLD, 'ARIALNB.TTF', 'arialnb.ttf', 'LiberationSansNarrow-Bold.ttf']
};

function findNarrowFont(candidates) {
    for (const f of candidates) {
        if (!f) continue;
        const full = path.isAbsolute(f) ? f : path.join(__dirname, '..', 'fonts', f);
        if (fs.existsSync(full)) return full;
    }
    return null;
}

// Mengembalikan { regular, bold, narrow: true } atau null jika font/fontkit belum tersedia
async function loadNarrowFonts(doc) {
    try {
        const regPath = findNarrowFont(NARROW_FONT_FILES.regular);
        const boldPath = findNarrowFont(NARROW_FONT_FILES.bold);
        if (!regPath || !boldPath) {
            console.warn('Font Arial Narrow tidak ditemukan di folder fonts/, memakai Helvetica.');
            return null;
        }
        doc.registerFontkit(require('@pdf-lib/fontkit'));   // npm install @pdf-lib/fontkit
        return {
            regular: await doc.embedFont(fs.readFileSync(regPath), { subset: true }),
            bold: await doc.embedFont(fs.readFileSync(boldPath), { subset: true }),
            narrow: true
        };
    } catch (err) {
        console.warn('Gagal memuat font Arial Narrow, memakai Helvetica:', err.message);
        return null;
    }
}

// Font Tahoma 10 pt untuk cover HRV (sesuai template Excel).
// Tahoma berlisensi Microsoft (tidak bisa disertakan di sini): salin tahoma.ttf & tahomabd.ttf
// ke folder fonts/ (di samping folder routes/), atau atur env FONT_TAHOMA_REGULAR & FONT_TAHOMA_BOLD.
// Di server Windows otomatis dibaca dari C:\Windows\Fonts. Jika tidak ketemu, cover memakai Helvetica.
const TAHOMA_FONT_FILES = {
    regular: [process.env.FONT_TAHOMA_REGULAR, 'tahoma.ttf', 'TAHOMA.TTF', path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'tahoma.ttf')],
    bold: [process.env.FONT_TAHOMA_BOLD, 'tahomabd.ttf', 'TAHOMABD.TTF', path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'tahomabd.ttf')]
};

// Mengembalikan { regular, bold, tahoma: true } atau null jika font/fontkit belum tersedia
async function loadTahomaFonts(doc) {
    try {
        const regPath = findNarrowFont(TAHOMA_FONT_FILES.regular);
        const boldPath = findNarrowFont(TAHOMA_FONT_FILES.bold);
        if (!regPath || !boldPath) {
            console.warn('Font Tahoma tidak ditemukan (fonts/tahoma.ttf & tahomabd.ttf), cover HRV memakai Helvetica.');
            return null;
        }
        doc.registerFontkit(require('@pdf-lib/fontkit'));   // npm install @pdf-lib/fontkit
        return {
            regular: await doc.embedFont(fs.readFileSync(regPath), { subset: true }),
            bold: await doc.embedFont(fs.readFileSync(boldPath), { subset: true }),
            tahoma: true
        };
    } catch (err) {
        console.warn('Gagal memuat font Tahoma, cover HRV memakai Helvetica:', err.message);
        return null;
    }
}

// Perusahaan Tumbuh Jaya Desain (CV. atau PT.) memakai format cover tersendiri
function isTumbuhJayaDesain(nama) {
    const n = String(nama || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return /^(cv|pt)\.?\s*tumbuh jaya( desain)?$/.test(n);
}

// ===== Export Excel HRV: desain mengikuti template HRV.xlsx =====
// Sheet 1 baris: header 2 tingkat + baris nomor kolom (1..17) + judul "TAHUN xxxx" + data.
// Font Aptos Narrow 11, border tipis di semua sel, tanpa gridlines, tanggal format Indonesia.
const HRV_SHEET_NAME = 'HRV_3020665';   // sama dengan template; ubah di sini bila perlu
const HRV_FONT = 'Aptos Narrow';
const HRV_STATUS_LEAD = 'Lead Firm';   // pekerjaan tanpa mitra kerja
const HRV_STATUS_MITRA = 'Member';     // pekerjaan dengan mitra kerja (ubah di sini bila istilahnya lain)
// Lebar kolom A..P persis template
const HRV_COL_WIDTHS = [5, 36.57, 45, 14.43, 36.57, 36.57, 36.57, 14.71, 17.57, 17.57, 24.71, 24.71, 17.57, 8.71, 10.14, 10.14, 10.14, 10.14, 10.14];
const HRV_FMT_ANGKA = '#,##0';
const HRV_FMT_TANGGAL = '[$-421]dd\\ mmmm\\ yyyy;@';

// Penomoran Ringkasan Lingkup Pekerjaan (kolom 3) - sama dengan "Uraian Pekerjaan" di merge-pdf.
// - HRV: 1., 2., 3., ...   - Tumbuh Jaya Desain: a., b., c., ...
// - Baris yang sudah berpenanda (bullet, "1.", "a)", dst) dibiarkan apa adanya dan tidak menaikkan penomoran.
function formatUraianBernomor(text, gayaHuruf) {
    if (!text) return '';
    const lines = String(text).split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    if (lines.length === 0) return '';

    // Pola marker sama persis dengan di merge-pdf
    const marker = /^(?:[\u2022\u00B7*\-\u2013]|\d+\s*[.)]|[a-z]\s*[.)])\s*/i;
    const huruf = i => String.fromCharCode(97 + (i % 26)) + '.';
    let counter = 0;
    return lines.map((t) => {
        if (marker.test(t)) return t;   // sudah ada marker -> lewati penomoran
        const no = gayaHuruf ? huruf(counter++) : (++counter) + '.';
        return no + ' ' + t;
    }).join('\n');
}

function buildHrvWorkbook(XLSX, rows, lokasiMap, ijinMap, mitraSet, sheetName) {
    const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const toDate = v => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d; };
    const tanggalIndo = v => { const d = toDate(v); return d ? d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear() : ''; };
    const excelSerial = v => { const d = toDate(v); return d ? Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000) : null; };
    const tahunDari = v => { const d = toDate(v); return d ? String(d.getFullYear()) : ''; };
    const adaFile = v => (v && String(v).trim() !== '') ? 'ADA' : 'TIDAK ADA';   // ADA bila ada file diupload
    const rapiNoBuku = v => String(v || '').trim().replace(/\/0+(\d+)$/, '/$1');   // "2026/01" -> "2026/1"
    const teksLokasi = list => {
        if (!list || list.length === 0) return '';
        if (list.length === 1 && list[0].provinsi === 'Republik Indonesia') return 'Republik Indonesia';
        return list.map(l => l.kabupaten_kota ? l.kabupaten_kota : ('Provinsi ' + l.provinsi)).join(', ');
    };

    // ---- susun isi ----
    const aoa = [
        ['No.', 'Nama Paket Pekerjaan', 'Ringkasan Lingkup Pekerjaan', 'Lokasi', 'Pemberi Tugas/Pengguna Jasa', '', 'Kontrak', '', 'Tanggal Selesai Menurut', '', 'Bidang/Layanan Pekerjaan', 'Status Penyedia dalam Pelaksanaan Pekerjaan', 'Tanggal Mulai', 'No.Buku', 'Kontrak', 'BA', 'Referensi', 'Pajak', 'Bukti Potong'],
        ['', '', '', '', 'Nama', 'Alamat/Telepon', 'No./Tanggal', 'Nilai (Rp)', 'Kontrak', 'BA Penyerahan', '', '', '', '', '', '', '', '', ''],
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
    ];
    const rowType = ['head', 'head', 'num'];   // jenis tiap baris untuk styling

    const grup = new Map();   // tahun kontrak, terbaru di atas (urutan sudah dari query)
    rows.forEach(r => {
        const th = tahunDari(r.tgl_kontrak) || 'TANPA TANGGAL';
        if (!grup.has(th)) grup.set(th, []);
        grup.get(th).push(r);
    });

    const merges = [];
    [[0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 1, 2], [0, 3, 1, 3], [0, 4, 0, 5], [0, 6, 0, 7], [0, 8, 0, 9],
     [0, 10, 1, 10], [0, 11, 1, 11], [0, 12, 1, 12], [0, 13, 1, 13], [0, 14, 1, 14], [0, 15, 1, 15], [0, 16, 1, 16], [0, 17, 1, 17], [0, 18, 1, 18]]
        .forEach(m => merges.push({ s: { r: m[0], c: m[1] }, e: { r: m[2], c: m[3] } }));

    grup.forEach((items, th) => {
        merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: 9 } });
        aoa.push([th === 'TANPA TANGGAL' ? th : 'TAHUN ' + th]);
        rowType.push('year');
        items.forEach((r, i) => {
            const ijin = (ijinMap.get(r.id) || []).map(x => x.label || x.nama).join(', ');
            const alamatTelp = [r.alamat_dinas, r.telp_dinas].filter(Boolean).join(' / ');
            const noTanggal = (r.no_kontrak || '') + (r.tgl_kontrak ? (r.no_kontrak ? ' ' : '') + 'Tanggal ' + tanggalIndo(r.tgl_kontrak) : '');
            const tglSelesai = excelSerial(r.tgl_selesai);
            const uraian = formatUraianBernomor(stripHtmlText(r.uraian), sheetName === 'Tumbuh Jaya Desain');
            aoa.push([
                i + 1, r.nama || '', uraian, teksLokasi(lokasiMap.get(r.id)), r.nama_dinas || '', alamatTelp, noTanggal,
                r.nilai != null ? Number(r.nilai) : '', tglSelesai, tglSelesai, ijin,
                mitraSet && mitraSet.has(r.id) ? HRV_STATUS_MITRA : HRV_STATUS_LEAD, excelSerial(r.tgl_kontrak),
                rapiNoBuku(r.no_buku), adaFile(r.kontrak), adaFile(r.bast), adaFile(r.referensi_perusahaan),
                adaFile(r.setor_pajak), adaFile(r.bukti_potong)
            ]);
            rowType.push('data');
        });
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = merges;

    // ---- styling per sel ----
    const thin = { style: 'thin', color: { rgb: '000000' } };
    const nCols = 19;
    for (let R = 0; R < aoa.length; R++) {
        const t = rowType[R];
        for (let C = 0; C < nCols; C++) {
            const addr = XLSX.utils.encode_cell({ r: R, c: C });
            const cell = ws[addr] || (ws[addr] = { t: 's', v: '' });
            const s = { font: { name: HRV_FONT, sz: 11, bold: t !== 'data' } };
            if (t === 'head' || t === 'num') {
                s.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
                s.border = { top: thin, bottom: thin, left: thin, right: thin };
            } else if (t === 'year') {
                s.alignment = { horizontal: 'left', vertical: 'center', wrapText: true };
                s.border = { top: thin, bottom: thin, left: thin, right: thin };   // border penuh
            } else {
                s.alignment = { vertical: 'top', wrapText: true };
                s.border = { top: thin, bottom: thin, left: thin, right: thin };
                if (C === 7 && typeof cell.v === 'number') { cell.z = HRV_FMT_ANGKA; }
                if ((C === 8 || C === 9 || C === 12) && typeof cell.v === 'number') { cell.z = HRV_FMT_TANGGAL; }
            }
            cell.s = s;
        }
    }
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: nCols - 1 } });
    ws['!cols'] = HRV_COL_WIDTHS.map(w => ({ width: w }));

    // ---- tinggi baris: 15pt per baris teks, minimal 30 (seperti template) ----
    ws['!rows'] = aoa.map((row, R) => {
        if (rowType[R] !== 'data') return {};
        let maks = 2;
        row.forEach((v, C) => {
            if (v == null || v === '' || typeof v === 'number') return;
            const perBaris = Math.max(4, Math.floor(HRV_COL_WIDTHS[C] * 0.95));
            const n = String(v).split('\n').reduce((a, p) => a + Math.max(1, Math.ceil(p.length / perBaris)), 0);
            if (n > maks) maks = n;
        });
        return { hpt: Math.min(15 * maks, 300) };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName || HRV_SHEET_NAME);
    return wb;
}

// Sembunyikan gridlines (xlsx-js-style tidak mendukungnya). Butuh paket jszip: npm install jszip
// Bila jszip tidak terpasang, file tetap valid — hanya gridlines yang tampil.
async function hrvHideGridlines(buf) {
    let JSZip;
    try { JSZip = require('jszip'); } catch (e) { return buf; }
    const zip = await JSZip.loadAsync(buf);
    const f = zip.file('xl/worksheets/sheet1.xml');
    if (!f) return buf;
    const xml = await f.async('string');
    zip.file('xl/worksheets/sheet1.xml', xml.replace(/<sheetView\b/, '<sheetView showGridLines="0"'));
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// Bulk download: gabungkan PDF pekerjaan terpilih menjadi SATU file PDF.
// Urutan: tahun kontrak terbaru lebih dulu, lalu no buku terkecil.
router.post('/bulk-download', isAuthenticated, async (req, res) => {
    try {
        const ids = asArray(req.body.ids).map(v => parseInt(v, 10)).filter(v => !isNaN(v));
        if (ids.length === 0) return res.status(400).send('Tidak ada pekerjaan dipilih');

        const [rows] = await db.query(`
            SELECT p.*, d.nama AS nama_dinas, pr.nama AS nama_perusahaan, pr.alamat AS alamat_perusahaan
            FROM pekerjaan p
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
            WHERE p.id IN (?) AND p.deleted_at IS NULL
            ORDER BY YEAR(p.tgl_kontrak) DESC,
                     CAST(SUBSTRING_INDEX(p.no_buku, '/', -1) AS UNSIGNED) ASC,
                     p.tgl_kontrak ASC, p.id ASC
        `, [ids]);
        if (rows.length === 0) return res.status(404).send('Pekerjaan tidak ditemukan');

        const lokasiMap = await loadLokasiDisplayBatch(rows);
        const mergedPdf = await PDFDocument.create();

        // Font: TJD memakai Arial Narrow (12 pt), lainnya Helvetica
        const fontsHrv = {
            regular: await mergedPdf.embedFont(StandardFonts.Helvetica),
            bold: await mergedPdf.embedFont(StandardFonts.HelveticaBold)
        };
        let fontsTjd = null;
        let fontsTahoma;   // undefined = belum dicoba, null = tidak tersedia

        const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
        const fmtDate = (v) => {
            if (!v) return '-';
            const d = new Date(v);
            if (isNaN(d.getTime())) return '-';
            return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear();
        };
        const fmtNum = (n) => { const [i, d] = Number(n).toFixed(2).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d; };
        const fmtLokasi = (list) => {
            if (!list || list.length === 0) return '-';
            if (list.length === 1 && list[0].provinsi === 'Republik Indonesia') return 'Republik Indonesia';
            if (list.length === 1 && !list[0].kabupaten_kota) return 'Provinsi ' + list[0].provinsi;
            return list.map(l => l.kabupaten_kota ? l.kabupaten_kota : ('Provinsi ' + l.provinsi)).join(', ');
        };

        const requestedTypes = asArray(req.body.types);
        const selectedFields = requestedTypes.length > 0
            ? requestedTypes.filter(t => ['kontrak', 'bast', 'setor_pajak', 'bukti_potong'].includes(t))
            : ['kontrak', 'bast', 'setor_pajak', 'bukti_potong'];

        for (const pekerjaan of rows) {
            // Kumpulkan dulu berkas PDF yang benar-benar ada dan sesuai pilihan types.
            // Pekerjaan tanpa dokumen ter-upload dilewati (tanpa cover).
            const pdfFiles = [];
            selectedFields.forEach(field => {
                const filename = pekerjaan[field];
                if (!filename) return;
                const filePath = path.join(__dirname, '..', 'public', 'uploads', filename);
                if (filePath.toLowerCase().endsWith('.pdf') && fs.existsSync(filePath)) {
                    pdfFiles.push(filePath);
                }
            });
            if (pdfFiles.length === 0) continue;

            pekerjaan.lokasi = lokasiMap.get(pekerjaan.id) || [];
            const tjd = isTumbuhJayaDesain(pekerjaan.nama_perusahaan);
            if (tjd && !fontsTjd) fontsTjd = await loadNarrowFonts(mergedPdf);
            if (!tjd && fontsTahoma === undefined) fontsTahoma = await loadTahomaFonts(mergedPdf);
            const fonts = (tjd ? fontsTjd : fontsTahoma) || fontsHrv;

            const [personilRows] = await db.query(`
                SELECT pp.posisi, pp.keahlian, pp.jenis, pp.keterangan, pp.jumlah_orang_bulan
                FROM pekerjaan_personil pp
                WHERE pp.id_pekerjaan = ? AND pp.deleted_at IS NULL
                ORDER BY pp.urutan ASC, pp.id ASC
            `, [pekerjaan.id]);

            const [riwayatAlamat] = await db.query(
                'SELECT tahun, alamat FROM perusahaan_alamat WHERE id_perusahaan = ? AND deleted_at IS NULL ORDER BY tahun ASC, id ASC',
                [pekerjaan.id_perusahaan]
            );
            const alamatPerusahaan = pilihAlamatPerTahun(riwayatAlamat, tahunDariTanggal(pekerjaan.tgl_kontrak)) || pekerjaan.alamat_perusahaan || '-';

            const [mitraRows] = await db.query(`
                SELECT pr.nama
                FROM pekerjaan_mitra pm
                JOIN perusahaan pr ON pm.id_perusahaan = pr.id
                WHERE pm.id_pekerjaan = ? AND pm.deleted_at IS NULL AND pr.deleted_at IS NULL
                ORDER BY pr.nama ASC
            `, [pekerjaan.id]);
            const namaMitra = mitraRows.map(m => (m.nama || '').trim()).filter(Boolean).join(', ') || '-';

            drawCoverPage(mergedPdf, fonts, {
                format: tjd ? 'tjd' : 'hrv',
                nama: pekerjaan.nama,
                penggunaJasa: pekerjaan.nama_dinas || pekerjaan.nama_perusahaan || '-',
                lokasi: fmtLokasi(pekerjaan.lokasi),
                nilai: pekerjaan.nilai ? 'Rp. ' + fmtNum(pekerjaan.nilai) : '-',
                noKontrak: pekerjaan.no_kontrak || '-',
                periode: fmtDate(pekerjaan.tgl_kontrak) + ' - ' + fmtDate(pekerjaan.tgl_selesai),
                perusahaan: pekerjaan.nama_perusahaan || '-',
                alamat: alamatPerusahaan,
                negara: 'Indonesia',
                omAsing: '-',
                mitra: { nama: namaMitra, asing: '-', indonesia: '-' },
                personil: urutkanTeamLeader(personilRows.filter(p =>
                    (p.jenis || 'ahli') === 'ahli' &&
                    String(p.keterangan || 'asli').trim().toLowerCase() === 'asli'
                ).map(p => ({ posisi: p.posisi || '-', keahlian: p.keahlian || '-', jenis: p.jenis || 'ahli', orangBulan: p.jumlah_orang_bulan }))),
                uraian: stripHtmlText(pekerjaan.uraian) || '-'
            });

            // Lampirkan berkas PDF pekerjaan (Kontrak, BAST, Setor Pajak, Bukti Potong)
            for (const filePath of pdfFiles) {
                try {
                    const sourcePdf = await PDFDocument.load(fs.readFileSync(filePath));
                    const pages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
                    pages.forEach(page => mergedPdf.addPage(page));
                } catch (e) {
                    console.error('Error merging PDF:', filePath, e.message);
                }
            }
        }

        if (mergedPdf.getPageCount() === 0) {
            return res.status(400).send('Tidak ada dokumen PDF pada pekerjaan yang dipilih');
        }

        const bytes = await mergedPdf.save();
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="merge_pekerjaan.pdf"');
        res.send(Buffer.from(bytes));
    } catch (err) {
        console.error('Bulk download error:', err);
        res.status(500).send('Gagal download: ' + err.message);
    }
});

// Export Excel format HRV untuk satu/lebih perusahaan (filter nama perusahaan memakai LIKE)
function exportExcelPerusahaan({ namaLike, sheetName, fileName, urutPerusahaan }) {
    return async (req, res) => {
        try {
            const XLSX = require('xlsx-js-style');

            const [rows] = await db.query(`
                SELECT p.*, d.nama AS nama_dinas, d.alamat AS alamat_dinas, d.no_telp AS telp_dinas,
                       pr.nama AS nama_perusahaan
                FROM pekerjaan p
                LEFT JOIN dinas d ON p.id_dinas = d.id
                LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
                WHERE p.deleted_at IS NULL AND LOWER(pr.nama) LIKE ?
                ORDER BY YEAR(p.tgl_kontrak) DESC,
                         ${urutPerusahaan ? 'pr.nama ASC,' : ''}
                         CAST(SUBSTRING_INDEX(p.no_buku, '/', -1) AS UNSIGNED) ASC,
                         p.tgl_kontrak ASC, p.id ASC
            `, [namaLike]);

            const lokasiMap = await loadLokasiDisplayBatch(rows);
            const ids = rows.map(r => r.id);
            const ijinMap = await loadSubKlasifikasiNamesBatch(ids);

            // Pekerjaan yang punya mitra kerja (selain itu = Lead Firm)
            const mitraSet = new Set();
            if (ids.length > 0) {
                const [mitraRows] = await db.query(
                    'SELECT DISTINCT id_pekerjaan FROM pekerjaan_mitra WHERE id_pekerjaan IN (?) AND deleted_at IS NULL',
                    [ids]
                );
                mitraRows.forEach(m => mitraSet.add(m.id_pekerjaan));
            }

            const wb = buildHrvWorkbook(XLSX, rows, lokasiMap, ijinMap, mitraSet, sheetName);
            let buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
            buf = await hrvHideGridlines(buf);

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename="' + fileName + '"');
            res.send(buf);
        } catch (err) {
            console.error('Export Excel ' + fileName + ' error:', err);
            res.status(500).send('Gagal export Excel: ' + err.message);
        }
    };
}

// ===== Export PDF Lelang HRV: "Daftar Pengalaman Kerja Sejenis 10 Tahun Terakhir" =====
// Mengikuti format DAFTAR_PENGALAMAN_FORMAT_LELANG.xlsx (A4 landscape, Arial/Helvetica 8, header abu-abu,
// baris "TAHUN ANGGARAN xxxx", nomor kembali ke 1 di setiap tahun).
// Rentang: 10 tahun, berakhir di (tahun sekarang - 1). Contoh 2026 -> 2016 s/d 2025.
const LELANG_JUDUL = 'DAFTAR PENGALAMAN KERJA SEJENIS KURUN WAKTU 10 (SEPULUH) TAHUN TERAKHIR';
const LELANG_JUMLAH_TAHUN = 10;
const LELANG_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function lelangRentangTahun(sekarang) {
    const akhir = (sekarang || new Date()).getFullYear() - 1;
    return { awal: akhir - (LELANG_JUMLAH_TAHUN - 1), akhir };
}

async function buildLelangPdf(rows, ctx, opsi) {
    opsi = opsi || {};
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0);
    const abuAbu = rgb(0.851, 0.851, 0.851);   // abu-abu muda (D9D9D9) untuk header dan baris tahun

    // Halaman A4 landscape; margin sama dengan Excel (kiri/kanan 1 cm, atas 1,5 cm, bawah 1 cm)
    const PW = 841.89, PH = 595.28;
    const mL = 28.35, mT = 42.52, mB = 28.35;
    const contentW = PW - mL * 2;
    // Lebar kolom B..K template (No, PPK, Paket, Lingkup, F, G, H, OB, Nilai, Mitra) diskalakan ke lebar halaman
    const rel = [3.6, 30.7, 32.7, 30.7, 9.7, 3.0, 9.7, 9.3, 13.7, 9.3];
    const relTotal = rel.reduce((a, b) => a + b, 0);
    const wCol = rel.map(v => v / relTotal * contentW);
    const xCol = []; wCol.reduce((acc, cur, i) => { xCol[i] = acc; return acc + cur; }, mL);
    // kolom logis: [x, lebar]
    const C = {
        no: [xCol[0], wCol[0]], ppk: [xCol[1], wCol[1]], paket: [xCol[2], wCol[2]], lingkup: [xCol[3], wCol[3]],
        periode: [xCol[4], wCol[4] + wCol[5] + wCol[6]], ob: [xCol[7], wCol[7]], nilai: [xCol[8], wCol[8]], mitra: [xCol[9], wCol[9]]
    };
    const FS = 8, LH = 9.8, PADX = 2.5, PADY = 2.5;

    // Helvetica (WinAnsi) hanya bisa menulis karakter tertentu; sisanya diganti agar tidak error
    const okCache = new Map();
    const bisa = ch => {
        if (okCache.has(ch)) return okCache.get(ch);
        let ok = true; try { font.encodeText(ch); bold.encodeText(ch); } catch (e) { ok = false; }
        okCache.set(ch, ok); return ok;
    };
    const aman = t => Array.from(String(t == null ? '' : t).replace(/[\r\t]+/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"'))
        .map(ch => (ch === '\n' || bisa(ch)) ? ch : '?').join('');

    // Bungkus teks per kata; kata yang lebih panjang dari kolom dipotong per karakter
    const bungkus = (text, f, size, maxW) => {
        const out = [];
        String(text == null ? '' : text).split('\n').forEach(par => {
            const words = par.split(/ +/).filter(Boolean);
            if (words.length === 0) { out.push({ t: '', last: true }); return; }
            let cur = '';
            const flush = last => { out.push({ t: cur, last }); cur = ''; };
            words.forEach(wd => {
                while (f.widthOfTextAtSize(wd, size) > maxW) {   // kata terlalu panjang
                    let n = wd.length;
                    while (n > 1 && f.widthOfTextAtSize(wd.slice(0, n), size) > maxW) n--;
                    if (cur) flush(false);
                    out.push({ t: wd.slice(0, n), last: false });
                    wd = wd.slice(n);
                }
                const trial = cur ? cur + ' ' + wd : wd;
                if (cur && f.widthOfTextAtSize(trial, size) > maxW) { flush(false); cur = wd; } else cur = trial;
            });
            if (cur) flush(true); else if (out.length) out[out.length - 1].last = true;
        });
        return out;
    };

    let page = null, y = 0;
    const kotak = (x, top, wd, ht, fill) => page.drawRectangle({
        x, y: top - ht, width: wd, height: ht, borderColor: black, borderWidth: 0.5, ...(fill ? { color: fill } : {})
    });
    // Teks satu baris di dalam sel: align left | center | right | justify
    const tulis = (line, f, size, x, wd, baseY, align, spasiTambahan) => {
        if (!line) return;
        let tx = x + PADX;
        const tw = f.widthOfTextAtSize(line, size);
        if (align === 'center') tx = x + (wd - tw) / 2;
        else if (align === 'right') tx = x + wd - PADX - tw;
        const opt = { x: tx, y: baseY, size, font: f, color: black };
        if (spasiTambahan) opt.wordSpacing = spasiTambahan;
        page.drawText(line, opt);
    };
    const isiSel = (lines, f, x, wd, top, align) => {
        lines.forEach((ln, i) => {
            let ws = 0;
            if (align === 'justify' && !ln.last) {
                const gaps = (ln.t.match(/ /g) || []).length;
                if (gaps > 0) ws = Math.max(0, (wd - PADX * 2 - f.widthOfTextAtSize(ln.t, FS)) / gaps);
            }
            tulis(ln.t, f, FS, x, wd, top - PADY - FS - i * LH + 1.2, align === 'justify' ? 'left' : align, ws);
        });
    };

    const HEAD_H = 22.5, NUM_H = 10, YEAR_H = 12;
    const gambarHeader = () => {
        const labels = [['no', 'No'], ['ppk', 'Pejabat Pembuat Komitmen / Sumber Dana'], ['paket', 'Nama Paket Pekerjaan'],
            ['lingkup', 'Lingkup Layanan'], ['periode', 'Periode'], ['ob', 'Orang Bulan'], ['nilai', 'Nilai Kontrak (Rp)'], ['mitra', 'Mitra Kerja']];
        labels.forEach(([k, label], i) => {
            const [x, wd] = C[k];
            kotak(x, y, wd, HEAD_H, abuAbu);
            const ls = bungkus(label, bold, FS, wd - PADX * 2);
            const top = y - (HEAD_H - ls.length * LH) / 2 + 1;
            ls.forEach((ln, j) => tulis(ln.t, bold, FS, x, wd, top - FS - j * LH + 1.2, 'center'));
        });
        y -= HEAD_H;
        labels.forEach(([k], i) => {
            const [x, wd] = C[k];
            kotak(x, y, wd, NUM_H);
            tulis(String(i + 1), font, 7.5, x, wd, y - NUM_H + 2.6, 'center');
        });
        y -= NUM_H;
    };
    const halamanBaru = (denganJudul) => {
        page = doc.addPage([PW, PH]);
        y = PH - mT;
        if (denganJudul) {
            const tw = bold.widthOfTextAtSize(LELANG_JUDUL, 11);
            page.drawText(LELANG_JUDUL, { x: mL + (contentW - tw) / 2, y: y - 11, size: 11, font: bold, color: black });
            y -= 15 + 11.25;   // baris judul + baris kosong
        }
        gambarHeader();
    };

    // ---- format nilai ----
    const toDate = v => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d; };
    const tgl = v => { const d = toDate(v); return d ? String(d.getDate()).padStart(2, '0') + ' ' + LELANG_BULAN[d.getMonth()] + ' ' + String(d.getFullYear()).slice(-2) : ''; };
    const ribuan = n => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const desimal = n => String(+Number(n).toFixed(2)).replace('.', ',');

    // ---- kelompok per tahun (urutan sudah dari query: tahun terbaru dulu) ----
    const grup = new Map();
    rows.forEach(r => {
        const d = toDate(r.tgl_kontrak);
        const th = d ? d.getFullYear() : null;
        if (th == null) return;
        if (!grup.has(th)) grup.set(th, []);
        grup.get(th).push(r);
    });

    halamanBaru(true);
    const maxLines = Math.floor((PH - mT - mB - HEAD_H - NUM_H - YEAR_H - PADY * 2) / LH);

    grup.forEach((items, th) => {
        // sel tiap baris dihitung dulu agar tinggi baris diketahui
        const susun = items.map((r, i) => {
            const ijin = (ctx.ijinMap.get(r.id) || []).map(x => (x.nama || '') + (x.kode ? ' (' + x.kode + ')' : '')).filter(s => s.trim()).join(' / ');
            const ppk = [r.nama_dinas, r.sumber_dana].filter(Boolean).join(' / ');
            const mitra = (ctx.mitraMap.get(r.id) || []).join(', ') || '-';
            const ob = ctx.obMap.get(r.id);
            const cut = ls => ls.length > maxLines ? ls.slice(0, maxLines) : ls;
            const L = {
                ppk: cut(bungkus(aman(ppk || '-'), font, FS, C.ppk[1] - PADX * 2)),
                paket: cut(bungkus(aman(r.nama || '-'), font, FS, C.paket[1] - PADX * 2)),
                lingkup: cut(bungkus(aman(ijin || '-'), font, FS, C.lingkup[1] - PADX * 2)),
                mitra: cut(bungkus(aman(mitra), font, FS, C.mitra[1] - PADX * 2))
            };
            const n = Math.max(L.ppk.length, L.paket.length, L.lingkup.length, L.mitra.length, 1);
            return {
                r, no: i + 1, L, ob: ob > 0 ? desimal(ob) : '-', nilai: r.nilai != null && r.nilai !== '' ? ribuan(r.nilai) : '-',
                h: Math.max(n * LH + PADY * 2, LH + PADY * 2 + 3)
            };
        });

        // judul tahun tidak boleh sendirian di dasar halaman
        if (y - YEAR_H - susun[0].h < mB) halamanBaru(false);
        kotak(mL, y, contentW, YEAR_H, abuAbu);
        const jd = 'TAHUN ANGGARAN ' + th;
        tulis(jd, bold, FS, mL, contentW, y - YEAR_H + 3.4, opsi.tahunRataKiri ? 'left' : 'center');   // HRV: tengah, TJD: rata kiri
        y -= YEAR_H;

        susun.forEach(s => {
            if (y - s.h < mB) halamanBaru(false);
            const top = y;
            Object.keys(C).forEach(k => kotak(C[k][0], top, C[k][1], s.h));
            tulis(String(s.no), font, FS, C.no[0], C.no[1], top - PADY - FS + 1.2, 'center');
            isiSel(s.L.ppk, font, C.ppk[0], C.ppk[1], top, 'left');
            isiSel(s.L.paket, font, C.paket[0], C.paket[1], top, 'justify');
            isiSel(s.L.lingkup, font, C.lingkup[0], C.lingkup[1], top, 'left');
            // Periode: tanggal mulai | s/d | tanggal selesai (tanpa garis vertikal di antaranya)
            const by = top - PADY - FS + 1.2;
            tulis(tgl(s.r.tgl_kontrak), font, FS, xCol[4], wCol[4], by, 'center');
            tulis('s/d', font, FS, xCol[5], wCol[5], by, 'center');
            tulis(tgl(s.r.tgl_selesai), font, FS, xCol[6], wCol[6], by, 'center');
            tulis(s.ob, font, FS, C.ob[0], C.ob[1], by, 'center');
            tulis(s.nilai, font, FS, C.nilai[0], C.nilai[1], by, 'right');
            isiSel(s.L.mitra, font, C.mitra[0], C.mitra[1], top, 'center');
            y -= s.h;
        });
    });

    return doc.save();
}

// Export PDF Lelang: pekerjaan perusahaan tertentu dengan tahun kontrak = (tahun sekarang - 10) s/d (tahun sekarang - 1)
function exportPdfLelang({ namaLike, namaFile, urutPerusahaan, tahunRataKiri }) {
    return async (req, res) => {
        try {
            const { awal, akhir } = lelangRentangTahun();
            // Bulk (POST dengan ids): hanya pekerjaan yang dipilih, tanpa filter perusahaan/tahun.
            // GET tanpa ids: semua pekerjaan perusahaan tsb pada rentang 10 tahun terakhir.
            const ids = asArray(req.body && req.body.ids).map(v => parseInt(v, 10)).filter(v => !isNaN(v));
            const terpilih = ids.length > 0;
            const [rows] = await db.query(`
                SELECT p.id, p.nama, p.nilai, p.sumber_dana, p.tgl_kontrak, p.tgl_selesai, d.nama AS nama_dinas
                FROM pekerjaan p
                LEFT JOIN dinas d ON p.id_dinas = d.id
                LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
                WHERE p.deleted_at IS NULL AND ${terpilih ? 'p.id IN (?)' : 'LOWER(pr.nama) LIKE ? AND YEAR(p.tgl_kontrak) BETWEEN ? AND ?'}
                  AND p.no_buku IS NOT NULL AND TRIM(p.no_buku) <> ''
                ORDER BY YEAR(p.tgl_kontrak) DESC,
                         ${urutPerusahaan ? 'pr.nama ASC,' : ''}
                         CAST(SUBSTRING_INDEX(p.no_buku, '/', -1) AS UNSIGNED) ASC,
                         p.tgl_kontrak ASC, p.id ASC
            `, terpilih ? [ids] : [namaLike, awal, akhir]);

            if (rows.length === 0) {
                return res.status(404).send(terpilih ? 'Pekerjaan terpilih tidak ditemukan atau belum punya No. Buku.' : 'Tidak ada pekerjaan ' + namaFile + ' ber-No. Buku dengan tahun kontrak ' + awal + ' s/d ' + akhir + '.');
            }

            const idRows = rows.map(r => r.id);
            const ijinMap = await loadSubKlasifikasiNamesBatch(idRows);

            const mitraMap = new Map();
            const [mitraRows] = await db.query(`
                SELECT pm.id_pekerjaan, pr.nama
                FROM pekerjaan_mitra pm
                JOIN perusahaan pr ON pm.id_perusahaan = pr.id
                WHERE pm.id_pekerjaan IN (?) AND pm.deleted_at IS NULL AND pr.deleted_at IS NULL
                ORDER BY pr.nama ASC
            `, [idRows]);
            mitraRows.forEach(m => {
                if (!mitraMap.has(m.id_pekerjaan)) mitraMap.set(m.id_pekerjaan, []);
                mitraMap.get(m.id_pekerjaan).push((m.nama || '').trim());
            });

            // Orang bulan = total tenaga ahli berketerangan Asli (sama seperti cover merge-pdf)
            const obMap = new Map();
            const [obRows] = await db.query(`
                SELECT id_pekerjaan, SUM(jumlah_orang_bulan) AS total
                FROM pekerjaan_personil
                WHERE id_pekerjaan IN (?) AND deleted_at IS NULL
                  AND COALESCE(jenis, 'ahli') = 'ahli'
                  AND LOWER(TRIM(COALESCE(keterangan, 'asli'))) = 'asli'
                GROUP BY id_pekerjaan
            `, [idRows]);
            obRows.forEach(o => obMap.set(o.id_pekerjaan, Number(o.total) || 0));

            const bytes = await buildLelangPdf(rows, { ijinMap, mitraMap, obMap }, { tahunRataKiri });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'attachment; filename="Daftar Pengalaman Lelang ' + namaFile + ' ' + awal + '-' + akhir + '.pdf"');
            res.send(Buffer.from(bytes));
        } catch (err) {
            console.error('Export PDF Lelang ' + namaFile + ' error:', err);
            res.status(500).send('Gagal export PDF: ' + err.message);
        }
    };
}

// HRV: judul tahun rata tengah
router.get('/export-pdf-lelang-hrv', isAuthenticated, exportPdfLelang({
    namaLike: '%hrv%', namaFile: 'HRV', urutPerusahaan: false, tahunRataKiri: false
}));
router.post('/export-pdf-lelang-hrv', isAuthenticated, exportPdfLelang({   // bulk: hanya pekerjaan terpilih (ids[])
    namaLike: '%hrv%', namaFile: 'HRV', urutPerusahaan: false, tahunRataKiri: false
}));

// Tumbuh Jaya Desain: CV. dan PT. digabung (seperti export-excel-tjd), judul tahun rata kiri
router.get('/export-pdf-lelang-tjd', isAuthenticated, exportPdfLelang({
    namaLike: '%tumbuh jaya desain%', namaFile: 'Tumbuh Jaya Desain', urutPerusahaan: true, tahunRataKiri: true
}));
router.post('/export-pdf-lelang-tjd', isAuthenticated, exportPdfLelang({   // bulk: hanya pekerjaan terpilih (ids[])
    namaLike: '%tumbuh jaya desain%', namaFile: 'Tumbuh Jaya Desain', urutPerusahaan: true, tahunRataKiri: true
}));

// Export Excel HRV (format mengikuti template HRV.xlsx)
router.get('/export-excel', isAuthenticated, exportExcelPerusahaan({
    namaLike: '%hrv%', sheetName: HRV_SHEET_NAME, fileName: 'HRV.xlsx', urutPerusahaan: false
}));

// Export Excel Tumbuh Jaya Desain: CV. dan PT. digabung dalam satu file (satu sheet)
router.get('/export-excel-tjd', isAuthenticated, exportExcelPerusahaan({
    namaLike: '%tumbuh jaya desain%', sheetName: 'Tumbuh Jaya Desain', fileName: 'Tumbuh Jaya Desain.xlsx', urutPerusahaan: true
}));

// Merge berkas PDF (Kontrak, BAST, Setor Pajak, Bukti Potong)
router.get('/merge-pdf/:id', isAuthenticated, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.*, d.nama AS nama_dinas, pr.nama AS nama_perusahaan, pr.alamat AS alamat_perusahaan
            FROM pekerjaan p
            LEFT JOIN dinas d ON p.id_dinas = d.id
            LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
            WHERE p.id = ? AND p.deleted_at IS NULL
        `, [req.params.id]);
        if (!rows[0]) return res.status(404).send('Pekerjaan tidak ditemukan');

        const pekerjaan = rows[0];
        const lokasiMap = await loadLokasiDisplayBatch([pekerjaan]);
        pekerjaan.lokasi = lokasiMap.get(pekerjaan.id) || [];
        const filesToMerge = [];
        const fileLabels = [
            { field: 'kontrak', label: 'Kontrak' },
            { field: 'bast', label: 'BAST' },
            { field: 'setor_pajak', label: 'Setor Pajak' },
            { field: 'bukti_potong', label: 'Bukti Potong' }
        ];

        // Kumpulkan semua file PDF yang ada
        for (const item of fileLabels) {
            if (pekerjaan[item.field]) {
                const filePath = path.join(__dirname, '..', 'public', 'uploads', pekerjaan[item.field]);
                if (fs.existsSync(filePath) && filePath.toLowerCase().endsWith('.pdf')) {
                    try {
                        const fileBytes = fs.readFileSync(filePath);
                        filesToMerge.push({ label: item.label, bytes: fileBytes });
                    } catch (e) {
                        console.error('Error reading file:', filePath, e.message);
                    }
                }
            }
        }

        if (filesToMerge.length === 0) {
            return res.status(400).send('Tidak ada file PDF yang dapat digabungkan');
        }

        // Fetch personil data
        const [personilRows] = await db.query(`
            SELECT pp.id, pp.posisi, pp.keahlian, pp.jenis, pp.referensi, pp.keterangan, pp.jumlah_orang_bulan
            FROM pekerjaan_personil pp
            WHERE pp.id_pekerjaan = ? AND pp.deleted_at IS NULL
            ORDER BY pp.urutan ASC, pp.id ASC
        `, [req.params.id]);

        const mergedPdf = await PDFDocument.create();
        const tjd = isTumbuhJayaDesain(pekerjaan.nama_perusahaan);
        // Tumbuh Jaya Desain: Arial Narrow 12 pt; lainnya (HRV): Tahoma 10 pt.
        // Jika font belum tersedia, otomatis Helvetica
        const fonts = (tjd ? await loadNarrowFonts(mergedPdf) : await loadTahomaFonts(mergedPdf)) || {
            regular: await mergedPdf.embedFont(StandardFonts.Helvetica),
            bold: await mergedPdf.embedFont(StandardFonts.HelveticaBold)
        };

        const formatNumber = (n) => { const [i, d] = Number(n).toFixed(2).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d; };
        const formatDate = (d) => {
            if (!d) return '-';
            const date = new Date(d);
            return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        };

        // Helper: Format lokasi untuk cover PDF
        function formatLokasi(lokasiArray) {
            if (!lokasiArray || lokasiArray.length === 0) return '-';

            // Cek jika Nasional
            if (lokasiArray.length === 1 && lokasiArray[0].provinsi === 'Republik Indonesia') {
                return 'Republik Indonesia';
            }

            // Jika hanya satu provinsi dengan kabupaten kosong (berarti seluruh provinsi)
            if (lokasiArray.length === 1 && !lokasiArray[0].kabupaten_kota) {
                return `Provinsi ${lokasiArray[0].provinsi}`;
            }

            // Jika kabupaten/kota
            return lokasiArray.map(l => {
                if (l.kabupaten_kota) return l.kabupaten_kota;
                return `Provinsi ${l.provinsi}`;
            }).join(', ');
        }

        // Alamat perusahaan sesuai tahun kontrak (riwayat di perusahaan_alamat);
        // jika belum ada riwayat, pakai kolom perusahaan.alamat
        const [riwayatAlamat] = await db.query(
            'SELECT tahun, alamat FROM perusahaan_alamat WHERE id_perusahaan = ? AND deleted_at IS NULL ORDER BY tahun ASC, id ASC',
            [pekerjaan.id_perusahaan]
        );
        const tahunPekerjaan = tahunDariTanggal(pekerjaan.tgl_kontrak);
        const alamatPerusahaan = pilihAlamatPerTahun(riwayatAlamat, tahunPekerjaan) || pekerjaan.alamat_perusahaan || '-';

        // Mitra Kerja: daftar perusahaan mitra (bisa lebih dari satu) dipisah koma
        const [mitraRows] = await db.query(`
            SELECT pr.nama
            FROM pekerjaan_mitra pm
            JOIN perusahaan pr ON pm.id_perusahaan = pr.id
            WHERE pm.id_pekerjaan = ? AND pm.deleted_at IS NULL AND pr.deleted_at IS NULL
            ORDER BY pr.nama ASC
        `, [req.params.id]);
        const namaMitra = mitraRows
            .map(m => (m.nama || '').trim())
            .filter(n => n !== '')
            .join(', ') || '-';

        // Cover halaman pertama: desain mengikuti Excel (margin 2,5 cm, semua sel wrap text)
        drawCoverPage(mergedPdf, fonts, {
            format: tjd ? 'tjd' : 'hrv',
            nama: pekerjaan.nama,
            penggunaJasa: pekerjaan.nama_dinas || pekerjaan.nama_perusahaan || '-',
            lokasi: formatLokasi(pekerjaan.lokasi),
            nilai: pekerjaan.nilai ? 'Rp. ' + formatNumber(pekerjaan.nilai) : '-',
            noKontrak: pekerjaan.no_kontrak || '-',
            periode: (pekerjaan.tgl_kontrak ? formatDate(pekerjaan.tgl_kontrak) : '-') + ' - ' + (pekerjaan.tgl_selesai ? formatDate(pekerjaan.tgl_selesai) : '-'),
            perusahaan: pekerjaan.nama_perusahaan || '-',
            alamat: alamatPerusahaan,
            negara: 'Indonesia',
            omAsing: '-',
            mitra: { nama: namaMitra, asing: '-', indonesia: '-' },
            // Hanya tenaga ahli dengan keterangan "asli"
            personil: urutkanTeamLeader(personilRows.filter(p =>
                (p.jenis || 'ahli') === 'ahli' &&
                String(p.keterangan || 'asli').trim().toLowerCase() === 'asli'
            ).map(p => ({
                posisi: p.posisi || '-',                               // Posisi = kolom posisi
                keahlian: p.keahlian || '-',                           // Keahlian = kolom keahlian
                jenis: p.jenis || 'ahli',
                orangBulan: p.jumlah_orang_bulan
            }))),
            uraian: stripHtmlText(pekerjaan.uraian) || '-'
        });

        // Merge PDFs
        for (const item of filesToMerge) {
            try {
                const sourceBytes = item.bytes;
                const sourcePdf = await PDFDocument.load(sourceBytes);
                const pages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
                pages.forEach(page => mergedPdf.addPage(page));
            } catch (e) {
                console.error('Error merging PDF:', item.label, e.message);
            }
        }

        const mergedBytes = await mergedPdf.save();
        const fileName = `${pekerjaan.nama.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_berkas.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
        res.send(Buffer.from(mergedBytes));
    } catch (err) {
        console.error('Merge PDF error:', err);
        res.status(500).send('Gagal menggabungkan berkas: ' + err.message);
    }
});

function wrapText(text, maxChars) {
    const words = text.split(' ');
    const lines = [];
    let currentLine = '';
    words.forEach(word => {
        if (currentLine.length + word.length + 1 > maxChars) {
            lines.push(currentLine);
            currentLine = word;
        } else {
            currentLine = (currentLine ? currentLine + ' ' : '') + word;
        }
    });
    lines.push(currentLine);
    return lines;
}

function formatNumber(num) {
    return new Intl.NumberFormat('id-ID').format(num);
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

module.exports = router;
