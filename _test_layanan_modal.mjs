// Verifikasi modal Tambah SBU Non Konstruksi: hanya Bidang; Sub Layanan ada di halaman edit layanan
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

console.log('\n== 1. Modal Tambah SBU Non Konstruksi: Bidang saja (Sub Layanan di edit layanan) ==');
const page = await get('/perusahaan/edit/11?tab=sbu_non_konstruksi');
check('status 200', page.status === 200);
check('select Bidang ada', page.html.includes('id="sbu_nk_bidang"'));
check('hidden layanan (teks) ada', page.html.includes('id="sbu_nk_layanan_text"'));
check('TIDAK ada dropdown Sub Layanan di modal', !page.html.includes('id="sbu_nk_sub_layanan"'));
check('TIDAK ada modal tambah sub layanan (modalLayananBaru)', !page.html.includes('modalLayananBaru'));
check('TIDAK ada detail card (sbu_nk_detail_card)', !page.html.includes('sbu_nk_detail_card'));
check('hint: sub layanan dilengkapi di edit layanan', page.html.includes('Detail sub layanan dilengkapi pada halaman edit layanan'));

console.log('\n== 2. Route /sbu-non-konstruksi/tambah-ajax tetap menerima nama + bidang ==');
const layanan = 'Sub Layanan Uji ' + Date.now();
const bidangBaru = 'Bidang Uji ' + Date.now();
const createRes = await fetch(BASE + '/sbu-non-konstruksi/tambah-ajax', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ layanan, bidang: bidangBaru })
});
const createJson = await createRes.json().catch(function() { return {}; });
check('create sukses', createRes.status === 200 && createJson.success === true);
let masterId = null;
if (createJson.success) masterId = createJson.id;
check('create mengembalikan id', !!masterId);
const [mrows] = await db.query('SELECT * FROM sbu_non_konstruksi WHERE id = ? AND deleted_at IS NULL', [masterId]);
check('master tersimpan dgn bidang benar', mrows.length === 1 && mrows[0].bidang === bidangBaru);
check('sub_bidang default = bidang', mrows.length === 1 && mrows[0].sub_bidang === bidangBaru);

console.log('\n== 3. Dropdown Bidang di modal menampilkan bidang baru ==');
const page2 = await get('/perusahaan/edit/11?tab=sbu_non_konstruksi');
check('status 200', page2.status === 200);
check('option bidang baru ada', page2.html.includes('<option value="' + bidangBaru + '">' + bidangBaru + '</option>'));

console.log('\n== 4. Simpan SBU NK dgn Bidang (tanpa sub layanan) -> layanan tersimpan = bidang ==');
const nomorUji = 'NK-LAY-' + Date.now();
const fd = new FormData();
fd.append('perusahaan_id', '11');
fd.append('nomor', nomorUji);
fd.append('layanan', bidangBaru);
const ajaxRes = await fetch(BASE + '/perusahaan/tambah-sbu-nk-ajax', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: fd
});
const ajaxJson = await ajaxRes.json().catch(function() { return {}; });
check('AJAX simpan sukses', ajaxRes.status === 200 && ajaxJson.success === true);

const [rows] = await db.query(
    'SELECT id, id_sbu_non_konstruksi, layanan, nomor FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = 11 AND nomor = ? AND deleted_at IS NULL',
    [nomorUji]
);
check('baris tersimpan', rows.length === 1);
let testId = null;
if (rows.length === 1) {
    testId = rows[0].id;
    check('layanan (teks) tersimpan = bidang', rows[0].layanan === bidangBaru);
    check('id_sbu_non_konstruksi kosong (master diisi di edit layanan)', rows[0].id_sbu_non_konstruksi === null);
}

console.log('\n== 5. Edit layanan: dropdown Bidang (dari master) + pre-select bidang tersimpan ==');
const editPage = await get('/perusahaan/edit-sbu/' + testId + '?tab=sbu_non_konstruksi');
check('edit-sbu status 200', editPage.status === 200);
check('dropdown Bidang ada (id+name bidang)', editPage.html.includes('id="bidang"') && editPage.html.includes('name="bidang"'));
check('label Bidang (bukan Layanan)', editPage.html.includes('<label for="bidang">Bidang</label>'));
check('placeholder -- Pilih Bidang --', editPage.html.includes('>-- Pilih Bidang --<'));
check('option bidangBaru ada', editPage.html.includes('value="' + bidangBaru + '"'));
check('option bidangBaru ter-pilih (pre-select)', editPage.html.includes('<option value="' + bidangBaru + '" selected>' + bidangBaru + '</option>'));
check('TIDAK ada name=id_sbu_non_konstruksi', !editPage.html.includes('name="id_sbu_non_konstruksi"'));
check('hidden layanan berisi bidangBaru', editPage.html.includes('id="bidang_text"') && editPage.html.includes('value="' + bidangBaru + '"'));
check('kartu Sub Layanan tetap ada', editPage.html.includes('id="sub_layanan_list"'));

// Simpan edit — form kini mengirim bidang sebagai layanan (tanpa id_sbu_non_konstruksi)
const postRes = await fetch(BASE + '/perusahaan/edit-sbu/' + testId, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
        perusahaan_id: '11',
        jenis_dokumen: 'sbu_non_konstruksi',
        bidang: bidangBaru,
        nomor: nomorUji,
        layanan: bidangBaru,
        tgl_berlaku: '',
        dokumen_lama: ''
    }),
    redirect: 'manual'
});
check('POST edit redirect 302', postRes.status === 302);
const [upd] = await db.query('SELECT id_sbu_non_konstruksi, layanan FROM perusahaan_sub_klasifikasi WHERE id = ?', [testId]);
check('layanan tersimpan = bidang', upd[0].layanan === bidangBaru);
check('id_sbu_non_konstruksi tetap kosong (tidak dikirim form)', upd[0].id_sbu_non_konstruksi === null);

console.log('\n== 6. Validasi: nama sub layanan wajib (route tambah-ajax) ==');
const badRes = await fetch(BASE + '/sbu-non-konstruksi/tambah-ajax', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ bidang: 'Umum', sub_bidang: 'x' })
});
check('tanpa nama sub layanan ditolak (400)', badRes.status === 400);

console.log('\n== CLEANUP ==');
if (testId) await db.query('UPDATE perusahaan_sub_klasifikasi SET deleted_at = NOW() WHERE id = ?', [testId]);
if (masterId) await db.query('UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE id = ?', [masterId]);
console.log('  Data uji dihapus (soft).');

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
