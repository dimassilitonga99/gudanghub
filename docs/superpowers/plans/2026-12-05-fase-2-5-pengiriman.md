# Fase 2-5: Keberangkatan, Penerimaan Cabang, Label, Selisih, Rekap - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menutup rantai pengiriman dari keberangkatan truk sampai cabang menerima, lalu memberi admin label barcode, keputusan selisih, dan rekap yang bisa diunduh.

**Architecture:** Skema 13 tabel dan mesin gembok untuk `SHIPPED`/`RECEIVED`/`RECEIVED_ISSUE`/`COMPLETED`/`PROBLEM` **sudah ada** dari fase 1. Rencana ini mengisi rute API, halaman web, dan jalur berkas di atas fondasi itu tanpa mengubah bentuk tabel. Tiap fase adalah satu rangkaian task yang meninggalkan sistem dalam keadaan bisa dipakai.

**Tech Stack:** Hono + postgres.js (API, Vercel), React 19 + Vite + Tailwind (web, Cloudflare Pages), Cloudflare Worker sebagai proxy `?action=`, R2 untuk berkas, `exceljs` untuk `.xlsx`, `qrcode` untuk QR surat jalan.

**Spec:** `docs/superpowers/specs/2026-12-04-pengiriman-digital-design.md`

## Global Constraints

- Semua laporan, pesan galat, dan teks UI dalam bahasa Indonesia.
- Tidak ada emoji di kode maupun teks UI. Ikon memakai font Flaticon Uicons; nama ikon yang dipakai WAJIB ada di `all.rounded.css`.
- Commit langsung di `main` di ketiga repo. **Push hanya setelah persetujuan eksplisit pengguna.**
- Rantai tidak boleh di-skip. Gembok yang sudah ada di `src/lib/status.js` tidak boleh dilonggarkan.
- Semua migrasi bersifat aditif. Tidak ada kolom atau data lama yang dihapus.
- `src/pages/Order.tsx` tidak disentuh.
- `Dashboard.tsx` dipecah ke `src/components/dashboard/`, bukan ditambah isinya.
- Web memanggil API lewat Worker dengan `?action=` dan body **FormData field `payload`**; token di dalam `payload.token`.
- Worker meneruskan body aksi pengiriman apa adanya (hanya path yang dipetakan).
- Angka `kurang` dan `selisih` DIHITUNG SERVER, tidak diterima dari klien.
- Foto wajib dikompresi di perangkat sampai di bawah 400 KB sebelum dikirim (batas `putGambar` di Worker).
- Retensi arsip 2 tahun.
- Setiap aksi baru yang dipanggil web WAJIB ditambahkan ke `case` Worker DAN tabel `PATH_AKSI` bila mengubah status; `test/kontrak-api.mjs` menolak kalau terlewat.

## Review Focus

Lima kondisi yang paling mungkin menggigit pengguna dan tidak otomatis dijaga tes yang sudah ada:

1. **QR surat jalan dibuka di cabang yang salah, atau dibuka dua kali.** Yang diharapkan: ditolak dengan pesan jelas, bukan menampilkan data penerimaan. Diuji di Task 6 dan 7.
2. **Dua orang menekan "Diterima" bersamaan** (PIC di dua ponsel, atau supir menekan ulang). Yang diharapkan: hanya satu yang berhasil, yang lain ditolak tanpa menggandakan baris cek. Diuji di Task 8.
3. **Foto lebih dari 400 KB setelah kompresi** (foto kamera ponsel malam hari). Yang diharapkan: pesan "foto terlalu besar, coba lagi" yang bisa ditindaklanjuti, bukan kegagalan senyap. Diuji di Task 5 dan 7.
4. **Rekap lintas bulan / rentang tanggal terbalik** (dari 31 Des ke 1 Des). Yang diharapkan: ditolak atau dinormalkan, bukan menghasilkan berkas kosong yang dikira "tidak ada data". Diuji di Task 11.
5. **Order `RECEIVED_ISSUE` dengan selisih yang belum diputuskan** lalu admin menekan Selesai. Yang diharapkan: ditolak dengan menyebut selisih mana yang belum diputuskan. Diuji di Task 10.

---

# FASE 2 - Keberangkatan dan Penerimaan Cabang

## Struktur Berkas Fase 2

**API**
- Modify: `src/routes/pengiriman.js` — tambah rute `berangkat`, `terima`, `unggah-foto`, `unggah-ttd`, `qr`
- Modify: `src/lib/status.js` — hanya bila ada gembok yang ternyata kurang (tidak diharapkan)
- Create: `src/lib/qr.js` — pembuatan token QR (acak, terikat cabang, kedaluwarsa)
- Create: `test/pengiriman-berangkat-db.test.mjs`
- Create: `test/pengiriman-terima-db.test.mjs`
- Create: `test/qr-token.test.mjs`

**Worker**
- Modify: `worker.js` — aksi `berangkatPengiriman`, `terimaPengiriman`, `unggahFotoPengiriman`, `unggahTtdPengiriman`, `getQrTerima`, `bukaQrTerima`

**Web**
- Create: `src/components/pengiriman/form-berangkat.tsx`
- Create: `src/components/pengiriman/tanda-tangan.tsx` — kanvas tanda tangan
- Create: `src/components/pengiriman/kompres-foto.ts` — kompresi di perangkat
- Create: `src/pages/Terima.tsx` — halaman `/terima/:token`, mobile-first
- Modify: `src/pages/PengirimanDetail.tsx` — tombol berangkat + unggah foto
- Modify: `src/lib/api.ts` — metode baru
- Modify: `src/lib/config.ts`, `src/App.tsx`, `src/components/layout/AppShell.tsx` — rute `/terima`
- Create: `test/kompres-foto.mjs`

