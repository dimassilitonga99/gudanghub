# Desain: Perbaikan Menyeluruh GudangHub (audit 2026-12-03)

**Tujuan:** menutup semua temuan audit (KRITIS → RENDAH) tanpa mengubah arsitektur,
tanpa menambah layanan berbayar, dan tanpa memperlambat aplikasi.

**Bukan tujuan:** fitur baru. Brainstorming fitur dilakukan setelah batch ini selesai.

**Prinsip yang dipakai untuk setiap perbaikan**

1. **Server adalah sumber kebenaran.** Semua yang bisa dilanggar dari klien (role,
   scope cabang, kode barang, status) divalidasi ulang di backend.
2. **Jangan menambah round-trip.** Perbaikan tidak boleh menambah request baru pada
   jalur panas (katalog 5.000 item, order, picker). Yang menambah request hanya
   operasi yang jarang (logout, lupa password).
3. **Gagal dengan jujur.** Kegagalan jaringan/izin tidak boleh tampil sebagai
   "password salah" atau "sukses".
4. **Idempoten.** Semua aksi tulis harus aman diulang.
5. **Hemat kuota.** Tidak ada polling baru; cache diperbaiki bukan ditambah.

---

## Batch 1 — KRITIS

### 1.1 Barang manual gagal dikirim
**Akar:** frontend mengirim `kode:'-'` + `isManual:true`; Worker membuang `isManual`;
backend mencari `barang` dan melempar `Barang tidak ada: -` → seluruh transaksi rollback.

**Keputusan:**
- Backend **membuat sendiri** kode sintetis untuk item manual: `MNL-<YYYYMMDDHHMMSS>-<CBxxx>-<nn>`.
  Klien tidak dipercaya menentukan kode; urutan `nn` menjamin unik per order sehingga
  `stok_picker` picker tidak lagi menimpa beberapa baris sekaligus.
- `isManual` diteruskan Worker (`submitOrder`, `editOrder`).
- Backend: item manual tidak dicari di `barang`, memakai `nama/kategori/satuan/harga`
  dari klien (harga manual = 0 bila kosong).
- Tampilan memakai helper `displayKode()` → `-` untuk kode `MNL-*`.
- `db/schema.sql` diselaraskan (FK `kode_barang` dilepas) + skrip migrasi idempoten,
  karena produksi sudah dilepas lewat `migrate-email.mjs` tetapi schema masih menyatakan FK.

**Kenapa bukan alternatif lain:** menyimpan `'-'` apa adanya membuat `stok_picker`
ambigu (satu UPDATE mengenai semua baris manual); menambah kolom `is_manual` butuh
migrasi lebih besar tanpa manfaat tambahan.

### 1.2 Login kedua selalu gagal
**Akar:** `Login.tsx` membaca `result.username/role/nama/idCabang` (flat), Worker
mengembalikan `user:{...}` (bersarang) → cache tersimpan `{}` → sesi `role:''` → ditolak.

**Keputusan:** ratakan objek user sekali di `callApi` untuk action `login`
(`user` → field flat), sehingga pemanggil lama dan baru sama-sama benar; `Login.tsx`
memakai `s.role`/`s.idCabang` dari sesi yang baru disimpan, bukan dari respons mentah.
Entri cache tanpa `role` valid dibuang.

### 1.3 Cache bocor antar akun
**Keputusan:** kunci cache `localStorage`/memori diberi prefix `username`; `logout()`
memanggil `clearCache()` + `clearLSCache()`. Tidak ada perubahan jalur baca.

### 1.4 Laporan tidak ter-scope cabang
**Keputusan:** backend sudah membatasi lewat `SCOPED_ROLES`; frontend menyaring
`ID_CABANG` dari sesi memakai helper bersama `cabangMilikSaya()` (mendukung
`"CB002,CB003"`). `picker` dicabut dari rute `/laporan`.

### 1.5 Lupa password bisa mengunci akun
**Keputusan:** password **tidak** diganti di request ini. Yang dibuat: baris antrean
email berisi password sementara; password baru diterapkan hanya bila pengiriman sukses
(lewat penanda `applied_at`). Bila email gagal, password lama tetap berlaku.
Ditambah rate limit per username di tabel yang sudah ada (`login_failures` dipakai
ulang dengan kunci `reset:<username>`), maksimum 3 per jam.

---

## Batch 2 — TINGGI

| # | Perbaikan | Keputusan |
|---|---|---|
| 2.1 | Retry login 3× | Hanya ulangi bila `code === 'NETWORK_ERROR'`; maksimum 2 percobaan |
| 2.2 | 403/429 jadi AUTH_REQUIRED | Petakan `FORBIDDEN`/`RATE_LIMITED`; logout hanya pada 401 |
| 2.3 | SSE menimpa katalog | Gabungkan delta per `KODE_BARANG` ke cache, bukan menimpa |
| 2.4 | Order dobel saat timeout | Kirim `clientOrderId` (UUID) dari klien; backend menolak duplikat |
| 2.5 | `deleteBarang` ReferenceError | Destrukturisasi `{ status, j }` |
| 2.6 | Tidak ada ErrorBoundary | Bungkus `<App/>`, tampilkan pesan + tombol muat ulang |
| 2.7 | Hapus cache mematikan sesi | Hapus hanya key milik aplikasi, bukan `localStorage.clear()` |
| 2.8 | Notifikasi status tak muncul | Bandingkan `ORDER_ID + STATUS + TANGGAL_PROSES` |
| 2.9 | Picker multi-cabang | Satu helper `cabangMilikSaya()` dipakai Notifikasi/Profil/Picker |
| 2.10 | Tanggal laporan beda zona | Batas tanggal dihitung di WITA (`+08:00`) |
| 2.11 | Sesi 8 jam kaku | Perpanjang `expires` saat aktivitas API sukses; cek berkala 60 detik |
| 2.12 | Login-cached memercayai localStorage | Role tidak diambil dari cache; verifikasi server wajib sebelum render |

---

## Batch 3 — SEDANG/RENDAH

- Cetak laporan: `print:hidden` pada shell + `@media print` di `index.css`
- Paginasi katalog Dashboard & tabel Laporan (`SETTINGS.itemsPerPage` dipakai)
- Duplikasi item REJECTED/DELETED di EditModal
- Sumber cabang dari API (bukan konstanta `CABANG`) di Dashboard/Laporan/Settings
- Password `type="password"` + tombol lihat
- Modal edit bisa dibatalkan saat menyimpan
- `sw.js`: versi disuntik saat build, timeout 45 dtk, API tidak di-cache
- Batas baris import barang, `LIMIT` pada requeue email
- `LISTEN` pakai koneksi terpisah `max:1`
- R2 yatim dihapus bila backend menolak
- `syncCart`/`submitFeedback` tidak lagi mengaku sukses
- `health` tidak membocorkan URL backend/error internal
- Token tidak lagi dikirim di query string
- Ikon notifikasi, warna donut, radar dummy, label backend, salt CSPRNG
- Hapus kode mati (`src/js/**`, `src/styles/*.css`, komponen tak terpakai) + aset besar

---

## Verifikasi (wajib untuk setiap batch)

1. `tsc --noEmit` → 0 error
2. `npm run build` → sukses
3. Uji logika murni lewat skrip `node test/*.mjs` (tanpa browser bila memungkinkan)
4. Untuk perubahan backend: uji ke database produksi dengan transaksi yang di-rollback
5. Tidak ada commit/push tanpa izin pemilik repo (AGENTS.md)
