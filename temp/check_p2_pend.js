const db = require('../config/database');

(async () => {
    const [p] = await db.query('SELECT id, id_personil, tingkat_pendidikan, berkas_pendidikan, nama_berkas_pendidikan, deleted_at FROM pendidikan WHERE id_personil = 2 ORDER BY id');
    console.log(JSON.stringify(p, null, 1));
    process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
