# SIPB — Frontend + Backend PHP/MySQL (Gabungan)

Project ini menggabungkan antarmuka SIPB (`index.html`, `app.js`) dengan backend PHP native dan database MySQL. Desain HTML/JS utama dipertahankan; file `style.css` disediakan karena stylesheet frontend asli tidak ikut terkirim pada file yang diterima.

## Struktur utama
- `index.html`, `app.js`, `style.css`: antarmuka SIPB
- `api.php`: API PHP untuk login, registrasi, barang, peminjaman, dan pengembalian
- `config/koneksi.php`: koneksi MySQL
- `database.sql`: database baru beserta kategori dan barang contoh
- `migrasi_frontend.sql`: migrasi jika database backend lama sudah pernah dibuat
- `migrasi_gambar_barang.sql`: migrasi untuk menambahkan foto pada barang yang sudah ada
- `migrasi_lokasi_barang.sql`: migrasi tabel lokasi dan relasi lokasi pada barang
- `admin/`, `mahasiswa/`: halaman backend PHP lama tetap disertakan
- `uploads/`: tempat file surat, gambar, dan bukti pengembalian

## Cara menjalankan di Laragon
1. Ekstrak folder project ke `C:\laragon\www\peminjaman-kampus\`.
2. Jalankan Laragon, aktifkan Apache dan MySQL.
3. Untuk database baru, buka phpMyAdmin atau DBeaver lalu import `database.sql`.
4. Backup database terlebih dahulu. Jalankan migrasi skema yang dibutuhkan satu kali: `migrasi_frontend.sql` bila database lama belum pernah dimigrasikan, `migrasi_gambar_barang.sql` bila kolom `foto` belum ada, dan `migrasi_lokasi_barang.sql` untuk menambahkan daftar lokasi dan relasi ke barang. Jalankan migrasi lokasi setelah tabel `barang` tersedia, termasuk pada database baru yang diimpor dari skema dasar. Migrasi lokasi memberi barang lama lokasi awal **Belum ditentukan**; admin dapat mengubahnya dari form edit barang. `migrasi_kategori_ruang_acara.sql` tetap opsional bila kategori tambahan tersebut dibutuhkan.
5. Sesuaikan `config/koneksi.php` jika username/password MySQL berbeda.
6. Buat akun admin dengan cara:
   - Buat file sementara `buat_hash.php` di folder project, isi:
     ```php
     <?php echo password_hash('GANTI_PASSWORD_ADMIN', PASSWORD_DEFAULT);
     ```
   - Buka `http://localhost/peminjaman-kampus/buat_hash.php`, salin hash yang tampil.
   - Jalankan SQL berikut, ganti `HASH_PASSWORD` dengan hash tadi:
     ```sql
     INSERT INTO users(nama, username, password, role)
     VALUES ('Admin Kampus', 'admin', 'HASH_PASSWORD', 'admin');
     ```
   - Hapus `buat_hash.php` setelah selesai.
7. Buka `http://localhost/peminjaman-kampus/`.
8. Daftar akun mahasiswa melalui tombol **Daftar sekarang**, kemudian login.

## Cara kerja integrasi
- Login dan registrasi dikirim dari JavaScript ke `api.php`.
- PHP memeriksa akun dan menyimpan session login.
- Data barang, pengajuan, persetujuan, dan pengembalian dibaca/disimpan di MySQL.
- Password disimpan menggunakan `password_hash()` dan diperiksa dengan `password_verify()`.
- Admin hanya dapat melakukan aksi admin jika session memiliki role `admin`.
- Stok total menggunakan kolom `stok`, sedangkan stok yang bisa dipinjam menggunakan `stok_tersedia`.
- Admin dapat menambahkan foto barang berformat JPG/PNG maksimal 5 MB; foto disimpan di `uploads/barang/`. Lokasi barang dikelola melalui menu **Lokasi Barang** dan dipilih saat menambah atau mengedit barang.
- Pengajuan peminjaman wajib menyertakan foto kondisi sebelum dipinjam; foto kondisi setelah dikembalikan tersimpan pada transaksi yang sama dan ditampilkan untuk dibandingkan saat pemeriksaan.

## Panduan belajar kode

Komentar di dalam file menjelaskan fungsi tiap bagian. Gunakan peta berikut untuk memahami bagaimana file-file tersebut saling terhubung.

### Peta file

