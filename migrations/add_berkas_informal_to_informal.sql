-- Migration: Add berkas_informal to informal table
-- Created: 2026-10-22
-- Tujuan: menyimpan dokumen pelatihan informal yang diunggah pada tab "Informal"

USE db_arsip;

-- Add berkas_informal column (VARCHAR, nullable) -> nama file tersimpan di folder uploads
ALTER TABLE informal
ADD COLUMN berkas_informal VARCHAR(255) NULL
AFTER tahun;

-- Add nama_berkas_informal column (VARCHAR, nullable) -> nama file asli dari pengguna
ALTER TABLE informal
ADD COLUMN nama_berkas_informal VARCHAR(255) NULL
AFTER berkas_informal;

COMMIT;
