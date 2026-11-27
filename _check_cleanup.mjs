import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const db = require('./config/database.js');
(async () => {
  const [m] = await db.query("SELECT COUNT(*) AS c FROM sbu_non_konstruksi WHERE deleted_at IS NULL AND layanan LIKE 'Layanan SubL %'");
  const [p] = await db.query("SELECT COUNT(*) AS c FROM perusahaan_sub_klasifikasi WHERE deleted_at IS NULL AND (nomor LIKE 'NK-SUBL-%' OR nomor LIKE 'KON-%' OR nomor LIKE 'REPRO-%')");
  console.log('sisa master uji:', m[0].c, '| sisa psk uji:', p[0].c);
  process.exit(0);
})();