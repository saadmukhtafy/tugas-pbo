<?php
// API mengembalikan JSON untuk semua aksi dan menggunakan koneksi/session bersama.
require_once __DIR__ . '/config/koneksi.php';
require_once __DIR__ . '/includes/fungsi.php';
if (session_status() === PHP_SESSION_NONE) session_start();
header('Content-Type: application/json; charset=utf-8');

function jawaban($data, $status = 200)
{
    // Tetapkan HTTP status, kirim JSON, lalu hentikan agar tidak ada output tambahan.
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function perlu_login()
{
    // Endpoint privat menolak request tanpa session pengguna.
    if (empty($_SESSION['user_id'])) jawaban(['success' => false, 'message' => 'Silakan login terlebih dahulu.'], 401);
}
function perlu_admin()
{
    // Semua aksi pengelolaan inventaris wajib berasal dari admin.
    perlu_login();
    if (($_SESSION['role'] ?? '') !== 'admin') jawaban(['success' => false, 'message' => 'Akses hanya untuk admin.'], 403);
}
function user_api()
{
    // Bentuk identitas ringkas yang dipakai antarmuka JavaScript.
    return ['id' => (int)$_SESSION['user_id'], 'name' => $_SESSION['nama'], 'username' => $_SESSION['username'], 'role' => ($_SESSION['role'] === 'admin' ? 'admin' : 'user')];
}
function file_mime($name)
{
    // Tentukan MIME berdasarkan ekstensi nama file yang sudah disimpan server.
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    return $ext === 'jpg' || $ext === 'jpeg' ? 'image/jpeg' : ($ext === 'png' ? 'image/png' : ($ext === 'pdf' ? 'application/pdf' : 'application/octet-stream'));
}
function status_front($s)
{
    // Terjemahkan status database ke istilah yang dipakai di antarmuka SIPB.
    $map = ['Menunggu' => 'Menunggu Persetujuan', 'Dipinjam' => 'Sedang Dipinjam', 'Tidak Sesuai' => 'Perlu Tindak Lanjut'];
    return $map[$s] ?? $s;
}
function file_upload($field, $folder, $required = false, $allowed = null, $max_size = 5 * 1024 * 1024)
{
    // Validasi upload berdasarkan MIME/ukuran, buat nama acak, lalu simpan ke uploads/.
    if (!isset($_FILES[$field]) || $_FILES[$field]['error'] === UPLOAD_ERR_NO_FILE) {
        if ($required) throw new Exception('File ' . $field . ' wajib diunggah.');
        return null;
    }
    if ($_FILES[$field]['error'] !== UPLOAD_ERR_OK) throw new Exception('Upload file gagal.');
    if ($_FILES[$field]['size'] > $max_size) throw new Exception('Ukuran file maksimal ' . (int)($max_size / 1024 / 1024) . ' MB.');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($_FILES[$field]['tmp_name']);
    $types = $allowed ?? ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'application/msword' => 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx'];
    if (!isset($types[$mime])) throw new Exception('Jenis file tidak didukung.');
    $dir = __DIR__ . '/uploads/' . $folder;
    if (!is_dir($dir)) mkdir($dir, 0775, true);
    $name = uniqid('sipb_', true) . '.' . $types[$mime];
    if (!move_uploaded_file($_FILES[$field]['tmp_name'], $dir . '/' . $name)) throw new Exception('File tidak dapat disimpan.');
    return $name;
}
function notify_user($db, $uid, $message)
{
    // Simpan notifikasi transaksi untuk peminjam terkait.
    $st = mysqli_prepare($db, 'INSERT INTO notifikasi(user_id,pesan) VALUES (?,?)');
    mysqli_stmt_bind_param($st, 'is', $uid, $message);
    mysqli_stmt_execute($st);
}

$action = $_GET['action'] ?? $_POST['action'] ?? '';
try {
    // Autentikasi mengisi session; frontend kemudian meminta data terbaru lewat state.
    if ($action === 'login') {
        $username = trim($_POST['username'] ?? '');
        $password = $_POST['password'] ?? '';
        $st = mysqli_prepare($koneksi, 'SELECT id,nama,username,password,role FROM users WHERE username=?');
        mysqli_stmt_bind_param($st, 's', $username);
        mysqli_stmt_execute($st);
        $u = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$u || !password_verify($password, $u['password'])) jawaban(['success' => false, 'message' => 'Username atau password salah.'], 401);
        session_regenerate_id(true);
        $_SESSION['user_id'] = (int)$u['id'];
        $_SESSION['nama'] = $u['nama'];
        $_SESSION['username'] = $u['username'];
        $_SESSION['role'] = $u['role'];
        jawaban(['success' => true, 'user' => user_api()]);
    }

    // Registrasi hanya membuat akun mahasiswa dan menyimpan password sebagai hash.
    if ($action === 'register') {
        $nama = trim($_POST['name'] ?? $_POST['nama'] ?? '');
        $username = trim($_POST['username'] ?? '');
        $password = $_POST['password'] ?? '';
        if ($nama === '' || $username === '' || strlen($password) < 6) jawaban(['success' => false, 'message' => 'Nama, username dan password minimal 6 karakter wajib diisi.'], 422);
        $st = mysqli_prepare($koneksi, 'SELECT id FROM users WHERE username=?');
        mysqli_stmt_bind_param($st, 's', $username);
        mysqli_stmt_execute($st);
        if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) jawaban(['success' => false, 'message' => 'Username sudah digunakan.'], 409);
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $st = mysqli_prepare($koneksi, "INSERT INTO users(nama,username,password,role) VALUES (?,?,?,'mahasiswa')");
        mysqli_stmt_bind_param($st, 'sss', $nama, $username, $hash);
        mysqli_stmt_execute($st);
        jawaban(['success' => true, 'message' => 'Registrasi berhasil. Silakan login.']);
    }

    // Hapus session server untuk mengakhiri sesi login.
    if ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        jawaban(['success' => true]);
    }

    // Gabungkan data inventaris, transaksi, pengembalian, dan user untuk frontend.
    if ($action === 'state') {
        perlu_login();
        $items = [];
        $q = mysqli_query($koneksi, 'SELECT b.id,b.nama,b.kode,b.deskripsi,b.foto,b.stok,b.stok_tersedia,b.lokasi_id,k.nama AS kategori,l.nama AS lokasi FROM barang b LEFT JOIN kategori k ON k.id=b.kategori_id LEFT JOIN lokasi_barang l ON l.id=b.lokasi_id ORDER BY b.id DESC');
        while ($b = mysqli_fetch_assoc($q)) $items[] = ['id' => (int)$b['id'], 'name' => $b['nama'], 'code' => $b['kode'] ?: 'BRG-' . str_pad($b['id'], 3, '0', STR_PAD_LEFT), 'category' => $b['kategori'] ?: 'Lainnya', 'locationId' => (int)$b['lokasi_id'], 'location' => $b['lokasi'] ?: 'Belum ditentukan', 'stock' => (int)$b['stok'], 'available' => (int)$b['stok_tersedia'], 'description' => $b['deskripsi'] ?? '', 'image' => $b['foto'] ? 'uploads/barang/' . $b['foto'] : '', 'symbol' => '▣'];
        $categories = [];
        $q = mysqli_query($koneksi, 'SELECT nama FROM kategori ORDER BY nama');
        while ($category = mysqli_fetch_assoc($q)) $categories[] = $category['nama'];
        $locations = [];
        $q = mysqli_query($koneksi, 'SELECT id,nama FROM lokasi_barang ORDER BY nama');
        while ($location = mysqli_fetch_assoc($q)) $locations[] = ['id' => (int)$location['id'], 'name' => $location['nama']];
        $requests = [];
        $admin = $_SESSION['role'] === 'admin';
        $sql = "SELECT p.*,b.nama AS barang_nama,b.kode,u.nama AS peminjam,k.foto,k.lokasi,k.kondisi AS kondisi_kembali,k.catatan AS catatan_kembali FROM peminjaman p JOIN barang b ON b.id=p.barang_id JOIN users u ON u.id=p.user_id LEFT JOIN pengembalian k ON k.peminjaman_id=p.id";
        if (!$admin) $sql .= ' WHERE p.user_id=' . (int)$_SESSION['user_id'];
        $sql .= ' ORDER BY p.id DESC';
        $q = mysqli_query($koneksi, $sql);
        while ($r = mysqli_fetch_assoc($q)) {
            $requests[] = ['id' => (int)$r['id'], 'owner' => $r['peminjam'], 'user' => $r['peminjam'], 'itemId' => (int)$r['barang_id'], 'item' => $r['barang_nama'], 'qty' => (int)$r['jumlah'], 'start' => $r['tanggal_pinjam'], 'end' => $r['tanggal_kembali'], 'purpose' => $r['keperluan'], 'status' => status_front($r['status']), 'doc' => $r['surat'], 'docFile' => $r['surat'] ? ['name' => $r['surat'], 'type' => file_mime($r['surat']), 'data' => 'uploads/surat/' . $r['surat']] : null, 'photo' => $r['gambar'], 'photoFile' => $r['gambar'] ? ['name' => $r['gambar'], 'type' => file_mime($r['gambar']), 'data' => 'uploads/surat/' . $r['gambar']] : null, 'beforePhoto' => $r['gambar'] ? 'uploads/surat/' . $r['gambar'] : '', 'created' => $r['dibuat_at'], 'returnPhoto' => $r['foto'] ? 'uploads/pengembalian/' . $r['foto'] : '', 'returnLocation' => $r['lokasi'] ?? '', 'returnCondition' => $r['kondisi_kembali'] ?? '', 'returnNote' => $r['catatan_kembali'] ?? '', 'adminNote' => $r['catatan_admin'] ?? ''];
        }
        $returns = [];
        $q = mysqli_query($koneksi, "SELECT k.*,p.user_id,p.gambar AS gambar_sebelum,u.nama,p.id AS reqid,p.status AS peminjaman_status FROM pengembalian k JOIN peminjaman p ON p.id=k.peminjaman_id JOIN users u ON u.id=p.user_id" . ($admin ? '' : ' WHERE p.user_id=' . (int)$_SESSION['user_id']) . ' ORDER BY k.id DESC');
        while ($r = mysqli_fetch_assoc($q)) $returns[] = ['requestId' => (int)$r['reqid'], 'user' => $r['nama'], 'condition' => $r['kondisi'] ?: 'Belum diperiksa', 'location' => $r['lokasi'], 'note' => $r['catatan'], 'photo' => $r['foto'] ? 'uploads/pengembalian/' . $r['foto'] : '', 'beforePhoto' => $r['gambar_sebelum'] ? 'uploads/surat/' . $r['gambar_sebelum'] : '', 'status' => $r['peminjaman_status'] === 'Selesai' ? 'Diterima' : ($r['peminjaman_status'] === 'Tidak Sesuai' ? 'Perlu Tindak Lanjut' : 'Menunggu Pemeriksaan')];
        $users = [];
        if ($admin) {
            $q = mysqli_query($koneksi, 'SELECT id,nama,username,role FROM users ORDER BY id DESC');
            while ($u = mysqli_fetch_assoc($q)) $users[] = ['id' => (int)$u['id'], 'name' => $u['nama'], 'username' => $u['username'], 'role' => $u['role'] === 'admin' ? 'Admin' : 'Pengguna'];
        }
        jawaban(['success' => true, 'user' => user_api(), 'db' => ['items' => $items, 'categories' => $categories, 'locations' => $locations, 'requests' => $requests, 'returns' => $returns, 'users' => $users]]);
    }
    perlu_login();

    // Tambahkan kategori secara mandiri; hanya admin yang boleh mengelola kategori.
    if ($action === 'category_save') {
        perlu_admin();
        $name = trim($_POST['name'] ?? '');
        $oldName = trim($_POST['oldName'] ?? '');
        if ($name === '') jawaban(['success' => false, 'message' => 'Nama kategori wajib diisi.'], 422);

        if ($oldName !== '') {
            $st = mysqli_prepare($koneksi, 'SELECT id FROM kategori WHERE nama=?');
            mysqli_stmt_bind_param($st, 's', $oldName);
            mysqli_stmt_execute($st);
            $category = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
            if (!$category) jawaban(['success' => false, 'message' => 'Kategori tidak ditemukan.'], 404);
            $categoryId = (int)$category['id'];
            $st = mysqli_prepare($koneksi, 'SELECT id FROM kategori WHERE nama=? AND id<>?');
            mysqli_stmt_bind_param($st, 'si', $name, $categoryId);
            mysqli_stmt_execute($st);
            if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
                jawaban(['success' => false, 'message' => 'Kategori tersebut sudah tersedia.'], 409);
            }
            $st = mysqli_prepare($koneksi, 'UPDATE kategori SET nama=? WHERE id=?');
            mysqli_stmt_bind_param($st, 'si', $name, $categoryId);
            try {
                mysqli_stmt_execute($st);
            } catch (mysqli_sql_exception $e) {
                if ((int)$e->getCode() === 1062) jawaban(['success' => false, 'message' => 'Kategori tersebut sudah tersedia.'], 409);
                throw $e;
            }
            jawaban(['success' => true, 'message' => 'Kategori berhasil diperbarui.']);
        }

        $st = mysqli_prepare($koneksi, 'SELECT id FROM kategori WHERE nama=?');
        mysqli_stmt_bind_param($st, 's', $name);
        mysqli_stmt_execute($st);
        if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
            jawaban(['success' => false, 'message' => 'Kategori tersebut sudah tersedia.'], 409);
        }
        $st = mysqli_prepare($koneksi, 'INSERT INTO kategori(nama) VALUES (?)');
        mysqli_stmt_bind_param($st, 's', $name);
        try {
            mysqli_stmt_execute($st);
        } catch (mysqli_sql_exception $e) {
            if ((int)$e->getCode() === 1062) {
                jawaban(['success' => false, 'message' => 'Kategori tersebut sudah tersedia.'], 409);
            }
            throw $e;
        }
        jawaban(['success' => true, 'message' => 'Kategori berhasil ditambahkan.']);
    }

    if ($action === 'location_save') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        $name = trim($_POST['name'] ?? '');
        if ($name === '') jawaban(['success' => false, 'message' => 'Nama lokasi wajib diisi.'], 422);
        if ($id > 0) {
            mysqli_begin_transaction($koneksi);
            try {
                $st = mysqli_prepare($koneksi, 'SELECT id FROM lokasi_barang WHERE id=? FOR UPDATE');
                mysqli_stmt_bind_param($st, 'i', $id);
                mysqli_stmt_execute($st);
                if (!mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
                    mysqli_rollback($koneksi);
                    jawaban(['success' => false, 'message' => 'Lokasi tidak ditemukan.'], 404);
                }

                $st = mysqli_prepare($koneksi, 'SELECT id FROM lokasi_barang WHERE nama=? AND id<>?');
                mysqli_stmt_bind_param($st, 'si', $name, $id);
                mysqli_stmt_execute($st);
                if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
                    mysqli_rollback($koneksi);
                    jawaban(['success' => false, 'message' => 'Lokasi tersebut sudah tersedia.'], 409);
                }

                $st = mysqli_prepare($koneksi, 'UPDATE lokasi_barang SET nama=? WHERE id=?');
                mysqli_stmt_bind_param($st, 'si', $name, $id);
                mysqli_stmt_execute($st);

                $st = mysqli_prepare($koneksi, 'SELECT nama FROM lokasi_barang WHERE id=?');
                mysqli_stmt_bind_param($st, 'i', $id);
                mysqli_stmt_execute($st);
                $saved = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
                if (!$saved || $saved['nama'] !== $name) {
                    throw new RuntimeException('Perubahan nama lokasi tidak tersimpan.');
                }
                $st = mysqli_prepare($koneksi, 'SELECT COUNT(*) AS jumlah FROM barang WHERE lokasi_id=?');
                mysqli_stmt_bind_param($st, 'i', $id);
                mysqli_stmt_execute($st);
                $count = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
                mysqli_commit($koneksi);
            } catch (Throwable $e) {
                mysqli_rollback($koneksi);
                if ($e instanceof mysqli_sql_exception && (int)$e->getCode() === 1062) {
                    jawaban(['success' => false, 'message' => 'Lokasi tersebut sudah tersedia.'], 409);
                }
                throw $e;
            }
            jawaban(['success' => true, 'message' => 'Lokasi berhasil diperbarui.', 'location' => ['id' => $id, 'name' => $name, 'itemCount' => (int)$count['jumlah']]]);
        }
        $st = mysqli_prepare($koneksi, 'INSERT INTO lokasi_barang(nama) VALUES (?)');
        mysqli_stmt_bind_param($st, 's', $name);
        try {
            mysqli_stmt_execute($st);
        } catch (mysqli_sql_exception $e) {
            if ((int)$e->getCode() === 1062) jawaban(['success' => false, 'message' => 'Lokasi tersebut sudah tersedia.'], 409);
            throw $e;
        }
        jawaban(['success' => true, 'message' => 'Lokasi berhasil ditambahkan.']);
    }

    if ($action === 'location_delete') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        mysqli_begin_transaction($koneksi);
        try {
            $st = mysqli_prepare($koneksi, 'SELECT id,nama FROM lokasi_barang WHERE id=?');
            mysqli_stmt_bind_param($st, 'i', $id);
            mysqli_stmt_execute($st);
            $location = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
            if (!$location) throw new RuntimeException('Lokasi tidak ditemukan.');

            $st = mysqli_prepare($koneksi, "SELECT id FROM lokasi_barang WHERE nama='Belum ditentukan' LIMIT 1");
            mysqli_stmt_execute($st);
            $fallback = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
            if (!$fallback) {
                $st = mysqli_prepare($koneksi, "INSERT INTO lokasi_barang(nama) VALUES ('Belum ditentukan')");
                mysqli_stmt_execute($st);
                $fallbackId = (int)mysqli_insert_id($koneksi);
            } else {
                $fallbackId = (int)$fallback['id'];
            }
            if ($fallbackId === $id) {
                throw new RuntimeException('Lokasi Belum ditentukan tidak dapat dihapus.');
            }

            $st = mysqli_prepare($koneksi, 'UPDATE barang SET lokasi_id=? WHERE lokasi_id=?');
            mysqli_stmt_bind_param($st, 'ii', $fallbackId, $id);
            mysqli_stmt_execute($st);

            $st = mysqli_prepare($koneksi, 'DELETE FROM lokasi_barang WHERE id=?');
            mysqli_stmt_bind_param($st, 'i', $id);
            mysqli_stmt_execute($st);
            if (mysqli_stmt_affected_rows($st) !== 1) throw new RuntimeException('Lokasi gagal dihapus.');
            mysqli_commit($koneksi);
        } catch (Throwable $e) {
            mysqli_rollback($koneksi);
            jawaban(['success' => false, 'message' => $e->getMessage()], 409);
        }
        jawaban(['success' => true, 'message' => 'Lokasi berhasil dihapus. Barang dipindahkan ke Belum ditentukan.']);
    }

    // Buat atau perbarui barang; pilihan kategori/lokasi harus berasal dari database.
    if ($action === 'item_save') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        $name = trim($_POST['name'] ?? '');
        $code = trim($_POST['code'] ?? '');
        $category = trim($_POST['category'] ?? '');
        $locationId = (int)($_POST['locationId'] ?? 0);
        $stock = (int)($_POST['stock'] ?? 0);
        $available = (int)($_POST['available'] ?? 0);
        $description = trim($_POST['description'] ?? '');
        if ($name === '' || $code === '' || $category === '' || $locationId < 1 || $stock < 0 || $available < 0 || $available > $stock) jawaban(['success' => false, 'message' => 'Periksa nama, kode, kategori, lokasi dan jumlah stok.'], 422);

        $st = mysqli_prepare($koneksi, 'SELECT id FROM kategori WHERE nama=?');
        mysqli_stmt_bind_param($st, 's', $category);
        mysqli_stmt_execute($st);
        $categoryRow = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$categoryRow) jawaban(['success' => false, 'message' => 'Kategori yang dipilih tidak tersedia.'], 422);
        $categoryId = (int)$categoryRow['id'];
        $st = mysqli_prepare($koneksi, 'SELECT id FROM lokasi_barang WHERE id=?');
        mysqli_stmt_bind_param($st, 'i', $locationId);
        mysqli_stmt_execute($st);
        if (!mysqli_fetch_assoc(mysqli_stmt_get_result($st))) jawaban(['success' => false, 'message' => 'Lokasi yang dipilih tidak tersedia.'], 422);

        // Periksa kode lebih dulu agar duplikasi mendapat pesan yang mudah dipahami.
        $st = mysqli_prepare($koneksi, 'SELECT id FROM barang WHERE kode=? AND id<>?');
        mysqli_stmt_bind_param($st, 'si', $code, $id);
        mysqli_stmt_execute($st);
        if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
            jawaban(['success' => false, 'message' => 'Kode barang sudah digunakan. Gunakan kode yang berbeda.'], 409);
        }

        $existing_image = null;
        if ($id) {
            $st = mysqli_prepare($koneksi, 'SELECT foto FROM barang WHERE id=?');
            mysqli_stmt_bind_param($st, 'i', $id);
            mysqli_stmt_execute($st);
            $barang_lama = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
            if (!$barang_lama) jawaban(['success' => false, 'message' => 'Barang tidak ditemukan.'], 404);
            $existing_image = $barang_lama['foto'];
        }

        try {
            $image = file_upload('image', 'barang', false, [
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
            ]);
        } catch (Exception $e) {
            jawaban(['success' => false, 'message' => $e->getMessage()], 422);
        }

        $foto = $image ?: $existing_image;
        mysqli_begin_transaction($koneksi);
        try {
            if ($id) {
                $st = mysqli_prepare($koneksi, 'UPDATE barang SET nama=?,kode=?,kategori_id=?,lokasi_id=?,stok=?,stok_tersedia=?,deskripsi=?,foto=? WHERE id=?');
                mysqli_stmt_bind_param($st, 'ssiiiissi', $name, $code, $categoryId, $locationId, $stock, $available, $description, $foto, $id);
                if (!mysqli_stmt_execute($st)) throw new RuntimeException('Data barang gagal diperbarui: ' . mysqli_stmt_error($st));
            } else {
                $st = mysqli_prepare($koneksi, 'INSERT INTO barang(nama,kode,kategori_id,lokasi_id,stok,stok_tersedia,deskripsi,foto) VALUES (?,?,?,?,?,?,?,?)');
                mysqli_stmt_bind_param($st, 'ssiiiiss', $name, $code, $categoryId, $locationId, $stock, $available, $description, $foto);
                if (!mysqli_stmt_execute($st) || mysqli_stmt_affected_rows($st) !== 1) {
                    throw new RuntimeException('Data barang gagal disimpan: ' . mysqli_stmt_error($st));
                }
                $id = (int)mysqli_insert_id($koneksi);
            }

            $st = mysqli_prepare($koneksi, 'SELECT b.id FROM barang b JOIN kategori k ON k.id=b.kategori_id JOIN lokasi_barang l ON l.id=b.lokasi_id WHERE b.id=? AND b.kategori_id=? AND b.lokasi_id=?');
            mysqli_stmt_bind_param($st, 'iii', $id, $categoryId, $locationId);
            if (!mysqli_stmt_execute($st) || !mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
                throw new RuntimeException('Barang tersimpan tanpa kategori atau lokasi yang sesuai.');
            }
            mysqli_commit($koneksi);
        } catch (Throwable $e) {
            mysqli_rollback($koneksi);
            jawaban(['success' => false, 'message' => 'Gagal menyimpan barang dan kategori: ' . $e->getMessage()], 500);
        }
        jawaban(['success' => true, 'message' => 'Data barang tersimpan.']);
    }

    // Hapus barang hanya jika belum pernah dipakai pada transaksi.
    if ($action === 'item_delete') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        $foto = '';
        $st = mysqli_prepare($koneksi, 'SELECT foto FROM barang WHERE id=?');
        mysqli_stmt_bind_param($st, 'i', $id);
        mysqli_stmt_execute($st);
        $barang = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$barang) jawaban(['success' => false, 'message' => 'Barang tidak ditemukan.'], 404);
        $foto = $barang['foto'] ?? '';
        $st = mysqli_prepare($koneksi, 'DELETE FROM barang WHERE id=? AND NOT EXISTS(SELECT 1 FROM peminjaman WHERE barang_id=?)');
        mysqli_stmt_bind_param($st, 'ii', $id, $id);
        mysqli_stmt_execute($st);
        if (mysqli_stmt_affected_rows($st) !== 1) jawaban(['success' => false, 'message' => 'Barang tidak dapat dihapus karena masih memiliki transaksi atau tidak ditemukan.'], 409);
        if ($foto !== '' && is_file(__DIR__ . '/uploads/barang/' . $foto)) {
            @unlink(__DIR__ . '/uploads/barang/' . $foto);
        }
        jawaban(['success' => true, 'message' => 'Data barang berhasil dihapus.']);
    }

    // Hapus kategori hanya jika tidak ada barang yang masih menggunakannya.
    if ($action === 'category_delete') {
        perlu_admin();
        $name = trim($_POST['name'] ?? '');
        if ($name === '') jawaban(['success' => false, 'message' => 'Nama kategori tidak valid.'], 422);

        mysqli_begin_transaction($koneksi);
        try {
            $st = mysqli_prepare($koneksi, 'SELECT id FROM kategori WHERE nama=? FOR UPDATE');
            mysqli_stmt_bind_param($st, 's', $name);
            mysqli_stmt_execute($st);
            $category = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
            if (!$category) {
                mysqli_rollback($koneksi);
                jawaban(['success' => false, 'message' => 'Kategori tidak ditemukan.'], 404);
            }

            $categoryId = (int)$category['id'];
            $st = mysqli_prepare($koneksi, 'SELECT id FROM barang WHERE kategori_id=? LIMIT 1');
            mysqli_stmt_bind_param($st, 'i', $categoryId);
            mysqli_stmt_execute($st);
            if (mysqli_fetch_assoc(mysqli_stmt_get_result($st))) {
                mysqli_rollback($koneksi);
                jawaban(['success' => false, 'message' => 'Kategori masih digunakan barang. Ubah kategori barang terlebih dahulu.'], 409);
            }

            $st = mysqli_prepare($koneksi, 'DELETE FROM kategori WHERE id=? AND NOT EXISTS(SELECT 1 FROM barang WHERE kategori_id=?)');
            mysqli_stmt_bind_param($st, 'ii', $categoryId, $categoryId);
            mysqli_stmt_execute($st);
            if (mysqli_stmt_affected_rows($st) !== 1) {
                mysqli_rollback($koneksi);
                jawaban(['success' => false, 'message' => 'Kategori tidak dapat dihapus.'], 409);
            }
            mysqli_commit($koneksi);
        } catch (Throwable $e) {
            mysqli_rollback($koneksi);
            jawaban(['success' => false, 'message' => 'Gagal menghapus kategori: ' . $e->getMessage()], 500);
        }
        jawaban(['success' => true, 'message' => 'Kategori berhasil dihapus.']);
    }

    // Catat permintaan pinjam; stok baru dikurangi saat admin menyetujui.
    if ($action === 'borrow') {
        $uid = (int)$_SESSION['user_id'];
        $item = (int)($_POST['itemId'] ?? 0);
        $qty = (int)($_POST['qty'] ?? 1);
        $start = $_POST['start'] ?? '';
        $end = $_POST['end'] ?? '';
        $purpose = trim($_POST['purpose'] ?? '');
        if ($item < 1 || $qty < 1 || !tanggal_pengajuan_valid($start, $end) || $purpose === '') {
            jawaban(['success' => false, 'message' => 'Lengkapi barang, jumlah (minimal 1), dan keperluan. Tanggal kembali boleh sama dengan tanggal pinjam, tetapi tidak boleh lebih awal; tanggal pinjam tidak boleh di masa lalu.'], 422);
        }
        $st = mysqli_prepare($koneksi, 'SELECT stok_tersedia FROM barang WHERE id=?');
        mysqli_stmt_bind_param($st, 'i', $item);
        mysqli_stmt_execute($st);
        $b = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$b) jawaban(['success' => false, 'message' => 'Barang tidak ditemukan.'], 404);
        $stok_tersedia = (int)$b['stok_tersedia'];
        if ($stok_tersedia < 1) jawaban(['success' => false, 'message' => 'Stok barang sedang tidak tersedia.'], 409);
        if ($qty > $stok_tersedia) jawaban(['success' => false, 'message' => 'Jumlah pinjam melebihi stok tersedia (' . $stok_tersedia . ').'], 422);
        try {
            $doc = file_upload('doc', 'surat', false, null, 10 * 1024 * 1024);
            $photo = file_upload('photo', 'surat', true, ['image/jpeg' => 'jpg', 'image/png' => 'png']);
        } catch (Exception $e) {
            jawaban(['success' => false, 'message' => $e->getMessage()], 422);
        }
        $surat = $doc ?: '';
        $gambar = $photo;
        $st = mysqli_prepare($koneksi, "INSERT INTO peminjaman(user_id,barang_id,jumlah,tanggal_pinjam,tanggal_kembali,keperluan,surat,gambar,status) VALUES (?,?,?,?,?,?,?,?,'Menunggu')");
        mysqli_stmt_bind_param($st, 'iiisssss', $uid, $item, $qty, $start, $end, $purpose, $surat, $gambar);
        mysqli_stmt_execute($st);
        $newId = (int)mysqli_insert_id($koneksi);
        $st = mysqli_prepare($koneksi, 'SELECT nama FROM barang WHERE id=?');
        mysqli_stmt_bind_param($st, 'i', $item);
        mysqli_stmt_execute($st);
        $itemRow = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        notify_user($koneksi, $uid, 'Pengajuan peminjaman berhasil dikirim dan menunggu persetujuan admin.');
        $newRequest = [
            'id' => $newId,
            'owner' => $_SESSION['nama'],
            'user' => $_SESSION['nama'],
            'itemId' => $item,
            'item' => $itemRow['nama'] ?? '',
            'qty' => $qty,
            'start' => $start,
            'end' => $end,
            'purpose' => $purpose,
            'status' => 'Menunggu Persetujuan',
            'doc' => $surat,
            'docFile' => $surat ? ['name' => $surat, 'type' => file_mime($surat), 'data' => 'uploads/surat/' . $surat] : null,
            'photo' => $gambar,
            'photoFile' => $gambar ? ['name' => $gambar, 'type' => file_mime($gambar), 'data' => 'uploads/surat/' . $gambar] : null,
            'beforePhoto' => $gambar ? 'uploads/surat/' . $gambar : '',
            'created' => date('Y-m-d H:i:s'),
            'returnPhoto' => '',
            'returnLocation' => '',
            'returnCondition' => '',
            'returnNote' => '',
            'adminNote' => '',
        ];
        jawaban(['success' => true, 'message' => 'Pengajuan berhasil dikirim.', 'request' => $newRequest]);
    }

    // Admin menyetujui/menolak permintaan atau mencatat barang telah diserahkan.
    if ($action === 'request_action') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        $do = $_POST['do'] ?? '';
        $note = trim($_POST['note'] ?? '');
        $st = mysqli_prepare($koneksi, 'SELECT user_id,barang_id,jumlah,status FROM peminjaman WHERE id=?');
        mysqli_stmt_bind_param($st, 'i', $id);
        mysqli_stmt_execute($st);
        $p = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$p) jawaban(['success' => false, 'message' => 'Pengajuan tidak ditemukan.'], 404);
        if ($do === 'approve' && $p['status'] === 'Menunggu') {
            mysqli_begin_transaction($koneksi);
            try {
                $st = mysqli_prepare($koneksi, 'UPDATE barang SET stok_tersedia=stok_tersedia-? WHERE id=? AND stok_tersedia>=?');
                mysqli_stmt_bind_param($st, 'iii', $p['jumlah'], $p['barang_id'], $p['jumlah']);
                mysqli_stmt_execute($st);
                if (mysqli_stmt_affected_rows($st) !== 1) throw new Exception('Stok tidak cukup.');
                $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Disetujui',catatan_admin=? WHERE id=?");
                mysqli_stmt_bind_param($st, 'si', $note, $id);
                mysqli_stmt_execute($st);
                notify_user($koneksi, $p['user_id'], 'Peminjaman disetujui. Silakan ambil barang.');
                mysqli_commit($koneksi);
            } catch (Throwable $e) {
                mysqli_rollback($koneksi);
                jawaban(['success' => false, 'message' => $e->getMessage()], 409);
            }
        } elseif ($do === 'reject' && $p['status'] === 'Menunggu') {
            $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Ditolak',catatan_admin=? WHERE id=?");
            mysqli_stmt_bind_param($st, 'si', $note, $id);
            mysqli_stmt_execute($st);
            notify_user($koneksi, $p['user_id'], 'Peminjaman ditolak. ' . $note);
        } elseif ($do === 'take' && $p['status'] === 'Disetujui') {
            $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Dipinjam' WHERE id=?");
            mysqli_stmt_bind_param($st, 'i', $id);
            mysqli_stmt_execute($st);
            notify_user($koneksi, $p['user_id'], 'Barang dicatat sudah diambil.');
        } else jawaban(['success' => false, 'message' => 'Aksi tidak sesuai status.'], 422);
        jawaban(['success' => true, 'message' => 'Status peminjaman diperbarui.']);
    }

    // Mahasiswa mengirim bukti dan kondisi barang yang dikembalikan.
    if ($action === 'return_submit') {
        $id = (int)($_POST['requestId'] ?? 0);
        $uid = (int)$_SESSION['user_id'];
        $condition = $_POST['condition'] ?? '';
        $location = trim($_POST['location'] ?? '');
        $note = trim($_POST['note'] ?? '');
        if (!in_array($condition, ['Baik', 'Rusak', 'Tidak Lengkap'], true) || $location === '') jawaban(['success' => false, 'message' => 'Lengkapi kondisi dan lokasi.'], 422);
        $st = mysqli_prepare($koneksi, 'SELECT id FROM lokasi_barang WHERE nama=?');
        mysqli_stmt_bind_param($st, 's', $location);
        mysqli_stmt_execute($st);
        if (!mysqli_fetch_assoc(mysqli_stmt_get_result($st))) jawaban(['success' => false, 'message' => 'Lokasi pengembalian tidak tersedia.'], 422);
        $st = mysqli_prepare($koneksi, 'SELECT id,status FROM peminjaman WHERE id=? AND user_id=?');
        mysqli_stmt_bind_param($st, 'ii', $id, $uid);
        mysqli_stmt_execute($st);
        $p = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$p || !in_array($p['status'], ['Dipinjam', 'Tidak Sesuai'], true)) jawaban(['success' => false, 'message' => 'Barang harus sudah diambil sebelum dapat dikembalikan.'], 409);
        try {
            $foto = file_upload('photo', 'pengembalian', true, ['image/jpeg' => 'jpg', 'image/png' => 'png']);
        } catch (Exception $e) {
            jawaban(['success' => false, 'message' => $e->getMessage()], 422);
        }
        $foto = $foto ?: '';
        $kondisi_db = $condition;
        $st = mysqli_prepare($koneksi, "INSERT INTO pengembalian(peminjaman_id,foto,lokasi,kondisi,catatan) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE foto=VALUES(foto),lokasi=VALUES(lokasi),kondisi=VALUES(kondisi),catatan=VALUES(catatan)");
        mysqli_stmt_bind_param($st, 'issss', $id, $foto, $location, $kondisi_db, $note);
        mysqli_stmt_execute($st);
        $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Menunggu Pemeriksaan' WHERE id=?");
        mysqli_stmt_bind_param($st, 'i', $id);
        mysqli_stmt_execute($st);
        notify_user($koneksi, $uid, 'Bukti pengembalian dikirim dan menunggu pemeriksaan admin.');
        jawaban(['success' => true, 'message' => 'Bukti pengembalian berhasil dikirim.']);
    }

    // Admin menyelesaikan pemeriksaan dan mengembalikan stok bila barang baik.
    if ($action === 'return_action') {
        perlu_admin();
        $id = (int)($_POST['id'] ?? 0);
        $do = $_POST['do'] ?? '';
        $note = trim($_POST['note'] ?? '');
        $st = mysqli_prepare($koneksi, 'SELECT p.user_id,p.barang_id,p.jumlah,p.status,k.kondisi FROM peminjaman p JOIN pengembalian k ON k.peminjaman_id=p.id WHERE p.id=?');
        mysqli_stmt_bind_param($st, 'i', $id);
        mysqli_stmt_execute($st);
        $p = mysqli_fetch_assoc(mysqli_stmt_get_result($st));
        if (!$p || $p['status'] !== 'Menunggu Pemeriksaan') jawaban(['success' => false, 'message' => 'Data pengembalian belum siap diperiksa.'], 409);
        if ($do === 'accept' && $p['kondisi'] === 'Baik') {
            mysqli_begin_transaction($koneksi);
            try {
                $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Selesai',catatan_admin=? WHERE id=?");
                mysqli_stmt_bind_param($st, 'si', $note, $id);
                mysqli_stmt_execute($st);
                $st = mysqli_prepare($koneksi, 'UPDATE barang SET stok_tersedia=LEAST(stok,stok_tersedia+?) WHERE id=?');
                mysqli_stmt_bind_param($st, 'ii', $p['jumlah'], $p['barang_id']);
                mysqli_stmt_execute($st);
                notify_user($koneksi, $p['user_id'], 'Pengembalian diterima. Transaksi selesai.');
                mysqli_commit($koneksi);
            } catch (Throwable $e) {
                mysqli_rollback($koneksi);
                jawaban(['success' => false, 'message' => 'Gagal menyelesaikan pengembalian.'], 500);
            }
        } elseif ($do === 'followup') {
            $st = mysqli_prepare($koneksi, "UPDATE peminjaman SET status='Tidak Sesuai',catatan_admin=? WHERE id=?");
            mysqli_stmt_bind_param($st, 'si', $note, $id);
            mysqli_stmt_execute($st);
            notify_user($koneksi, $p['user_id'], 'Pengembalian perlu tindak lanjut admin. ' . $note);
        } else jawaban(['success' => false, 'message' => 'Kondisi barang bukan Baik atau aksi tidak sesuai.'], 422);
        jawaban(['success' => true, 'message' => 'Pemeriksaan pengembalian selesai.']);
    }

    // Tangani nama aksi yang tidak tersedia dan kesalahan selama query/proses.
    jawaban(['success' => false, 'message' => 'Aksi API tidak dikenal.'], 404);
} catch (Throwable $e) {
    jawaban(['success' => false, 'message' => 'Terjadi kesalahan: ' . $e->getMessage()], 500);
}
