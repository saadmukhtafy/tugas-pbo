// Pintasan untuk mengambil elemen DOM dan ikon menu berdasarkan nama halaman.
const $ = (selector, root = document) => root.querySelector(selector);
const icons = {
  Dashboard: "▦",
  "Data Barang": "▣",
  "Daftar Barang": "▣",
  "Kategori Barang": "◇",
  "Lokasi Barang": "⌖",
  "Data Pengguna": "♙",
  "Data Peminjaman": "▤",
  "Pengajuan Peminjaman": "＋",
  "Persetujuan Peminjaman": "✓",
  Peminjaman: "＋",
  "Status Peminjaman": "◷",
  "Pengembalian Barang": "↩",
  "Riwayat Peminjaman": "◴",
  Laporan: "▥",
  "Profil Saya": "♙",
};

// Data dari server disimpan di sini, sedangkan currentPage mengatur layar aktif.
let db = { items: [], categories: [], locations: [], requests: [], returns: [], users: [] };
let currentUser = null;
let currentPage = "Dashboard";
let selectedCategory = null;
let navHistory = [];
let navIndex = -1;
let categorySearchQuery = "";
let categoryFilterValue = "";
let reportPeriod = "custom";
let reportDailyDate = "";
let reportWeeklyValue = "";
let reportMonthlyValue = "";
let reportCustomStart = "";
let reportCustomEnd = "";
let reportStartDate = "";
let reportEndDate = "";
let appliedReportPeriod = "Semua Periode";
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACTIVE_LOAN_STATUSES = [
  "Disetujui",
  "Sedang Dipinjam",
  "Menunggu Pemeriksaan",
  "Perlu Tindak Lanjut",
];
const USER_REQUEST_STATUSES = ["Menunggu Persetujuan", "Ditolak"];

// Kirim permintaan ke PHP dan ubah respons gagal menjadi pesan yang bisa ditampilkan.
async function api(action, body = null, method = "POST") {
  const options = { method, credentials: "same-origin", cache: "no-store" };
  const url = `api.php?action=${encodeURIComponent(action)}`;
  if (body instanceof FormData) options.body = body;
  else if (body && method !== "GET") {
    options.body = new FormData();
    Object.entries(body).forEach(([k, v]) => options.body.append(k, v ?? ""));
  }
  const response = await fetch(url, options);
  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error("Respons server tidak dapat dibaca. Silakan coba lagi.");
    error.status = response.status;
    throw error;
  }
  if (!result || typeof result !== "object") {
    const error = new Error("Respons server tidak valid. Silakan coba lagi.");
    error.status = response.status;
    throw error;
  }
  if (!response.ok || result.success === false) {
    const error = new Error(result.message || "Permintaan gagal.");
    error.status = response.status;
    throw error;
  }
  return result;
}

// Muat ulang data akun dan inventaris setelah login atau perubahan transaksi.
async function refreshData() {
  const result = await api("state", null, "GET");
  currentUser = result.user;
  db = result.db;
  return result;
}

// Ubah karakter khusus menjadi entitas HTML sebelum data dinamis dimasukkan ke halaman.
function esc(v) {
  return String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

// Data API untuk mahasiswa sudah dibatasi server; helper ini memilih transaksi miliknya.
const isMine = (r) => (r.owner || r.user) === currentUser.name;

// Buat tanggal lokal dalam format YYYY-MM-DD untuk elemen input date.
function todayISO() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function isoWeekRange(value) {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (week - 1) * 7);
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  if (thursday.getUTCFullYear() !== year) return null;
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return [monday.toISOString().slice(0, 10), sunday.toISOString().slice(0, 10)];
}

function reportDateRange() {
  if (reportPeriod === "daily") {
    return reportDailyDate ? [reportDailyDate, reportDailyDate] : null;
  }
  if (reportPeriod === "weekly") {
    return isoWeekRange(reportWeeklyValue);
  }
  if (reportPeriod === "monthly") {
    const match = /^(\d{4})-(\d{2})$/.exec(reportMonthlyValue);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return [`${match[1]}-${match[2]}-01`, end];
  }
  return [reportCustomStart, reportCustomEnd];
}

function reportPeriodControls() {
  if (reportPeriod === "daily") {
    return `<div class="report-date-field"><label for="reportDailyDate">Tanggal</label><input class="form-control" id="reportDailyDate" type="date" value="${reportDailyDate}"></div>`;
  }
  if (reportPeriod === "weekly") {
    return `<div class="report-date-field"><label for="reportWeeklyValue">Minggu dan tahun</label><input class="form-control" id="reportWeeklyValue" type="week" value="${reportWeeklyValue}"></div>`;
  }
  if (reportPeriod === "monthly") {
    return `<div class="report-date-field"><label for="reportMonthlyValue">Bulan dan tahun</label><input class="form-control" id="reportMonthlyValue" type="month" value="${reportMonthlyValue}"></div>`;
  }
  return `<div class="report-date-field"><label for="reportStartDate">Start Date</label><input class="form-control" id="reportStartDate" type="date" value="${reportCustomStart}"></div><div class="report-date-field"><label for="reportEndDate">End Date</label><input class="form-control" id="reportEndDate" type="date" value="${reportCustomEnd}" ${reportCustomStart ? `min="${reportCustomStart}"` : ""}></div>`;
}

function reportPeriodText(period, range) {
  if (!range) return period;
  if (range[0] === range[1]) return `${period} · ${fmtDate(range[0])}`;
  return `${period} · ${fmtDate(range[0])} – ${fmtDate(range[1])}`;
}

// Foto unggahan diprioritaskan; barang lama memakai gambar bawaan atau placeholder.
const PLACEHOLDER_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250"><rect width="400" height="250" fill="#e5f1ec"/><g fill="none" stroke="#8fb5a8" stroke-width="8" stroke-linejoin="round"><rect x="150" y="80" width="100" height="80" rx="8"/><circle cx="178" cy="105" r="8"/><path d="M155 150l30-25 20 15 18-12 27 22"/></g><text x="200" y="195" font-family="sans-serif" font-size="16" fill="#7aa396" text-anchor="middle">Foto belum tersedia</text></svg>',
  );

const categoryImages = {
  Elektronik: "images/kategori/logo-ELK.jpg",
  Peralatan: "images/kategori/peralatan.jpg",
  Audio: "images/kategori/audio.jpg",
};

// Tentukan gambar kategori; jika tidak ada gambar khusus, pakai nama kategori.
function categoryImage(name) {
  return (
    categoryImages[name] ||
    `images/kategori/${String(name).toLowerCase().replace(/\s+/g, "-")}.jpg`
  );
}

// Foto dari database menjadi prioritas, lalu gunakan foto lama berdasarkan kode barang.
function itemImage(i) {
  const images = {
    "ELK-001": "images/barang/proyektor-epson.jpg",
    "ELK-002": "images/barang/hdmi.jpg",
    "ELK-003": "images/barang/speaker.jpg",
  };

  return (
    i.image ||
    images[String(i.code).trim().toUpperCase()] ||
    PLACEHOLDER_IMG
  );
}

// Buat elemen gambar dengan placeholder jika berkas gambar tidak tersedia.
function imgTag(src, alt) {
  return `<img class="visual-img" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="this.onerror=null;this.src=PLACEHOLDER_IMG">`;
}

// Tampilkan lampiran yang sudah disimpan server dalam detail pengajuan.
function attachmentBlock(label, file) {
  if (!file || !file.data) return `<div class="form-field full"><label>${label}</label><div class="muted">Tidak ada file dilampirkan</div></div>`;
  const isImg = (file.type || "").startsWith("image/");
  return `<div class="form-field full"><label>${label}</label><div class="attachment">${isImg ? `<img class="attachment-img" src="${esc(file.data)}" alt="${esc(file.name)}">` : `<div class="attachment-icon">FILE</div>`}<div class="attachment-meta"><strong>${esc(file.name)}</strong><div><a class="text-link" href="${esc(file.data)}" target="_blank" rel="noopener">Buka / Unduh</a></div></div></div></div>`;
}

// Tampilkan notifikasi singkat di pojok halaman.
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

