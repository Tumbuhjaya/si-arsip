-- Migration: tabel personil_ttd
-- Created: 2026-10-28
-- Tujuan: menyimpan gambar tanda tangan (TTD) personil. Satu personil boleh
--         memiliki lebih dari satu gambar TTD.

USE db_arsip;

CREATE TABLE IF NOT EXISTS personil_ttd (
    id INT NOT NULL AUTO_INCREMENT,
    id_personil INT NOT NULL,
    berkas_ttd VARCHAR(255) NOT NULL,
    nama_berkas_ttd VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY id_personil (id_personil),
    CONSTRAINT personil_ttd_ibfk_1 FOREIGN KEY (id_personil) REFERENCES nama_personil (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
