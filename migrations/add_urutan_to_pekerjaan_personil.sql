-- Urutan tampil personil pada pekerjaan (drag & drop di form edit)
ALTER TABLE pekerjaan_personil
    ADD COLUMN urutan INT NOT NULL DEFAULT 0 AFTER jumlah_orang_bulan;

-- Inisialisasi urutan berdasarkan id agar tampilan lama tetap sama
UPDATE pekerjaan_personil pp
JOIN (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY id_pekerjaan ORDER BY id) AS rn
    FROM pekerjaan_personil
) t ON t.id = pp.id
SET pp.urutan = t.rn;