---

### Task 1: Token QR penerimaan

**Files:**
- Create: `src/lib/qr.js`
- Test: `test/qr-token.test.mjs`

**Interfaces:**
- Consumes: tidak ada
- Produces: `buatTokenQr({ pengirimanId, cabangTujuan, dibuatOleh, sekarang, masaBerlakuJam })` -> `{ token, expiresAt }`; `periksaTokenQr(baris, { cabangUser, sekarang })` -> `{ ok, pesan }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/qr-token.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buatTokenQr, periksaTokenQr } from '../src/lib/qr.js';

test('token tidak memuat nomor surat jalan atau id pengiriman', () => {
  const { token } = buatTokenQr({
    pengirimanId: 77, cabangTujuan: 'CB001', dibuatOleh: 'admin',
    sekarang: new Date('2026-12-04T00:00:00Z'), masaBerlakuJam: 72,
  });
  assert.doesNotMatch(token, /77/);
  assert.doesNotMatch(token, /CB001/i);
  assert.match(token, /^[A-Za-z0-9_-]{32,}$/);
});

test('dua token untuk pengiriman yang sama berbeda', () => {
  const a = buatTokenQr({ pengirimanId: 1, cabangTujuan: 'CB001', dibuatOleh: 'a', sekarang: new Date(), masaBerlakuJam: 72 });
  const b = buatTokenQr({ pengirimanId: 1, cabangTujuan: 'CB001', dibuatOleh: 'a', sekarang: new Date(), masaBerlakuJam: 72 });
  assert.notEqual(a.token, b.token);
});

test('kedaluwarsa dihitung dari waktu pembuatan', () => {
  const { expiresAt } = buatTokenQr({
    pengirimanId: 1, cabangTujuan: 'CB001', dibuatOleh: 'a',
    sekarang: new Date('2026-12-04T00:00:00Z'), masaBerlakuJam: 72,
  });
  assert.equal(expiresAt.toISOString(), '2026-12-07T00:00:00.000Z');
});

test('token milik cabang lain ditolak', () => {
  const baris = { cabang_tujuan: 'CB002', expires_at: new Date(Date.now() + 3600e3), dipakai_at: null };
  const hasil = periksaTokenQr(baris, { cabangUser: 'CB001', sekarang: new Date() });
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /bukan cabang tujuan/i);
});

test('token kedaluwarsa ditolak', () => {
  const baris = { cabang_tujuan: 'CB001', expires_at: new Date('2026-01-01T00:00:00Z'), dipakai_at: null };
  const hasil = periksaTokenQr(baris, { cabangUser: 'CB001', sekarang: new Date('2026-06-01T00:00:00Z') });
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /kedaluwarsa/i);
});

test('token yang sudah dipakai ditolak', () => {
  const baris = { cabang_tujuan: 'CB001', expires_at: new Date(Date.now() + 3600e3), dipakai_at: new Date() };
  const hasil = periksaTokenQr(baris, { cabangUser: 'CB001', sekarang: new Date() });
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /sudah dipakai/i);
});

test('token sah untuk cabang tujuan yang tepat diterima', () => {
  const baris = { cabang_tujuan: 'CB001', expires_at: new Date(Date.now() + 3600e3), dipakai_at: null };
  const hasil = periksaTokenQr(baris, { cabangUser: 'CB001', sekarang: new Date() });
  assert.equal(hasil.ok, true);
});

test('token tidak dikenal ditolak tanpa membocorkan apa pun', () => {
  const hasil = periksaTokenQr(null, { cabangUser: 'CB001', sekarang: new Date() });
  assert.equal(hasil.ok, false);
  assert.doesNotMatch(hasil.pesan, /CB001|pengiriman|order/i);
});
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/qr-token.test.mjs`
Expected: FAIL — `Cannot find module '../src/lib/qr.js'`

- [ ] **Step 3: Implementasikan `src/lib/qr.js`**

