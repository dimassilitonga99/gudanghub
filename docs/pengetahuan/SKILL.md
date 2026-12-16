---
name: gudanghub-knowledge
description: Peta lengkap proyek GudangHub (web React, API Hono, Worker Cloudflare) beserta rantai status, peran, kontrak respons, dan jebakan yang sudah pernah menimbulkan cacat. Use when working on any GudangHub repo, before reading files to re-derive structure, when deciding where a change belongs, or when a bug smells like a previously-seen defect pattern.
user-invocable: false
---

Tiga repo, satu sistem. Baca ini dulu; jangan menurunkan ulang struktur dari kode.

## Quick start

```text
Rantai status (15 sah, urutan mengikat):
PENDING -> STOCK_CHECK -> REVIEW -> APPROVED -> PREPARED -> ISSUED -> CHECKED
  -> SHIPPED -> RECEIVED | RECEIVED_ISSUE -> COMPLETED
Samping: REVISI_DOKUMEN, PROBLEM, PICKED (legacy, jangan ditulis lagi), REJECTED (terminal)
```

## Why

Proyek ini sudah 30+ kali kena cacat dari pola yang sama: dua sumber kebenaran untuk
satu daftar, dua jalur tulis untuk satu peristiwa, penjaga yang dibayangi lapisan
lain, dan perbatasan lewat string tanpa tipe. Semua cacat itu tidak menimbulkan
error - hanya tampilan yang berbohong. Mengingat peta ini mencegah mengulanginya.

## Repo dan URL

| Repo | Path | Branch | Deploy |
|---|---|---|---|
| web | `C:\Users\kassa\gudanghub` | `main` | Cloudflare Pages `gudanghub.pages.dev` |
| API | `C:\Users\kassa\Documents\gudanghub-api` | `main` | Vercel `gudanghub-api-rosy.vercel.app` |
| Worker | `C:\Users\kassa\Documents\cf-workers\gudanghub-proxy` | `master` | `gudanghub-api-proxy.silitongadimas.workers.dev` |

JEBAKAN: `C:\Users\kassa\Documents\gudanghub` juga ada - itu direktori lain, jangan dipakai.

## Workflow

1. Tentukan lapisan dulu. Aturan bisnis -> API. Pemanggilan -> Worker. Tampilan -> web.
2. Cek apakah perubahan menyentuh salah satu dari empat pola cacat (lihat Anti-patterns).
3. Baca `REFERENCE.md` untuk nama aksi, bentuk respons, dan daftar berkas.
4. Jalankan verifikasi berlapis sebelum commit: `npx tsc --noEmit`, `npm run build`,
   tes murni yang relevan, dan tes DB API bila menyentuh transisi.
5. Commit di `main`/`master` ketiga repo. **Push hanya setelah persetujuan eksplisit.**

## Anti-patterns

WRONG: menambah `case` baru di Worker tanpa mendaftarkan jalurnya di `PATH_AKSI`,
lalu menyimpulkan "Worker rusak" padahal aksinya tidak pernah diteruskan.
RIGHT: satu peristiwa bisnis = satu jalur tulis. Tambah aksi, jalur, dan `case` bersamaan.

WRONG: membuat daftar status/label/tab kedua di berkas lain.
RIGHT: satu definisi. `STATUS_SAH` (API) dan `STATUS_PENGIRIMAN` (web) dijaga tes
kesetaraan; label hanya di `LABEL_STATUS`.

WRONG: `PATCH /orders/:id/status` untuk memindahkan status.
RIGHT: hanya `transisiStatus()` di `pengiriman.js`. Endpoint lama menjawab
**410 + `LEWAT_RANTAI`**.

WRONG: menulis `PICKED`.
RIGHT: `PENDING -> STOCK_CHECK` lewat `laporStokLewatJalurPicker`.

## Checklist

- Tidak ada emoji di kode maupun teks UI. Semua teks bahasa Indonesia.
- Nama ikon diverifikasi ada di `test/ikon-teks.mjs` sebelum dipakai.
- Asersi tes tidak memakai jumlah GLOBAL tabel bersama (DB tes = DB produksi).
- Penolakan di `transisiStatus` DILEMPAR sebagai `BatalkanTransisi`, bukan `return`.
- `git commit -F .tmp-pesan.txt`, bukan `-m` dengan tanda kutip.

## See also

- `REFERENCE.md` - nama aksi Worker, bentuk respons, daftar berkas, jebakan shell.
- `JEBATAN.md` - 30+ cacat nyata beserta akar penyebabnya.

## Reference

`REFERENCE.md` memuat peta berkas, kontrak aksi, peran, dan jebakan lingkungan.
