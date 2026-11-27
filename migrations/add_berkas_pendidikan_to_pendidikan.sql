-- Migration: Add berkas_pendidikan to pendidikan table
-- Created: 2026-10-22
-- Tujuan: menyimpan dokumen ijazah yang diunggah pada tab "Pendidikan"

USE db_arsip;

-- Add berkas_pendidikan column (VARCHAR, nullable) -> nama file tersimpan di folder uploads
ALTER TABLE pendidikan
ADD COLUMN berkas_pendidikan VARCHAR(255) NULL
AFTER tahun_lulus;

-- Add nama_berkas_pendidikan column (VARCHAR, nullable) -> nama file asli dari pengguna
ALTER TABLE pendidikan
ADD COLUMN nama_berkas_pendidikan VARCHAR(255) NULL
AFTER berkas_pendidikan;

COMMIT;
