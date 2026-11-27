-- Migration: Add berkas_ktp and berkas_npwp to nama_personil table
-- Created: 2026-10-22
-- Tujuan: menyimpan dokumen KTP & NPWP yang diunggah pada tab "Data Personil"

USE db_arsip;

-- Add berkas_ktp column (VARCHAR, nullable) -> nama file tersimpan di folder uploads
ALTER TABLE nama_personil
ADD COLUMN berkas_ktp VARCHAR(255) NULL
AFTER berkas_personil;

-- Add nama_berkas_ktp column (VARCHAR, nullable) -> nama file asli dari pengguna
ALTER TABLE nama_personil
ADD COLUMN nama_berkas_ktp VARCHAR(255) NULL
AFTER berkas_ktp;

-- Add berkas_npwp column (VARCHAR, nullable) -> nama file tersimpan di folder uploads
ALTER TABLE nama_personil
ADD COLUMN berkas_npwp VARCHAR(255) NULL
AFTER nama_berkas_ktp;

-- Add nama_berkas_npwp column (VARCHAR, nullable) -> nama file asli dari pengguna
ALTER TABLE nama_personil
ADD COLUMN nama_berkas_npwp VARCHAR(255) NULL
AFTER berkas_npwp;

COMMIT;
