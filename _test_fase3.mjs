// Verifikasi Fase3: render halaman (EJS tanpa error), isolasi session pending per perusahaan,
// penjajaran teal, copy "Tingkat Risiko", badge status KBLI, fix Tom Select, a11y.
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

// Bersihkan sisa data uji dari run sebelumnya
async function cleanupCompany(rows) {
    for (const s of rows) {
        await db.query('DELETE FROM akta_perusahaan WHERE id_perusahaan = ?', [s.id]);
        await db.query('DELETE FROM perusahaan_sub_klasifikasi WHERE id_perusahaan = ?', [s.id]);
        const [sn] = await db.query('SELECT id FROM nib_perusahaan WHERE id_perusahaan = ?', [s.id]);
        for (const n of sn) {
            await db.query('DELETE FROM nib_perusahaan_detail WHERE id_nib = ?', [n.id]);
            await db.query('DELETE FROM nib_perusahaan WHERE id = ?', [n.id]);
        }
        await db.query('DELETE FROM perusahaan WHERE id = ?', [s.id]);
    }
}
const [stale] = await db.query('SELECT id, nama FROM perusahaan WHERE nama LIKE ?', ['__TEST_F3_%']);
await cleanupCompany(stale);

// Buat 2 company scratch untuk uji isolasi
const [c1] = await db.query('INSERT INTO perusahaan (nama) VALUES (?)', ['__TEST_F3_A']);
const [c2] = await db.query('INSERT INTO perusahaan (nama) VALUES (?)', ['__TEST_F3_B']);

// ---------- 1. Render halaman kunci ----------
console.log('\n== 1. Render halaman (EJS tanpa error) ==');
const pages = ['/', '/perusahaan', '/perusahaan/edit/1?tab=nib', '/perusahaan/edit/11?tab=nib',
    '/perusahaan/tambah', '/perusahaan/tambah-ijin?jenis=akta_perusahaan&perusahaan_id=1',
    '/pekerjaan/tambah', '/pekerjaan/edit/1', '/sub-klasifikasi/tambah', '/personil/edit/1',
    '/dinas', '/klasifikasi', '/ijin-usaha', '/jurusan', '/universitas', '/kualifikasi-ska', '/klbi', '/sbu-non-konstruksi'];
for (const p of pages) {
    const { status, html } = await get(p);
    const err = /ReferenceError|is not defined|SyntaxError/.test(html);
    check('render ' + p + ' (200, tanpa error EJS)', status === 200 && !err, { status, err });
}

// ---------- 2. Penjajaran teal ----------
console.log('\n== 2. Penjajaran teal ==');
{
    const { html } = await get('/perusahaan/edit/1');
    check('override btn-primary teal ada', html.includes('.btn-primary {') && html.includes('#00bc8c'), null);
    check('focus ring teal ada', html.includes('rgba(0, 188, 140, .25)'), null);
    check('text-primary → teal', html.includes('color: #00bc8c !important'), null);
    check('tidak ada #007bff', !html.includes('#007bff'), null);
    check('tab aktif teal', html.includes('border-bottom-color: #00bc8c'), null);
}

// ---------- 3. Copy "Tingkat Risiko" ----------
console.log('\n== 3. Copy Tingkat Risiko ==');
{
    const { html } = await get('/perusahaan/edit/11?tab=nib');
    check('label/modal Tingkat Risiko', html.includes('Tingkat Risiko'), null);
    check('tidak ada "Tingkat Resiko"', !html.includes('Tingkat Resiko'), null);
    const { html: t2 } = await get('/perusahaan/tambah-ijin?jenis=nib');
    check('tambah-ijin (jenis=nib) label Tingkat Risiko', t2.includes('Tingkat Risiko'), null);
}

// ---------- 4. Badge status KBLI ----------
console.log('\n== 4. Badge status KBLI ==');
{
    const { html } = await get('/perusahaan/edit/11?tab=nib');
    // cek renderer badge status dipakai di tabel (baik data atau empty-state)
    check('badge status KBLI di-render', html.includes('Belum Terverifikasi') || html.includes('kblStatusBadgeHtml'), null);
}

// ---------- 5. Fix Tom Select (pekerjaan) ----------
console.log('\n== 5. Tom Select double-init fix ==');
{
    const { html } = await get('/pekerjaan/tambah');
    check('id_dinas ditandai handled', html.includes('id="id_dinas" name="id_dinas" data-tomselect-initialized="true"'), null);
    check('id_pejabat ditandai handled', html.includes('id="id_pejabat" name="id_pejabat" data-tomselect-initialized="true"'), null);
    check('id_perusahaan ditandai handled', html.includes('id="id_perusahaan" name="id_perusahaan" data-tomselect-initialized="true"'), null);
}

