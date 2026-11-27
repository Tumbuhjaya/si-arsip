const mysql = require('mysql2');
require('dotenv').config();
const bcrypt = require('bcryptjs');

async function initializeDatabase() {
    // Koneksi tanpa database untuk membuat database
    const conn = mysql.createConnection({
        host: process.env.DB_HOST || '147.139.167.33',
        user: process.env.DB_USER || 'root',
        user: process.env.DB_PORT || '33061',
        password: process.env.DB_PASSWORD || 'grafika9'
    });

    const dbName = process.env.DB_NAME || 'siarsip_tjd_hrv';

    conn.promise().query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
        .then(() => {
            console.log(`Database ${dbName} siap.`);
            conn.end();
            return createTables();
        })
        .catch(err => {
            console.error('Error creating database:', err);
            conn.end();
            process.exit(1);
        });
}

async function createTables() {
    const db = require('./database');

    const tables = [
        `CREATE TABLE IF NOT EXISTS dinas (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            alamat TEXT NULL,
            no_telp VARCHAR(50) NULL,
            no_fax VARCHAR(50) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS klasifikasi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            kode VARCHAR(50) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS sub_klasifikasi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_klasifikasi INT NOT NULL,
            nama VARCHAR(255) NOT NULL,
            kode VARCHAR(50) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            FOREIGN KEY (id_klasifikasi) REFERENCES klasifikasi(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS nama_personil (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            alamat TEXT NULL,
            tgl_ktp ENUM('ada', 'tidak') DEFAULT 'tidak',
            npwp ENUM('ada', 'tidak') DEFAULT 'tidak',
            status_personil ENUM('utama', 'cadangan', 'pendukung') DEFAULT 'utama',
            berkas_personil VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS pendidikan (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_personil INT NOT NULL,
            tingkat_pendidikan VARCHAR(50) NULL,
            jurusan VARCHAR(255) NULL,
            universitas VARCHAR(255) NULL,
            no_ijazah VARCHAR(100) NULL,
            tahun_lulus VARCHAR(4) NULL,
            berkas_pendidikan VARCHAR(255) NULL,
            nama_berkas_pendidikan VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_personil) REFERENCES nama_personil(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS informal (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_personil INT NOT NULL,
            informal TEXT NULL,
            tahun VARCHAR(20) NULL,
            berkas_informal VARCHAR(255) NULL,
            nama_berkas_informal VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_personil) REFERENCES nama_personil(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS perusahaan (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            alamat TEXT NULL,
            nama_directur VARCHAR(255) NULL,
            deleted_at TIMESTAMP NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS jurusan (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS universitas (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS kualifikasi_ska (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS sertifikat_keahlian (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_personil INT NOT NULL,
            tingkat VARCHAR(20) NULL,
            id_kualifikasi_ska INT NULL,
            jenjang VARCHAR(100) NULL,
            tanggal_berlaku DATE NULL,
            berkas_sertifikat VARCHAR(255) NULL,
            nama_berkas_sertifikat VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            FOREIGN KEY (id_personil) REFERENCES nama_personil(id) ON DELETE CASCADE,
            FOREIGN KEY (id_kualifikasi_ska) REFERENCES kualifikasi_ska(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS perusahaan_kualifikasi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_perusahaan INT NOT NULL,
            id_kualifikasi_ska INT NULL,
            tingkat VARCHAR(20) NULL,
            jenjang VARCHAR(100) NULL,
            tanggal_berlaku DATE NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE,
            FOREIGN KEY (id_kualifikasi_ska) REFERENCES kualifikasi_ska(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS ijin_usaha (
            id INT AUTO_INCREMENT PRIMARY KEY,
            jenis VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS app_logs (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NULL,
            user_name VARCHAR(100) NULL,
            action VARCHAR(50) NOT NULL,
            module VARCHAR(50) NOT NULL,
            description TEXT NULL,
            ip_address VARCHAR(50) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS klbi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            kode VARCHAR(50) NOT NULL,
            judul VARCHAR(500) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS sbu_non_konstruksi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            bidang VARCHAR(255) NOT NULL,
            sub_bidang VARCHAR(255) NOT NULL,
            kode_sub_bidang VARCHAR(50) NULL,
            layanan VARCHAR(255) NULL,
            kode_layanan VARCHAR(50) NULL,
            sub_layanan VARCHAR(255) NULL,
            kode_sub_layanan VARCHAR(50) NULL,
            keterangan TEXT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS perusahaan_sbu (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_perusahaan INT NOT NULL,
            jenis VARCHAR(50) NOT NULL,
            id_sub_klasifikasi INT NULL,
            nomor VARCHAR(100) NULL,
            tgl_berlaku DATE NULL,
            dokumen VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS perusahaan_sub_klasifikasi (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_perusahaan INT NOT NULL,
            jenis_dokumen VARCHAR(50) NULL,
            id_ijin_usaha INT NULL,
            id_sub_klasifikasi INT NULL,
            nomor VARCHAR(100) NULL,
            tgl_berlaku DATE NULL,
            dokumen VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE,
            FOREIGN KEY (id_ijin_usaha) REFERENCES ijin_usaha(id) ON DELETE SET NULL,
            FOREIGN KEY (id_sub_klasifikasi) REFERENCES sub_klasifikasi(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS akta_perusahaan (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_perusahaan INT NOT NULL,
            tanggal DATE NULL,
            nomor VARCHAR(100) NULL,
            nama_notaris VARCHAR(255) NULL,
            dokumen VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS nib_perusahaan (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_perusahaan INT NOT NULL,
            nomor VARCHAR(100) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_perusahaan) REFERENCES perusahaan(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS nib_perusahaan_detail (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_nib INT NOT NULL,
            kode_kbli VARCHAR(50) NULL,
            judul_kbli VARCHAR(500) NULL,
            lokasi_usaha TEXT NULL,
            tingkat_resiko VARCHAR(50) NULL,
            status VARCHAR(50) NULL,
            keterangan TEXT NULL,
            dokumen VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            deleted_at TIMESTAMP NULL,
            FOREIGN KEY (id_nib) REFERENCES nib_perusahaan(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

        `CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(100) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            nama_lengkap VARCHAR(255) NOT NULL,
            posisi ENUM('user', 'editor', 'administrator') DEFAULT 'user',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    ];

    for (const sql of tables) {
        try {
            await db.query(sql);
            const tableName = sql.match(/TABLE IF NOT EXISTS (\w+)/)[1];
            console.log(`Table ${tableName} siap.`);
        } catch (err) {
            console.error('Error creating table:', err.message);
        }
    }

    // Insert default admin user if not exists
    try {
        const [rows] = await db.query('SELECT COUNT(*) as count FROM users WHERE username = ?', ['admin']);
        if (rows[0].count === 0) {
            const hashedPassword = await bcrypt.hash('admin123', 10);
            await db.query(
                'INSERT INTO users (username, password, nama_lengkap, posisi) VALUES (?, ?, ?, ?)',
                ['admin', hashedPassword, 'Administrator', 'administrator']
            );
            console.log('Default admin user created (username: admin, password: admin123, hashed).');
        }
    } catch (err) {
        console.error('Error creating default user:', err.message);
    }

    console.log('\n✅ Semua tabel berhasil dibuat!');
    process.exit(0);
}

initializeDatabase();
