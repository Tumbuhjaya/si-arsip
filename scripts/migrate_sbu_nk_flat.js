// Migrasi sekali pakai: ubah master SBU Non Konstruksi ke model flat.
// 1. Tambahkan kolom `keterangan` jika belum ada.
// 2. Runtuhkan sub_layanan lama (JSON array) menjadi sub layanan pertama + kode pertama.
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
    // 1. Tambahkan kolom keterangan
    const hasKeterangan = await columnExists('sbu_non_konstruksi', 'keterangan');
    if (!hasKeterangan) {
        await db.query('ALTER TABLE sbu_non_konstruksi ADD COLUMN keterangan TEXT NULL');
        console.log('Kolom keterangan ditambahkan.');
    } else {
        console.log('Kolom keterangan sudah ada (skip).');
    }

    // 2. Runtuhkan JSON array sub_layanan ke entri pertama
    const [rows] = await db.query(
        `SELECT id, sub_layanan FROM sbu_non_konstruksi
         WHERE sub_layanan IS NOT NULL AND sub_layanan <> '' AND deleted_at IS NULL`
    );
    let collapsed = 0;
    for (const r of rows) {
        let parsed = null;
        try { parsed = JSON.parse(r.sub_layanan); } catch (e) { /* nilai legacy string */ }
        if (Array.isArray(parsed) && parsed.length) {
            const first = parsed[0];
            await db.query(
                'UPDATE sbu_non_konstruksi SET sub_layanan = ?, kode_sub_layanan = ? WHERE id = ?',
                [(first && first.sub_layanan) ? String(first.sub_layanan) : '', (first && first.kode) ? String(first.kode) : '', r.id]
            );
            collapsed++;
        }
    }
    console.log('Sub layanan JSON diruntuhkan: ' + collapsed + ' baris.');

    console.log('\nMigrasi selesai.');
    process.exit(0);
})().catch((err) => {
    console.error('Gagal migrasi:', err.message);
    process.exit(1);
});
