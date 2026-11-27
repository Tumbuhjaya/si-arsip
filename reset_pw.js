const db = require('./config/database');
const bcrypt = require('bcryptjs');
(async () => {
  const h = await bcrypt.hash('testpass123', 10);
  await db.query('UPDATE users SET password = ? WHERE username = ?', [h, 'baraabilawa']);
  // save original
  const [r] = await db.query('SELECT password FROM users WHERE username = ?', ['baraabilawa']);
  console.log('done');
  process.exit(0);
})();