USE peminjaman_kampus;

CREATE TABLE lokasi_barang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

INSERT IGNORE INTO lokasi_barang(nama) VALUES ('Belum ditentukan');

ALTER TABLE barang ADD COLUMN lokasi_id INT NULL AFTER kategori_id;

UPDATE barang b
JOIN lokasi_barang l ON l.nama = 'Belum ditentukan'
SET b.lokasi_id = l.id
WHERE b.lokasi_id IS NULL;

ALTER TABLE barang
  ADD CONSTRAINT fk_barang_lokasi
  FOREIGN KEY (lokasi_id) REFERENCES lokasi_barang(id)
  ON DELETE RESTRICT;