Token = 32 byte acak dari `randomBytes`, di-encode `base64url`. Tanpa angka id dan tanpa kode cabang, karena token tercetak di kertas yang dipegang banyak orang di jalan. `periksaTokenQr` mengembalikan `{ ok, pesan }` dengan pesan bahasa Indonesia yang menyebut sebabnya, dan sengaja memakai pesan yang SAMA untuk token tidak dikenal agar tidak bisa dipakai menebak token mana yang ada.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/qr-token.test.mjs`
Expected: PASS 8 tes

- [ ] **Step 5: Commit**

```bash
git add src/lib/qr.js test/qr-token.test.mjs
git commit -m "feat(api): token QR penerimaan terikat cabang dan sekali pakai"
```

---

### Task 2: Rute keberangkatan dengan foto wajib

**Files:**
- Modify: `src/routes/pengiriman.js` (sisipkan sebelum rute `buka-gembok`)
- Test: `test/pengiriman-berangkat-db.test.mjs`

**Interfaces:**
- Consumes: `transisiStatus` (fase 1), `hitungKonteks` (fase 1), `FOTO_WAJIB` dari `src/lib/status.js`, `catatKejadian` dari `src/lib/kejadian.js`
- Produces: `POST /pengiriman/:orderId/berangkat` — body `{ truk, plat, supir, jumlahKoli }`; `POST /pengiriman/:orderId/unggah-foto` — body `{ jenis, dataUrl }` -> `{ r2Key }`; `POST /pengiriman/:orderId/unggah-ttd` — body `{ peran, nama, dataUrl }` -> `{ ttdKey }`

- [ ] **Step 1: Tulis tes yang gagal**

Tes memakai Hono minimal (jangan impor `src/app.js`, itu menggantung karena LISTEN). Asersi yang wajib ada:

```js
// test/pengiriman-berangkat-db.test.mjs (kerangka)
// 1. berangkat dari CHECKED tanpa foto -> 409, pesan menyebut foto yang kurang
// 2. berangkat dengan 3 dari 4 foto -> 409, pesan menyebut jenis yang kurang
// 3. berangkat dengan 4 foto lengkap + data truk -> 200, status SHIPPED
// 4. berangkat dari status ISSUED (belum CHECKED) -> 409 (urutan tidak boleh skip)
// 5. foto jenis ngawur -> 400, pesan menyebut jenis yang diizinkan
// 6. unggah-foto dengan dataUrl bukan gambar -> 400
// 7. setelah SHIPPED, qr_token otomatis dibuat terikat cabang order
// 8. kejadian FOTO tercatat di garis waktu, satu baris per foto
// 9. checker tidak boleh berangkat (403), hanya admin
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-berangkat-db.test.mjs`
Expected: FAIL — rute 404

- [ ] **Step 3: Implementasikan rute**

`unggah-foto` menyimpan berkas ke R2 lewat Worker (`POST /arsip` dengan header `x-catalog-sync`), lalu menulis `pengiriman_foto`. `berangkat` memakai `transisiStatus` dengan hook `sebelum` yang membaca `pengiriman_foto` untuk mengisi `fotoAda`, karena gembok `SHIPPED` menuntut foto yang baru ditulis tahap ini. Di hook `sesudah`: buat `qr_token` dan catat kejadian.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-berangkat-db.test.mjs`
Expected: PASS 9 tes

- [ ] **Step 5: Uji mutasi**

Hapus pemeriksaan `fotoAda` dari hook `sebelum`; tes 1 dan 2 harus gagal dengan alasan yang benar. Pulihkan.

- [ ] **Step 6: Commit**

```bash
git add src/routes/pengiriman.js test/pengiriman-berangkat-db.test.mjs
git commit -m "feat(api): keberangkatan truk dengan foto wajib dan QR penerimaan"
```

---

### Task 3: Rute penerimaan cabang

**Files:**
- Modify: `src/routes/pengiriman.js`
- Test: `test/pengiriman-terima-db.test.mjs`

**Interfaces:**
- Consumes: `periksaTokenQr` (Task 1), `transisiStatus`, `validasiCek` (fase 1, dipakai ulang dengan `tahap: 'PENERIMA'`)
- Produces: `GET /pengiriman/terima/:token` -> data order + baris + dokumen AKTIF; `POST /pengiriman/terima/:token` -> body `{ baris }` -> `{ status: 'RECEIVED'|'RECEIVED_ISSUE' }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/pengiriman-terima-db.test.mjs (kerangka)
// 1. GET token sah -> 200, berisi baris order dan nomor surat jalan
// 2. GET token milik cabang lain -> 404 (bukan 403; jangan bocorkan keberadaan)
// 3. GET token kedaluwarsa -> 410
// 4. POST tanpa dua tanda tangan -> 409, pesan menyebut ttd yang kurang
// 5. POST dengan semua SESUAI + 2 ttd -> status RECEIVED
// 6. POST dengan satu KURANG_LEBIH + 2 ttd -> status RECEIVED_ISSUE
// 7. POST SALAH_BARANG tanpa catatan atau foto -> 400
// 8. token jadi dipakai setelah POST berhasil; POST kedua -> 410
// 9. admin tidak bisa menerima (403), hanya cabang tujuan
// 10. setelah diterima, penerimaan tercatat di pengiriman.penerima dan garis waktu
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-terima-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan rute**

`POST` memakai `transisiStatus` dengan `sebelum` yang membaca `pengiriman_cek` tahap `PENERIMA` dan `pengiriman_ttd` untuk mengisi `jumlahCekPenerima` dan `jumlahTtd`. Tujuan `RECEIVED` bila semua `SESUAI`, selain itu `RECEIVED_ISSUE` — ditentukan di dalam transaksi, bukan dari klien.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-terima-db.test.mjs`
Expected: PASS 10 tes

- [ ] **Step 5: Commit**

```bash
git add src/routes/pengiriman.js test/pengiriman-terima-db.test.mjs
git commit -m "feat(api): penerimaan cabang lewat token QR dengan dua tanda tangan"
```

---

### Task 4: Jalur unggah berkas ke R2

**Files:**
- Modify: `worker.js` — `case "arsip"` (POST, header `x-catalog-sync`), `case "unggahFotoPengiriman"`, `case "unggahTtdPengiriman"`
- Modify: `src/routes/pengiriman.js` — helper `simpanKeR2`
- Test: `test/kontrak-api.mjs` (perluasan)

**Interfaces:**
- Consumes: `env.BUCKET` di Worker, `CATALOG_SYNC_KEY`
- Produces: `POST /arsip` di Worker — body `{ key, dataUrl }` -> `{ ok, key }`; di API `simpanKeR2({ key, dataUrl })` -> `key`

- [ ] **Step 1: Tulis tes kontrak yang gagal**

