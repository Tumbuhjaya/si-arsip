/**
 * helpers/lokasiDisplay.js
 *
 * Membangun teks lokasi pekerjaan sesuai inputan pengguna:
 *   - nasional (atau provinsi "Republik Indonesia") -> "Republik Indonesia"
 *   - seluruh kabupaten/kota satu provinsi terpilih  -> "Provinsi <nama provinsi>"
 *   - kabupaten/kota tertentu                         -> "<kabupaten_kota>" (dipisah ', ' bila >1)
 *
 * Dipakai bersama oleh routes/personil.js (kolom Lokasi step 2/3/4)
 * dan routes/cv.js (field b "Lokasi Proyek" pada Word CV).
 */

/**
 * @param {import('mysql2/promise').Pool} db
 * @param {Array<number|string>} pekerjaanIds
 * @returns {Promise<Object<string,string>>} map { id_pekerjaan: teks }
 */
async function buildLokasiDisplayMap(db, pekerjaanIds) {
    const map = {};
    const ids = (pekerjaanIds || []).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
    if (ids.length === 0) return map;

    const placeholders = ids.map(() => '?').join(',');

    // Master lokasi (dipakai utk deteksi "seluruh provinsi terpilih"). created_at dipakai
    // agar baris master yang DITAMBAHKAN BELAKANGAN (mis. Kabupaten Magelang) tidak
    // menggagalkan deteksi utk pekerjaan yang sudah memilih semua kabupaten saat itu.
    const [allLokasi] = await db.query('SELECT id, provinsi, kabupaten_kota, created_at FROM lokasi WHERE deleted_at IS NULL');
    const provById = {};
    const kabById = {};
    const tsByProv = {}; // { provinsi: [timestamp, ...] }
    allLokasi.forEach(l => {
        provById[l.id] = l.provinsi || '';
        kabById[l.id] = l.kabupaten_kota || '';
        const p = l.provinsi || '';
        if (!tsByProv[p]) tsByProv[p] = [];
        tsByProv[p].push(l.created_at ? new Date(l.created_at).getTime() : 0);
    });
    Object.keys(tsByProv).forEach(p => tsByProv[p].sort((a, b) => a - b));

    // Lokasi terpilih untuk tiap pekerjaan + waktu pemilihan terakhir (snapshot)
    const [rows] = await db.query(`
        SELECT pl.id_pekerjaan, pl.id_lokasi, pl.created_at
        FROM pekerjaan_lokasi pl
        JOIN lokasi l ON pl.id_lokasi = l.id AND l.deleted_at IS NULL
        WHERE pl.deleted_at IS NULL AND pl.id_pekerjaan IN (${placeholders})
    `, ids);

    const selIdsByPekerjaan = {}; // { id: Set(id_lokasi) }
    const selTimeById = {};       // { id: timestamp pemilihan terakhir }
    rows.forEach(r => {
        if (!selIdsByPekerjaan[r.id_pekerjaan]) {
            selIdsByPekerjaan[r.id_pekerjaan] = new Set();
            selTimeById[r.id_pekerjaan] = 0;
        }
        selIdsByPekerjaan[r.id_pekerjaan].add(r.id_lokasi);
        const t = r.created_at ? new Date(r.created_at).getTime() : 0;
        if (t > selTimeById[r.id_pekerjaan]) selTimeById[r.id_pekerjaan] = t;
    });

    // lokasi_type per pekerjaan
    const [pRows] = await db.query(
        `SELECT id, lokasi_type FROM pekerjaan WHERE id IN (${placeholders})`,
        ids
    );
    const typeById = {};
    pRows.forEach(r => { typeById[r.id] = r.lokasi_type; });

    // Jumlah master lokasi satu provinsi yang sudah ada pada saat pemilihan (<= selTime)
    function totalProvAt(p, selTime) {
        const list = tsByProv[p] || [];
        if (!selTime) return list.length;
        let n = 0;
        for (let i = 0; i < list.length; i++) {
            if (list[i] <= selTime) n++;
        }
        return n;
    }

    ids.forEach(id => {
        if (typeById[id] === 'nasional') { map[id] = 'Republik Indonesia'; return; }
        const selIds = selIdsByPekerjaan[id];
        if (!selIds || selIds.size === 0) { map[id] = ''; return; }
        const selTime = selTimeById[id] || 0;

        const byProv = {};
        selIds.forEach(lid => {
            const p = provById[lid] || '';
            if (!byProv[p]) byProv[p] = [];
            byProv[p].push(lid);
        });

        const parts = [];
        Object.keys(byProv).forEach(p => {
            const selected = byProv[p];
            if (p === 'Republik Indonesia') {
                parts.push('Republik Indonesia');
                return;
            }
            const total = totalProvAt(p, selTime);
            const totalInMaster = (tsByProv[p] || []).length;
            // Untuk provinsi besar, toleransi kurang 1 entri: data lama bisa tersimpan
            // sebelum satu kabupaten/kota ditambahkan ke master, sehingga tampak
            // "seluruh provinsi" kurang satu. Samakan dengan loadLokasiDisplayBatch
            // (halaman /pekerjaan) agar label lokasi konsisten di semua halaman.
            const isLargeProvince = totalInMaster >= 10;
            const allSelected = total === 0
                || selected.length >= total
                || (isLargeProvince && selected.length >= total - 1);
            if (allSelected) {
                // Seluruh kabupaten/kota provinsi ini terpilih → tampilkan provinsi
                parts.push('Provinsi ' + p);
            } else {
                selected.forEach(lid => parts.push(kabById[lid] || ('Provinsi ' + p)));
            }
        });
        map[id] = parts.join(', ');
    });

    return map;
}

/**
 * Ubah daftar lokasi (bentuk { provinsi, kabupaten_kota }) menjadi label tampilan
 * bertingkat yang seragam:
 *   - seluruh provinsi / nasional -> "Provinsi <nama provinsi>" / "Republik Indonesia"
 *   - kabupaten/kota tertentu    -> "<kabupaten_kota>" (mis. "Kabupaten Grobogan")
 *
 * @param {Array<{provinsi?: string, kabupaten_kota?: string}>} items
 * @returns {string[]} label siap tampil (tanpa entri kosong)
 */
function formatLokasiLabels(items) {
    return (items || []).map(item => {
        if (!item) return '';
        const provinsi = String(item.provinsi || '').trim();
        const kabupaten = String(item.kabupaten_kota || '').trim();
        if (kabupaten) return kabupaten;
        if (!provinsi) return '';
        const low = provinsi.toLowerCase();
        if (low === 'republik indonesia' || low === 'nasional') return 'Republik Indonesia';
        return 'Provinsi ' + provinsi;
    }).filter(Boolean);
}

/**
 * Versi teks dari formatLokasiLabels untuk data-lokasi / ringkasan satu baris.
 * @param {Array<{provinsi?: string, kabupaten_kota?: string}>} items
 * @param {string} [separator]
 * @returns {string}
 */
function formatLokasiText(items, separator = ', ') {
    return formatLokasiLabels(items).join(separator);
}

module.exports = { buildLokasiDisplayMap, formatLokasiLabels, formatLokasiText };
