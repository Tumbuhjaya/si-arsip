-- Create master_sumber_dana table
CREATE TABLE IF NOT EXISTS master_sumber_dana (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- Insert default values
INSERT INTO master_sumber_dana (nama) VALUES ('APBN'), ('APBD');