Tambahkan ke `test/kontrak-api.mjs`: setiap aksi berkas baru (`unggahFotoPengiriman`, `unggahTtdPengiriman`) punya `case` di Worker; jalur `/arsip` memeriksa header `x-catalog-sync` dan menolak tanpa header.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node test/kontrak-api.mjs`
Expected: FAIL — aksi tidak ada di Worker

- [ ] **Step 3: Implementasikan jalur berkas**

`putGambar` yang ada hanya menerima key `products/<KODE>`. Tambahkan fungsi umum `putBerkas(env, key, dataUrl)` yang menerima prefix `pengiriman/` dan `arsip/`, tetap menolak di atas 400 KB, dan mengembalikan key. `/arsip` WAJIB memeriksa `x-catalog-sync`; tanpa itu siapa pun bisa menulis ke bucket.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node test/kontrak-api.mjs`
Expected: PASS

- [ ] **Step 5: Deploy Worker dan verifikasi live**

Run: `npx wrangler deploy`
Lalu pastikan versi AKTIF berubah (`npx wrangler versions list`), bukan hanya "deploy sukses".

- [ ] **Step 6: Commit**

```bash
git add worker.js test/kontrak-api.mjs
git commit -m "feat(worker): jalur unggah berkas pengiriman ke R2 dengan kunci internal"
```

---

### Task 5: Kompresi foto di perangkat

**Files:**
- Create: `src/components/pengiriman/kompres-foto.ts`
- Test: `test/kompres-foto.mjs`

**Interfaces:**
- Consumes: tidak ada
- Produces: `kompresFoto(file, { sisiMaks = 1600, kualitas = 0.75, batasByte = 400 * 1024 })` -> `Promise<{ dataUrl, ukuran }>`; `kompresDataUrl(dataUrl, opsi)` -> `Promise<{ dataUrl, ukuran }>`

- [ ] **Step 1: Tulis tes yang gagal**

Tes fungsi murni untuk bagian yang tidak butuh DOM: perhitungan skala dan penurunan kualitas bertahap.

```js
// test/kompres-foto.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungSkala, kualitasBerikut } from '../src/components/pengiriman/kompres-foto.ts';

test('gambar kecil tidak diperbesar', () => {
  assert.equal(hitungSkala(800, 600, 1600), 1);
});

test('sisi terpanjang dipatok ke batas', () => {
  assert.equal(hitungSkala(3200, 1200, 1600), 0.5);
});

test('kualitas turun bertahap sampai batas bawah', () => {
  assert.equal(kualitasBerikut(0.75), 0.6);
  assert.equal(kualitasBerikut(0.6), 0.45);
  assert.equal(kualitasBerikut(0.3), 0.3); // tidak turun di bawah 0.3
});
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/kompres-foto.mjs`
Expected: FAIL — modul tidak ada

- [ ] **Step 3: Implementasikan**