// ---------- 6. Aksesibilitas (aria auto-label + back-to-top) ----------
console.log('\n== 6. Aksesibilitas ==');
{
    const { html } = await get('/perusahaan');
    check('helper aria auto-label ada di footer', html.includes("$('.btn[title]')"), null);
    check('back-to-top punya aria-label', html.includes('aria-label="Kembali ke atas"'), null);
    check('helper showError ada', html.includes('function showError(message)'), null);
}

// ---------- 7. Isolasi session pending per perusahaan ----------
console.log('\n== 7. Isolasi pending per perusahaan ==');
{
    // Push pending akta untuk perusahaan A (scratch)
    const body1 = new URLSearchParams({
        jenis_dokumen: 'akta_perusahaan',
        perusahaan_id: String(c1.insertId),
        tanggal: '2026-01-01',
        nomor: 'NOTARIS-A-001',
        nama_notaris: 'Notaris Uji Alpha'
    });
    const r1 = await fetch(BASE + '/perusahaan/tambah-ijin', {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body1,
        redirect: 'manual'
    });
    check('POST tambah-ijin A redirect (302)', r1.status === 302, r1.status);

    // Push pending akta untuk perusahaan B (scratch)
    const body2 = new URLSearchParams({
        jenis_dokumen: 'akta_perusahaan',
        perusahaan_id: String(c2.insertId),
        tanggal: '2026-02-02',
        nomor: 'NOTARIS-B-002',
        nama_notaris: 'Notaris Uji Beta'
    });
    const r2 = await fetch(BASE + '/perusahaan/tambah-ijin', {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body2,
        redirect: 'manual'
    });
    check('POST tambah-ijin B redirect (302)', r2.status === 302, r2.status);

    // Edit A harus menampilkan pending A, TANPA pending B
    const { html: editA } = await get('/perusahaan/edit/' + c1.insertId + '?tab=akta_perusahaan');
    check('A menampilkan pending-nya sendiri', editA.includes('Notaris Uji Alpha'), null);
    check('A TIDAK bocorkan pending B', !editA.includes('Notaris Uji Beta'), null);

    // Edit B harus menampilkan pending B, TANPA pending A
    const { html: editB } = await get('/perusahaan/edit/' + c2.insertId + '?tab=akta_perusahaan');
    check('B menampilkan pending-nya sendiri', editB.includes('Notaris Uji Beta'), null);
    check('B TIDAK bocorkan pending A', !editB.includes('Notaris Uji Alpha'), null);

    // Edit perusahaan nyata (id 1) tidak boleh bocorkan pending scratch
    const { html: editReal } = await get('/perusahaan/edit/1?tab=akta_perusahaan');
    check('perusahaan nyata tidak bocorkan pending A/B', !editReal.includes('Notaris Uji Alpha') && !editReal.includes('Notaris Uji Beta'), null);

    // Push pending TANPA perusahaan_id → scope "baru"; tampil di halaman /tambah, bukan di edit
    const body = new URLSearchParams({
        jenis_dokumen: 'akta_perusahaan',
        tanggal: '2026-03-03',
        nomor: 'NOTARIS-NEW-003',
        nama_notaris: 'Notaris Uji Baru'
    });
    const r3 = await fetch(BASE + '/perusahaan/tambah-ijin', {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body,
        redirect: 'manual'
    });
    check('POST tambah-ijin baru redirect (302)', r3.status === 302, r3.status);

    // Debug: check session by hitting a debug endpoint (we'll add one temporarily)
    // Actually, let's manually check what pushPending stored by querying the session logic
    // We'll just add a debug GET to /tambah-ijin?jenis=akta_perusahaan to see if pendingNib shows it
    // Wait, the debug is for nib. Let's just check the form render logic for pending in /tambah
    // First, check the actual session by making another POST to see if it persists
    const { html: tambahPage2 } = await get('/perusahaan/tambah');
    console.log('  Debug 2nd GET /tambah len:', tambahPage2.length);
    check('halaman /tambah menampilkan pending "baru"', tambahPage2.includes('Notaris Uji Baru'), null);
    const { html: editReal2 } = await get('/perusahaan/edit/1?tab=akta_perusahaan');
    check('edit nyata tidak bocorkan pending "baru"', !editReal2.includes('Notaris Uji Baru'), null);
}

// ---------- Cleanup ----------
console.log('\n== CLEANUP ==');
await cleanupCompany([{ id: c1.insertId }, { id: c2.insertId }]);
console.log('  Data uji dibersihkan.');

// ---------- Result ----------
console.log('\n==================');
console.log('PASS: ' + passCount + ', FAIL: ' + fails.length);
if (fails.length) { console.log('FAILED:\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('SEMUA TES LULUS');
process.exit(0);
