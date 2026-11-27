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
        // Check if table exists
        const [tables] = await db.query(`
            SELECT TABLE_NAME FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'master_cv'
        `, [process.env.DB_NAME || 'db_arsip']);

        if (tables.length === 0) {
            await db.query(`
                CREATE TABLE master_cv (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    id_perusahaan INT NOT NULL,
                    file VARCHAR(255) NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    deleted_at TIMESTAMP NULL,
                    FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            `);
            console.log('Table master_cv created successfully.');
        } else {
            console.log('Table master_cv already exists, skipping.');
        }

        console.log('Migration master_cv completed!');
    } catch (err) {
        console.error('Migration error:', err.message);
    } finally {
        conn.end();
        process.exit(0);
    }
}

migrate();
