// Patch pp-level seleksi cv_personil_pekerjaan (idempotent).
// 1. Pastikan skema pp-level: kolom id_pp, FK id_pp, unique (id_cv_personil, id_pp),
//    hapus unique lama (id_cv_personil, id_pekerjaan).
// 2. Backfill id_pp utk baris lama yang masih NULL & resolvable (via personil yang sama).
// 3. Tetapkan target persis utk cv_personil 7: hanya id_pp=50 (job 29, Dessy Tri Nugraheni).
const db = require('../config/database');

async function tableExists(table) {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = ?`, [table]);
    return rows[0].c > 0;
}

async function ensureSchema(table) {
    if (!(await tableExists(table))) {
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
                KEY idx_cvpp_pekerjaan (id_pekerjaan),
                UNIQUE KEY unique_cv_personil_pp (id_cv_personil, id_pp)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
        console.log(`Tabel ${table} dibuat (skema pp-level).`);
        return;
    }

    // id_pp column
    const [cols] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp'`, [table]);
    if (cols[0].c === 0) {
        await db.query(`ALTER TABLE ${table} ADD COLUMN id_pp INT NULL AFTER id_pekerjaan`);
        console.log('  -> kolom id_pp ditambahkan.');
    }

    // FK id_pp (perlu indeks dulu)
    const [fkPp] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.key_column_usage
         WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp' AND referenced_table_name IS NOT NULL`, [table]);
    if (fkPp[0].c === 0) {
        const [idxPp] = await db.query(
            `SELECT COUNT(*) AS c FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id_pp'`, [table]);
        if (idxPp[0].c === 0) {
            await db.query(`ALTER TABLE ${table} ADD INDEX idx_id_pp (id_pp)`);
            console.log('  -> indeks id_pp ditambahkan.');
        }
        await db.query(`ALTER TABLE ${table} ADD CONSTRAINT fk_cvpp_idpp FOREIGN KEY (id_pp) REFERENCES pekerjaan_personil(id) ON DELETE CASCADE`);
        console.log('  -> FK id_pp -> pekerjaan_personil(id) ditambahkan.');
    }

    // unique baru DULU (cover FK ibfk_1 berawalan id_cv_personil), baru drop yang lama
    const [uniqNew] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND table_name = ? AND index_name = 'unique_cv_personil_pp'`, [table]);
    if (uniqNew[0].c === 0) {
        await db.query(`ALTER TABLE ${table} ADD UNIQUE KEY unique_cv_personil_pp (id_cv_personil, id_pp)`);
        console.log('  -> unique key baru (id_cv_personil, id_pp) dibuat.');
    }
    const [uniqOld] = await db.query(
        `SELECT COUNT(*) AS c FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND table_name = ? AND index_name = 'unique_cv_personil_pekerjaan'`, [table]);
    if (uniqOld[0].c > 0) {
        await db.query(`ALTER TABLE ${table} DROP INDEX unique_cv_personil_pekerjaan`);
        console.log('  -> unique key lama (id_cv_personil, id_pekerjaan) dihapus.');
    }
}

async function backfillIdPp() {
    // Baris aktif yang id_pp-nya masih NULL. Coba resolve ke pp milik personil yang sama.
    const [rows] = await db.query(`
        SELECT r.id, r.id_cv_personil, r.id_pekerjaan, cp.id_personil
        FROM cv_personil_pekerjaan r
        JOIN cv_personil cp ON cp.id = r.id_cv_personil
        WHERE r.deleted_at IS NULL AND r.id_pp IS NULL`);
    let filled = 0;
    for (const r of rows) {
        const [pps] = await db.query(
            `SELECT id FROM pekerjaan_personil
             WHERE id_pekerjaan = ? AND id_personil = ? AND deleted_at IS NULL
             ORDER BY id ASC`, [r.id_pekerjaan, r.id_personil]);
        if (pps.length > 0) {
            await db.query(
                `UPDATE cv_personil_pekerjaan SET id_pp = ?
                 WHERE id = ? AND deleted_at IS NULL`, [pps[0].id, r.id]);
            filled++;
        } else {
            console.log(`  warn: baris ${r.id} (cv_personil=${r.id_cv_personil}, pekerjaan=${r.id_pekerjaan}) tak ada pp utk personil ${r.id_personil} — dibiarkan NULL.`);
        }
    }
    if (filled) console.log(`Backfill: ${filled} baris diberi id_pp sesuai personil masing-masing.`);
}

async function setTargetPersonil7() {
    const TARGET_CP = 7;
    const TARGET_PP = 50;

    // Cek validity target
    const [src] = await db.query(
        `SELECT id_pekerjaan, id_personil FROM pekerjaan_personil WHERE id = ? AND deleted_at IS NULL`, [TARGET_PP]);
    if (src.length === 0) {
        throw new Error(`pekerjaan_personil ${TARGET_PP} tidak ada / terhapus — cek data.`);
    }
    const targetPekerjaan = src[0].id_pekerjaan;

    // Ada relasi cv_personil dengan id 7?
    const [cp] = await db.query(`SELECT id, id_personil, id_cv FROM cv_personil WHERE id = ?`, [TARGET_CP]);
    if (cp.length === 0) throw new Error(`cv_personil ${TARGET_CP} tidak ada.`);

    // Soft delete semua baris aktif kecuali target. Catatan: `NOT (id_pp = ?)` TIDAK cocok utk
    // baris dgn id_pp NULL (NULL = false), jadi pakai COALESCE supaya baris NULL ikut terhapus.
    await db.query(
        `UPDATE cv_personil_pekerjaan SET deleted_at = NOW()
         WHERE id_cv_personil = ? AND deleted_at IS NULL AND COALESCE(id_pp, 0) <> ?`,
        [TARGET_CP, TARGET_PP]);

    // Upsert baris target
    await db.query(
        `INSERT INTO cv_personil_pekerjaan (id_cv_personil, id_pekerjaan, id_pp)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE deleted_at = NULL, id_pekerjaan = VALUES(id_pekerjaan)`,
        [TARGET_CP, targetPekerjaan, TARGET_PP]);

    // Sesuaikan semua baris target yang masih hidup ke id_pekerjaan yg benar
    await db.query(
        `UPDATE cv_personil_pekerjaan SET id_pekerjaan = ?, deleted_at = NULL
         WHERE id_cv_personil = ? AND id_pp = ?`,
        [targetPekerjaan, TARGET_CP, TARGET_PP]);

    console.log(`Target cv_personil ${TARGET_CP} diset persis ke id_pp=${TARGET_PP} (pekerjaan ${targetPekerjaan}).`);
}

(async () => {
    const table = 'cv_personil_pekerjaan';
    await ensureSchema(table);
    await backfillIdPp();
    await setTargetPersonil7();

    // Verifikasi
    const [rows] = await db.query(
        `SELECT id, id_cv_personil, id_pekerjaan, id_pp, deleted_at
         FROM cv_personil_pekerjaan WHERE id_cv_personil = 7 ORDER BY id`);
    console.log('State akhir cv_personil 7:'); console.table(rows);

    console.log('\nPatch selesai.');
    process.exit(0);
})().catch(err => {
    console.error('Gagal patch:', err.message);
    process.exit(1);
});