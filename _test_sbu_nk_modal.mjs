// Verifikasi modal Tambah SBU Non Konstruksi (Nomor, Layanan, Upload)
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

console.log('\n== 1. Halaman tab SBU Non Konstruksi ==');
const page = await get('/perusahaan/edit/11?tab=sbu_non_konstruksi');
check('status 200', page.status === 200);
check('modal #modalSbuNonKonstruksi ada', page.html.includes('id="modalSbuNonKonstruksi"'));
check('field Nomor ada di modal', page.html.includes('id="sbu_nk_nomor"'));
check('field Bidang ada di modal', page.html.includes('id="sbu_nk_bidang"'));
check('TIDAK ada field Sub Layanan di modal (ada di edit layanan)', !page.html.includes('id="sbu_nk_sub_layanan"'));
check('field Tanggal Berlaku ada di modal', page.html.includes('id="sbu_nk_tgl_berlaku"'));
check('field Upload (dokumen) ada di modal', page.html.includes('id="sbu_nk_dokumen"'));
check('tombol Tambah membuka modal (data-target)', page.html.includes('data-target="#modalSbuNonKonstruksi"'));
var paneNk = page.html.slice(page.html.indexOf('id="tab-sbu_non_konstruksi"'), page.html.indexOf('id="tab-legalitas_lainnya"'));
check('header tabel Layanan (bukan Sub Klasifikasi)', page.html.includes('<th>Layanan</th>'));
check('pane sbu_non_konstruksi memakai header Layanan, TANPA Sub Klasifikasi', paneNk.includes('<th>Layanan</th>') && !paneNk.includes('<th>Sub Klasifikasi</th>'));
check('hidden perusahaan_id di modal = 11', page.html.includes('name="perusahaan_id" value="11"'));

console.log('\n== 2. Tab lain tidak terpengaruh (SBU Konstruksi) ==');
const sbuPage = await get('/perusahaan/edit/11?tab=sbu_konstruksi');
var paneKon = sbuPage.html.slice(sbuPage.html.indexOf('id="tab-sbu_konstruksi"'), sbuPage.html.indexOf('id="tab-sbu_non_konstruksi"'));
check('status 200', sbuPage.status === 200);
check('header Sub Klasifikasi tetap utk sbu_konstruksi', sbuPage.html.includes('<th>Sub Klasifikasi</th>'));
check('pane sbu_konstruksi memakai header Sub Klasifikasi, TANPA Layanan', paneKon.includes('<th>Sub Klasifikasi</th>') && !paneKon.includes('<th>Layanan</th>'));

console.log('\n== 3. AJAX simpan SBU Non Konstruksi ==');
const nomorUji = 'NK-TEST-' + Date.now();
const layananUji = 'Jasa Pengawasan Konstruksi (uji)';
const tglUji = '2026-12-31';
const fd = new FormData();
fd.append('perusahaan_id', '11');
fd.append('nomor', nomorUji);
fd.append('layanan', layananUji);
fd.append('tgl_berlaku', tglUji);
const ajaxRes = await fetch(BASE + '/perusahaan/tambah-sbu-nk-ajax', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: fd
});
const ajaxJson = await ajaxRes.json().catch(function() { return {}; });
check('AJAX sukses (success:true)', ajaxRes.status === 200 && ajaxJson.success === true);

const [rows] = await db.query(
    "SELECT id, nomor, layanan, DATE_FORMAT(tgl_berlaku, '%Y-%m-%d') AS tgl, jenis_dokumen FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND nomor = ? AND deleted_at IS NULL",
    [nomorUji]
);
check('baris tersimpan di DB', rows.length === 1);
let testId = null;
if (rows.length === 1) {
    testId = rows[0].id;
    check('jenis_dokumen = sbu_non_konstruksi', rows[0].jenis_dokumen === 'sbu_non_konstruksi');
    check('layanan tersimpan', rows[0].layanan === layananUji);
    check('nomor tersimpan', rows[0].nomor === nomorUji);
    check('tgl_berlaku tersimpan', rows[0].tgl === tglUji);
}

console.log('\n== 4. Tab menampilkan baris baru dengan Layanan ==');
const page2 = await get('/perusahaan/edit/11?tab=sbu_non_konstruksi');
check('status 200', page2.status === 200);
check('baris layanan uji tampil di tabel', page2.html.includes(layananUji));
check('nomor uji tampil di tabel', page2.html.includes(nomorUji));
check('tgl_berlaku uji tampil di tabel (data-tgl)', page2.html.includes('data-tgl="' + tglUji + '"'));

console.log('\n== 5. Halaman edit SBU Non Konstruksi punya field Layanan ==');
if (testId) {
    const editPage = await get('/perusahaan/edit-sbu/' + testId + '?tab=sbu_non_konstruksi');
    check('edit-sbu status 200', editPage.status === 200);
    check('field Layanan ada', editPage.html.includes('name="layanan"'));
    check('field Layanan berisi nilai', editPage.html.includes(layananUji));
    check('tidak ada select sub_klasifikasi di edit sbu_non_konstruksi', !editPage.html.includes('id="sub_klasifikasi"'));

    // Simpan edit layanan
    const nomorBaru = 'NK-TEST-EDIT-' + Date.now();
    const postRes = await fetch(BASE + '/perusahaan/edit-sbu/' + testId, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            perusahaan_id: '11',
            jenis_dokumen: 'sbu_non_konstruksi',
            nomor: nomorBaru,
            layanan: layananUji + ' (edit)',
            tgl_berlaku: '',
            dokumen_lama: ''
        }),
        redirect: 'manual'
    });
    check('POST edit redirect 302', postRes.status === 302);
    const [upd] = await db.query('SELECT nomor, layanan FROM perusahaan_sub_klasifikasi WHERE id = ?', [testId]);
    check('layanan terupdate via edit', upd[0].layanan === layananUji + ' (edit)');
    check('nomor terupdate via edit', upd[0].nomor === nomorBaru);
}

console.log('\n== CLEANUP ==');
if (testId) {
    await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [testId]);
    console.log('  Baris uji dihapus (soft) id=' + testId);
}

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
