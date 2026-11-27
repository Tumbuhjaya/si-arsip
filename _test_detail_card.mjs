// Verifikasi Card Header "Detail SBU Non Konstruksi" pada modal tambah SBU Non Konstruksi
// Master sekarang FLAT: Bidang + Sub Layanan + Keterangan + Kode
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

// Data master uji: Bidang + Sub Layanan + Keterangan + Kode (flat)
const bidang = 'Bidang Detail ' + Date.now();
const subLayanan = 'Sub Layanan Detail';
const keterangan = 'Keterangan detail';
const kode = 'KSL-01';

console.log('\n== 1. Simpan master via POST /sbu-non-konstruksi/tambah (flat) ==');
const postMaster = await fetch(BASE + '/sbu-non-konstruksi/tambah', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ bidang, sub_layanan: subLayanan, keterangan, kode }),
    redirect: 'manual'
});
check('redirect 302', postMaster.status === 302);
const [mrows] = await db.query('SELECT * FROM sbu_non_konstruksi WHERE bidang = ? AND deleted_at IS NULL', [bidang]);
check('master tersimpan', mrows.length === 1);
let masterId = null;
if (mrows.length === 1) {
    masterId = mrows[0].id;
    check('bidang tersimpan', mrows[0].bidang === bidang);
    check('sub_bidang default = bidang', mrows[0].sub_bidang === bidang);
    check('kode_bidang KOSONG (field dihilangkan)', mrows[0].kode_bidang === null);
    check('sub_layanan PLAIN', mrows[0].sub_layanan === subLayanan);
    check('keterangan tersimpan', mrows[0].keterangan === keterangan);
    check('kode tersimpan di kode_sub_layanan', mrows[0].kode_sub_layanan === kode);
}

console.log('\n== 2. Form edit: Bidang select + 3 input, TANPA repeater/modal lama ==');
const masterPage = await get('/sbu-non-konstruksi/edit/' + masterId);
check('status 200', masterPage.status === 200);
check('select Bidang ada', masterPage.html.includes('name="bidang"'));
check('input Sub Layanan ada', masterPage.html.includes('name="sub_layanan"'));
check('input Keterangan ada', masterPage.html.includes('name="keterangan"'));
check('input Kode ada', masterPage.html.includes('name="kode"'));
check('TIDAK ada repeater sub_layanan[]', !masterPage.html.includes('name="sub_layanan[]"'));
check('TIDAK ada modalSubLayanan', !masterPage.html.includes('id="modalSubLayanan"'));
check('value sub layanan tampil', masterPage.html.includes('value="' + subLayanan + '"'));
check('value keterangan tampil', masterPage.html.includes('value="' + keterangan + '"'));
check('value kode tampil', masterPage.html.includes('value="' + kode + '"'));

console.log('\n== 3. Modal tambah SBU NK: dropdown Bidang (master flat), Sub Layanan pindah ke edit layanan ==');
const page = await get('/perusahaan/edit/11?tab=sbu_non_konstruksi');
check('status 200', page.status === 200);
check('dropdown Bidang ada di modal', page.html.includes('id="sbu_nk_bidang"'));
check('option bidang master ada di dropdown Bidang', page.html.includes('<option value="' + bidang + '">' + bidang + '</option>'));
check('TIDAK ada dropdown Sub Layanan di modal', !page.html.includes('id="sbu_nk_sub_layanan"'));
check('TIDAK ada detail card (dihapus)', !page.html.includes('sbu_nk_detail_card'));

console.log('\n== 4. Simpan SBU NK via AJAX + edit tetap berfungsi ==');
const nomorUji = 'NK-DET-' + Date.now();
const fd = new FormData();
fd.append('perusahaan_id', '11');
fd.append('id_sbu_non_konstruksi', String(masterId));
fd.append('nomor', nomorUji);
fd.append('layanan', bidang);
const ajaxRes = await fetch(BASE + '/perusahaan/tambah-sbu-nk-ajax', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: fd
});
const ajaxJson = await ajaxRes.json().catch(function() { return {}; });
check('AJAX sukses', ajaxRes.status === 200 && ajaxJson.success === true);

const [pskRows] = await db.query('SELECT id FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND nomor = ? AND deleted_at IS NULL', [nomorUji]);
check('baris psk tersimpan', pskRows.length === 1);
let pskId = null;
if (pskRows.length === 1) pskId = pskRows[0].id;

const editPage = await get('/perusahaan/edit-sbu/' + pskId + '?tab=sbu_non_konstruksi');
check('edit-sbu 200', editPage.status === 200);
check('edit option Bidang ter-selected (dari id_sbu_non_konstruksi)', masterId && editPage.html.includes('<option value="' + bidang + '" selected>' + bidang + '</option>'));

console.log('\n== CLEANUP ==');
if (pskId) await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [pskId]);
if (masterId) await db.query('UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE id = ?', [masterId]);
console.log('  Data uji dihapus (soft).');

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
