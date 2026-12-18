# Dua Katalog iPos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tampilkan stok iPos toko sesuai akun cabang dan katalog Central Perabot di satu menu dengan dua tab.

**Architecture:** Proses lokal menyimpan snapshot independen tiap sumber ke Neon. API memilih sumber dari akun aktif atau pilihan admin, Worker meneruskan permintaan bersesi, dan web menampilkan hasil dengan paginasi serta penyegaran latar belakang.

**Tech Stack:** PostgreSQL/Neon, Node.js, Hono, Cloudflare Worker, React/TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-18-dua-katalog-ipos-design.md`

## Global Constraints

- Menu referensi baca; pertahankan kontrak `barang`, Order, Label, foto, koreksi stok, dan pengiriman.
- NK `CB001` / `INPR`; pusat `CP` / `ALAK`. Sumber cabang lain hanya boleh diaktifkan setelah endpoint, kredensial, dan kantor live diverifikasi. Tidak ada fallback ke arsip atau toko lain.
- Pembaruan periodik 60 detik; tampilkan waktu snapshot dan penanda basi setelah tiga menit. Teks UI Indonesia tanpa emoji. Tanpa cache lintas akun, tanpa HPP atau kredensial di respons.
- Commit, push, dan rilis produksi memerlukan izin. Gunakan database uji untuk pengujian tulis.

## Review Focus

- IPos salah kantor, angka tidak valid, atau respons snapshot terpotong: tidak mengganti salinan sehat; uji Task 1.
- Kode sama lintas sumber dan stok nol dibanding stok tak diketahui: simpan terpisah; uji Task 1.
- Cabang berubah di akun tanpa menerbitkan ulang JWT, atau akun dinonaktifkan: gunakan status keanggotaan terkini; uji Task 2.
- Pencarian `%`/`_` serta halaman setelah filter berganti: cari literal dan mulai dari halaman pertama; uji Task 2 dan 3.
- Respons lama dari akun/tab sebelumnya atau refresh gagal: jangan tampilkan data konteks yang salah, pertahankan snapshot konteks yang sama; uji Task 3.

### Task 1: Snapshot iPos per sumber

**Files:** API `db/migrasi-katalog-ipos.sql`, `scripts/migrate.mjs`; iPos API `katalog-sync.mjs`, `test/katalog-sync.test.mjs`, `.env.example`, `README.md`.

**Interfaces:** Neon `katalog_ipos_sumber(sumber, cabang_id, tersinkron_at, jumlah_item)` dengan sumber `CP` atau ID cabang; `katalog_ipos_item(sumber, kode, nama, kategori, satuan, stok, harga, harga2)` dengan PK `(sumber,kode)`. `bacaSnapshot({ kantor, minItems }, payload)` mengembalikan daftar item yang valid atau melempar. `sinkronSumber(sql, sumber, items)` mengganti snapshot secara atomik memakai lock sumber dan menyimpan hasil/waktu. `sumber` memuat `{ id, cabangId, baseUrl, key, kantor, minItems }`.

- [ ] Tulis tes normalisasi: kantor salah, payload tanpa daftar/berjumlah tidak cocok, kode rangkap, dan angka stok invalid ditolak; `0` dipertahankan, stok kantor yang tidak tercatat `null`; harga jual dan harga kedua tetap, HPP dibuang.
- [ ] Jalankan `node --test test/katalog-sync.test.mjs` di iPos API, pastikan gagal karena modul belum ada.
- [ ] Tambahkan migrasi aditif, diurutkan setelah migrasi proyek yang sudah berjalan. Catat waktu snapshot hanya setelah semua baris valid dan transaksi selesai. Validasi count, jumlah minimum dan penurunan tajam dari snapshot sebelumnya; tanpa perubahan snapshot bila fetch/validasi gagal.
- [ ] Tambahkan proses terpisah dengan interval per sumber yang tidak tumpang tindih. NK memakai `NK_BASE`/`NK_API_KEY` yang sudah ada, CP API lokal memakai `API_KEY`, sumber cabang tambahan memakai konfigurasi server. Validasi `/health` agar snapshot sumber yang berhenti menyegarkan tidak terlihat hidup; dukung kantor terverifikasi lewat data stok ketika `/api/kantor` kosong. Dokumentasikan cara menjalankan dan mengaktifkan sumber tanpa mengubah startup kedua penulis `barang` lama.
- [ ] Jalankan tes normalisasi dan smoke test transaksi pada skema uji: dua sumber menyimpan kode sama, snapshot terpotong hanya ditolak untuk sumbernya, dan sumber lainnya tetap sinkron.

### Task 2: API + Worker terautentikasi

**Files:** API `src/routes/katalog-ipos.js`, `src/app.js`, `test/katalog-ipos-db.test.mjs`; Worker `worker.js`.

**Interfaces:** `GET /katalog-ipos/:jenis` dengan `jenis=toko|cp`, query `cabangId` (pilihan admin di toko), `q`, `halaman` (mulai 1). Respons API `{ data: { items, cabangId, nama, tersinkronAt, basi, adaLagi } }`; item `{ kode, nama, kategori, satuan, stok, harga, harga2 }`, angka atau `null` untuk nilai yang belum tersedia. Worker `getKatalogIpos` meneruskan `jenis`, `cabangId`, `q`, `halaman`, membungkus sukses di `{ status:'ok', data }`.

- [ ] Tulis tes integrasi: akun A melihat stok A, B melihat stok B dan keduanya melihat CP untuk kode yang sama; permintaan toko B oleh A `403`; akun yang pindah cabang mengikuti DB; nonaktif `401`; admin bisa pilih B; sumber belum sinkron `tersinkronAt:null`; filter `%` memakai pencarian literal.
- [ ] Jalankan tes baru pada DB uji dan pastikan gagal karena endpoint belum ada.
- [ ] Implementasi route dengan `auth`, baca ulang `active`, `role` dan `cabang_id` akun dari DB, validasi pilihan admin, filter data dalam sumber dan urutkan `kode`. Ambil satu baris ekstra dari batas 50 untuk `adaLagi`. Untuk admin tanpa pilihan cabang, web memilih cabang sebelum meminta toko.
- [ ] Tambahkan aksi Worker melalui jalur normal bersesi; `authFail` menangani kegagalan. Tanpa cache bersama dan tanpa fallback ke `/barang`.
- [ ] Ulangi tes DB uji dan `node --check worker.js`.

### Task 3: Menu dan halaman web

**Files:** web `src/pages/KatalogIpos.tsx`, `src/lib/api.ts`, `src/lib/config.ts`, `src/lib/menu.ts`, `src/App.tsx`, dan tes menu/katalog yang relevan.

**Interfaces:** `ROUTES.katalogIpos='/katalog-ipos'`; `katalogIpos.get({ jenis, cabangId?, q, halaman })` memakai `callApi` tanpa cache/dedupe. Akses menu dan route: `cabang`, `admin`.

- [ ] Tulis tes menu dan tes perilaku halaman yang memastikan jenis dan cabang diteruskan, akun berganti membuang hasil sebelumnya, refresh yang gagal dengan konteks sama menampilkan data terakhir, dan nilai `null` berbeda dari `0`.
- [ ] Jalankan tes yang ditambah, pastikan gagal karena fitur belum ada.
- [ ] Tambahkan rute, menu, dan halaman dengan pilihan toko/CP, pemilih cabang untuk admin, pencarian, paginasi, serta status belum tersedia, kosong, gagal, dan basi. Pertahankan kueri saat berganti tab; reset halaman ketika tab, cabang, atau kueri berganti. Segarkan konteks aktif tanpa reload. Jangan gunakan hasil permintaan lama setelah konteks atau akun berubah.
- [ ] Jalankan `npm test`, `npx tsc --noEmit`, `npm run build` dan smoke test jalur web dengan sesi uji. Cek OpenCode secara baca-saja bila akses skill/MCP berubah.

### Task 4: Gerbang rilis

- [ ] Ringkas perubahan per repo, hasil tes, dan pesan commit yang diusulkan. Minta izin sebelum commit/push. Sertakan status iPos live per cabang sesuai hasil cek, tanpa membuka kredensial.
