const db = require('../config/database');

(async () => {
  try {
    const [rows] = await db.query('SHOW COLUMNS FROM nama_personil');
    console.log(JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error('Error:', err.message);
  }
})();