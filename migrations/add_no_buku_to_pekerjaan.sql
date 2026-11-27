-- Migration: Add no_buku to pekerjaan table
-- Created: 2026-10-23
-- Format: TAHUN TANGGAL KONTRAK/NO URUT (contoh: 2026/001)

USE db_arsip;

ALTER TABLE pekerjaan
ADD COLUMN no_buku VARCHAR(50) NULL
AFTER no_kontrak;
