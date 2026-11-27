-- Migration: Add lokasi and tanggal_lahir to nama_personil table
-- Created: 2026-10-15

USE db_arsip;

-- Add lokasi column (VARCHAR, nullable)
ALTER TABLE nama_personil
ADD COLUMN lokasi VARCHAR(255) NULL
AFTER alamat;

-- Add tanggal_lahir column (DATE, nullable)
ALTER TABLE nama_personil
ADD COLUMN tanggal_lahir DATE NULL
AFTER npwp;

-- Update existing records to set default values if needed
UPDATE nama_personil
SET lokasi = NULL
WHERE lokasi IS NULL;

UPDATE nama_personil
SET tanggal_lahir = NULL
WHERE tanggal_lahir IS NULL;

COMMIT;