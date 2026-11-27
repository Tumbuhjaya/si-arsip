-- Migration: Add nama_directur to perusahaan table
-- Created: 2026-10-16

USE db_arsip;

-- Add nama_directur column (VARCHAR, nullable)
ALTER TABLE perusahaan
ADD COLUMN nama_directur VARCHAR(255) NULL
AFTER nama;

-- Update existing records to set default values if needed
UPDATE perusahaan
SET nama_directur = NULL
WHERE nama_directur IS NULL;

COMMIT;