// Format tanggal database agar mudah dibaca dalam bahasa Indonesia.
function fmtDate(v) {
  if (!v) return "-";
  return new Date(v + "T00:00:00").toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// Pilih warna label status berdasarkan kategori status transaksi.
function badge(status) {
  let c = "";
  if (["Disetujui", "Selesai", "Diterima"].includes(status)) c = "success";
  else if (["Menunggu Persetujuan", "Menunggu Pemeriksaan"].includes(status))
    c = "warning";
  else if (["Ditolak", "Perlu Tindak Lanjut"].includes(status)) c = "danger";
  else c = "info";
  return `<span class="badge ${c}">${esc(status)}</span>`;
}

// Periksa role pengguna untuk menentukan menu dan aksi admin.
function isAdmin() {
  return currentUser?.role === "admin";
}

// Login, muat data akun, lalu buka dashboard sesuai role pengguna.
async function login(user, pass) {
  try {
    const form = new FormData();
    form.set("username", user);
    form.set("password", pass);
    await api("login", form);
    await refreshData();
    $("#loginView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
    navigate("Dashboard", { resetHistory: true });
    return true;
  } catch (err) {
    $("#loginError").textContent = err.message || "Username atau password tidak sesuai.";
    return false;
  }
}

// Isi identitas di sidebar/header dan buat menu yang sesuai dengan role akun.
function setupShell() {
  let role = isAdmin() ? "Administrator" : "Pengguna";
  let initials = currentUser.name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  $("#sideName").textContent = currentUser.name;
  $("#sideRole").textContent = role;
  $("#sideAvatar").textContent = initials;
  $("#topName").textContent = currentUser.name;
  $("#topRole").textContent = role;
  $("#topAvatar").textContent = initials;
  $("#todayLabel").textContent = new Date().toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  let menus = isAdmin()
    ? [
        "Dashboard",
        "Kategori Barang",
        "Lokasi Barang",
        "Data Pengguna",
        "Data Peminjaman",
        "Pengajuan Peminjaman",
        "Persetujuan Peminjaman",
        "Pengembalian Barang",
        "Riwayat Peminjaman",
        "Laporan",
        "Profil Saya",
      ]
    : [
        "Dashboard",
        "Kategori Barang",
        "Peminjaman",
        "Pengajuan Peminjaman",
        "Status Peminjaman",
        "Pengembalian Barang",
        "Riwayat Peminjaman",
        "Profil Saya",
      ];
  $("#navigation").innerHTML = menus
    .map(
      (m) =>
        `<button class="nav-link ${m === currentPage ? "active" : ""}" data-page="${m}"><span class="nav-icon">${icons[m] || "•"}</span>${m}</button>`,
    )
    .join("");
}

function updateNavButtons() {
  const backBtn = $("#navBack");
  const forwardBtn = $("#navForward");
  if (backBtn) backBtn.disabled = navIndex <= 0;
  if (forwardBtn) forwardBtn.disabled = navIndex < 0 || navIndex >= navHistory.length - 1;
}

function pushNavHistory(page, category = null) {
  const current = navHistory[navIndex];
  if (current && current.page === page && current.category === category) {
    updateNavButtons();
    return;
  }
  if (navIndex < navHistory.length - 1) {
    navHistory = navHistory.slice(0, navIndex + 1);
  }
  navHistory.push({ page, category });
  navIndex = navHistory.length - 1;
  updateNavButtons();
}

function applyHistoryEntry(entry) {
  if (!entry) return;
  currentPage = entry.page;
  selectedCategory = entry.category ?? null;
  categorySearchQuery = "";
  categoryFilterValue = "";
  $("#currentSection").textContent = selectedCategory
    ? `${currentPage} / ${selectedCategory}`
    : currentPage;
  setupShell();
  renderPage();
  updateNavButtons();
  $("#sidebar").classList.remove("open");
  $("#sidebarScrim").classList.remove("show");
}

function goBack() {
  if (navIndex <= 0) return;
  navIndex -= 1;
  applyHistoryEntry(navHistory[navIndex]);
}

function goForward() {
  if (navIndex >= navHistory.length - 1) return;
  navIndex += 1;
  applyHistoryEntry(navHistory[navIndex]);
}

// Ganti halaman; kata "logout" menjalankan proses keluar, bukan halaman baru.
function navigate(page, options = {}) {
  if (page === "logout") {
    logout();
    return;
  }
  if (options.resetHistory) {
    navHistory = [];
    navIndex = -1;
  }
  pushNavHistory(page, null);
  applyHistoryEntry(navHistory[navIndex]);
}

// Akhiri session server lalu kembalikan tampilan ke form login.
async function logout() {
  try {
    await api("logout");
  } catch (err) {
    toast(err.message);
    return;
  }
  currentUser = null;
  navHistory = [];
  navIndex = -1;
  updateNavButtons();
  $("#appView").classList.add("hidden");
  $("#loginView").classList.remove("hidden");
  $("#loginForm").reset();
  $("#loginError").textContent = "";
  toast("Anda telah keluar dari sistem.");
}

// Fungsi berikut membentuk potongan HTML umum yang dipakai beberapa halaman.
function pageHead(title, sub, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow dark">SISTEM INVENTARIS · ${isAdmin() ? "ADMIN" : "PENGGUNA"}</div><h1>${title}</h1><p>${sub}</p></div><div class="heading-actions">${actions}</div></div>`;
}

// Buat satu kartu angka ringkasan di dashboard atau laporan.
function stat(label, value, note, icon) {
  return `<div class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`;
}

// Bungkus baris tabel dan tampilkan pesan jika tabel tidak memiliki data.
function table(headers, rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${headers.length}" class="empty-state">Belum ada data.</td></tr>`}</tbody></table></div>`;
}

// Tampilkan daftar pengajuan beserta tombol untuk membuka detailnya.
function requestRows(list, admin = false) {
  return list
    .map(
      (r) =>
        `<tr><td>#${r.id}</td><td><div class="item-cell"><span class="item-thumb">▣</span><div><strong>${esc(r.item)}</strong><small>${esc(r.user)}</small></div></div></td><td>${fmtDate(r.start)}</td><td>${fmtDate(r.end)}</td><td>${badge(r.status)}</td><td>${admin ? `<button class="text-link" data-view-request="${r.id}">Detail</button>` : `<button class="text-link" data-view-request="${r.id}">Lihat</button>`}</td></tr>`,
    )
    .join("");
}

// Pilih fungsi pembuat tampilan berdasarkan menu aktif.
function renderPage() {
  let p = $("#pageContent");
  switch (currentPage) {
    case "Dashboard":
      p.innerHTML = dashboard();
      break;
    case "Data Barang":
    case "Daftar Barang":
      p.innerHTML = itemsPage();
      break;
    case "Kategori Barang":
      p.innerHTML = categoriesPage();
      break;
    case "Lokasi Barang":
      p.innerHTML = locationsPage();
      break;
    case "Data Pengguna":
      p.innerHTML = usersPage();
      break;
    case "Data Peminjaman":
      p.innerHTML = loansPage();
      break;
    case "Riwayat Peminjaman":
      p.innerHTML = historyPage();
      break;
    case "Pengajuan Peminjaman":
    case "Persetujuan Peminjaman":
      p.innerHTML = approvalsPage();
      break;
    case "Peminjaman":
      p.innerHTML = borrowPage();
      break;
    case "Status Peminjaman":
      p.innerHTML = statusPage();
      break;
    case "Pengembalian Barang":
      p.innerHTML = returnPage();
      break;
    case "Laporan":
      p.innerHTML = reportsPage();
      break;
    case "Profil Saya":
      p.innerHTML = profilePage();
      break;
    default:
      p.innerHTML = dashboard();
  }
  bindDynamic();
}

// Ringkas jumlah barang, pengguna, pengajuan, dan transaksi terbaru.
function dashboard() {
  let mine = db.requests.filter((r) => isMine(r));
  let req = isAdmin() ? db.requests : mine;
  let active = req.filter((r) =>
    ["Disetujui", "Sedang Dipinjam", "Menunggu Pemeriksaan"].includes(r.status),
  ).length;
  let waiting = db.requests.filter(
    (r) => r.status === "Menunggu Persetujuan",
  ).length;
  let stats = isAdmin()
    ? [
        stat("Total Barang", db.items.length, "Jenis barang terdata", "▣"),
        stat("Total Pengguna", db.users.length, "Akun terdaftar", "♙"),
        stat("Pengajuan Menunggu", waiting, "Perlu ditinjau admin", "◷"),
        stat(
          "Sedang Dipinjam",
          db.requests.filter(
            (r) => r.status === "Sedang Dipinjam" || r.status === "Disetujui",
          ).length,
          "Transaksi aktif",
          "↗",
        ),
      ]
    : [
        stat("Total Pengajuan", mine.length, "Seluruh pengajuan Anda", "▤"),
        stat(
          "Menunggu Persetujuan",
          mine.filter((r) => r.status === "Menunggu Persetujuan").length,
          "Sedang ditinjau",
          "◷",
        ),
        stat("Sedang Dipinjam", active, "Barang dalam penggunaan", "▣"),
        stat(
          "Selesai",
          mine.filter((r) => r.status === "Selesai").length,
          "Pengembalian selesai",
          "✓",
        ),
      ];
  let rows = requestRows(req.slice().reverse().slice(0, 5), isAdmin());
  return `${pageHead(`Selamat datang, ${esc(currentUser.name.split(" ")[0])}!`, "Berikut ringkasan aktivitas sistem inventaris hari ini.")}<div class="stats-grid">${stats.join("")}</div><div class="content-grid"><section class="panel"><div class="panel-head"><div><h3>${isAdmin() ? "Aktivitas Peminjaman Terbaru" : "Peminjaman Saya"}</h3><p>${isAdmin() ? "Pantau permintaan peminjaman yang masuk" : "Pantau perkembangan pengajuan Anda"}</p></div><button class="text-link" data-page="${isAdmin() ? "Data Peminjaman" : "Riwayat Peminjaman"}">Lihat semua →</button></div>${table(["ID", "BARANG / PEMINJAM", "MULAI", "KEMBALI", "STATUS", "AKSI"], rows)}</section><section class="panel"><div class="panel-head"><div><h3>Akses Cepat</h3><p>${isAdmin() ? "Kelola data inventaris" : "Mulai aktivitas peminjaman"}</p></div></div><div class="quick-grid">${(isAdmin()
    ? [
        ["◇", "Kategori Barang", "Kelola kategori dan barang"],
        ["✓", "Persetujuan", "Tinjau pengajuan"],
        ["▥", "Laporan", "Ringkasan transaksi"],
      ]
    : [
       ["◇", "Kategori Barang", "Cari barang"],
        ["＋", "Peminjaman", "Ajukan peminjaman"],
        ["↩", "Pengembalian", "Kembalikan barang"],
      ]
  )
    .map((x) => {
      const targetPage = {
          Persetujuan: "Persetujuan Peminjaman",
          Pengembalian: "Pengembalian Barang",
      }[x[1]] || x[1];
      return `<button class="quick-action" data-page="${targetPage}"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></button>`;
    })
    .join("")}</div><div class="panel-head" style="margin-top:24px"><div><h3>Informasi</h3><p>Pengingat penggunaan sistem</p></div></div><div class="activity-list"><div class="activity"><i class="activity-dot"></i><div><strong>Periksa status pengajuan secara berkala</strong><small>Persetujuan dilakukan oleh admin.</small></div></div><div class="activity"><i class="activity-dot"></i><div><strong>Kembalikan barang sesuai jadwal</strong><small>Unggah foto bukti pengembalian.</small></div></div></div></section></div>`;
}

// Halaman admin/mahasiswa untuk mencari serta melihat barang.
function itemsPage() {
  let admin = isAdmin();
  const categories = (db.categories.length
    ? db.categories
    : [...new Set(db.items.map((item) => item.category))])
    .map((category) => `<option value="${esc(category)}">${esc(category)}</option>`)
    .join("");
  const actions = admin
    ? '<button class="btn btn-dark" data-action="add-item">＋ Tambah Barang</button>'
    : "";
  const description = admin
    ? "Kelola data dan ketersediaan inventaris kampus."
    : "Temukan barang yang tersedia untuk dipinjam.";

  return `${pageHead(
    admin ? "Data Barang" : "Daftar Barang",
    description,
    actions,
  )}<div class="toolbar"><input class="search-input" id="itemSearch" placeholder="Cari nama atau kode barang..."><select class="filter-select" id="itemCategory"><option value="">Semua kategori</option>${categories}</select><span class="spacer"></span><span class="muted">${db.items.length} barang</span></div><div class="item-grid" id="itemGrid">${itemCards(db.items, admin)}</div>`;
}

// Kartu barang menampilkan foto, stok, dan aksi sesuai role.
function itemCards(items, admin) {
  return (
    items
      .map(
        (i) => {
          const action = admin
            ? `<div class="item-card-actions"><button class="btn btn-outline btn-sm" data-edit-item="${i.id}">Edit</button><button class="btn btn-danger btn-sm" data-delete-item="${i.id}">Hapus</button></div>`
            : currentPage === "Peminjaman"
              ? `<button class="btn btn-soft btn-sm" data-borrow-item="${i.id}" ${i.available === 0 ? "disabled" : ""}>Ajukan Pinjam</button>`
              : `<button class="btn btn-soft btn-sm" data-view-item="${i.id}">Lihat Detail</button>`;
          return `<article class="item-card"><div class="item-visual">${imgTag(itemImage(i), i.name)}<small>${i.available > 0 ? i.available + " tersedia" : "Stok habis"}</small></div><div class="item-info"><h3>${esc(i.name)}</h3><p>${esc(i.code)} · ${esc(i.category)}</p><p class="muted">Lokasi: ${esc(i.location || "Belum ditentukan")}</p><div class="item-info-foot"><strong>${i.available} / ${i.stock} tersedia</strong>${action}</div></div></article>`;
        },
      )
      .join("") || '<div class="empty-state">Barang tidak ditemukan.</div>'
  );
}

// Tampilkan rincian barang tanpa membuka formulir peminjaman.
function itemDetail(id) {
  const item = db.items.find((entry) => entry.id === Number(id));
  if (!item) {
    toast("Data barang tidak ditemukan.");
    return;
  }
  modal(
    "Detail Barang",
    `<div class="item-detail"><div class="item-visual">${imgTag(itemImage(item), item.name)}</div><div class="form-grid"><div class="form-field full"><h3>${esc(item.name)}</h3></div><div class="form-field"><label>Kode Barang</label><div>${esc(item.code)}</div></div><div class="form-field"><label>Kategori</label><div>${esc(item.category)}</div></div><div class="form-field"><label>Lokasi Penyimpanan</label><div>${esc(item.location || "Belum ditentukan")}</div></div><div class="form-field"><label>Stok</label><div>${item.stock}</div></div><div class="form-field"><label>Stok Tersedia</label><div>${item.available}</div></div><div class="form-field full"><label>Deskripsi</label><div>${esc(item.description || "Belum ada deskripsi.")}</div></div></div><div class="form-actions"><button type="button" class="btn btn-dark" data-close-modal>Tutup</button></div>`,
  );
}

function categoryList() {
  return db.categories.length
    ? db.categories
    : [...new Set(db.items.map((item) => item.category))];
}

function categoryOptions(selected = "") {
  return categoryList()
    .map(
      (category) =>
        `<option value="${esc(category)}" ${selected === category ? "selected" : ""}>${esc(category)}</option>`,
    )
    .join("");
}

function locationRows(list) {
  return list
    .map((location) => {
      const count = db.items.filter((item) => item.locationId === location.id).length;
      return `<tr><td>${esc(location.name)}</td><td>${count}</td><td><div class="table-actions"><button type="button" class="btn btn-outline btn-sm" data-edit-location="${location.id}">Edit</button><button type="button" class="btn btn-danger btn-sm" data-delete-location="${location.id}">Hapus</button></div></td></tr>`;
    })
    .join("");
}

function locationsPage() {
  return `${pageHead("Lokasi Barang", "Kelola daftar tempat penyimpanan barang.", '<button class="btn btn-dark" data-action="add-location">＋ Tambah Lokasi</button>')}<section class="panel"><div class="toolbar"><input class="search-input" id="locationSearch" placeholder="Cari nama lokasi..."><select class="filter-select" id="locationFilter"><option value="">Semua lokasi</option><option value="filled">Berisi barang</option><option value="empty">Kosong</option></select></div><div id="locationTable">${table(["NAMA LOKASI", "JUMLAH BARANG", "AKSI"], locationRows(db.locations))}</div></section>`;
}

function addLocationForm(location = null) {
  modal(
    location ? "Edit Lokasi Barang" : "Tambah Lokasi Barang",
    `<form id="locationForm" class="form-grid">${location ? `<input type="hidden" name="id" value="${location.id}">` : ""}<div class="form-field full"><label for="locationName">Nama Lokasi *</label><input class="form-control" id="locationName" name="name" required maxlength="100" placeholder="Contoh: Gudang Inventaris" value="${esc(location?.name || "")}"></div><div class="form-actions form-field full"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-dark">${location ? "Simpan Perubahan" : "Simpan Lokasi"}</button></div></form>`,
  );
  $("#locationForm").addEventListener("submit", submitLocationForm);
}

async function submitLocationForm(e) {
  e.preventDefault();
  const isEdit = Boolean(new FormData(e.target).get("id"));
  const button = e.currentTarget.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    button.textContent = "Menyimpan...";
  }
  try {
    const formData = new FormData(e.currentTarget);
    const locationId = Number(formData.get("id"));
    const savedName = String(formData.get("name") || "").trim();
    const result = await api("location_save", formData);
    await refreshData();
    if (isEdit) {
      const savedLocation = db.locations.find((location) => location.id === locationId);
      if (!savedLocation || savedLocation.name !== savedName || result.location?.name !== savedName) {
        throw new Error("Perubahan lokasi belum terkonfirmasi dari database. Silakan coba lagi.");
      }
    }
    $("#modalRoot").innerHTML = "";
    renderPage();
    toast(isEdit ? "Lokasi berhasil diperbarui." : "Lokasi berhasil ditambahkan.");
  } catch (err) {
    if (button) {
      button.disabled = false;
      button.textContent = isEdit ? "Simpan Perubahan" : "Simpan Lokasi";
    }
    toast(err.message);
  }
}

async function deleteLocation(id) {
  if (!window.confirm("Apakah Anda yakin ingin menghapus data ini?")) return;
  try {
    await api("location_delete", { id });
    await refreshData();
    renderPage();
    toast("Lokasi berhasil dihapus.");
  } catch (err) {
    toast(err.message);
  }
}

async function deleteItem(id) {
  const item = db.items.find((entry) => entry.id === Number(id));
  if (!item) {
    toast("Data barang tidak ditemukan.");
    return;
  }
  if (!window.confirm(`Apakah Anda yakin ingin menghapus data "${item.name}"?`)) return;
  try {
    await api("item_delete", { id });
    await refreshData();
    renderPage();
    toast("Data barang berhasil dihapus.");
  } catch (err) {
    toast(err.message);
  }
}

// Bentuk kartu kategori yang bisa dibuka untuk melihat barang di dalamnya.
function categoryCardsMarkup(categories, admin) {
  return categories
    .map(
      (category) =>
        `<article class="item-card category-card"><div class="item-visual">${imgTag(categoryImage(category), "Kategori " + category)}</div><div class="item-info"><h3>${esc(category)}</h3><p>${db.items.filter((item) => item.category === category).length} jenis barang</p><div class="item-info-foot"><button type="button" class="text-link" data-category-pick="${esc(category)}">Lihat barang</button>${admin ? `<div class="category-card-actions"><button type="button" class="btn btn-outline btn-sm" data-edit-category="${esc(category)}">Edit</button><button type="button" class="btn btn-danger btn-sm" data-delete-category="${esc(category)}">Hapus</button></div>` : ""}</div></div></article>`,
    )
    .join("");
}

// Tampilkan kategori atau hasil barang sesuai kata pencarian dan filter yang dipilih.
function categoryBrowserResults(categories, query, selectedCategoryName) {
  if (!query.trim() && !selectedCategoryName) {
    return `<div class="item-grid">${categoryCardsMarkup(categories, false) || '<div class="empty-state">Belum ada kategori barang.</div>'}</div>`;
  }
  const search = query.trim().toLowerCase();
  const matches = db.items.filter(
    (item) =>
      (!selectedCategoryName || item.category === selectedCategoryName) &&
      (!search ||
        `${item.name} ${item.code}`.toLowerCase().includes(search)),
  );
  return `<div class="panel-head"><div><h3>Hasil Pencarian</h3><p>${matches.length} barang ditemukan</p></div></div><div class="item-grid">${itemCards(matches, false)}</div>`;
}

// Kelompokkan barang dan sediakan tombol untuk memfilter satu kategori.
function categoriesPage() {
  const admin = isAdmin();
  const cats = categoryList();
  if (selectedCategory !== null) {
    const category = cats.find((name) => name === selectedCategory);
    if (!category) {
      selectedCategory = null;
      return categoriesPage();
    }
    const categoryItems = db.items.filter((item) => item.category === category);
    const actions = `<button type="button" class="btn btn-outline" data-category-back>Kembali ke Kategori</button>${admin ? `<button type="button" class="btn btn-dark" data-action="add-item" data-category="${esc(category)}">＋ Tambah Barang</button>` : ""}`;
    return `${pageHead(esc(category), `Daftar barang dalam kategori ${esc(category)}.`, actions)}<section class="panel"><div class="panel-head"><div><h3>Barang dalam kategori ini</h3><p>${categoryItems.length} jenis barang</p></div></div><div class="toolbar"><input class="search-input" id="categoryDetailSearch" placeholder="Cari nama atau kode barang..."><select class="filter-select" id="categoryDetailStock"><option value="">Semua stok</option><option value="available">Tersedia</option><option value="empty">Stok habis</option></select></div><div class="item-grid" id="categoryDetailGrid">${itemCards(categoryItems, admin)}</div></section>`;
  }
  const categoryCards = categoryCardsMarkup(cats, admin);
  const actions = admin
    ? '<button class="btn btn-outline" data-action="add-category">＋ Tambah Kategori</button>'
    : '<button class="btn btn-outline" data-page="Daftar Barang">Lihat Semua Barang</button>';
  const description = admin
    ? "Pilih kategori untuk melihat dan mengelola barang di dalamnya."
    : "Jelajahi inventaris berdasarkan kelompok barang.";
  if (!admin) {
    return `${pageHead("Kategori Barang", description, actions)}<section class="panel"><div class="toolbar"><input class="search-input" id="categoryItemSearch" value="${esc(categorySearchQuery)}" placeholder="Cari nama atau kode barang..."><select class="filter-select" id="categoryItemFilter"><option value="">Semua kategori</option>${cats.map((category) => `<option value="${esc(category)}" ${categoryFilterValue === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></div><div id="categoryBrowseResults">${categoryBrowserResults(cats, categorySearchQuery, categoryFilterValue)}</div></section>`;
  }

  return `${pageHead("Kategori Barang", description, actions)}<div class="toolbar"><input class="search-input" id="adminCategorySearch" placeholder="Cari nama kategori..."><select class="filter-select" id="adminCategoryFilter"><option value="">Semua kategori</option><option value="filled">Berisi barang</option><option value="empty">Kosong</option></select><span class="spacer"></span><span class="muted">${cats.length} kategori</span></div><div class="item-grid" id="adminCategoryGrid">${categoryCards || '<div class="empty-state">Belum ada kategori barang.</div>'}</div>`;
}

// Hapus kategori hanya setelah admin mengonfirmasi dan server memastikan kategori tidak dipakai.
async function deleteCategory(name) {
  if (!window.confirm(`Hapus kategori "${name}"? Kategori yang masih digunakan tidak dapat dihapus.`)) return;
  try {
    await api("category_delete", { name });
    await refreshData();
    if (selectedCategory === name) {
      selectedCategory = null;
      $("#currentSection").textContent = currentPage;
    }
    navHistory = navHistory.map((entry) =>
      entry.category === name ? { ...entry, category: null } : entry,
    );
    renderPage();
    toast("Kategori berhasil dihapus.");
  } catch (err) {
    toast(err.message);
  }
}

// Form untuk menambah atau mengubah kategori tanpa mengubah barang satu per satu.
function addCategoryForm(category = null) {
  modal(
    category ? "Edit Kategori" : "Tambah Kategori",
    `<form id="categoryForm" class="form-grid" method="post" action="api.php?action=category_save">
      ${category ? `<input type="hidden" name="oldName" value="${esc(category)}">` : ""}
      <div class="form-field full">
        <label for="categoryName">Nama Kategori *</label>
        <input class="form-control" id="categoryName" name="name" required maxlength="100" placeholder="Contoh: Perlengkapan Acara" value="${esc(category || "")}">
      </div>
      <div class="form-actions form-field full">
        <button type="button" class="btn btn-outline" data-close-modal>Batal</button>
        <button type="submit" class="btn btn-dark">${category ? "Simpan Perubahan" : "Simpan Kategori"}</button>
      </div>
    </form>`,
  );
  $("#categoryForm").addEventListener("submit", submitCategoryForm);
}

// Simpan kategori melalui API, lalu perbarui daftar kategori di layar.
async function submitCategoryForm(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const oldName = new FormData(form).get("oldName");
  try {
    await api("category_save", new FormData(form));
    await refreshData();
    if (oldName) {
      const newName = form.querySelector('[name="name"]').value.trim();
      navHistory = navHistory.map((entry) =>
        entry.category === oldName ? { ...entry, category: newName } : entry,
      );
      if (selectedCategory === oldName) {
        selectedCategory = newName;
        $("#currentSection").textContent = `${currentPage} / ${selectedCategory}`;
      }
    }
    $("#modalRoot").innerHTML = "";
    renderPage();
    toast(oldName ? "Kategori berhasil diperbarui." : "Kategori berhasil ditambahkan.");
  } catch (err) {
    toast(err.message);
  }
}

function userRows(list) {
  return list
    .map((u) => [esc(u.name), esc(u.username), esc(u.role), badge("Aktif")])
    .map((x) => `<tr>${x.map((v) => `<td>${v}</td>`).join("")}</tr>`)
    .join("");
}

// Tabel akun hanya tersedia untuk admin.
function usersPage() {
  return `${pageHead("Data Pengguna", "Daftar akun yang menggunakan sistem inventaris.")}<section class="panel"><div class="toolbar"><input class="search-input" id="userSearch" placeholder="Cari nama atau username..."><select class="filter-select" id="userRoleFilter"><option value="">Semua role</option><option value="Admin">Admin</option><option value="Pengguna">Pengguna</option></select></div><div id="userTable">${table(["NAMA PENGGUNA", "USERNAME", "ROLE", "STATUS"], userRows(db.users))}</div></section>`;
}

// Tampilkan pengajuan; Pengajuan Peminjaman khusus menunggu/ditolak, Persetujuan khusus menunggu.
function approvalsPage() {
  const admin = isAdmin();
  let list = db.requests.filter((r) => (admin ? true : isMine(r)));
  if (currentPage === "Persetujuan Peminjaman") {
    list = db.requests.filter((r) => r.status === "Menunggu Persetujuan");
  } else {
    list = list.filter((r) => USER_REQUEST_STATUSES.includes(r.status));
  }
  const statusOptions =
    currentPage === "Persetujuan Peminjaman"
      ? ["Menunggu Persetujuan"]
      : USER_REQUEST_STATUSES;
  const title =
    currentPage === "Persetujuan Peminjaman"
      ? "Persetujuan Peminjaman"
      : "Pengajuan Peminjaman";
  const subtitle =
    currentPage === "Persetujuan Peminjaman"
      ? "Tinjau pengajuan yang menunggu persetujuan admin."
      : admin
        ? "Daftar permohonan yang menunggu persetujuan atau ditolak."
        : "Pantau pengajuan peminjaman yang menunggu persetujuan atau ditolak.";
  return `${pageHead(title, subtitle)}<section class="panel"><div class="toolbar"><input class="search-input" id="requestSearch" placeholder="Cari ID, nama, atau barang..."><select class="filter-select" id="requestStatus"><option value="">Semua status</option>${statusOptions.map((status) => `<option>${status}</option>`).join("")}</select></div><div id="requestTable">${table(["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"], requestRows(list, admin))}</div></section>`;
}

// Halaman pemilihan barang yang dapat dipinjam saat ini.
function borrowPage() {
  let available = db.items.filter((i) => i.available > 0);
  return `${pageHead("Peminjaman Barang", "Pilih barang dan lengkapi permohonan peminjaman.")}<section class="panel"><div class="panel-head"><div><h3>Pilih barang yang akan dipinjam</h3><p>Barang yang tersedia dapat diajukan melalui tombol di bawah.</p></div></div><div class="toolbar"><input class="search-input" id="borrowSearch" placeholder="Cari nama atau kode barang..."><select class="filter-select" id="borrowCategoryFilter"><option value="">Semua kategori</option>${categoryOptions()}</select></div><div class="item-grid" id="borrowGrid">${itemCards(available, false)}</div></section>`;
}

// Barang yang sudah disetujui dan sedang dalam proses peminjaman milik pengguna.
function statusPage() {
  const active = db.requests.filter(
    (r) => isMine(r) && ACTIVE_LOAN_STATUSES.includes(r.status),
  );
  return `${pageHead("Status Peminjaman", "Pantau status barang yang disetujui dan sedang Anda pinjam.")}<section class="panel"><div class="toolbar"><input class="search-input" id="statusSearch" placeholder="Cari ID atau nama barang..."><select class="filter-select" id="statusFilter"><option value="">Semua status</option>${ACTIVE_LOAN_STATUSES.map((status) => `<option>${status}</option>`).join("")}</select></div><div id="statusTable">${table(["ID", "BARANG", "TANGGAL MULAI", "BATAS KEMBALI", "STATUS", "DETAIL"], requestRows(active, isAdmin()))}</div></section>`;
}

// Daftar barang yang sedang dipinjam / belum selesai dikembalikan.
function loansPage() {
  const admin = isAdmin();
  const list = db.requests.filter(
    (r) => (admin || isMine(r)) && ACTIVE_LOAN_STATUSES.includes(r.status),
  );
  return `${pageHead("Data Peminjaman", "Daftar barang yang sedang dipinjam dan belum selesai dikembalikan.")}<section class="panel"><div class="toolbar"><input class="search-input" id="loanSearch" placeholder="${admin ? "Cari ID, barang, atau peminjam..." : "Cari ID atau nama barang..."}"><select class="filter-select" id="loanStatusFilter"><option value="">Semua status</option>${ACTIVE_LOAN_STATUSES.map((status) => `<option>${status}</option>`).join("")}</select></div><div id="loanTable">${table(["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"], requestRows(list, admin))}</div></section>`;
}

// Riwayat transaksi yang sudah selesai (admin: semua, pengguna: miliknya sendiri).
function historyPage() {
  const admin = isAdmin();
  const list = db.requests.filter(
    (r) => (admin || isMine(r)) && r.status === "Selesai",
  );
  return `${pageHead("Riwayat Peminjaman", "Catatan peminjaman barang yang sudah selesai.")}<section class="panel"><div class="toolbar"><input class="search-input" id="historySearch" placeholder="${admin ? "Cari ID, barang, atau peminjam..." : "Cari ID atau nama barang..."}"><select class="filter-select" id="historyCategoryFilter"><option value="">Semua kategori</option>${categoryOptions()}</select><input class="filter-select" id="historyMonthFilter" type="month" title="Filter bulan peminjaman"></div><div id="historyTable">${table(["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"], requestRows(list, admin))}</div></section>`;
}

function returnPhotoButton(label, src) {
  if (!src) return `<span class="muted">${label}: -</span>`;
  return `<button type="button" class="btn btn-outline btn-sm return-proof-btn" data-lightbox="${esc(src)}" title="Lihat foto ${label}">Lihat ${label}</button>`;
}

function returnActionRows(list) {
  const admin = isAdmin();
  return list
    .map((r) => {
      let action = "-";
      if (admin && r.status === "Menunggu Pemeriksaan") {
        action = `<button class="text-link" data-check-return="${r.id}">Periksa</button>`;
      } else if (!admin && r.status === "Menunggu Pemeriksaan") {
        action = '<span class="muted">Menunggu pemeriksaan</span>';
      } else if (!admin) {
        action = `<button class="text-link" data-return-request="${r.id}">Ajukan / Perbarui Pengembalian</button>`;
      }

      return `<tr><td>#${r.id}</td><td><strong>${esc(r.item)}</strong><br><small>${esc(r.user)}</small></td><td>${fmtDate(r.end)}</td><td>${badge(r.status)}</td><td>${action}</td></tr>`;
    })
    .join("");
}

function returnProofRows(list) {
  const admin = isAdmin();
  return list
    .map((r) => {
      const proof = `<div class="return-proof-actions">${returnPhotoButton("Before", r.beforePhoto)}${returnPhotoButton("After", r.photo)}</div>`;
      return admin
        ? `<tr><td>#${r.requestId}</td><td>${esc(r.user)}</td><td>${esc(r.condition)}</td><td>${esc(r.note || "-")}</td><td>${proof}</td><td>${badge(r.status)}</td></tr>`
        : `<tr><td>#${r.requestId}</td><td>${esc(r.condition)}</td><td>${esc(r.note || "-")}</td><td>${proof}</td><td>${badge(r.status)}</td></tr>`;
    })
    .join("");
}

// Tampilkan transaksi yang siap dikembalikan atau diperiksa.
function returnPage() {
  const admin = isAdmin();
  const returnStatuses = [
    "Sedang Dipinjam",
    "Menunggu Pemeriksaan",
    "Perlu Tindak Lanjut",
  ];
  let list = db.requests.filter(
    (r) => (admin || isMine(r)) && returnStatuses.includes(r.status),
  );
  const returns = db.returns.length
    ? `<section class="panel"><div class="panel-head"><div><h3>Bukti Pengembalian</h3><p>Klik tombol untuk melihat foto kondisi barang.</p></div></div><div class="toolbar"><input class="search-input" id="returnProofSearch" placeholder="${admin ? "Cari ID, peminjam, atau catatan..." : "Cari ID atau catatan..."}"><select class="filter-select" id="returnProofConditionFilter"><option value="">Semua kondisi</option><option value="Baik">Baik</option><option value="Rusak">Rusak</option><option value="Tidak Lengkap">Tidak Lengkap</option></select></div><div id="returnProofTable">${table(
        admin
          ? ["ID", "PEMINJAM", "KONDISI", "CATATAN", "FOTO BEFORE / AFTER", "STATUS"]
          : ["ID", "KONDISI", "CATATAN", "FOTO BEFORE / AFTER", "STATUS"],
        returnProofRows(db.returns),
      )}</div></section>`
    : "";
  return `${pageHead(
    "Pengembalian Barang",
    admin
      ? "Periksa bukti dan kondisi barang yang dikembalikan."
      : "Ajukan pengembalian untuk barang yang telah selesai digunakan.",
  )}<section class="panel"><div class="toolbar"><input class="search-input" id="returnSearch" placeholder="${admin ? "Cari ID, barang, atau peminjam..." : "Cari ID atau nama barang..."}"><select class="filter-select" id="returnStatusFilter"><option value="">Semua status</option>${returnStatuses.map((status) => `<option>${status}</option>`).join("")}</select></div><div id="returnTable">${table(
    ["ID", "BARANG / PEMINJAM", "BATAS KEMBALI", "STATUS", "AKSI"],
    returnActionRows(list),
  )}</div></section>${returns}`;
}

// Hitung ringkasan transaksi dan susun tabel laporan yang dapat dicetak.
function reportsPage() {
  const requests = db.requests.filter((request) =>
    (!reportStartDate || request.start >= reportStartDate) &&
    (!reportEndDate || request.start <= reportEndDate),
  );
  const done = requests.filter((request) => request.status === "Selesai").length;
  const approved = requests.filter((request) =>
    ["Disetujui", "Sedang Dipinjam", "Selesai"].includes(request.status),
  ).length;
  const rejected = requests.filter(
    (request) => request.status === "Ditolak",
  ).length;
  const rows = requests
    .map(
      (request) => {
        const returnCondition =
          request.returnCondition ||
          (["Disetujui", "Sedang Dipinjam"].includes(request.status)
            ? "Belum dikembalikan"
            : request.status === "Menunggu Pemeriksaan"
              ? "Menunggu pemeriksaan admin"
              : "-");
        const returnNotes = [
          request.returnNote ? `Peminjam: ${request.returnNote}` : "",
          request.adminNote ? `Admin: ${request.adminNote}` : "",
        ].filter(Boolean).join(" · ");
        const itemLocation = db.items.find((item) => item.id === request.itemId)?.location || "";
        const location = request.returnLocation || itemLocation || "-";
        return `<tr><td>#${request.id}</td><td>${esc(request.user)}</td><td>${esc(request.item)}</td><td>${fmtDate(request.start)}</td><td>${fmtDate(request.end)}</td><td>${esc(location)}</td><td>${esc(returnCondition)}</td><td>${esc(returnNotes || "-")}</td><td>${esc(request.status)}</td></tr>`;
      },
    )
    .join("");

  return `<div class="report-page">${pageHead(
    "Laporan Peminjaman",
    "Ringkasan data transaksi inventaris kampus.",
    '<button class="btn btn-dark" data-action="print-report">Cetak Laporan</button>',
  )}<section class="panel report-date-filter"><div class="toolbar"><div class="report-date-field"><label for="reportPeriod">Periode laporan</label><select class="form-control" id="reportPeriod"><option value="daily" ${reportPeriod === "daily" ? "selected" : ""}>Harian</option><option value="weekly" ${reportPeriod === "weekly" ? "selected" : ""}>Mingguan</option><option value="monthly" ${reportPeriod === "monthly" ? "selected" : ""}>Bulanan</option><option value="custom" ${reportPeriod === "custom" ? "selected" : ""}>Custom Date</option></select></div>${reportPeriodControls()}<button type="button" class="btn btn-dark" data-action="apply-report-dates">Tampilkan</button><button type="button" class="btn btn-outline" data-action="clear-report-dates">Reset</button><span class="spacer"></span><span class="muted">${requests.length} transaksi</span></div></section><header class="print-header"><div class="print-institution">UNIVERSITAS PGRI DELTA</div><div>Sistem Inventaris Peminjaman Barang</div><h1>LAPORAN PEMINJAMAN BARANG</h1><p>Periode: ${esc(appliedReportPeriod)}<br>Dicetak pada ${fmtDate(todayISO())} · Total ${requests.length} transaksi</p></header><div class="stats-grid">${stat("Total Transaksi", requests.length, "Sesuai periode laporan", "▤")}${stat("Disetujui", approved, "Pengajuan diterima", "✓")}${stat("Ditolak", rejected, "Pengajuan ditolak", "×")}${stat("Selesai", done, "Pengembalian tuntas", "↩")}</div><section class="panel"><div class="panel-head"><h3>Rekap transaksi</h3></div>${table(
    ["ID", "PEMINJAM", "BARANG", "TGL. PINJAM", "TGL. KEMBALI", "LOKASI", "KONDISI SAAT KEMBALI", "CATATAN PENGEMBALIAN", "STATUS"],
    rows,
  )}</section><footer class="print-signature"><div>Mengetahui,<br>Pengelola Inventaris</div><div class="signature-space"></div><strong>________________________</strong></footer></div>`;
}

// Tampilkan informasi akun yang sedang digunakan.
function profilePage() {
  return `${pageHead("Profil Saya", "Informasi akun yang sedang digunakan.")}<section class="panel"><div class="profile-card"><div class="avatar">${currentUser.name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(
      0,
      2,
    )}</div><div><h3>${esc(currentUser.name)}</h3><p>${currentUser.role === "admin" ? "Administrator" : "Pengguna"} · @${esc(currentUser.username)}</p></div></div><div class="form-grid"><div class="form-field"><label>Nama</label><input class="form-control" value="${esc(currentUser.name)}" disabled></div><div class="form-field"><label>Username</label><input class="form-control" value="${esc(currentUser.username)}" disabled></div><div class="form-field"><label>Hak Akses</label><input class="form-control" value="${currentUser.role === "admin" ? "Admin" : "Pengguna"}" disabled></div><div class="form-field"><label>Status Akun</label><input class="form-control" value="Aktif" disabled></div></div></section>`;
}

// Pasang judul dan isi pada kerangka dialog modal.
function modal(title, body) {
  $("#modalRoot").innerHTML =
    `<div class="modal-backdrop" data-close-modal><section class="modal"><div class="modal-head"><h2>${title}</h2><button class="modal-close" data-close-modal>×</button></div>${body}</section></div>`;
}

function conditionPhotoCard(title, src, alt) {
  return `<article class="condition-card"><div class="condition-card-head"><strong>${title}</strong><small>${title === "Before" ? "Sebelum dipinjam" : "Setelah dikembalikan"}</small></div><div class="condition-card-body">${src ? `<button type="button" class="condition-photo-button" data-lightbox="${esc(src)}" title="Perbesar foto ${title}"><img class="condition-photo" src="${esc(src)}" alt="${esc(alt)}"></button>` : `<div class="condition-preview"><span class="condition-empty">Belum ada foto</span></div>`}</div></article>`;
}

// Form tambah/edit barang; gambar yang dipilih dikirim sebagai multipart upload.
function nextItemCode() {
  const usedCodes = new Set(
    db.items.map((item) => String(item.code || "").trim().toUpperCase()),
  );
  let number = 1;
  let code;
  do {
    code = `BRG-${String(number).padStart(3, "0")}`;
    number += 1;
  } while (usedCodes.has(code));
  return code;
}

function addItemForm(item = null, defaultCategory = "") {
  const imagePreview = item
    ? `<img class="item-image-preview" src="${esc(itemImage(item))}" alt="Foto ${esc(item.name)}">`
    : "";
  const code = item?.code || nextItemCode();
  modal(
    item ? "Edit Data Barang" : "Tambah Barang",
    `<form id="itemForm" class="form-grid" method="post" action="api.php?action=item_save" enctype="multipart/form-data">
      <input type="hidden" name="id" value="${item?.id || ""}">
      <div class="form-field full">
        <label for="itemName">Nama Barang *</label>
        <input class="form-control" id="itemName" name="name" required value="${esc(item?.name)}" placeholder="Contoh: Proyektor Epson">
      </div>
      <div class="form-field">
        <label for="itemCode">Kode Barang</label>
        <input class="form-control" id="itemCode" name="code" required value="${esc(code)}" ${item ? "" : "readonly"}>
        ${item ? "" : '<small class="form-hint">Kode terisi otomatis dan belum digunakan.</small>'}
      </div>
      <div class="form-field">
        <label for="itemCategoryInput">Kategori *</label>
        <select class="form-control" id="itemCategoryInput" name="category" required>
          <option value="">Pilih kategori</option>${db.categories.map((category) => `<option value="${esc(category)}" ${(item?.category ?? defaultCategory) === category ? "selected" : ""}>${esc(category)}</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label for="itemLocationInput">Lokasi Penyimpanan *</label>
        <select class="form-control" id="itemLocationInput" name="locationId" required>
          <option value="">Pilih lokasi</option>${db.locations.map((location) => `<option value="${location.id}" ${item?.locationId === location.id ? "selected" : ""}>${esc(location.name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label for="itemStock">Jumlah Stok *</label>
        <input class="form-control" id="itemStock" name="stock" type="number" min="0" required value="${item?.stock ?? 1}">
      </div>
      <div class="form-field">
        <label for="itemAvailable">Stok Tersedia *</label>
        <input class="form-control" id="itemAvailable" name="available" type="number" min="0" required value="${item?.available ?? 1}">
      </div>
      <div class="form-field full">
        <label for="itemDescription">Deskripsi</label>
        <textarea class="form-control" id="itemDescription" name="description">${esc(item?.description)}</textarea>
      </div>
      <div class="form-field full">
        <label for="itemImage">Foto Barang (opsional)</label>
        <input class="form-control" id="itemImage" name="image" type="file" accept="image/jpeg,image/png" data-preview="itemImagePreview">
        <div class="file-preview" id="itemImagePreview">${imagePreview}</div>
        <div class="form-hint">Gunakan JPG atau PNG, maksimal 5 MB.</div>
      </div>
      <div class="form-actions form-field full">
        <button type="button" class="btn btn-outline" data-close-modal>Batal</button>
        <button class="btn btn-dark">Simpan</button>
      </div>
    </form>`,
  );
  $("#itemForm").addEventListener("submit", submitItemForm);
}

// Simpan barang, muat ulang data, lalu perbarui daftar dan hitungan di layar.
async function submitItemForm(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const f = new FormData(form);
  try {
    await api("item_save", f);
    await refreshData();
    $("#modalRoot").innerHTML = "";
    renderPage();
    toast("Data barang berhasil disimpan.");
  } catch (err) {
    toast(err.message);
  }
}

// Form pengajuan untuk barang yang stoknya masih tersedia.
function borrowForm(itemId) {
  let options = db.items.filter((i) => i.available > 0);
  if (!options.length) {
    toast("Belum ada barang yang tersedia.");
    return;
  }
  let selected = options.find((i) => i.id === Number(itemId)) || options[0];
  modal(
    "Form Pengajuan Peminjaman",
    `<form id="borrowForm" class="form-grid">
      <div class="form-field full"><label for="bfName">Nama Peminjam *</label><input class="form-control" id="bfName" name="borrower" required value="${esc(currentUser.name)}" placeholder="Nama lengkap peminjam"></div>
      <div class="form-field full"><label for="bfItem">Barang *</label><select class="form-control" id="bfItem" name="itemId" required>${options
        .map(
          (i) =>
            `<option value="${i.id}" ${i.id === selected.id ? "selected" : ""}>${esc(i.name)} (${i.available} tersedia)</option>`,
        )
        .join("")}</select></div>
      <div class="form-field"><label for="bfLocation">Lokasi Barang</label><input class="form-control" id="bfLocation" value="${esc(selected.location || "Belum ditentukan")}" readonly disabled><small class="form-hint">Lokasi penyimpanan barang saat ini.</small></div>
      <div class="form-field"><label for="bfQty">Jumlah Pinjam *</label><input class="form-control" id="bfQty" name="qty" type="number" min="1" max="${selected.available}" step="1" required value="1"><small class="form-hint" id="bfQtyHint">Maksimal ${selected.available} tersedia.</small></div>
      <div class="form-field"><label for="bfStart">Tanggal Peminjaman *</label><input class="form-control" id="bfStart" name="start" type="date" required min="${todayISO()}" value="${todayISO()}"></div>
      <div class="form-field"><label for="bfEnd">Tanggal Pengembalian *</label><input class="form-control" id="bfEnd" name="end" type="date" required min="${todayISO()}"></div>
      <div class="form-field full"><label for="bfPurpose">Keperluan Peminjaman *</label><textarea class="form-control" id="bfPurpose" name="purpose" required placeholder="Jelaskan keperluan peminjaman..."></textarea></div>
      <div class="form-field"><label for="bfDoc">Surat Peminjaman</label><input class="form-control" id="bfDoc" type="file" name="doc" accept=".pdf,.doc,.docx,image/*" data-max-size="10485760" data-preview="docPreview"><div class="file-preview" id="docPreview"></div><div class="form-hint">PDF, Word, atau foto/kamera (JPG/PNG); maksimal 10 MB.</div></div>
      <div class="form-field"><label for="bfPhoto">Foto Kondisi Sebelum Dipinjam *</label><input class="form-control" id="bfPhoto" type="file" name="photo" accept="image/*" required data-preview="photoPreview"><div class="file-preview" id="photoPreview"></div><div class="form-hint">Pilih foto atau langsung dari kamera (JPG/PNG); maksimal 5 MB.</div></div>
      <div class="form-actions form-field full"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button class="btn btn-dark" id="bfSubmit">Kirim Pengajuan</button></div>
    </form>`,
  );
}

// Detail pengajuan dan tombol keputusan yang hanya diberikan kepada admin.
function requestDetail(id) {
  let r = db.requests.find((x) => x.id === Number(id));
  if (!r) return;
  let admin = isAdmin();
  const itemLocation =
    db.items.find((i) => i.id === r.itemId)?.location || "Belum ditentukan";
  modal(
    "Detail Pengajuan",
    `<div class="profile-card"><div class="item-thumb">▣</div><div><h3>${esc(r.item)}</h3><p>Pengajuan #${r.id} · ${esc(r.user)}</p></div></div><div class="form-grid"><div class="form-field"><label>Tanggal Peminjaman</label><div>${fmtDate(r.start)}</div></div><div class="form-field"><label>Tanggal Pengembalian</label><div>${fmtDate(r.end)}</div></div><div class="form-field"><label>Jumlah Pinjam</label><div>${r.qty || 1} unit</div></div><div class="form-field"><label>Lokasi Barang</label><div>${esc(itemLocation)}</div></div><div class="form-field full"><label>Keperluan</label><div>${esc(r.purpose)}</div></div>${attachmentBlock("Surat Peminjaman", r.docFile)}${attachmentBlock("Foto Kondisi Sebelum Dipinjam", r.photoFile)}<div class="form-field full"><label>Status</label>${badge(r.status)}</div></div>${admin && r.status === "Menunggu Persetujuan" ? `<div class="form-actions"><button class="btn btn-danger" data-reject="${r.id}">Tolak</button><button class="btn btn-dark" data-approve="${r.id}">Setujui Pengajuan</button></div>` : admin && r.status === "Disetujui" ? `<div class="form-actions"><button class="btn btn-dark" data-take="${r.id}">Barang sudah diambil</button></div>` : ""}`,
  );
}

// Form bukti pengembalian untuk transaksi tertentu.
function returnForm(id) {
  let r = db.requests.find((x) => x.id === Number(id));
  if (!r) {
    toast("Data peminjaman tidak ditemukan.");
    return;
  }
  modal(
    "Form Pengembalian Barang",
    `<form id="returnForm" class="form-grid"><input type="hidden" name="requestId" value="${r.id}"><div class="form-field full"><label>Barang</label><input class="form-control" value="${esc(r.item)}" disabled></div><div class="form-field full"><div class="condition-cards">${conditionPhotoCard("Before", r.beforePhoto, "Kondisi sebelum dipinjam")}<article class="condition-card"><div class="condition-card-head"><strong>After</strong><small>Setelah dikembalikan</small></div><div class="condition-card-body"><div class="condition-preview" id="returnPhotoPreview"><span class="condition-empty">Belum ada foto</span></div></div></article></div></div><div class="form-field"><label>Kondisi Barang *</label><select class="form-control" name="condition" required><option value="">Pilih kondisi</option><option value="Baik">Baik</option><option value="Rusak">Rusak</option><option value="Tidak Lengkap">Tidak Lengkap</option></select></div><div class="form-field"><label>Foto Kondisi Setelah Dikembalikan *</label><input class="form-control" type="file" name="photo" accept="image/jpeg,image/png" required data-preview="returnPhotoPreview"></div><div class="form-field full"><label>Lokasi Pengembalian *</label><select class="form-control" name="location" required><option value="">Pilih lokasi pengembalian</option>${db.locations.map((location) => `<option value="${esc(location.name)}">${esc(location.name)}</option>`).join("")}</select></div><div class="form-field full"><label>Keterangan</label><textarea class="form-control" name="note" placeholder="Jelaskan kerusakan atau komponen yang tidak lengkap..."></textarea></div><div class="form-actions form-field full"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button class="btn btn-dark">Kirim Bukti</button></div></form>`,
  );
}

// Tampilkan laporan foto/kondisi agar admin dapat menyetujui atau meminta tindak lanjut.
function checkReturn(id) {
  let r = db.requests.find((x) => x.id === Number(id));
  if (!r) {
    toast("Data peminjaman tidak ditemukan.");
    return;
  }
  let ret = db.returns.find((x) => x.requestId === r.id);
  if (!ret) {
    toast("Bukti pengembalian belum dikirim pengguna.");
    return;
  }
  const canAccept = ret.condition === "Baik";
  modal(
    "Pemeriksaan Pengembalian",
    `<p><strong>${esc(r.item)}</strong> · ${esc(r.user)}</p><p>Kondisi dilaporkan: ${esc(ret.condition)}</p><p>Lokasi: ${esc(ret.location)}</p><p>Catatan: ${esc(ret.note || "-")}</p><div class="condition-cards">${conditionPhotoCard("Before", ret.beforePhoto, "Kondisi sebelum dipinjam")}${conditionPhotoCard("After", ret.photo, "Kondisi setelah dikembalikan")}</div><p>Status: ${badge(ret.status)}</p><div class="form-actions"><button class="btn btn-danger" data-return-reject="${r.id}">Perlu Tindak Lanjut</button>${canAccept ? `<button class="btn btn-dark" data-return-accept="${r.id}">Konfirmasi Selesai</button>` : ""}</div>`,
  );
}

// Pasang listener pada input pencarian/filter yang dibuat ulang setiap ganti halaman.
function bindDynamic() {
  const bindings = [
    ["#itemSearch", "input", filterItems],
    ["#itemCategory", "change", filterItems],
    ["#categoryItemSearch", "input", filterCategoryBrowser],
    ["#categoryItemFilter", "change", filterCategoryBrowser],
    ["#adminCategorySearch", "input", filterAdminCategories],
    ["#adminCategoryFilter", "change", filterAdminCategories],
    ["#categoryDetailSearch", "input", filterCategoryDetail],
    ["#categoryDetailStock", "change", filterCategoryDetail],
    ["#locationSearch", "input", filterLocations],
    ["#locationFilter", "change", filterLocations],
    ["#userSearch", "input", filterUsers],
    ["#userRoleFilter", "change", filterUsers],
    ["#borrowSearch", "input", filterBorrowItems],
    ["#borrowCategoryFilter", "change", filterBorrowItems],
    ["#statusSearch", "input", filterStatus],
    ["#statusFilter", "change", filterStatus],
    ["#loanSearch", "input", filterLoans],
    ["#loanStatusFilter", "change", filterLoans],
    ["#historySearch", "input", filterHistory],
    ["#historyCategoryFilter", "change", filterHistory],
    ["#historyMonthFilter", "change", filterHistory],
    ["#returnSearch", "input", filterReturns],
    ["#returnStatusFilter", "change", filterReturns],
    ["#returnProofSearch", "input", filterReturnProofs],
    ["#returnProofConditionFilter", "change", filterReturnProofs],
    ["#requestSearch", "input", filterRequests],
    ["#requestStatus", "change", filterRequests],
  ];
  bindings.forEach(([selector, eventName, handler]) => {
    const el = $(selector);
    if (el) el.addEventListener(eventName, handler);
  });
}

function filterAdminCategories() {
  const q = $("#adminCategorySearch").value.trim().toLowerCase();
  const mode = $("#adminCategoryFilter").value;
  const list = categoryList().filter((category) => {
    const count = db.items.filter((item) => item.category === category).length;
    return (
      category.toLowerCase().includes(q) &&
      (!mode || (mode === "filled" ? count > 0 : count === 0))
    );
  });
  $("#adminCategoryGrid").innerHTML =
    categoryCardsMarkup(list, true) ||
    '<div class="empty-state">Kategori tidak ditemukan.</div>';
}

function filterCategoryDetail() {
  const q = $("#categoryDetailSearch").value.trim().toLowerCase();
  const stockMode = $("#categoryDetailStock").value;
  const list = db.items.filter(
    (item) =>
      item.category === selectedCategory &&
      `${item.name} ${item.code}`.toLowerCase().includes(q) &&
      (!stockMode ||
        (stockMode === "available" ? item.available > 0 : item.available === 0)),
  );
  $("#categoryDetailGrid").innerHTML = itemCards(list, isAdmin());
}

function filterLocations() {
  const q = $("#locationSearch").value.trim().toLowerCase();
  const mode = $("#locationFilter").value;
  const list = db.locations.filter((location) => {
    const count = db.items.filter((item) => item.locationId === location.id).length;
    return (
      location.name.toLowerCase().includes(q) &&
      (!mode || (mode === "filled" ? count > 0 : count === 0))
    );
  });
  $("#locationTable").innerHTML = table(
    ["NAMA LOKASI", "JUMLAH BARANG", "AKSI"],
    locationRows(list),
  );
}

function filterUsers() {
  const q = $("#userSearch").value.trim().toLowerCase();
  const role = $("#userRoleFilter").value;
  const list = db.users.filter(
    (u) =>
      `${u.name} ${u.username}`.toLowerCase().includes(q) &&
      (!role || u.role === role),
  );
  $("#userTable").innerHTML = table(
    ["NAMA PENGGUNA", "USERNAME", "ROLE", "STATUS"],
    userRows(list),
  );
}

function filterBorrowItems() {
  const q = $("#borrowSearch").value.trim().toLowerCase();
  const category = $("#borrowCategoryFilter").value;
  const list = db.items.filter(
    (i) =>
      i.available > 0 &&
      `${i.name} ${i.code}`.toLowerCase().includes(q) &&
      (!category || i.category === category),
  );
  $("#borrowGrid").innerHTML = itemCards(list, false);
}

function filterStatus() {
  const q = $("#statusSearch").value.trim().toLowerCase();
  const status = $("#statusFilter").value;
  const list = db.requests.filter(
    (r) =>
      isMine(r) &&
      ACTIVE_LOAN_STATUSES.includes(r.status) &&
      `#${r.id} ${r.item}`.toLowerCase().includes(q) &&
      (!status || r.status === status),
  );
  $("#statusTable").innerHTML = table(
    ["ID", "BARANG", "TANGGAL MULAI", "BATAS KEMBALI", "STATUS", "DETAIL"],
    requestRows(list, isAdmin()),
  );
}

function filterLoans() {
  const admin = isAdmin();
  const q = $("#loanSearch").value.trim().toLowerCase();
  const status = $("#loanStatusFilter").value;
  const list = db.requests.filter(
    (r) =>
      (admin || isMine(r)) &&
      ACTIVE_LOAN_STATUSES.includes(r.status) &&
      `#${r.id} ${r.item} ${r.user}`.toLowerCase().includes(q) &&
      (!status || r.status === status),
  );
  $("#loanTable").innerHTML = table(
    ["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"],
    requestRows(list, admin),
  );
}

function filterHistory() {
  const admin = isAdmin();
  const q = $("#historySearch").value.trim().toLowerCase();
  const category = $("#historyCategoryFilter").value;
  const month = $("#historyMonthFilter").value;
  const list = db.requests.filter((r) => {
    const itemCategory = db.items.find((i) => i.id === r.itemId)?.category || "";
    return (
      (admin || isMine(r)) &&
      r.status === "Selesai" &&
      `#${r.id} ${r.item} ${r.user}`.toLowerCase().includes(q) &&
      (!category || itemCategory === category) &&
      (!month || String(r.start || "").startsWith(month))
    );
  });
  $("#historyTable").innerHTML = table(
    ["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"],
    requestRows(list, admin),
  );
}

function filterReturns() {
  const admin = isAdmin();
  const returnStatuses = [
    "Sedang Dipinjam",
    "Menunggu Pemeriksaan",
    "Perlu Tindak Lanjut",
  ];
  const q = $("#returnSearch").value.trim().toLowerCase();
  const status = $("#returnStatusFilter").value;
  const list = db.requests.filter(
    (r) =>
      (admin || isMine(r)) &&
      returnStatuses.includes(r.status) &&
      `#${r.id} ${r.item} ${r.user}`.toLowerCase().includes(q) &&
      (!status || r.status === status),
  );
  $("#returnTable").innerHTML = table(
    ["ID", "BARANG / PEMINJAM", "BATAS KEMBALI", "STATUS", "AKSI"],
    returnActionRows(list),
  );
}

function filterReturnProofs() {
  const admin = isAdmin();
  const q = $("#returnProofSearch").value.trim().toLowerCase();
  const condition = $("#returnProofConditionFilter").value;
  const list = db.returns.filter(
    (r) =>
      `#${r.requestId} ${r.user} ${r.note || ""}`.toLowerCase().includes(q) &&
      (!condition || r.condition === condition),
  );
  $("#returnProofTable").innerHTML = table(
    admin
      ? ["ID", "PEMINJAM", "KONDISI", "CATATAN", "FOTO BEFORE / AFTER", "STATUS"]
      : ["ID", "KONDISI", "CATATAN", "FOTO BEFORE / AFTER", "STATUS"],
    returnProofRows(list),
  );
}

// Filter kartu inventaris tanpa meminta ulang data ke server.
function filterItems() {
  let q = $("#itemSearch").value.toLowerCase(),
    c = $("#itemCategory").value;
  let list = db.items.filter(
    (i) =>
      (i.name + i.code).toLowerCase().includes(q) && (!c || i.category === c),
  );
  $("#itemGrid").innerHTML = itemCards(list, isAdmin());
}

// Perbarui hasil pencarian barang pada menu Kategori Barang untuk pengguna.
function filterCategoryBrowser() {
  categorySearchQuery = $("#categoryItemSearch").value;
  categoryFilterValue = $("#categoryItemFilter").value;
  const categories = categoryList();
  $("#categoryBrowseResults").innerHTML = categoryBrowserResults(
    categories,
    categorySearchQuery,
    categoryFilterValue,
  );
}

// Filter tabel pengajuan dan tetap batasi daftar sesuai halaman dan role.
function filterRequests() {
  const admin = isAdmin();
  let q = $("#requestSearch").value.toLowerCase(),
    s = $("#requestStatus").value;
  let list = db.requests.filter(
    (r) =>
      (admin || isMine(r)) &&
      (currentPage !== "Persetujuan Peminjaman" ||
        r.status === "Menunggu Persetujuan") &&
      (currentPage !== "Pengajuan Peminjaman" ||
        USER_REQUEST_STATUSES.includes(r.status)) &&
      `#${r.id} ${r.item} ${r.user}`.toLowerCase().includes(q) &&
      (!s || r.status === s),
  );
  $("#requestTable").innerHTML = table(
    ["ID", "BARANG / PEMINJAM", "MULAI", "BATAS KEMBALI", "STATUS", "AKSI"],
    requestRows(list, admin),
  );
}

// Kompres foto di browser sebelum dikirim agar upload jauh lebih cepat.
async function compressImageFile(file, maxWidth = 1280, quality = 0.8) {
  if (!(file instanceof File) || !file.type.startsWith("image/")) return file;
  if (file.size <= 250 * 1024) return file;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          quality,
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

// Validasi tanggal di browser sebelum mengirim permohonan ke API.
async function submitBorrow(form) {
  const f = new FormData(form);
  const start = f.get("start");
  const end = f.get("end");
  const qty = Number(f.get("qty"));
  const chosenItem = db.items.find((i) => i.id === Number(f.get("itemId")));
  if (!Number.isInteger(qty) || qty < 1) {
    toast("Jumlah pinjam minimal 1.");
    return;
  }
  if (chosenItem && qty > chosenItem.available) {
    toast(`Jumlah pinjam melebihi stok tersedia (${chosenItem.available}).`);
    return;
  }
  if (start < todayISO()) {
    toast("Tanggal pinjam tidak boleh di masa lalu.");
    return;
  }
  if (end < start) {
    toast("Tanggal kembali tidak boleh sebelum tanggal pinjam.");
    return;
  }

  const btn = $("#bfSubmit");
  btn.disabled = true;
  btn.textContent = "Memproses...";
  try {
    const docFile = f.get("doc");
    const photoFile = f.get("photo");
    if (docFile instanceof File && docFile.size > 0 && docFile.type.startsWith("image/")) {
      f.set("doc", await compressImageFile(docFile));
    }
    if (photoFile instanceof File && photoFile.size > 0) {
      f.set("photo", await compressImageFile(photoFile));
    }
    btn.textContent = "Mengirim...";
    const result = await api("borrow", f);
    if (result.request) {
      db.requests.unshift(result.request);
    } else {
      await refreshData();
    }
    $("#modalRoot").innerHTML = "";
    navigate("Pengajuan Peminjaman");
    toast("Pengajuan berhasil dikirim ke admin.");
  } catch (err) {
    toast(err.message);
    btn.disabled = false;
    btn.textContent = "Kirim Pengajuan";
  }
}

// Jalankan aksi admin, muat ulang data, lalu perbarui halaman.
async function performAction(endpoint, id, action, successMessage) {
  try {
    await api(endpoint, { id, do: action });
    await refreshData();
    $("#modalRoot").innerHTML = "";
    renderPage();
    toast(successMessage);
  } catch (err) {
    toast(err.message);
  }
}

// Delegasikan klik dari elemen dinamis: menu, tombol aksi, dan tombol modal.
document.addEventListener("click", async (e) => {
  // Tampilkan form pendaftaran saat tombol "Daftar sekarang" diklik.
  if (e.target.closest("#openRegister")) {
    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop" data-close-modal>
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="registerTitle">
          <div class="modal-head">
            <h2 id="registerTitle">Daftar Akun Mahasiswa</h2>
            <button type="button" class="modal-close" data-close-modal aria-label="Tutup">×</button>
          </div>
          <form id="registerForm" class="form-grid">
            <div class="form-field full">
              <label for="registerName">Nama Lengkap</label>
              <input class="form-control" id="registerName" name="name" type="text" placeholder="Masukkan nama lengkap" required maxlength="100">
            </div>
            <div class="form-field full">
              <label for="registerUsername">Username</label>
              <input class="form-control" id="registerUsername" name="username" type="text" placeholder="Buat username" required maxlength="50" autocomplete="username">
            </div>
            <div class="form-field full">
              <label for="registerPassword">Password</label>
              <input class="form-control" id="registerPassword" name="password" type="password" placeholder="Minimal 6 karakter" required minlength="6" autocomplete="new-password">
              <small class="form-hint">Password minimal 6 karakter.</small>
            </div>
            <div class="form-actions full">
              <button type="button" class="btn btn-outline" data-close-modal>Batal</button>
              <button type="submit" class="btn btn-primary" id="registerSubmit">Buat Akun</button>
            </div>
          </form>
        </section>
      </div>`;
    return;
  }
  let page = e.target.closest("[data-page]");
  if (page) {
    navigate(page.dataset.page);
    return;
  }
  let demo = e.target.closest("[data-demo]");
  if (demo) { toast("Silakan login dengan akun yang sudah dibuat di database."); return; }
  let lightbox = e.target.closest("[data-lightbox]");
  if (lightbox) {
    modal("Dokumentasi Kondisi", `<div class="condition-lightbox"><img src="${esc(lightbox.dataset.lightbox)}" alt="Dokumentasi kondisi barang"></div><div class="form-actions"><button type="button" class="btn btn-outline" data-close-modal>Tutup</button></div>`);
    return;
  }
  let act = e.target.closest("[data-action]");
  if (act?.dataset.action === "add-category") {
    addCategoryForm();
    return;
  }
  if (act?.dataset.action === "add-location") {
    addLocationForm();
    return;
  }
  let editLocationButton = e.target.closest("[data-edit-location]");
  if (editLocationButton) {
    addLocationForm(db.locations.find((location) => location.id === Number(editLocationButton.dataset.editLocation)));
    return;
  }
  if (act?.dataset.action === "add-item") {
    addItemForm(null, act.dataset.category || "");
    return;
  }
  if (act?.dataset.action === "print-report") {
    window.print();
    return;
  }
  let edit = e.target.closest("[data-edit-item]");
  if (edit) {
    addItemForm(db.items.find((i) => i.id === Number(edit.dataset.editItem)));
    return;
  }
  let deleteItemButton = e.target.closest("[data-delete-item]");
  if (deleteItemButton) {
    await deleteItem(deleteItemButton.dataset.deleteItem);
    return;
  }
  let viewItem = e.target.closest("[data-view-item]");
  if (viewItem) {
    itemDetail(viewItem.dataset.viewItem);
    return;
  }
  let borrow = e.target.closest("[data-borrow-item]");
  if (borrow) {
    borrowForm(borrow.dataset.borrowItem);
    return;
  }
  let detail = e.target.closest("[data-view-request]");
  if (detail) {
    requestDetail(detail.dataset.viewRequest);
    return;
  }
  let approve = e.target.closest("[data-approve]");
  if (approve) {
    await performAction(
      "request_action",
      approve.dataset.approve,
      "approve",
      "Pengajuan berhasil disetujui.",
    );
    return;
  }
  let take = e.target.closest("[data-take]");
  if (take) {
    await performAction(
      "request_action",
      take.dataset.take,
      "take",
      "Barang dicatat sudah diambil.",
    );
    return;
  }
  let reject = e.target.closest("[data-reject]");
  if (reject) {
    await performAction(
      "request_action",
      reject.dataset.reject,
      "reject",
      "Pengajuan ditolak.",
    );
    return;
  }
  let ret = e.target.closest("[data-return-request]");
  if (ret) {
    returnForm(ret.dataset.returnRequest);
    return;
  }
  let check = e.target.closest("[data-check-return]");
  if (check) {
    checkReturn(check.dataset.checkReturn);
    return;
  }
  let accept = e.target.closest("[data-return-accept]");
  if (accept) {
    await performAction(
      "return_action",
      accept.dataset.returnAccept,
      "accept",
      "Pengembalian dikonfirmasi.",
    );
    return;
  }
  let rrej = e.target.closest("[data-return-reject]");
  if (rrej) {
    await performAction(
      "return_action",
      rrej.dataset.returnReject,
      "followup",
      "Pengembalian perlu ditindaklanjuti.",
    );
    return;
  }
  let deleteCategoryButton = e.target.closest("[data-delete-category]");
  let editCategoryButton = e.target.closest("[data-edit-category]");
  if (editCategoryButton) {
    addCategoryForm(editCategoryButton.dataset.editCategory);
    return;
  }
  if (deleteCategoryButton) {
    await deleteCategory(deleteCategoryButton.dataset.deleteCategory);
    return;
  }
  let deleteLocationButton = e.target.closest("[data-delete-location]");
  if (deleteLocationButton) {
    await deleteLocation(deleteLocationButton.dataset.deleteLocation);
    return;
  }
  if (act?.dataset.action === "apply-report-dates") {
    const range = reportDateRange();
    if (!range) {
      toast("Pilih periode laporan yang valid terlebih dahulu.");
      return;
    }
    const [start, end] = range;
    if (start && end && end < start) {
      toast("Tanggal akhir tidak boleh sebelum tanggal mulai.");
      return;
    }
    reportStartDate = start;
    reportEndDate = end;
    const labels = {
      daily: "Harian",
      weekly: "Mingguan",
      monthly: "Bulanan",
      custom: "Custom Date",
    };
    appliedReportPeriod = reportPeriodText(labels[reportPeriod], range);
    renderPage();
    return;
  }
  if (act?.dataset.action === "clear-report-dates") {
    reportPeriod = "custom";
    reportDailyDate = "";
    reportWeeklyValue = "";
    reportMonthlyValue = "";
    reportCustomStart = "";
    reportCustomEnd = "";
    reportStartDate = "";
    reportEndDate = "";
    appliedReportPeriod = "Semua Periode";
    renderPage();
    return;
  }
  let cp = e.target.closest("[data-category-pick]");
  if (cp) {
    selectedCategory = cp.dataset.categoryPick;
    pushNavHistory(currentPage, selectedCategory);
    $("#currentSection").textContent = `${currentPage} / ${selectedCategory}`;
    renderPage();
    $("#pageContent").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (e.target.closest("[data-category-back]")) {
    selectedCategory = null;
    pushNavHistory(currentPage, null);
    $("#currentSection").textContent = currentPage;
    renderPage();
    return;
  }
  // Tutup modal hanya saat tombol tutup atau area gelap (backdrop) diklik,
  // bukan saat klik di dalam kotak form.
  let closer = e.target.closest("[data-close-modal]");
  if (
    closer &&
    (!closer.classList.contains("modal-backdrop") || e.target === closer)
  ) {
    $("#modalRoot").innerHTML = "";
  }
});

// Perbarui tanggal kembali dan pratinjau gambar saat nilai form berubah.
document.addEventListener("change", (e) => {
  if (e.target.id === "bfItem") {
    const locInput = $("#bfLocation");
    const qtyInput = $("#bfQty");
    const qtyHint = $("#bfQtyHint");
    const chosen = db.items.find((i) => i.id === Number(e.target.value));
    if (locInput) {
      locInput.value = chosen?.location || "Belum ditentukan";
    }
    if (qtyInput && chosen) {
      qtyInput.max = String(chosen.available);
      const currentQty = Number(qtyInput.value) || 1;
      if (currentQty > chosen.available) {
        qtyInput.value = String(chosen.available);
      } else if (currentQty < 1) {
        qtyInput.value = "1";
      }
      if (qtyHint) qtyHint.textContent = `Maksimal ${chosen.available} tersedia.`;
    }
    return;
  }
  if (e.target.id === "reportPeriod") {
    const dailyInput = $("#reportDailyDate");
    const weeklyInput = $("#reportWeeklyValue");
    const monthlyInput = $("#reportMonthlyValue");
    const customStartInput = $("#reportStartDate");
    const customEndInput = $("#reportEndDate");
    if (dailyInput) reportDailyDate = dailyInput.value;
    if (weeklyInput) reportWeeklyValue = weeklyInput.value;
    if (monthlyInput) reportMonthlyValue = monthlyInput.value;
    if (customStartInput) reportCustomStart = customStartInput.value;
    if (customEndInput) reportCustomEnd = customEndInput.value;
    reportPeriod = e.target.value;
    renderPage();
    return;
  }
  if (e.target.id === "reportDailyDate") reportDailyDate = e.target.value;
  if (e.target.id === "reportWeeklyValue") reportWeeklyValue = e.target.value;
  if (e.target.id === "reportMonthlyValue") reportMonthlyValue = e.target.value;
  if (e.target.id === "reportStartDate") reportCustomStart = e.target.value;
  if (e.target.id === "reportEndDate") reportCustomEnd = e.target.value;
  if (e.target.name === "start" && e.target.form?.id === "borrowForm") {
    const end = e.target.form.elements.end;
    end.min = e.target.value || todayISO();
    if (end.value && end.value < end.min) end.value = end.min;
  }
  if (e.target.type === "file" && e.target.dataset.preview) {
    const box = $("#" + e.target.dataset.preview);
    const f = e.target.files[0];
    if (!box) return;
    const maxBytes = Number(e.target.dataset.maxSize) || MAX_UPLOAD_BYTES;
    if (f && f.size > maxBytes) {
      e.target.value = "";
      toast(`Ukuran file maksimal ${Math.round(maxBytes / 1024 / 1024)} MB.`);
      return;
    }
    box.innerHTML = "";
    if (f && f.type.startsWith("image/")) {
      const img = document.createElement("img");
      if (e.target.id === "itemImage") {
        img.classList.add("item-image-preview");
      } else if (e.target.name === "photo" && e.target.dataset.preview === "returnPhotoPreview") {
        img.classList.add("condition-photo");
      }
      const url = URL.createObjectURL(f);
      if (!(e.target.name === "photo" && e.target.dataset.preview === "returnPhotoPreview")) {
        img.onload = img.onerror = () => URL.revokeObjectURL(url);
      }
      img.src = url;
      if (e.target.name === "photo" && e.target.dataset.preview === "returnPhotoPreview") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "condition-photo-button";
        button.dataset.lightbox = url;
        button.title = "Perbesar foto After";
        button.appendChild(img);
        box.appendChild(button);
      } else {
        box.appendChild(img);
      }
    }
  }
});

// Tangani submit form di satu tempat karena beberapa form dibuat dinamis.
document.addEventListener("submit", async (e) => {
  if (e.target.id === "loginForm") {
    e.preventDefault();
    await login($("#username").value.trim(), $("#password").value);
    return;
  }
  if (e.target.id === "borrowForm") {
    e.preventDefault();
    await submitBorrow(e.target);
    return;
  }
  if (e.target.id === "returnForm") {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"], button:not([type="button"])');
    const origText = btn?.textContent || "Kirim Bukti";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Mengirim...";
    }
    const f = new FormData(e.target);
    try {
      const photoFile = f.get("photo");
      if (photoFile instanceof File && photoFile.size > 0) {
        f.set("photo", await compressImageFile(photoFile));
      }
      await api("return_submit", f);
      await refreshData();
      $("#modalRoot").innerHTML = "";
      navigate("Pengembalian Barang");
      toast("Bukti pengembalian dikirim ke admin.");
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText;
      }
      toast(err.message);
    }
    return;
  }
  if (e.target.id === "registerForm") {
    e.preventDefault(); const form = e.target; const f = new FormData(form);
    const button = $("#registerSubmit");
    if (String(f.get("password") || "").length < 6) { toast("Password minimal 6 karakter."); return; }
    button.disabled = true; button.textContent = "Menyimpan...";
    try {
      await api("register", f);
      const username = f.get("username");
      $("#modalRoot").innerHTML = "";
      $("#username").value = username; $("#password").value = "";
      toast("Registrasi berhasil. Silakan login.");
    } catch (err) {
      toast(err.message);
      button.disabled = false;
      button.textContent = "Buat Akun";
    }
    return;
  }
});

// Tombol dan drawer pada kerangka HTML selalu ada, jadi listener dipasang sekali.
$("#togglePassword").addEventListener("click", () => {
  $("#password").type =
    $("#password").type === "password" ? "text" : "password";
  $("#togglePassword").textContent =
    $("#password").type === "password" ? "Lihat" : "Tutup";
});
$("#menuToggle").addEventListener("click", () => {
  $("#sidebar").classList.add("open");
  $("#sidebarScrim").classList.add("show");
});
$("#closeSidebar").addEventListener("click", () => {
  $("#sidebar").classList.remove("open");
  $("#sidebarScrim").classList.remove("show");
});
$("#sidebarScrim").addEventListener("click", () => {
  $("#sidebar").classList.remove("open");
  $("#sidebarScrim").classList.remove("show");
});
$("#navBack").addEventListener("click", goBack);
$("#navForward").addEventListener("click", goForward);

// Periksa session saat halaman dibuka; jika belum login, biarkan form login tampil.
(async function initApp() {
  try {
    await refreshData();
    $("#loginView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
    navigate("Dashboard", { resetHistory: true });
  } catch (err) {
    currentUser = null;
    if (err.status !== 401) {
      $("#loginError").textContent =
        err.message || "Tidak dapat memuat data. Silakan coba lagi.";
    }
  }
})();
