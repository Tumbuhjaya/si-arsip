-- Migration: tambah kolom id_ttd pada cv_personil
-- Created: 2026-10-28
-- Tujuan: memilih gambar tanda tangan (personil_ttd) yang dipakai pada
--         blok tanda tangan Word CV. NULL = otomatis pakai TTD terbaru.

USE db_arsip;

ALTER TABLE cv_personil
ADD COLUMN id_ttd INT NULL AFTER keterangan,
ADD KEY id_ttd (id_ttd),
ADD CONSTRAINT cv_personil_ttd_fk FOREIGN KEY (id_ttd) REFERENCES personil_ttd (id) ON DELETE SET NULL;
