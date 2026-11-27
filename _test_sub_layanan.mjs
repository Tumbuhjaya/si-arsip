// Verifikasi Card Header Input Sub Layanan (banyak, dengan Kode & Kualifikasi K/M/B) pada edit-sbu (sbu_non_konstruksi)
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

await login();

// Buat master + entry SBU NK untuk diuji
const layananNama = 'Layanan SubL ' + Date.now();
await fetch(BASE + '/sbu-non-konstruksi/tambah-ajax', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ layanan: layananNama })
});

// Tambah master dengan sub_layanan & kode untuk dropdown
const masterSub1 = 'Sub Layanan Master 1';
const masterKode1 = 'KODE-1';
const masterSub2 = 'Sub Layanan Master 2';
const masterKode2 = 'KODE-2';
await db.query('INSERT INTO sbu_non_konstruksi (bidang, sub_bidang, layanan, sub_layanan, kode_sub_layanan, kualifikasi) VALUES (?, ?, ?, ?, ?, ?)', ['Umum', 'Test', 'Test', masterSub1, masterKode1, 'Penuh']);
await db.query('INSERT INTO sbu_non_konstruksi (bidang, sub_bidang, layanan, sub_layanan, kode_sub_layanan, kualifikasi) VALUES (?, ?, ?, ?, ?, ?)', ['Umum', 'Test', 'Test', masterSub2, masterKode2, 'Madya']);

const [mrows] = await db.query('SELECT id FROM sbu_non_konstruksi WHERE sub_layanan = ? AND deleted_at IS NULL', [layananNama]);
const masterId = mrows[0].id;

const nomorUji = 'NK-SUBL-' + Date.now();
const fd = new FormData();
fd.append('perusahaan_id', '11');
fd.append('id_sbu_non_konstruksi', String(masterId));
fd.append('nomor', nomorUji);
fd.append('layanan', layananNama);
await fetch(BASE + '/perusahaan/tambah-sbu-nk-ajax', { method: 'POST', headers: { Cookie: cookie }, body: fd });

const [psk] = await db.query('SELECT id FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND nomor = ? AND deleted_at IS NULL', [nomorUji]);
const pskId = psk[0].id;

console.log('\n== 1. Halaman edit-sbu menampilkan card Sub Layanan DIBAWAH Tanggal Berlaku, dgn Kode & Kualifikasi ==');
const editPage = await get('/perusahaan/edit-sbu/' + pskId + '?tab=sbu_non_konstruksi');
check('status 200', editPage.status === 200);
check('card header Sub Layanan ada', editPage.html.includes('card-header') && editPage.html.includes('Sub Layanan</h3>'));
check('input repeater name="sub_layanan[]" ada', editPage.html.includes('name="sub_layanan[]"'));
check('input Kode name="sub_layanan_kode[]" ada', editPage.html.includes('name="sub_layanan_kode[]"'));
check('select Kualifikasi name="sub_layanan_kualifikasi[]" ada', editPage.html.includes('name="sub_layanan_kualifikasi[]"'));
check('tombol Tambah ada', editPage.html.includes('id="btnTambahSubLayanan"'));
check('tombol hapus per baris ada', editPage.html.includes('btn-remove-sub-layanan'));
check('default satu baris kosong', (editPage.html.match(/name="sub_layanan\[\]"/g) || []).length === 1);
check('tiga input per baris', (editPage.html.match(/name="sub_layanan_kode\[\]"/g) || []).length === 1 && (editPage.html.match(/name="sub_layanan_kualifikasi\[\]"/g) || []).length === 1);
const posTanggal = editPage.html.indexOf('name="tgl_berlaku"');
const posSub = editPage.html.indexOf('id="sub_layanan_list"');
check('card Sub Layanan BERADA setelah Tanggal Berlaku', posSub > posTanggal && posTanggal > -1 && posSub > -1);

console.log('\n== 2. Simpan MULTIPLE sub_layanan (dgn Kode & Kualifikasi) via POST /edit-sbu/:id ==');
const sub1 = masterSub1;
const kod1 = masterKode1;
const kua1 = 'K';
const sub2 = masterSub2;
const kod2 = masterKode2;
const kua2 = 'B';
const body = new URLSearchParams();
body.append('perusahaan_id', '11');
body.append('jenis_dokumen', 'sbu_non_konstruksi');
body.append('id_sbu_non_konstruksi', String(masterId));
body.append('nomor', nomorUji);
body.append('layanan', layananNama);
body.append('sub_layanan[]', sub1);
body.append('sub_layanan_kode[]', kod1);
body.append('sub_layanan_kualifikasi[]', kua1);
body.append('sub_layanan[]', sub2);
body.append('sub_layanan_kode[]', kod2);
body.append('sub_layanan_kualifikasi[]', kua2);
body.append('tgl_berlaku', '');
body.append('dokumen_lama', '');
const postRes = await fetch(BASE + '/perusahaan/edit-sbu/' + pskId, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body,
    redirect: 'manual'
});
check('redirect 302', postRes.status === 302);

