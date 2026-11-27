// Migrasi: tambahkan tabel cv_personil_pekerjaan untuk relasi
// antara cv_personil dan pekerjaan yang dipilih (curated) untuk CV.
const db = require('../config/database');

async function tableExists(table) {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = ?`,
        [table]
    );
    return rows[0].c > 0;
}

(async () => {
    const table = 'cv_personil_pekerjaan';

    const exists = await tableExists(table);

    if (!exists) {
        // Fresh create: resume disimpan per sumber pekerjaan_personil (id_pp), bukan per pekerjaan,
        // supaya baris pekerjaan yang sama (beda personil) bisa dibedakan saat dirender centang.
        await db.query(`
            CREATE TABLE ${table} (
                id INT AUTO_INCREMENT PRIMARY KEY,
                id_cv_personil INT NOT NULL,
                id_pekerjaan INT NOT NULL,
                id_pp INT NULL COMMENT 'pekerjaan_personil.id — sumber seleksi resume',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                deleted_at TIMESTAMP NULL,
                FOREIGN KEY (id_cv_personil) REFERENCES cv_personil(id) ON DELETE CASCADE,
                FOREIGN KEY (id_pekerjaan) REFERENCES pekerjaan(id) ON DELETE CASCADE,
                FOREIGN KEY (id_pp) REFERENCES pekerjaan_personil(id) ON DELETE CASCADE,
                UNIQUE KEY unique_cv_personil_pp (id_cv_personil, id_pp)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log(`Tabel ${table} dibuat.`);
    } else {
        console.log(`Tabel ${table} sudah ada — cek kolom id_pp & unique key.`);
        // Cek apakah kolom id_pp sudah ada
        const [cols] = await db.query(
            `SELECT COUNT(*) AS c FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp'`,
            [table]
        );
        if (cols[0].c === 0) {
            await db.query(`ALTER TABLE ${table} ADD COLUMN id_pp INT NULL AFTER id_pekerjaan`);
            console.log('  -> kolom id_pp ditambahkan.');
        } else {
            console.log('  -> kolom id_pp sudah ada (skip).');
        }

        // Cek & tambah FK id_pp -> pekerjaan_personil(id) (paralel dgn fresh-create; dijaga idempotent)
        const [fkPpRows] = await db.query(
            `SELECT constraint_name FROM information_schema.key_column_usage
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp' AND referenced_table_name IS NOT NULL`,
            [table]
        );
        if (fkPpRows.length === 0) {
            const [idxPpRows] = await db.query(
                `SELECT index_name FROM information_schema.statistics
                 WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp'`,
                [table]
            );
            if (idxPpRows.length === 0) {
                await db.query(`ALTER TABLE ${table} ADD INDEX idx_id_pp (id_pp)`);
                console.log('  -> indeks pada id_pp ditambahkan (perlu utk FK).');
            }
            await db.query(`ALTER TABLE ${table} ADD CONSTRAINT fk_cvpp_idpp FOREIGN KEY (id_pp) REFERENCES pekerjaan_personil(id) ON DELETE CASCADE`);
            console.log('  -> FK id_pp -> pekerjaan_personil(id) ditambahkan.');
        } else {
            console.log('  -> FK id_pp sudah ada (skip).');
        }

        // Cek unique key baru (pp-level) — DITAMBAHKAN DULU (sebelum drop yang lama) karena
        // FK ibfk_1 (id_cv_personil -> cv_personil.id) butuh indeks berawalan id_cv_personil.
        // Kalau unique_cv_personil_pekerjaan lama didrop duluan, MySQL menolak: index itu dipakai
        // sebagai child-side index FK. Setelah unique baru (id_cv_personil, id_pp) ada, FK bisa
        // memakainya, sehingga unique lama boleh dihapus.
        const [idxRows2] = await db.query(
            `SELECT index_name FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND table_name = ? AND index_name = 'unique_cv_personil_pp'`,
            [table]
        );
        if (idxRows2.length === 0) {
            await db.query(`ALTER TABLE ${table} ADD UNIQUE KEY unique_cv_personil_pp (id_cv_personil, id_pp)`);
            console.log('  -> unique key baru (id_cv_personil, id_pp) dibuat (mendahului drop unique lama).');
        } else {
            console.log('  -> unique key baru sudah ada (skip).');
        }

        // Cek unique key lama (pekerjaan-level) dan hapus — sekarang aman karena FK ibfk_1
        // sudah tercover unique key baru.
        const [idxRows] = await db.query(
            `SELECT index_name FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND table_name = ? AND index_name = 'unique_cv_personil_pekerjaan'`,
            [table]
        );
        if (idxRows.length > 0) {
            await db.query(`ALTER TABLE ${table} DROP INDEX unique_cv_personil_pekerjaan`);
            console.log('  -> unique key lama (id_cv_personil, id_pekerjaan) dihapus.');
        } else {
            console.log('  -> unique key lama sudah tidak ada (skip).');
        }
    }

    console.log('\nMigrasi selesai.');
    process.exit(0);
})().catch(err => {
    console.error('Gagal migrasi:', err.message);
    process.exit(1);
});