`kompresFoto` memakai `createImageBitmap` + kanvas, mengulang dengan `kualitasBerikut` sampai di bawah `batasByte` atau kualitas menyentuh batas bawah. Bila masih di atas batas, MELEMPAR galat berpesan "Foto masih terlalu besar setelah dikompresi. Coba ambil ulang dari jarak lebih dekat atau dengan cahaya lebih terang." — bukan mengirim berkas yang akan ditolak Worker.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/kompres-foto.mjs`
Expected: PASS 3 tes

- [ ] **Step 5: Commit**

```bash
git add src/components/pengiriman/kompres-foto.ts test/kompres-foto.mjs
git commit -m "feat(web): kompresi foto di perangkat dengan pesan yang bisa ditindaklanjuti"
```

---

### Task 6: Halaman `/terima/:token`

**Files:**
- Create: `src/pages/Terima.tsx`
- Create: `src/components/pengiriman/tanda-tangan.tsx`
- Modify: `src/App.tsx`, `src/lib/config.ts`, `src/lib/api.ts`, `src/components/layout/AppShell.tsx`
- Test: `test/peran-web.mjs` (perluasan)

**Interfaces:**
- Consumes: `pengiriman.terima*` di `src/lib/api.ts` (Task 3), `kompresFoto` (Task 5)
- Produces: rute `/terima/:token` untuk peran `cabang` saja

- [ ] **Step 1: Tulis tes yang gagal**

`test/peran-web.mjs`: rute `/terima/:token` hanya mengizinkan `cabang`; `getHomeRoute('cabang')` tidak berubah; menu tidak menampilkan `/terima` (halaman ini dibuka dari QR, bukan menu).

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node test/peran-web.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan halaman**

Mobile-first: satu baris per item dengan tiga tombol besar (SESUAI / KURANG-LEBIH / SALAH-BARANG), input qty nyata muncul untuk KURANG-LEBIH, catatan + kamera muncul untuk SALAH-BARANG. Tombol "Diterima" nonaktif sampai semua baris terisi dan dua tanda tangan ada. Kanvas tanda tangan memakai pointer events, disimpan sebagai PNG dataURL lalu dikompresi.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `npx tsc --noEmit && node test/peran-web.mjs && node test/ikon-teks.mjs`
Expected: 0 error, semua tes lulus

- [ ] **Step 5: Commit**

```bash
git add src/pages/Terima.tsx src/components/pengiriman/tanda-tangan.tsx src/App.tsx src/lib/config.ts src/lib/api.ts src/components/layout/AppShell.tsx test/peran-web.mjs
git commit -m "feat(web): halaman terima barang lewat QR untuk cabang"
```

---

### Task 7: QR pada surat jalan dan penolakan yang jelas

**Files:**
- Modify: `src/components/pengiriman/cetak-dokumen.tsx`
- Modify: `src/pages/PengirimanDetail.tsx`
- Modify: `worker.js` — `case "getQrTerima"`, `case "bukaQrTerima"`
- Test: `test/ikon-teks.mjs`, `test/kontrak-api.mjs`

**Interfaces:**
- Consumes: `qr_token` (Task 2), `buatTokenQr`/`periksaTokenQr` (Task 1)
- Produces: QR tergambar di surat jalan; halaman yang menjelaskan penolakan (cabang salah, kedaluwarsa, sudah dipakai) tanpa menampilkan data

- [ ] **Step 1: Tulis tes yang gagal**

`test/kontrak-api.mjs`: `getQrTerima` dan `bukaQrTerima` punya `case` di Worker. `test/ikon-teks.mjs`: tidak ada emoji di berkas baru.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node test/kontrak-api.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

Tambahkan `qrcode` ke dependensi web. Surat jalan menampilkan QR di sudut kanan atas dengan keterangan "Pindai untuk menerima barang". Bila token tidak tersedia atau sudah dipakai, tampilkan keterangan pengganti, bukan QR kosong.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `npm test && npx tsc --noEmit`
Expected: lulus

- [ ] **Step 5: Commit**

```bash
git add package.json src/components/pengiriman/cetak-dokumen.tsx src/pages/PengirimanDetail.tsx worker.js test/kontrak-api.mjs
git commit -m "feat(web): QR penerimaan pada surat jalan"
```

---

### Task 8: Bukti penerimaan tidak bisa digandakan

**Files:**
- Modify: `src/routes/pengiriman.js`
- Test: `test/pengiriman-terima-db.test.mjs` (perluasan)

**Interfaces:**
- Consumes: rute Task 3
- Produces: tidak ada API baru; jaminan bahwa satu penerimaan hanya tercatat sekali

- [ ] **Step 1: Tulis tes yang gagal**

```js
// tambahan di test/pengiriman-terima-db.test.mjs
// 11. dua POST bersamaan dengan token yang sama: satu 200, satu 410/409
// 12. setelah POST pertama berhasil, pengiriman_cek tahap PENERIMA tidak bertambah
//     saat POST kedua dicoba
// 13. token dikunci (SELECT ... FOR UPDATE) sehingga balapan tidak menghasilkan
//     dua baris penerimaan
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-terima-db.test.mjs`
Expected: FAIL pada tes 11

- [ ] **Step 3: Implementasikan penguncian**

`POST /terima/:token` mengunci baris `qr_token` dengan `SELECT ... FOR UPDATE` di dalam transaksi, memeriksa `dipakai_at` setelah kunci didapat, lalu mengisi `dipakai_at`. Tanpa ini dua ponsel bisa sama-sama lolos pemeriksaan.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-terima-db.test.mjs`
Expected: PASS 13 tes

- [ ] **Step 5: Uji mutasi**

Hapus `FOR UPDATE`; tes 11 harus gagal. Pulihkan.

- [ ] **Step 6: Commit**

```bash
git add src/routes/pengiriman.js test/pengiriman-terima-db.test.mjs
git commit -m "fix(api): kunci token QR agar penerimaan tidak tercatat dua kali"
```

---

### Task 9: Pemeriksaan akhir Fase 2

- [ ] **Step 1: Typecheck, tes, build**

```bash
cd gudanghub && npx tsc --noEmit && npm test && npm run build
cd gudanghub-api && npm test
```
Expected: 0 error TypeScript, semua tes lulus, build sukses

- [ ] **Step 2: Uji rantai penuh SHIPPED sampai COMPLETED**

Tambahkan ke `test/pengiriman-rantai-penuh-db.test.mjs` satu skenario: `CHECKED -> SHIPPED -> RECEIVED_ISSUE -> COMPLETED`, membuktikan gembok `COMPLETED` menolak selama ada selisih belum diputuskan.

- [ ] **Step 3: Deploy dan uji asap live**

Deploy API (`npx vercel deploy --prod --yes`), Worker (`npx wrangler deploy`), web (`npm run deploy`). Verifikasi versi Worker yang AKTIF berubah. Uji asap memakai **FormData field `payload`**, bukan JSON mentah.

- [ ] **Step 4: Commit**

```bash
git commit --allow-empty -m "chore: fase 2 selesai dan terverifikasi"
```

---

# FASE 3 - Dashboard Pusat Kendali

## Struktur Berkas Fase 3

**API**
- Create: `src/routes/dashboard.js`
- Modify: `src/app.js` — pasang rute
- Test: `test/dashboard-db.test.mjs`

**Web**
- Create: `src/components/dashboard/` — `tab-hari-ini.tsx`, `tab-perlu-tindakan.tsx`, `tab-pengiriman.tsx`, `tab-selisih.tsx`, `tab-stok.tsx`, `tab-performa.tsx`, `preferensi.ts`
- Modify: `src/pages/Dashboard.tsx` — jadi kerangka tab, isi lama dipindah ke `tab-performa.tsx`
- Modify: `src/lib/api.ts`, `src/lib/config.ts`
- Test: `test/dashboard-preferensi.mjs`

---

### Task 10: Ringkasan dashboard dan preferensi

**Files:**
- Create: `src/routes/dashboard.js`
- Create: `test/dashboard-db.test.mjs`
- Modify: `src/app.js`

