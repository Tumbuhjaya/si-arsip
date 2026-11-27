const db = require('./config/database');

(async () => {
  try {
    // Check and add tempat_tanggal_lahir
    const [rows1] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['tempat_tanggal_lahir']);
    if (rows1.length === 0) {
      await db.query('ALTER TABLE nama_personil ADD COLUMN tempat_tanggal_lahir VARCHAR(255) NULL COMMENT "Tempat dan tanggal lahir"');
      console.log('Added tempat_tanggal_lahir');
    } else {
      console.log('tempat_tanggal_lahir already exists');
    }

    // Check and add pendidikan
    const [rows2] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['pendidikan']);
    if (rows2.length === 0) {
      await db.query('ALTER TABLE nama_personil ADD COLUMN pendidikan TEXT NULL COMMENT "Riwayat pendidikan formal"');
      console.log('Added pendidikan');
    } else {
      console.log('pendidikan already exists');
    }

    // Check and add pendidikan_nonformal
    const [rows3] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['pendidikan_nonformal']);
    if (rows3.length === 0) {
      await db.query('ALTER TABLE nama_personil ADD COLUMN pendidikan_nonformal TEXT NULL COMMENT "Riwayat pendidikan non formal"');
      console.log('Added pendidikan_nonformal');
    } else {
      console.log('pendidikan_nonformal already exists');
    }
  } catch (err) {
    console.error('Error:', err.message);
  }
})();