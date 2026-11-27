const db = require('./config/database');
(async() => {
  const [cols] = await db.query("DESCRIBE pekerjaan");
  console.log("Columns in pekerjaan table:");
  cols.forEach(c => console.log(c.Field));
  const [existing] = await db.query("SELECT * FROM pekerjaan WHERE deleted_at IS NULL LIMIT 1");
  console.log("\nSample row:", JSON.stringify(existing[0]));
  process.exit(0);
})();