USE peminjaman_kampus;

-- Jalankan satu kali pada database lama untuk menyimpan nama file gambar kategori.
ALTER TABLE kategori ADD COLUMN foto VARCHAR(255) NULL;
