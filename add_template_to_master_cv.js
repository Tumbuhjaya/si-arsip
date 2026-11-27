const db = require('./config/database');

(async () => {
  try {
    const [rows] = await db.query('SHOW COLUMNS FROM master_cv LIKE ?', ['template']);
    if (rows.length === 0) {
      await db.query('ALTER TABLE master_cv ADD COLUMN template VARCHAR(255) NULL COMMENT "Template name for CV/resume format"');
      console.log('Added template column to master_cv');
    } else {
      console.log('Template column already exists in master_cv');
    }
  } catch (err) {
    console.error('Error:', err.message);
  }
})();