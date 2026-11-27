// Verifikasi model FLAT master SBU Non Konstruksi: Bidang (dropdown + modal baru), Sub Layanan, Keterangan, Kode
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

console.log('\n== 1. Halaman /tambah merender form flat (Bidang + modal baru + 3 input) ==');
const page = await get('/sbu-non-konstruksi/tambah');
check('status 200', page.status === 200);
check('select Bidang (name="bidang") ada', page.html.includes('name="bidang"'));
check('tombol + membuka modal #modalBidangBaru', page.html.includes('id="modalBidangBaru"') && page.html.includes('data-target="#modalBidangBaru"'));
check('input Sub Layanan (name="sub_layanan") ada', page.html.includes('name="sub_layanan"'));
check('input Keterangan (name="keterangan") ada', page.html.includes('name="keterangan"'));
check('input Kode (name="kode") ada', page.html.includes('name="kode"'));
check('TIDAK ada repeater sub_layanan[]', !page.html.includes('name="sub_layanan[]"'));
check('TIDAK ada modal #modalSubLayanan', !page.html.includes('id="modalSubLayanan"'));
check('modal baru punya input nama bidang', page.html.includes('id="bidang_baru_nama"'));
check('modal baru punya tombol Simpan', page.html.includes('id="btnSimpanBidang"'));
check('fungsi TomSelect diinisialisasi utk Bidang', page.html.includes("new TomSelect(bidangEl"));

console.log('\n== 2. Simpan master FLAT via POST /tambah (Bidang + Sub Layanan + Keterangan + Kode) ==');
const bidang = 'Bidang Flat ' + Date.now();
const subLayanan = 'Sub Layanan Flat';
const keterangan = 'Keterangan uji';
const kode = 'KSL-FLAT-01';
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
    check('sub_layanan tersimpan PLAIN (bukan JSON)', mrows[0].sub_layanan === subLayanan);
    let parsed = null;
    try { parsed = JSON.parse(mrows[0].sub_layanan); } catch (e) {}
    check('sub_layanan BUKAN array JSON', !Array.isArray(parsed));
    check('keterangan tersimpan', mrows[0].keterangan === keterangan);
    check('kode tersimpan di kode_sub_layanan', mrows[0].kode_sub_layanan === kode);
}

console.log('\n== 3. Form edit merender nilai flat ==');
const editPage = await get('/sbu-non-konstruksi/edit/' + masterId);
check('edit status 200', editPage.status === 200);
check('select Bidang ada', editPage.html.includes('name="bidang"'));
check('value sub layanan terisi', editPage.html.includes('value="' + subLayanan + '"'));
check('value keterangan terisi', editPage.html.includes('value="' + keterangan + '"'));
check('value kode terisi', editPage.html.includes('value="' + kode + '"'));
check('option bidang ter-selected', editPage.html.includes('value="' + bidang + '"') && editPage.html.includes('selected'));
check('edit TIDAK ada repeater sub_layanan[]', !editPage.html.includes('name="sub_layanan[]"'));

console.log('\n== 4. Index menampilkan kolom gabungan Sub Layanan + Keterangan ==');
const idx = await get('/sbu-non-konstruksi');
check('index status 200', idx.status === 200);
check('TIDAK ada kolom Keterangan terpisah', !idx.html.includes('<th>Keterangan</th>'));
check('header Kode ada', idx.html.includes('<th>Kode</th>'));
check('baris sub layanan tampil', idx.html.includes(subLayanan));
check('keterangan tampil sbg teks kecil di bawah sub layanan', idx.html.includes('<small class="text-muted">' + keterangan + '</small>'));
check('kode tampil di tabel', idx.html.includes(kode));

console.log('\n== 5. Validasi: Bidang + Sub Layanan wajib ==');
const badRes = await fetch(BASE + '/sbu-non-konstruksi/tambah', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ bidang: bidang, sub_layanan: '' }),
    redirect: 'manual'
});
check('tanpa sub layanan di-render ulang (200, error)', badRes.status === 200);

console.log('\n== CLEANUP ==');
if (masterId) await db.query('UPDATE sbu_non_konstruksi SET deleted_at = NOW() WHERE id = ?', [masterId]);
console.log('  Data uji dihapus (soft).');

console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length > 0) { console.log(fails.join('\n')); process.exit(1); }
else console.log('SEMUA TES LULUS');
process.exit(0);