**Interfaces:**
- Consumes: tabel `orders`, `laporan_picker`, `pengiriman_cek`, `koreksi_stok`, `pengajuan_buka_kembali`, `pengiriman`
- Produces: `GET /dashboard/ringkasan` -> `{ hariIni, perluTindakan, pengiriman, selisih, stok, performa }`; `GET /dashboard/preferensi`; `PATCH /dashboard/preferensi` — body `{ tabPembuka, urutanTab, tabTersembunyi }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/dashboard-db.test.mjs (kerangka)
// 1. ringkasan menghitung order masuk hari ini (tanggal WITA, bukan UTC)
// 2. perluTindakan menghitung order menunggu approve + selisih belum diputuskan
// 3. tabTersembunyi yang memuat 'perlu-tindakan' ditolak 400
// 4. urutanTab yang memuat tab tak dikenal ditolak 400
// 5. preferensi tersimpan per akun; akun lain tidak terpengaruh
// 6. cabang hanya melihat angkanya sendiri (tidak ada angka cabang lain)
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/dashboard-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

Tanggal "hari ini" dihitung dengan WITA (UTC+8), konsisten dengan penomoran dokumen fase 1. `perluTindakan` TIDAK boleh bisa disembunyikan — ditolak di server, bukan hanya di UI.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/dashboard-db.test.mjs`
Expected: PASS 6 tes

- [ ] **Step 5: Commit**

```bash
git add src/routes/dashboard.js src/app.js test/dashboard-db.test.mjs
git commit -m "feat(api): ringkasan dashboard enam tab dan preferensi per akun"
```

---

### Task 11: Dashboard enam tab di web

**Files:**
- Create: `src/components/dashboard/*.tsx`, `src/components/dashboard/preferensi.ts`
- Modify: `src/pages/Dashboard.tsx`
- Modify: `src/lib/api.ts`
- Test: `test/dashboard-preferensi.mjs`

**Interfaces:**
- Consumes: `dashboard.ringkasan`, `dashboard.simpanPreferensi` di `src/lib/api.ts`
- Produces: `susunTab(preferensi, semuaTab)` -> `Array<{ id, label, tersembunyi }>`; `tabPembukaValid(preferensi, semuaTab)` -> `string`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/dashboard-preferensi.mjs
// 1. tab 'perlu-tindakan' selalu muncul walau ada di tabTersembunyi
// 2. urutanTab dipakai bila lengkap
// 3. tab baru yang belum ada di preferensi ditambahkan di akhir
// 4. tabPembuka yang tersembunyi diganti ke tab pertama yang tampil
// 5. preferensi kosong -> tabPembuka 'hari-ini'
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/dashboard-preferensi.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

`Dashboard.tsx` menjadi kerangka: membaca preferensi, menyusun tab, merender komponen tab. Isi lama dipindah apa adanya ke `tab-performa.tsx`. Angka merah "Perlu Tindakan" menempel di atas semua tab.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: lulus

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard src/pages/Dashboard.tsx src/lib/api.ts test/dashboard-preferensi.mjs
git commit -m "feat(web): dashboard enam tab dengan preferensi yang tidak bisa menyembunyikan perlu tindakan"
```

---

# FASE 4 - Label Barcode

### Task 12: Data barcode dan halaman label

**Files:**
- Modify: `src/routes/pengiriman.js` — `GET /pengiriman/label`, `POST /pengiriman/label/tandai`
- Create: `src/pages/Label.tsx`
- Modify: `src/App.tsx`, `src/lib/config.ts`, `src/lib/api.ts`, `src/components/layout/AppShell.tsx`
- Test: `test/label-db.test.mjs`

**Interfaces:**
- Consumes: `barang.barcode_supplier`, `barang.label_dicetak_at`
- Produces: `GET /pengiriman/label?cabang=&q=` -> barang tanpa label + status barcode; `POST /pengiriman/label/tandai` -> body `{ kode: string[] }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/label-db.test.mjs
// 1. barang dengan barcode_supplier ditandai punya barcode pabrik
// 2. barang tanpa barcode_supplier perlu label NN manual
// 3. barang yang label_dicetak_at sudah terisi tidak muncul di daftar "belum dicetak"
// 4. tandai menulis label_dicetak_at hanya untuk kode yang dikirim
// 5. tandai oleh non-admin ditolak 403
// 6. barcode NN dibuat deterministik dari kode barang
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/label-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan API**

