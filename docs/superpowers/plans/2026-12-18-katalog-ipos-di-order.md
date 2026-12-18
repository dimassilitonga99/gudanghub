# Katalog iPos di Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Masukkan barang dari dua tab iPos ke satu keranjang Order cabang, dengan HPP toko dan penanda kecocokan CP.

**Architecture:** Gunakan snapshot iPos yang ada dan tambahkan HPP toko serta metadata sumber baris order. API memvalidasi harga, cabang, kode, dan sumber, Worker membawa kontrak, dan web memakai keranjang Order yang sudah ada.

**Tech Stack:** PostgreSQL/Neon, Node.js, Hono, Cloudflare Worker, React/TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-18-katalog-ipos-di-order-design.md`

## Global Constraints

- Harga toko = HPP asli dan harga CP = `null`, bukan `0`. Picker/checker tidak menerima HPP baru.
- Stok CP tidak mengisi stok cabang. Stok toko CP terkonfirmasi baru = `0`; belum bisa dicek = kosong dan dapat dikirim.
- Jenis `toko`/`cp` hanya memakai sumber yang diizinkan oleh cabang aktif. Jangan mengubah rantai status, master lama, dan jalur Order Massal/Ambil Barang.
- `–`, teks UI Indonesia, tanpa emoji, tanpa reload. Commit/push memerlukan izin; GitHub hanya `dimassilitonga99`.

## Review Focus

- HPP nol berbeda dengan HPP hilang; data CP tetap tidak mengandung HPP — Task 1.
- Kode sama tapi nama/satuan berbeda, cabang offline, dan iPos toko basi tidak dianggap cocok — Task 1.
- Baris CP belum ada di master lama, harga kiriman diubah, stok `null` vs `0`, dan HPP berubah saat konfirmasi — Task 2.
- Edit pesanan mempertahankan harga/sumber snapshot dan picker/checker tidak menerima HPP melalui daftar, detail, atau surat jalan API — Task 2.
- Draf lama dan akun berganti, barang terpilih dari tab lain, nilai stok yang sudah ditulis, dan total parsial — Task 3.

### Task 1: Snapshot dan endpoint dua katalog

**Files:** API `db/migrasi-order-katalog-ipos.sql`, `scripts/migrate.mjs`, `src/routes/katalog-ipos.js`, `test/katalog-ipos-db.test.mjs`; iPos `katalog-sync.mjs`, `test/katalog-sync.test.mjs`.

**Interfaces:** `katalog_ipos_item.hpp numeric` nullable, `order_items.sumber_katalog text` nullable dengan nilai `toko|cp`, `order_items.harga` nullable. `GET /katalog-ipos/:jenis?order=1` menambahkan `hpp` hanya untuk `toko`; CP mengembalikan `statusToko: 'ada'|'belum_ada'|'perlu_cek'|'belum_bisa_cek'`, `stokToko: number|null`, dan respons `tokoTersinkronAt: string|null`. Untuk CP di mode order harga katalog `null`; mode referensi lama tetap kompatibel.

- [ ] Tulis tes HPP toko `0` dan CP `null`; uji kecocokan server dengan kode sama, nama beda, snapshot basi, dan cabang lain.
- [ ] Jalankan tes iPos dan API dengan skema `uji_*` dan amati gagal.
- [ ] Terapkan migrasi, tulis `hpp` hanya untuk toko di proses sinkron, dan tambahkan mode order yang menghitung pembandingan pada halaman CP dari snapshot cabang sah (50 item per halaman).
- [ ] Jalankan tes snapshot dan akses katalog.

### Task 2: Simpan dan baca order iPos

**Files:** API `src/app.js`, `src/order-items.js`, `src/routes/pengiriman.js`, `src/routes/rekap.js`, `src/lib/rekap.js`, tes order/rekap yang relevan; Worker `worker.js`.

**Interfaces:** submit/edit item `sumberKatalog?: 'toko'|'cp'` (tak ada pada warisan) dan `harga: number|null`; JSON API `sumber_katalog`, `harga`, `subtotal`; map Worker `SUMBER_KATALOG`, `HARGA_SATUAN`, `SUBTOTAL` (nullable). Jika HPP berubah, `409` dengan kode `HPP_BERUBAH` dan daftar HPP terbaru; snapshot basi toko `409`. Ulanga percobaan tanpa mengganti cabang/sumber.

- [ ] Uji submit dua sumber pada skema uji: CP di luar master tetap diterima, harga CP dipaksa `null`, stok `0` dan `null` bertahan, percobaan kode sama ditolak, HPP baru minta konfirmasi, stok toko basi menahan submit.
- [ ] Implementasikan validasi sumber/cabang/harga server dan simpan snapshot pada order. Pertahankan item iPos yang sudah tersimpan saat edit, sekalipun tidak ada lagi di snapshot. Cegah koreksi menulis stok master untuk baris iPos.
- [ ] Jaga `null` dan sumber pada jalur baca/Worker; saring HPP baru untuk picker/checker, dan laporkan nilai tak lengkap pada rekap.
- [ ] Verifikasi order lama/manual dan alur picker dengan item CP.

### Task 3: Dua tab dan keranjang web

**Files:** `src/pages/Order.tsx`, `src/pages/KatalogIpos.tsx`, `src/pages/Laporan.tsx`, `src/components/dashboard/tab-lama.tsx`, `src/App.tsx`, `src/lib/{api,config,menu}.ts`, tes katalog/menu.

**Interfaces:** `OrderTab` menerima `cp`; fungsi baca katalog memakai `order?: boolean`; `CartItem.sumberKatalog`, `harga: number|null`, referensi stok toko independen dari stok CP. Redirect cabang `/katalog-ipos` → Order. Keranjang campuran menamai total **Total item berharga**.

- [ ] Tambahkan tes pemilihan dari kedua tab, label dan stok `0`/kosong, CP tanpa harga, serta draf dan pergantian akun.
- [ ] Gunakan daftar iPos yang sudah ada dengan mode Order dan tombol **Tambah**. Perluas keranjang, auto-fill, payload, dan riwayat; no reload. Barang manual, order massal, dan ambil barang tetap memakai jalurnya.
- [ ] Jalankan tes web, `npx tsc --noEmit`, `npm run build`, dan cek jalur dari tab sampai picker. Mintakan izin terpisah sebelum commit/push produksi.
