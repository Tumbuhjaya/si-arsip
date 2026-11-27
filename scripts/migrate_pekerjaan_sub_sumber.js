// Migrasi: perluas relasi pekerjaan <-> sub klasifikasi agar bisa menunjuk ke
// master sub_klasifikasi, NIB (KBLI), SBU Konstruksi, atau SBU Non Konstruksi.
// 1. Tambahkan kolom `sumber` (master|nib|sbu_konstruksi|sbu_non_konstruksi).
// 2. Tambahkan kolom `id_sumber` (id baris pada tabel sumber).
// 3. Jadikan `id_sub_klasifikasi` nullable (NULL utk nib / sbu_non_konstruksi).
// 4. Backfill data lama: semua adalah master → id_sumber = id_sub_klasifikasi.
const db = require('../config/database');

async function columnExists(table, column) {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
        [table, column]
    );
    return rows[0].c > 0;
}

(async () => {
    const table = 'pekerjaan_sub_klasifikasi';

    const hasSumber = await columnExists(table, 'sumber');
    const hasIdSumber = await columnExists(table, 'id_sumber');

    if (!hasSumber && !hasIdSumber) {
        await db.query(
            `ALTER TABLE ${table}
             ADD COLUMN sumber VARCHAR(50) NOT NULL DEFAULT 'master',
             ADD COLUMN id_sumber INT NULL AFTER id_sub_klasifikasi,
             MODIFY COLUMN id_sub_klasifikasi INT NULL`
        );
        console.log('Kolom sumber & id_sumber ditambahkan; id_sub_klasifikasi dijadikan nullable.');
    } else {
        console.log('Kolom sumber/id_sumber sudah ada (skip).');
    }

    // Backfill data lama: semua baris yang sudah ada adalah master.
    const [res] = await db.query(
        `UPDATE ${table}
         SET id_sumber = id_sub_klasifikasi, sumber = 'master'
         WHERE id_sumber IS NULL AND id_sub_klasifikasi IS NOT NULL`
    );
    console.log('Backfill baris lama (sumber=master): ' + res.affectedRows + ' baris.');

    const [distinct] = await db.query(`SELECT sumber, COUNT(*) AS c FROM ${table} GROUP BY sumber`);
    console.log('Distribusi sumber:', distinct.map(r => r.sumber + ' (' + r.c + ')').join(', '));

    console.log('\nMigrasi selesai.');
    process.exit(0);
})().catch(err => {
    console.error('Gagal migrasi:', err.message);
    process.exit(1);
});
