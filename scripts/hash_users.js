require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../config/database');

(async () => {
    const [rows] = await db.query('SELECT id, username, password FROM users WHERE deleted_at IS NULL');
    let migrated = 0;

    for (const u of rows) {
        // Sudah bcrypt (dimulai dengan $2a$/2b$/2y$) — lewati
        if (/^\$2[abxy]\$/.test(u.password || '')) continue;

        const hash = await bcrypt.hash(u.password, 10);
        await db.query('UPDATE users SET password = ? WHERE id = ?', [hash, u.id]);
        migrated++;
    }

    console.log('Selesai. User dengan password plaintext di-hash:', migrated);
    process.exit(0);
})().catch(err => {
    console.error('Gagal:', err.message);
    process.exit(1);
});
