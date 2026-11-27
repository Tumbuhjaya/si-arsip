const db = require('./config/database');

async function check() {
    try {
        const hrvIds = [1];          // CV. HRV Planner Consultant
        const tumbuhIds = [11, 110]; // PT. + CV. Tumbuh Jaya Desain
        const [perTahunRows] = await db.query(`
            SELECT YEAR(COALESCE(tgl_kontrak, tgl_selesai)) AS tahun,
                   SUM(CASE WHEN id_perusahaan IN (?) THEN 1 ELSE 0 END) AS hrv,
                   SUM(CASE WHEN id_perusahaan IN (?) THEN 1 ELSE 0 END) AS tumbuh
            FROM pekerjaan
            WHERE deleted_at IS NULL
              AND id_perusahaan IN (?)
              AND COALESCE(tgl_kontrak, tgl_selesai) IS NOT NULL
            GROUP BY tahun
            ORDER BY tahun DESC
            LIMIT 8
        `, [hrvIds, tumbuhIds, hrvIds.concat(tumbuhIds)]);
        
        console.log('Query result:', JSON.stringify(perTahunRows, null, 2));

        const [companies] = await db.query(`SELECT id_perusahaan, nama_perusahaan FROM perusahaan WHERE id_perusahaan IN (1, 11, 110)`);
        console.log('Perusahaan matching:', JSON.stringify(companies, null, 2));

        const [allPerusahaan] = await db.query(`SELECT id_perusahaan, nama_perusahaan FROM perusahaan LIMIT 10`);
        console.log('All Perusahaan:', JSON.stringify(allPerusahaan, null, 2));

        process.exit(0);
    } catch(err) {
        console.error(err);
        process.exit(1);
    }
}

check();
