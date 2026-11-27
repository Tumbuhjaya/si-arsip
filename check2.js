const db = require('./config/database');
db.query("SELECT s.id,s.id_personil,s.id_kualifikasi_ska,s.tanggal_berlaku,ks.nama FROM sertifikat_keahlian s LEFT JOIN kualifikasi_ska ks ON s.id_kualifikasi_ska=ks.id WHERE s.id_personil=54 AND s.deleted_at IS NULL ORDER BY s.id")
  .then(r=>{ console.log(JSON.stringify(r[0],null,2)); process.exit(0); })
  .catch(e=>{ console.error(e.message); process.exit(1); });
