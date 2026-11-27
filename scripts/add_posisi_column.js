require('dotenv').config();
const db = require('../config/database');

(async () => {
    try {
        // Cek apakah kolom sudah ada
        const [cols] = await db.query("SHOW COLUMNS FROM users LIKE 'posisi'");
        if (cols.length > 0) {
            console.log('Kolom posisi sudah ada.');
            process.exit(0);
        }

        // Tambah kolom posisi
        await db.query(`
            ALTER TABLE users
            ADD COLUMN posisi ENUM('user', 'editor', 'administrator') DEFAULT 'user' AFTER nama_lengkap
        `);
        console.log('Kolom posisi berhasil ditambahkan.');

        // Update user existing (default ke 'user')
        await db.query("UPDATE users SET posisi = 'user' WHERE posisi IS NULL");
        console.log('User existing di-update posisi = user.');

        process.exit(0);
    } catch (err) {
        console.error('Error:', err.message);
        process.exit(1);
    }
})();