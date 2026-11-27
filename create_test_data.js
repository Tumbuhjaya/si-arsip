const mysql = require('mysql2');
require('dotenv').config();

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'db_arsip',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const db = pool.promise();

async function test() {
    // Add personil to CV 4 (which exists)
    const cvId = 4;
    const personilId = 16; // Ir. Aris Susanto - has many pekerjaan
    
    console.log(`Adding personil ${personilId} to CV ${cvId}...`);
    
    const [result] = await db.query(
        'INSERT INTO cv_personil (id_cv, id_personil, posisi, keterangan) VALUES (?, ?, ?, ?)',
        [cvId, personilId, 'Team Leader', 'asli']
    );
    
    console.log(`Created cv_personil with ID: ${result.insertId}`);
    
    // Verify
    const [cvp] = await db.query('SELECT * FROM cv_personil WHERE deleted_at IS NULL');
    console.log('\nAll cv_personil after insert:');
    cvp.forEach(p => console.log(`  ID ${p.id}: cv=${p.id_cv}, personil=${p.id_personil}, posisi=${p.posisi}`));
    
    process.exit(0);
}

test().catch(err => {
    console.error(err);
    process.exit(1);
});
