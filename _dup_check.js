const db = require('./config/database');
(async () => {
  const [a] = await db.query("SELECT pr.nama AS perusahaan, p.no_buku, COUNT(*) n, GROUP_CONCAT(p.id ORDER BY p.id) ids FROM pekerjaan p LEFT JOIN perusahaan pr ON p.id_perusahaan = pr.id WHERE p.deleted_at IS NULL AND p.no_buku IS NOT NULL AND p.no_buku <> '' GROUP BY pr.nama, p.no_buku HAVING COUNT(*) > 1 ORDER BY n DESC");
  console.log('DUP NO_BUKU PER PERUSAHAAN:', a.length);
  a.forEach(r => console.log(JSON.stringify(r)));
  const [b] = await db.query("SELECT p.no_buku, COUNT(*) n, GROUP_CONCAT(p.id ORDER BY p.id) ids FROM pekerjaan p WHERE p.deleted_at IS NULL AND p.no_buku IS NOT NULL AND p.no_buku <> '' GROUP BY p.no_buku HAVING COUNT(*) > 1 ORDER BY n DESC");
  console.log('DUP NO_BUKU GLOBAL:', b.length);
  b.slice(0, 15).forEach(r => console.log(JSON.stringify(r)));
  const [c] = await db.query("SELECT p.no_kontrak, COUNT(*) n, GROUP_CONCAT(p.id ORDER BY p.id) ids FROM pekerjaan p WHERE p.deleted_at IS NULL AND p.no_kontrak IS NOT NULL AND p.no_kontrak <> '' GROUP BY p.no_kontrak HAVING COUNT(*) > 1 ORDER BY n DESC LIMIT 15");
  console.log('DUP NO_KONTRAK (max 15):', c.length);
  c.forEach(r => console.log(JSON.stringify(r)));
  process.exit();
})().catch(e => { console.error(e.message); process.exit(1); });