const [upd] = await db.query('SELECT sub_layanan, layanan FROM perusahaan_sub_klasifikasi WHERE id = ?', [pskId]);
let stored = [];
try { stored = JSON.parse(upd[0].sub_layanan); } catch (e) {}
check('sub_layanan tersimpan sebagai JSON array', Array.isArray(stored) && stored.length === 2);
check('objek 1 punya sub_layanan', stored[0] && stored[0].sub_layanan === sub1);
check('objek 1 punya kode', stored[0] && stored[0].kode === kod1);
check('objek 1 punya kualifikasi', stored[0] && stored[0].kualifikasi === kua1);
check('objek 2 punya kode', stored[1] && stored[1].kode === kod2);
check('objek 2 punya kualifikasi', stored[1] && stored[1].kualifikasi === kua2);
check('layanan tetap', upd[0].layanan === layananNama);

console.log('\n== 3. Nilai multiple + kode/kualifikasi tampil kembali di halaman edit ==');
const editPage2 = await get('/perusahaan/edit-sbu/' + pskId + '?tab=sbu_non_konstruksi');
check('status 200', editPage2.status === 200);
check('dua baris ter-render', (editPage2.html.match(/name="sub_layanan\[\]"/g) || []).length === 2);
check('value sub 1 terisi', editPage2.html.includes('value="' + sub1 + '"'));
check('value sub 2 terisi', editPage2.html.includes('value="' + sub2 + '"'));
check('value kode 1 terisi', editPage2.html.includes('value="' + kod1 + '"'));
check('value kualifikasi 1 terisi', editPage2.html.includes('value="' + kua1 + '"'));
check('value kode 2 terisi', editPage2.html.includes('value="' + kod2 + '"'));

console.log('\n== 4. Kompatibilitas nilai lama ==');
await db.query('UPDATE perusahaan_sub_klasifikasi SET sub_layanan = ? WHERE id = ?', ['Legacy Sub Layanan Tunggal', pskId]);
const editPage3 = await get('/perusahaan/edit-sbu/' + pskId + '?tab=sbu_non_konstruksi');
check('status 200', editPage3.status === 200);
check('nilai legacy (string) dirender sebagai satu baris', (editPage3.html.match(/name="sub_layanan\[\]"/g) || []).length === 1);
check('nilai legacy terisi di input', editPage3.html.includes('value="Legacy Sub Layanan Tunggal"'));

await db.query('UPDATE perusahaan_sub_klasifikasi SET sub_layanan = ? WHERE id = ?', [JSON.stringify(['A lama', 'B lama']), pskId]);
const editPage4 = await get('/perusahaan/edit-sbu/' + pskId + '?tab=sbu_non_konstruksi');
check('nilai legacy (array string) dirender dua baris', (editPage4.html.match(/name="sub_layanan\[\]"/g) || []).length === 2);
check('nilai legacy array terisi', editPage4.html.includes('value="A lama"') && editPage4.html.includes('value="B lama"'));

console.log('\n== 5. Halaman edit sbu_konstruksi TIDAK memakai card Sub Layanan ==');
const [konIns] = await db.query("INSERT INTO perusahaan_sub_klasifikasi (id_perusahaan, jenis_dokumen, nomor) VALUES (11, 'sbu_konstruksi', ?)", ['KON-' + Date.now()]);
const konId = konIns.insertId;
const konPage = await get('/perusahaan/edit-sbu/' + konId + '?tab=sbu_konstruksi');
check('status 200', konPage.status === 200);
check('TIDAK ada input sub_layanan utk sbu_konstruksi', !konPage.html.includes('name="sub_layanan[]"'));

console.log('\n== CLEANUP ==');
if (pskId) await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [pskId]);
if (konId) await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [konId]);
if (masterId) await db.query('UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE id = ?', [masterId]);
await db.query("UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE sub_layanan IN (?, ?)", [masterSub1, masterSub2]);
console.log('  Data uji dihapus (soft).');

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
