const db = require('../config/database');

(async () => {
    try {
        const [rows] = await db.query('SHOW COLUMNS FROM cv LIKE ?', ['cv_template']);
        console.log(rows.length > 0 ? 'exists' : 'does not exist');
    } catch (err) {
        console.error('Error:', err.message);
        process.exit(1);
    }
})();