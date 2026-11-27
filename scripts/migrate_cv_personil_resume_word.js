const mysql = require('mysql2');
require('dotenv').config();

async function migrate() {
    const conn = mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'db_arsip'
    });

    const db = conn.promise();

    try {
        // Cek apakah kolom resume_word sudah ada
        const [cols] = await db.query(`
            SELECT COLUMN_NAME FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'cv_personil' AND COLUMN_NAME = 'resume_word'
        `, [process.env.DB_NAME || 'db_arsip']);

        if (cols.length === 0) {
            await db.query(`ALTER TABLE cv_personil ADD COLUMN resume_word VARCHAR(255) NULL AFTER file_word`);
            console.log('Column resume_word added to cv_personil.');
        } else {
            console.log('Column resume_word already exists, skipping.');
        }

        console.log('Migration cv_personil resume_word completed!');
    } catch (err) {
        console.error('Migration error:', err.message);
    } finally {
        conn.end();
        process.exit(0);
    }
}

migrate();