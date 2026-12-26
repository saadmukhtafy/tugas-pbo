<?php
// Hanya peminjam pemilik transaksi yang dapat mengirim bukti pengembalian.
require '../config/koneksi.php';
require '../includes/fungsi.php';
harus_login();
$id = (int)($_GET['id'] ?? 0);
$stmt = mysqli_prepare($koneksi, "SELECT id,gambar FROM peminjaman WHERE id=? AND user_id=? AND status IN ('Dipinjam','Tidak Sesuai')");
mysqli_stmt_bind_param($stmt, "ii", $id, $_SESSION['user_id']);
mysqli_stmt_execute($stmt);
$peminjaman = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
if (!$peminjaman) exit('Peminjaman tidak ditemukan atau belum bisa dikembalikan.');
$pesan = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Lokasi dan foto kondisi setelah peminjaman wajib dikirim sebelum status diubah.
    $lokasi = trim($_POST['lokasi'] ?? '');
    $cek_lokasi = mysqli_prepare($koneksi, "SELECT id FROM lokasi_barang WHERE nama=?");
    mysqli_stmt_bind_param($cek_lokasi, "s", $lokasi);
    mysqli_stmt_execute($cek_lokasi);
    $lokasi_valid = mysqli_fetch_assoc(mysqli_stmt_get_result($cek_lokasi));
    $foto = simpan_file('foto', '../uploads/pengembalian');
    if ($foto && !in_array(strtolower(pathinfo($foto, PATHINFO_EXTENSION)), ['jpg', 'png'], true)) {
        unlink('../uploads/pengembalian/' . $foto);
        $foto = false;
    }
    if (!$lokasi_valid || !$foto) $pesan = 'Pilih lokasi yang tersedia dan unggah foto JPG/PNG maksimal 5MB.';
    else {
        mysqli_begin_transaction($koneksi);
        try {
            // Jika bukti pernah diminta untuk diperbaiki, perbarui baris yang sama.
            $ins = mysqli_prepare($koneksi, "INSERT INTO pengembalian(peminjaman_id,foto,lokasi) VALUES (?,?,?) ON DUPLICATE KEY UPDATE foto=VALUES(foto),lokasi=VALUES(lokasi),kondisi=NULL,catatan=NULL");
            mysqli_stmt_bind_param($ins, "iss", $id, $foto, $lokasi);
            mysqli_stmt_execute($ins);
            $up = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Menunggu Pemeriksaan' WHERE id=?");
            mysqli_stmt_bind_param($up, "i", $id);
            mysqli_stmt_execute($up);
            mysqli_commit($koneksi);
            notifikasi($koneksi, $_SESSION['user_id'], 'Bukti pengembalian berhasil dikirim. Menunggu pemeriksaan admin.');
            header('Location: index.php');
            exit;
        } catch (Throwable $e) {
            mysqli_rollback($koneksi);
            $pesan = 'Pengembalian gagal diproses.';
        }
    }
}
?>
<!doctype html>
<html lang="id">
<meta charset="utf-8">
<title>Pengembalian Barang</title>
<style>
    .condition-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; max-width:760px; }
    .condition-card { border:1px solid #dfe7e2; border-radius:12px; overflow:hidden; background:#fff; }
    .condition-card h3 { margin:0; padding:10px 12px; border-bottom:1px solid #edf1ef; font-size:14px; }
    .condition-card-body { min-height:180px; display:grid; place-items:center; padding:10px; background:#f7faf8; }
    .condition-card img { width:100%; height:180px; object-fit:cover; border-radius:8px; }
    .condition-empty { color:#87958e; }
    @media(max-width:560px) { .condition-grid { grid-template-columns:1fr; } }
</style>

<body>
    <h2>Form Pengembalian</h2>
    <p><?= htmlspecialchars($pesan) ?></p>
    <div class="condition-grid">
        <article class="condition-card">
            <h3>Before — Kondisi Sebelum Dipinjam</h3>
            <div class="condition-card-body">
                <?php if ($peminjaman['gambar']): ?>
                    <a href="../uploads/surat/<?= rawurlencode($peminjaman['gambar']) ?>" target="_blank" rel="noopener" title="Perbesar foto Before">
                        <img src="../uploads/surat/<?= rawurlencode($peminjaman['gambar']) ?>" alt="Kondisi barang sebelum dipinjam">
                    </a>
                <?php else: ?>
                    <span class="condition-empty">Belum ada foto</span>
                <?php endif; ?>
            </div>
        </article>
        <article class="condition-card">
            <h3>After — Kondisi Setelah Dikembalikan</h3>
            <div class="condition-card-body" id="afterPreview"><span class="condition-empty">Belum ada foto</span></div>
        </article>
    </div>
    <form method="post" enctype="multipart/form-data"><br><label>Lokasi pengembalian</label><br><select name="lokasi" required><option value="">Pilih lokasi</option><?php $lokasi = mysqli_query($koneksi, "SELECT nama FROM lokasi_barang ORDER BY nama"); while ($l = mysqli_fetch_assoc($lokasi)): ?><option value="<?= htmlspecialchars($l['nama']) ?>"><?= htmlspecialchars($l['nama']) ?></option><?php endwhile; ?></select><br><label>Foto kondisi setelah dikembalikan</label><br><input type="file" name="foto" id="afterPhoto" required accept="image/jpeg,image/png"><br><button>Kirim Bukti</button></form><a href="index.php">Kembali</a>
    <script>
        document.getElementById('afterPhoto').addEventListener('change', function () {
            const file = this.files[0];
            const preview = document.getElementById('afterPreview');
            if (!file || !file.type.startsWith('image/')) return;
            const url = URL.createObjectURL(file);
            preview.innerHTML = '<a href="' + url + '" target="_blank" rel="noopener" title="Perbesar foto After"><img src="' + url + '" alt="Pratinjau kondisi setelah dikembalikan"></a>';
        });
    </script>
</body>

</html>