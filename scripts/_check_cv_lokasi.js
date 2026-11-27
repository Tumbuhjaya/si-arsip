const db = require('../config/database');
const { buildLokasiDisplayMap } = require('../helpers/lokasiDisplay');
(async () => {
    try {
        const [cv] = await db.query('SELECT * FROM cv WHERE id=10');
        console.log('cv', cv[0]);
        const [cp] = await db.query('SELECT * FROM cv_personil WHERE id_cv=10');
        console.log('cv_personil', cp.map(r => ({ id: r.id, id_personil: r.id_personil })));
        for (const p of cp) {
            const [rows] = await db.query(`
                SELECT pp.id, pp.id_pekerjaan, p.nama, p.lokasi_type
                FROM pekerjaan_personil pp JOIN pekerjaan p ON p.id=pp.id_pekerjaan
                WHERE pp.id_personil=? AND pp.deleted_at IS NULL AND p.deleted_at IS NULL
            `, [p.id_personil]);
            const map = await buildLokasiDisplayMap(db, rows.map(r => r.id_pekerjaan));
            console.log('personil', p.id_personil);
            rows.forEach(r => console.log(' ', r.id_pekerjaan, r.lokasi_type, '=>', map[r.id_pekerjaan]));
        }
    } catch (e) { console.error(e.message); }
    process.exit(0);
})();
