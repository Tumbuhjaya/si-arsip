-- Tambah kolom sumber_dana ke tabel pekerjaan
ALTER TABLE pekerjaan ADD COLUMN sumber_dana VARCHAR(50) NULL AFTER nilai;