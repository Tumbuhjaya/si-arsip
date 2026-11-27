const db = require('./config/database');

(async () => {
  try {
    const [rows] = await db.query('SHOW COLUMNS FROM cv LIKE ?', ['cv_template']);
    if (rows.length === 0) {
      await db.query('ALTER TABLE cv ADD COLUMN cv_template VARCHAR(255) NULL COMMENT "Template selection for CV/resume"');
      console.log('Column cv_template added to cv');
    } else {
      console.log('Column cv_template already exists in cv');
    }
  } catch (err) {
    console.error('Error:', err.message);
  }
})();