- `index.html`: kerangka antarmuka, terdiri dari area login, sidebar, header, area konten, dan tempat modal/toast.
- `app.js`: perilaku frontend. Fungsi pembuat halaman menyusun HTML, listener menangani klik/perubahan/submit, lalu `api()` berkomunikasi dengan PHP.
- `style.css`: aturan tampilan. Variabel warna berada di `:root`; bagian responsive mengubah layout untuk layar tablet dan ponsel.
- `api.php`: endpoint backend untuk login, registrasi, membaca state, mengelola barang, peminjaman, dan pengembalian.
- `config/koneksi.php`: pengaturan koneksi MySQL yang dipakai halaman PHP.
- `includes/fungsi.php`: fungsi bersama untuk validasi tanggal, pemeriksaan login/role, notifikasi, dan upload pada halaman PHP lama.
- `login.php`, `daftar.php`, `logout.php`: halaman autentikasi backend PHP lama. Frontend utama menggunakan form pada `index.html` dan aksi API.
- `admin/index.php`, `admin/barang.php`, `admin/proses.php`: dashboard dan aksi admin pada versi PHP lama.
- `mahasiswa/index.php`, `mahasiswa/pinjam.php`, `mahasiswa/kembali.php`: dashboard, pengajuan, dan pengembalian pada versi PHP lama.
- `database.sql`: membuat tabel dan data contoh untuk instalasi baru.
- `migrasi_frontend.sql`, `migrasi_gambar_barang.sql`, `migrasi_lokasi_barang.sql`: perubahan skema satu kali untuk database yang sudah ada; backup database sebelum menjalankan migrasi.
- `buat_hash.php`: alat sementara untuk membuat hash password admin; ganti password contoh dan hapus file setelah digunakan.
- `images/`: logo dan gambar bawaan/placeholder untuk tampilan.
- `uploads/`: file yang diunggah pengguna/admin; subfolder dapat dibuat oleh aplikasi saat diperlukan.

### Alur yang perlu dipahami

1. **Login** — `app.js` mengirim username/password ke aksi `login` di `api.php`. PHP memeriksa hash password, menyimpan `user_id` dan role ke session, lalu frontend meminta data awal lewat aksi `state`.
2. **Tambah barang** — form `addItemForm()` mengirim `FormData` ke aksi `item_save`. API memeriksa hak admin, stok, tipe/ukuran foto, menyimpan file di `uploads/barang/`, dan menyimpan nama file pada kolom `barang.foto`. `state` mengirim URL relatif foto agar kartu barang dapat menampilkannya.
3. **Peminjaman** — mahasiswa mengirim barang, tanggal, keperluan, dan lampiran. Status awal `Menunggu`; admin menyetujui atau menolak. Stok tersedia dikurangi saat disetujui, bukan saat permintaan pertama kali dibuat.
4. **Pengembalian** — mahasiswa mengirim kondisi, lokasi, dan foto. Status menjadi `Menunggu Pemeriksaan`; admin menyelesaikan pemeriksaan. Stok dikembalikan hanya jika barang diterima dalam kondisi baik.
5. **Tampilan dan laporan** — fungsi seperti `dashboard()`, `itemsPage()`, `locationsPage()`, `returnPage()`, dan `reportsPage()` membentuk isi halaman. Laporan dapat difilter berdasarkan rentang tanggal dan mencetak nama barang, kondisi saat dikembalikan, serta catatan peminjam/admin. `renderPage()` memilih halaman berdasarkan menu aktif.

### Konsep yang sering muncul

- `$_POST` berisi data form; `$_SESSION` menyimpan identitas pengguna antar-request.
- `mysqli_prepare()` dan tanda `?` memisahkan nilai input dari teks SQL. String tipe pada `mysqli_stmt_bind_param()` menjelaskan urutan tipe parameter (`i` angka, `s` teks).
- Foreign key menghubungkan tabel, misalnya `peminjaman.user_id` ke `users.id` dan `peminjaman.barang_id` ke `barang.id`.
- `jawaban()` di API menetapkan status HTTP, mengirim JSON, lalu menghentikan proses. Frontend membaca JSON tersebut melalui `api()`.
- `esc()` di `app.js` dan `htmlspecialchars()` di halaman PHP mengubah karakter khusus sebelum teks data dimasukkan ke HTML.
- Kolom status pada `peminjaman` membentuk alur transaksi; bandingkan nilai di `database.sql`, `api.php`, dan tampilan sebelum menambah status baru.

### Urutan belajar yang disarankan

1. Baca `index.html` untuk mengenali elemen yang diisi JavaScript.
2. Ikuti `initApp()` → `refreshData()` → `renderPage()` di `app.js`.
3. Cocokkan nama aksi frontend dengan percabangan `$action` di `api.php`.
4. Lihat tabel dan relasi di `database.sql`.
5. Ikuti satu alur, misalnya `borrowForm()` → aksi `borrow` → status di tabel `peminjaman`.

## Catatan
- File CSS asli frontend tidak ada dalam berkas yang diterima, jadi `style.css` di project gabungan adalah stylesheet dasar untuk membuat antarmuka tampil responsif; tampilannya mungkin tidak identik dengan desain CSS asli.
- Sistem masih starter project pembelajaran. Sebelum penggunaan nyata, tambahkan CSRF token, validasi upload lebih ketat, audit log, dan pengaturan keamanan produksi.
- Surat peminjaman dapat diunggah hingga 10 MB; foto barang, foto kondisi before/after, dan lampiran lainnya tetap maksimal 5 MB. Tipe surat yang didukung PDF, JPG, PNG, DOC, dan DOCX.