Barcode NN = `NN` + kode barang yang sudah dinormalkan (huruf/angka saja, uppercase). Deterministik supaya label lama dan baru selalu cocok.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/label-db.test.mjs`
Expected: PASS 6 tes

- [ ] **Step 5: Implementasikan halaman `/label`**

Dua pilihan layout: **A4 stiker** (grid 3x8, satu halaman A4) dan **thermal** (satu label per baris, lebar 58mm). Pilihan disimpan di preferensi lokal, bukan di server. Tombol "Tandai sudah dicetak" memanggil API setelah cetak.

- [ ] **Step 6: Verifikasi**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: lulus

- [ ] **Step 7: Commit**

```bash
git add src/routes/pengiriman.js src/pages/Label.tsx src/App.tsx src/lib/config.ts src/lib/api.ts src/components/layout/AppShell.tsx test/label-db.test.mjs
git commit -m "feat: label barcode A4 dan thermal dengan penandaan sudah dicetak"
```

---

# FASE 5 - Selisih, Koreksi Stok, Buka Kembali, Rekap

### Task 13: Keputusan selisih dan koreksi stok

**Files:**
- Modify: `src/routes/pengiriman.js` — `POST /:orderId/selisih/:cekId/putuskan`, `POST /:orderId/koreksi-stok`, `POST /:orderId/koreksi-stok/:id/putuskan`
- Test: `test/pengiriman-selisih-db.test.mjs`

**Interfaces:**
- Consumes: `pengiriman_cek`, `koreksi_stok`
- Produces: `POST /:orderId/selisih/:cekId/putuskan` body `{ keputusan: 'TAGIH'|'GANTI'|'RETUR', alasan }`; `POST /:orderId/koreksi-stok` body `{ baris: [{ orderItemId, stokSesudah, alasan }] }`; `POST /:orderId/koreksi-stok/:id/putuskan` body `{ setuju: boolean, catatan }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/pengiriman-selisih-db.test.mjs (kerangka)
// 1. memutuskan selisih menulis keputusan + kejadian, idempoten
// 2. keputusan ngawur ditolak 400
// 3. koreksi stok oleh cabang -> status MENUNGGU, stok BELUM berubah
// 4. koreksi stok disetujui admin -> stok berubah, tercatat di kejadian
// 5. koreksi stok ditolak -> stok tidak berubah
// 6. COMPLETED ditolak selama ada selisih belum diputuskan, pesan menyebut jumlahnya
// 7. cabang tidak bisa memutuskan selisih (403)
// 8. koreksi stok untuk barang yang tidak ada di order ditolak 400
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-selisih-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

Stok hanya berubah saat admin menyetujui. `stok_sebelum` dibaca ulang di dalam transaksi tepat sebelum `UPDATE`, bukan dari nilai yang dikirim klien.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-selisih-db.test.mjs`
Expected: PASS 8 tes

- [ ] **Step 5: Uji mutasi**

Ubah agar stok berubah saat pengajuan (bukan saat persetujuan); tes 3 harus gagal. Pulihkan.

- [ ] **Step 6: Commit**

```bash
git add src/routes/pengiriman.js test/pengiriman-selisih-db.test.mjs
git commit -m "feat(api): keputusan selisih dan koreksi stok yang menunggu persetujuan"
```

---

### Task 14: Buka kembali order yang sudah selesai

**Files:**
- Modify: `src/routes/pengiriman.js` — `POST /:orderId/buka-kembali`, `POST /:orderId/buka-kembali/:id/putuskan`
- Test: `test/pengiriman-buka-kembali-db.test.mjs`

**Interfaces:**
- Consumes: `pengajuan_buka_kembali`, `TRANSISI_SAH.COMPLETED = ['PROBLEM']`
- Produces: `POST /:orderId/buka-kembali` body `{ alasan, fotoKey }` (cabang); `POST /:orderId/buka-kembali/:id/putuskan` body `{ setuju, catatan }` (admin)

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/pengiriman-buka-kembali-db.test.mjs
// 1. cabang mengajukan pada order COMPLETED -> pengajuan MENUNGGU, status belum berubah
// 2. admin menyetujui -> COMPLETED menjadi PROBLEM
// 3. admin menolak -> status tetap COMPLETED
// 4. alasan kurang dari 20 karakter ditolak
// 5. pengajuan pada order yang belum COMPLETED ditolak 409
// 6. setelah PROBLEM, dokumen baru wajib terbit ulang (revisi_ke naik)
// 7. garis waktu mencatat SELESAI -> BERMASALAH tanpa menghapus baris lama
// 8. cabang lain tidak bisa mengajukan untuk order bukan miliknya (404)
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-buka-kembali-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

Menyetujui memakai `transisiStatus` dengan `lewatiGembok: false`. Nomor dokumen naik revisi lewat jalur `terbitkan` yang sudah ada; tidak ada jalur khusus.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-buka-kembali-db.test.mjs`
Expected: PASS 8 tes

- [ ] **Step 5: Commit**

```bash
git add src/routes/pengiriman.js test/pengiriman-buka-kembali-db.test.mjs
git commit -m "feat(api): buka kembali order selesai lewat pengajuan cabang"
```

---

### Task 15: Rekap dan ekspor Excel

**Files:**
- Create: `src/lib/rekap.js` — penyusun baris per jenis rekap
- Create: `src/routes/rekap.js` — `GET /rekap/:jenis`, `POST /rekap/:jenis/arsipkan`, `GET /rekap/arsip`, `GET /rekap/arsip/:id/unduh`
- Modify: `src/app.js`
- Test: `test/rekap-db.test.mjs`

**Interfaces:**
- Consumes: `exceljs`, `berkas_arsip`, jalur R2 (Task 4)
- Produces: `susunRekap(jenis, baris)` -> `{ kolom: string[], baris: any[][] }`; `GET /rekap/harian?dari=&sampai=&cabang=`; sama untuk `bulanan`, `audit`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/rekap-db.test.mjs (kerangka)
// 1. REKAP_HARIAN mengelompokkan per cabang per tanggal
// 2. REKAP_BULANAN mengagregat nilai per cabang dan kategori
// 3. REKAP_AUDIT memuat picker, checker, supir, selisih, penanda tangan per item
// 4. rentang tanggal terbalik ditolak 400 dengan pesan yang jelas
// 5. rentang lebih dari 1 tahun ditolak 400
// 6. arsip menyimpan sidik jari SHA-256 dan ukuran
// 7. unduh ulang menghasilkan sidik jari yang sama
// 8. hanya admin yang bisa mengekspor (403 untuk peran lain)
// 9. rekap kosong tetap menghasilkan berkas dengan baris judul, bukan galat
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/rekap-db.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

