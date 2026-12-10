# Surat Jalan Hypospot

Sistem serah terima paket berbasis resi. Setiap paket dicatat dua kali: saat discan keluar gudang, lalu saat dicocokkan di depan kurir ekspedisi. Setelah itu kurir Hypospot dan kurir ekspedisi tanda tangan, dan surat jalan tercetak otomatis.

```
 HP / Tablet / PC gudang
        │  (browser)
        ▼
 GitHub Pages  ── index.html + assets/  (frontend)
        │  fetch POST JSON
        ▼
 Google Apps Script Web App  ── apps-script/Code.gs  (API)
        │
        ▼
 Google Sheets  ── RESI · SURAT_JALAN · SJ_DETAIL · LOG · KURIR · USERS · SETTINGS · DASHBOARD
```

## Struktur repo

```
surat-jalan-hypospot/
├── index.html              ← halaman utama (login + 5 tab)
├── assets/
│   ├── css/style.css       ← tampilan hitam-emas
│   ├── img/logo.png        ← logo Hypospot
│   └── js/
│       ├── config.js       ← URL API (satu-satunya yang perlu diubah)
│       ├── api.js          ← koneksi ke Apps Script + antrian offline
│       └── app.js          ← logika aplikasi
└── apps-script/
    └── Code.gs             ← backend API, ditempel di Apps Script
```

## Pasang (sekitar 10 menit)

### 1. Spreadsheet + API
1. Buka spreadsheet **Log Surat Jalan Hypospot** (atau buat Google Sheet baru).
2. Pilih **Extensions → Apps Script**, hapus isi `Code.gs`, lalu tempel isi `apps-script/Code.gs`.
3. Pilih fungsi **`setup`** di toolbar, klik **Run**, lalu izinkan akses. Semua tab akan terbentuk.
4. Klik **Deploy → New deployment → ⚙ Web app** dan atur:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Klik **Deploy**, lalu salin **Web app URL** (berakhiran `/exec`).

### 2. GitHub Pages
1. Buat repo baru, misalnya `surat-jalan-hypospot`, lalu upload semua file di folder ini.
2. Edit `assets/js/config.js` dan tempel URL `/exec` ke `API_URL`.
3. Buka **Settings → Pages**, pilih *Source*: **Deploy from a branch**, *Branch*: `main` / `root`, lalu Save.
4. Website akan aktif di `https://<username>.github.io/surat-jalan-hypospot/`.

### 3. Pengguna
- Login pertama: nama **Admin**, PIN **1234**. **Segera ganti PIN ini** di tab `USERS`.
- Untuk menambah orang, tambah baris di tab `USERS` dengan kolom: `nama | pin | role (admin/user) | aktif (ya/tidak)`.
- Hanya akun **admin** yang bisa mengubah Pengaturan.

## Alur kerja

| Tab | Siapa | Yang terjadi di spreadsheet |
|---|---|---|
| 1 · Scan Gudang | Admin/packer | Baris baru di `RESI` (status *Siap kirim*) + `LOG`. Duplikat ditolak oleh server. |
| 2 · Buat Surat Jalan | Admin | Nomor `SJ/HPS/yyMMdd/NN` dibuat server, lalu masuk ke `SURAT_JALAN` + `SJ_DETAIL`. Resi berubah status jadi *Di surat jalan*. |
| 3 · Serah Terima & TTD | Kurir Hypospot | Setiap resi discan ulang. Status `SJ_DETAIL` jadi *Cocok*. Resi yang salah ekspedisi, ada di SJ lain, atau belum discan langsung ditandai. |
| Selesai | Kedua kurir TTD | Resi yang cocok jadi *Diserahkan*. Yang belum discan jadi *Selisih* dan kembali ke antrian. TTD tersimpan di tab `TTD`, lalu surat jalan tercetak. |
| Lacak & Riwayat | Semua | Riwayat lengkap tiap resi diambil dari `LOG`. |

## Fitur penting
- **Multi-perangkat.** Semua perangkat membaca data yang sama, dan perubahan dari perangkat lain masuk setiap 10 detik.
- **Tahan internet putus.** Scan dan pencocokan disimpan dulu di perangkat, lalu dikirim otomatis saat internet kembali. Jumlah yang tertunda terlihat di header.
- **Server sebagai sumber kebenaran.** Nomor SJ, cek duplikat, dan pencocokan diputuskan oleh Apps Script, dengan LockService supaya tidak bentrok antarperangkat.
- **Cetak otomatis.** Mendukung A4 atau thermal 80 mm, 1 atau 2 rangkap, lengkap dengan logo, barcode nomor SJ, dan tanda tangan. Untuk cetak tanpa dialog di PC gudang, jalankan Chrome dengan flag `--kiosk-printing`.

## Kalau ada kendala
| Gejala | Penyebab & solusi |
|---|---|
| “URL API belum diisi” | `assets/js/config.js` belum diisi URL `/exec`. |
| “Tidak terhubung ke server” | Deploy belum diatur *Who has access: Anyone*, atau URL yang dipakai salah (harus `/exec`, bukan `/dev`). |
| Perubahan Code.gs tidak berpengaruh | Buka **Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy**. URL tetap sama. |
| Login selalu gagal | Cek tab `USERS`: nama dan PIN harus sama persis, dan kolom `aktif` berisi `ya`. |

## Perawatan
- Jangan menghapus atau mengubah urutan kolom di tab data. Tambah kolom hanya di sebelah kanan.
- Kalau `RESI` sudah lebih dari sekitar 50.000 baris, salin spreadsheet sebagai arsip tahunan lalu kosongkan isinya (header tetap dipertahankan).
