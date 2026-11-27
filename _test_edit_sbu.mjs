// Verifikasi fitur Edit SBU / Ijin Usaha (edit-sbu)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const db = require('./config/database.js');

const BASE = 'http://localhost:3000';
let cookie = '';
const fails = [];
let passCount = 0;

function check(label, cond, extra) {
    if (cond) { passCount++; console.log('  PASS: ' + label); }
    else { fails.push(label + (extra ? ' => ' + JSON.stringify(extra) : '')); console.log('  FAIL: ' + label + (extra ? ' => ' + JSON.stringify(extra) : '')); }
}

async function login() {
    const res = await fetch(BASE + '/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username: 'admin', password: 'admin123' }),
        redirect: 'manual'
    });
    const sc = res.headers.get('set-cookie');
    if (!sc) throw new Error('Login gagal');
    cookie = sc.split(';')[0];
}

async function get(url) {
    const res = await fetch(BASE + url, { headers: { Cookie: cookie } });
    return { status: res.status, html: await res.text() };
}

// Siapkan baris uji
const [klsRows] = await db.query('SELECT id FROM klasifikasi WHERE deleted_at IS NULL LIMIT 1');
if (klsRows.length === 0) { console.log('Tidak ada klasifikasi, skip'); process.exit(0); }
const [skRows] = await db.query('SELECT id, nama, kode FROM sub_klasifikasi WHERE id_klasifikasi = ? AND deleted_at IS NULL LIMIT 1', [klsRows[0].id]);
if (skRows.length === 0) { console.log('Tidak ada sub klasifikasi, skip'); process.exit(0); }
const sk = skRows[0];
const sk2Rows = await db.query('SELECT id, nama, kode FROM sub_klasifikasi WHERE id != ? AND deleted_at IS NULL LIMIT 1', [sk.id]);
let sk2 = null;
if (sk2Rows[0].length > 0) sk2 = sk2Rows[0][0];

// Cari baris sbu_konstruksi milik perusahaan 11; jika tak ada, buat uji
let [rows] = await db.query("SELECT id FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND jenis_dokumen = 'sbu_konstruksi' AND deleted_at IS NULL LIMIT 1");
let testId = null;
let cleanupCreated = false;
if (rows.length > 0) {
    testId = rows[0].id;
    console.log('Menggunakan baris yang sudah ada id=' + testId);
} else {
    const [ins] = await db.query(
        "INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, id_sub_klasifikasi, nomor, tgl_berlaku, dokumen) VALUES (11, 'sbu_konstruksi', ?, 'TEST-EDIT-001', '2026-01-01', NULL)",
        [sk.id]
    );
    testId = ins.insertId;
    cleanupCreated = true;
    console.log('Membuat baris uji id=' + testId);
}

// Nilai lama baris uji (untuk cek field pada halaman edit)
const [cur] = await db.query('SELECT nomor, DATE_FORMAT(tgl_berlaku, "%Y-%m-%d") AS tgl FROM perusahaan_sub_klasifikasi WHERE id = ?', [testId]);
const curNomor = cur[0].nomor || '';
const curTgl = cur[0].tgl || '';

await login();
console.log('\n== 1. Render tab sbu_konstruksi menampilkan link Edit ==');
const tabPage = await get('/perusahaan/edit/11?tab=sbu_konstruksi');
check('tab page status 200', tabPage.status === 200);
check('tab page memuat link edit-sbu/' + testId, tabPage.html.includes('/perusahaan/edit-sbu/' + testId + '?tab=sbu_konstruksi'));
check('tab page memuat tombol edit (fa-edit) di baris subklas', tabPage.html.includes('title="Edit"'));