`exceljs` menulis ke buffer, lalu dikirim ke R2 lewat Worker `/arsip`. `sidik_jari` = SHA-256 isi buffer. `GET /rekap/arsip/:id/unduh` mengunduh dari R2 dan MEMERIKSA ulang sidik jarinya; bila berbeda, kembalikan 409 dengan pesan bahwa arsip tidak lagi cocok — jangan diam-diam menyajikan berkas basi.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/rekap-db.test.mjs`
Expected: PASS 9 tes

- [ ] **Step 5: Commit**

```bash
git add src/lib/rekap.js src/routes/rekap.js src/app.js test/rekap-db.test.mjs package.json
git commit -m "feat(api): tiga jenis rekap Excel dengan arsip bersidik jari"
```

---

### Task 16: Halaman rekap dan unduh satu klik

**Files:**
- Create: `src/pages/Rekap.tsx`
- Modify: `src/App.tsx`, `src/lib/config.ts`, `src/lib/api.ts`, `src/components/layout/AppShell.tsx`
- Test: `test/peran-web.mjs`

**Interfaces:**
- Consumes: rute Task 15
- Produces: halaman `/rekap` untuk admin: pilih jenis, rentang tanggal, filter cabang, tombol "Buat & unduh", daftar arsip dengan tombol unduh ulang

- [ ] **Step 1: Tulis tes yang gagal**

`test/peran-web.mjs`: `/rekap` hanya untuk `admin`; menu Rekap muncul untuk admin.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node test/peran-web.mjs`
Expected: FAIL

- [ ] **Step 3: Implementasikan**

Unduhan memakai blob + anchor, bukan membuka tab baru (tab baru diblokir di ponsel). Tampilkan ukuran berkas dan waktu pembuatan supaya admin tahu apa yang sedang diunduh.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: lulus

- [ ] **Step 5: Commit**

```bash
git add src/pages/Rekap.tsx src/App.tsx src/lib/config.ts src/lib/api.ts src/components/layout/AppShell.tsx test/peran-web.mjs
git commit -m "feat(web): halaman rekap dengan unduh satu klik dan arsip"
```

---

### Task 17: Pemeriksaan akhir Fase 5 dan deploy

- [ ] **Step 1: Seluruh verifikasi**

```bash
cd gudanghub-api && npm test
cd gudanghub && npx tsc --noEmit && npm test && npm run build
```
Expected: semua lulus

- [ ] **Step 2: Uji rantai penuh sampai COMPLETED**

Satu skenario di `test/pengiriman-rantai-penuh-db.test.mjs`: `PENDING` sampai `COMPLETED`, termasuk satu putaran `REVISI_DOKUMEN`, satu `RECEIVED_ISSUE`, keputusan selisih, dan koreksi stok disetujui.

- [ ] **Step 3: Deploy ketiga komponen dan verifikasi versi aktif**

API: `npx vercel deploy --prod --yes`. Worker: `npx wrangler deploy` lalu `npx wrangler versions list` untuk memastikan versi AKTIF berubah. Web: `npm run deploy`.

- [ ] **Step 4: Uji asap live**

Login sebagai admin, checker, dan cabang lewat Worker (FormData `payload`). Pastikan dashboard, label, rekap, dan terima terbuka.

- [ ] **Step 5: Commit**

```bash
git commit --allow-empty -m "chore: fase 5 selesai dan terverifikasi"
```

---

## Self-Review

**1. Cakupan spec.** Bagian 5 (rantai status) — gembok `SHIPPED`/`RECEIVED`/`COMPLETED` sudah ada di fase 1, rute-nya di Task 2, 3, 8, 13, 14. Bagian 8 (halaman) — `/terima` Task 6, `/label` Task 12, `/rekap` Task 16, `/tracking` **tidak ada task**: spec menaruhnya di fase 6 bersama komplain, dan fase 6 di luar lingkup permintaan ini. Bagian 8.1 (dashboard enam tab) Task 10-11. Bagian 9.5 (keberangkatan) Task 2. Bagian 9.6 (penerimaan) Task 3, 6, 8. Bagian 9.7 (keputusan selisih) Task 13. Bagian 9.8 (buka kembali) Task 14. Bagian 10 (berkas) Task 15-16. Bagian 11 (pustaka) `exceljs` Task 15, `qrcode` Task 7.

**2. Pemeriksaan langkah.** Setiap langkah punya satu tindakan dengan hasil yang bisa diperiksa. Tidak ada "TBD" atau "tangani kasus tepi".

**3. Konsistensi tipe.** `periksaTokenQr` (Task 1) dipakai Task 3 dan 7. `simpanKeR2` (Task 4) dipakai Task 2 dan 15. `kompresFoto` (Task 5) dipakai Task 6. `hitungSkala`/`kualitasBerikut` diekspor dari modul yang sama dengan `kompresFoto`. `susunRekap` (Task 15) hanya dipakai rute Task 15.

**4. Review Focus.** Kelima butir punya tes: #1 → Task 1 tes 4 dan Task 3 tes 2; #2 → Task 8 tes 11; #3 → Task 5 Step 3 (melempar galat, bukan mengirim) dan Task 4 (Worker menolak di atas 400 KB); #4 → Task 15 tes 4 dan 5; #5 → Task 13 tes 6.

**5. Proporsi.** Rencana ini menyebut tanda tangan fungsi, nama tes, dan nilai yang dipatok spec. Badan fungsi hanya ditulis untuk pola transaksi dan penguncian yang wajib sama di semua rute.
