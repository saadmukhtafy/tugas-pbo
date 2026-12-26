<?php
// Aksi tambah/hapus hanya boleh dilakukan oleh admin.
require '../config/koneksi.php';
require '../includes/fungsi.php';
harus_admin();
$aksi = $_POST['aksi'] ?? '';
if ($aksi === 'lokasi_tambah') {
    $lokasi = trim($_POST['nama_lokasi'] ?? '');
    if ($lokasi !== '') {
        $stmt = mysqli_prepare($koneksi, "INSERT IGNORE INTO lokasi_barang(nama) VALUES (?)");
        mysqli_stmt_bind_param($stmt, "s", $lokasi);
        mysqli_stmt_execute($stmt);
    }
} elseif ($aksi === 'tambah') {
    // Stok baru langsung tersedia seluruhnya untuk dipinjam.
    $nama = trim($_POST['nama'] ?? '');
    $stok = (int)($_POST['stok'] ?? 0);
    $kategori = ($_POST['kategori_id'] ?? '') === '' ? null : (int)$_POST['kategori_id'];
    $lokasi = (int)($_POST['lokasi_id'] ?? 0);
    if ($nama !== '' && $stok >= 0 && $lokasi > 0) {
        $stmt = mysqli_prepare($koneksi, "INSERT INTO barang(nama,stok,stok_tersedia,kategori_id,lokasi_id) VALUES (?,?,?,?,?)");
        mysqli_stmt_bind_param($stmt, "siiii", $nama, $stok, $stok, $kategori, $lokasi);
        mysqli_stmt_execute($stmt);
    }
} elseif ($aksi === 'hapus') {
    // Barang dengan riwayat transaksi tidak boleh dihapus.
    $id = (int)($_POST['id'] ?? 0);
    $stmt = mysqli_prepare($koneksi, "DELETE FROM barang WHERE id=? AND NOT EXISTS(SELECT 1 FROM peminjaman WHERE barang_id=?)");
    mysqli_stmt_bind_param($stmt, "ii", $id, $id);
    mysqli_stmt_execute($stmt);
}
// Kembali ke dashboard setelah aksi selesai.
header('Location: index.php');
exit;
