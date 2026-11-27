const db = require('../config/database');

// No. Buku: TAHUN/NO URUT, dengan nomor urut per perusahaan dan per tahun.
// Perusahaan dikelompokkan berdasarkan nama agar entri duplikat/soft-deleted
// memakai urutan buku yang sama.
(async () => {
    try {
        const [rows] = await db.query(`
            SELECT p.id,
                   YEAR(COALESCE(p.tgl_kontrak, p.created_at, CURDATE())) AS tahun,
                   LOWER(TRIM(COALESCE(pr.nama, ''))) AS company_key
            FROM pekerjaan p
            LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id
            WHERE p.deleted_at IS NULL
            ORDER BY company_key ASC, tahun ASC, p.id ASC
        `);

        // Nomor buku data yang sudah dihapus dikosongkan agar tidak mengganggu urutan.
        await db.query('UPDATE pekerjaan SET no_buku = NULL WHERE deleted_at IS NOT NULL');

        const counters = {};
        let updated = 0;
        for (const r of rows) {
            const key = r.company_key + '|' + r.tahun;
            counters[key] = (counters[key] || 0) + 1;
            await db.query('UPDATE pekerjaan SET no_buku = ? WHERE id = ?', [
                r.tahun + '/' + String(counters[key]).padStart(3, '0'),
                r.id
            ]);
            updated++;
        }

        console.log('Backfill no_buku selesai. Baris diperbarui:', updated);
        console.log('Jumlah kelompok perusahaan/tahun:', Object.keys(counters).length);
    } catch (err) {
        console.error('Backfill gagal:', err.message);
        process.exitCode = 1;
    }
    process.exit();
})();
