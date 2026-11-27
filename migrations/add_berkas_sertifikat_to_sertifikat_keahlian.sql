-- Migration: Add berkas_sertifikat to sertifikat_keahlian table
-- Created: 2026-10-21
-- Tujuan: menyimpan dokumen sertifikat yang diunggah pada tab "Sertifikat Keahlian"

USE db_arsip;

-- Add berkas_sertifikat column (VARCHAR, nullable) -> nama file tersimpan di folder uploads
ALTER TABLE sertifikat_keahlian
ADD COLUMN berkas_sertifikat VARCHAR(255) NULL
AFTER tanggal_berlaku;

-- Add nama_berkas_sertifikat column (VARCHAR, nullable) -> nama file asli dari pengguna
ALTER TABLE sertifikat_keahlian
ADD COLUMN nama_berkas_sertifikat VARCHAR(255) NULL
AFTER berkas_sertifikat;

COMMIT;