console.log('\n== 2. Halaman edit-sbu merender form ==');
const editPage = await get('/perusahaan/edit-sbu/' + testId + '?tab=sbu_konstruksi');
check('edit-sbu status 200', editPage.status === 200);
check('form action mengarah ke POST edit-sbu/' + testId, editPage.html.includes('action="/perusahaan/edit-sbu/' + testId + '"'));
check('field Sub Klasifikasi ada', editPage.html.includes('name="id_sub_klasifikasi"'));
check('option sub klasifikasi ter-selected', editPage.html.includes('value="' + sk.id + '"') && editPage.html.includes('selected'));
check('field nomor berisi nilai lama (' + curNomor + ')', curNomor === '' || editPage.html.includes('value="' + curNomor + '"'));
check('field tgl_berlaku berisi nilai lama (' + curTgl + ')', curTgl === '' || editPage.html.includes('value="' + curTgl + '"'));
check('hidden jenis_dokumen = sbu_konstruksi', editPage.html.includes('name="jenis_dokumen" value="sbu_konstruksi"'));
check('Ijin Usaha select TIDAK tampil utk sbu_konstruksi', !editPage.html.includes('name="id_ijin_usaha"'));
check('Tombol Kembali mengarah ke tab sbu_konstruksi', editPage.html.includes('/perusahaan/edit/11?tab=sbu_konstruksi'));

console.log('\n== 3. POST edit-sbu memperbarui DB & redirect ==');
const nomorBaru = 'TEST-EDIT-' + Date.now();
const targetSub = sk2 ? sk2.id : sk.id;
const postRes = await fetch(BASE + '/perusahaan/edit-sbu/' + testId, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
        perusahaan_id: '11',
        jenis_dokumen: 'sbu_konstruksi',
        id_sub_klasifikasi: String(targetSub),
        nomor: nomorBaru,
        tgl_berlaku: '2027-05-05',
        dokumen_lama: ''
    }),
    redirect: 'manual'
});
check('POST redirect 302', postRes.status === 302);
const loc = postRes.headers.get('location') || '';
check('redirect ke /perusahaan/edit/11?tab=sbu_konstruksi', loc.includes('/perusahaan/edit/11') && loc.includes('tab=sbu_konstruksi'));

const [upd] = await db.query('SELECT nomor, DATE_FORMAT(tgl_berlaku, "%Y-%m-%d") AS tgl, id_sub_klasifikasi FROM perusahaan_sub_klasifikasi WHERE id = ?', [testId]);
check('DB nomor terupdate', upd[0].nomor === nomorBaru);
check('DB tgl_berlaku terupdate', upd[0].tgl === '2027-05-05');
check('DB id_sub_klasifikasi terupdate', upd[0].id_sub_klasifikasi === targetSub);

console.log('\n== 4. Halaman edit Ijin Usaha (legalitas_lainnya) menampilkan select Ijin Usaha ==');
const [iuRows] = await db.query('SELECT id, jenis FROM ijin_usaha WHERE deleted_at IS NULL LIMIT 1');
if (iuRows.length > 0) {
    const [rowLi] = await db.query("SELECT id FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND jenis_dokumen = 'legalitas_lainnya' AND deleted_at IS NULL LIMIT 1");
    let liId = null, liCreated = false;
    if (rowLi.length > 0) liId = rowLi[0].id;
    else {
        const [insLi] = await db.query("INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, id_ijin_usaha, id_sub_klasifikasi, nomor) VALUES (11, 'legalitas_lainnya', ?, ?, 'TEST-LI')", [iuRows[0].id, sk.id]);
        liId = insLi.insertId; liCreated = true;
    }
    const liPage = await get('/perusahaan/edit-sbu/' + liId + '?tab=legalitas_lainnya');
    check('legalitas_lainnya status 200', liPage.status === 200);
    check('select Ijin Usaha tampil', liPage.html.includes('name="id_ijin_usaha"'));
    check('option ijin usaha ter-selected', liPage.html.includes('value="' + iuRows[0].id + '"') && liPage.html.includes('selected'));
    check('hidden jenis_dokumen = legalitas_lainnya', liPage.html.includes('name="jenis_dokumen" value="legalitas_lainnya"'));
    // Kembalikan nilai asli jika baris uji baru
    if (liCreated) await db.query('DELETE FROM perusahaan_sub_klasifikasi WHERE id = ?', [liId]);
} else {
    console.log('  SKIP: tidak ada data ijin_usaha');
}

// Cleanup baris uji yang dibuat
if (cleanupCreated) await db.query('DELETE FROM perusahaan_sub_klasifikasi WHERE id = ?', [testId]);

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
