const db = require('../config/database');

(async () => {
  try {
    const [rows] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['tempat_lahir']);
    console.log('tempat_lahir exists:', rows.length > 0);
    const [rows2] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['pendidikan']);
    console.log('pendidikan exists:', rows2.length > 0);
    const [rows3] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['pendidikan_nonformal']);
    console.log('pendidikan_nonformal exists:', rows3.length > 0);
    const [rows4] = await db.query('SHOW COLUMNS FROM nama_personil LIKE ?', ['pendidikan_non_formal']);
    console.log('pendidikan_non_formal exists:', rows4.length > 0);
  } catch (err) {
    console.error('Error:', err.message);
  }
})();