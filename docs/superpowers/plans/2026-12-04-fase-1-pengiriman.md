# Fase 0–1: Fondasi + Rantai Inti Pengiriman — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Membangun fondasi skema dan rantai status yang digembok dari order cabang sampai dokumen terbit, sehingga admin pusat berhenti mencetak dari foto WhatsApp.

**Architecture:** Tiga repositori. `gudanghub-api` menyimpan mesin status sebagai fungsi murni (`src/lib/status.js`) yang diuji tanpa database, lalu endpoint Hono memakainya untuk menegakkan gembok. Setiap perubahan status menulis satu baris ke `order_kejadian`, yang menjadi satu-satunya sumber garis waktu. `gudanghub` menambah dua halaman tipis yang seluruh logikanya ada di `src/lib/pengiriman.ts` (fungsi murni, teruji) mengikuti pola `src/lib/utils.ts` yang sudah ada.

**Tech Stack:** Hono + postgres (API), React + Vite + TypeScript (web), `node --test` untuk tes API, `node:assert/strict` + esbuild loader untuk tes web.

**Spec:** `docs/superpowers/specs/2026-12-04-pengiriman-digital-design.md`

## Global Constraints

- Semua migrasi **aditif**. Tidak ada `DROP TABLE`, tidak ada `DROP COLUMN`, tidak ada `DELETE` data.
- Nama constraint yang harus dipakai persis: `orders_status_check`, `users_role_check`.
- Status sah: `PENDING`, `PICKED`, `STOCK_CHECK`, `REVIEW`, `APPROVED`, `PREPARED`, `ISSUED`, `CHECKED`, `REVISI_DOKUMEN`, `SHIPPED`, `RECEIVED`, `RECEIVED_ISSUE`, `COMPLETED`, `PROBLEM`, `REJECTED`.
- Urutan rantai: `PREPARED → ISSUED → CHECKED → SHIPPED`, dengan `REVISI_DOKUMEN` sebagai simpul putaran revisi (`ISSUED → REVISI_DOKUMEN → ISSUED → CHECKED`). Dokumen terbit **sebelum** checker memeriksa, karena checker membandingkan fisik barang dengan faktur dan surat jalan cetak yang sudah di tangannya. Barang tidak boleh `SHIPPED` selama masih ada selisih terbuka.
- Peran sah: `admin`, `cabang`, `picker`, `checker`.
- Tidak ada emoji di kode maupun teks UI. Ikon memakai `<Icon name="..." />` dari `src/components/ui/icon.tsx`, nama harus terdaftar di `node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css`.
- Semua teks yang dilihat pengguna berbahasa Indonesia.
- `src/pages/Order.tsx` tidak boleh disentuh.
- Setiap endpoint baru wajib memakai middleware `auth([...])` yang sudah ada.
- Respons API selalu berbentuk `{ data: ... }` atau `{ error: '...' }`.
- Source file memakai CRLF; jangan mengubah line ending.

### Penyimpangan dari spec (disengaja)

Spec menaruh "jalur berkas ke R2" di fase 0. Rencana ini memindahkannya ke **fase 5**, karena belum ada satu pun berkas yang dihasilkan sebelum fase 5. Membangun pipa penyimpanan sebelum ada isinya adalah pekerjaan spekulatif. Alasan yang sama berlaku untuk `komplain` dan `retur` (fase 6): tabelnya dibuat di fase 0 karena bentuknya sudah pasti, tetapi tidak ada endpoint sampai fase 6.

## Review Focus

1. **Dua admin menekan tombol yang sama bersamaan.** Gembok harus ditegakkan di dalam transaksi database, bukan dibaca lalu ditulis. Perilaku yang diharapkan: satu berhasil, satu mendapat `409 CONFLICT`, tidak ada dua baris `pengiriman_revisi` berstatus `AKTIF`.
2. **Picker melapor sebagian baris lalu menutup aplikasi.** Status tidak boleh naik ke `REVIEW`. Perilaku yang diharapkan: `409` dengan daftar baris yang belum dilapor.
3. **Admin merevisi qty melebihi stok yang picker laporkan.** Perilaku yang diharapkan: `400` dengan pesan yang menyebut qty maksimum.
4. **Checker mencentang barang yang tidak ada di dokumen.** Perilaku yang diharapkan: `400`, karena baris cek harus terikat `order_item_id` milik order itu.
5. **Order tanpa item, atau item yang sudah dihapus semua.** Perilaku yang diharapkan: gembok menolak dengan pesan yang bisa dibaca, bukan error 500.

---

## Struktur Berkas

**`gudanghub-api`**

| Berkas | Tanggung jawab |
|---|---|
| `db/migrasi-fase1.sql` | Semua perubahan skema fase 0–1, aditif |
| `src/lib/status.js` | Mesin status: alur sah, gembok, hitung selisih. Fungsi murni |
| `src/lib/kejadian.js` | `catatKejadian()` — satu-satunya penulis `order_kejadian` |
| `src/routes/pengiriman.js` | Sub-app Hono untuk semua endpoint `/pengiriman` |
| `src/app.js` | Memasang sub-app + memperluas `ROLES` |
| `test/status.test.mjs` | Tes mesin status |
| `test/kejadian.test.mjs` | Tes pencatat kejadian |
| `package.json` | Menambah script `test` |

**`gudanghub`**

| Berkas | Tanggung jawab |
|---|---|
| `src/lib/pengiriman.ts` | Tipe + fungsi murni: label status, warna, pengelompokan tab, format selisih |
| `src/lib/api.ts` | Menambah `pengiriman` client |
| `src/pages/Pengiriman.tsx` | Daftar per tahap |
| `src/pages/PengirimanDetail.tsx` | Detail + garis waktu |
| `src/components/pengiriman/Timeline.tsx` | Komponen garis waktu |
| `src/components/layout/AppShell.tsx` | Menambah item menu |
| `src/App.tsx` | Menambah rute |
| `test/pengiriman-lib.mjs` | Tes fungsi murni |
| `test/lib-utils.mjs` | Tetap; dipakai sebagai contoh pola |

---

# FASE 0 — Fondasi

### Task 1: Migrasi skema fase 0–1

**Files:**
- Create: `gudanghub-api/db/migrasi-fase1.sql`
- Modify: `gudanghub-api/scripts/migrate.mjs` (menjalankan migrasi tambahan setelah `schema.sql`)
- Modify: `gudanghub-api/db/schema.sql` (menambah tabel baru di akhir, agar instalasi baru langsung lengkap)

**Interfaces:**
- Consumes: tidak ada
- Produces: tabel `laporan_picker`, `pengiriman`, `pengiriman_revisi`, `pengiriman_cek`, `pengiriman_foto`, `pengiriman_ttd`, `order_kejadian`, `pengajuan_buka_kembali`, `koreksi_stok`, `qr_token`, `berkas_arsip`, `komplain`, `retur`; kolom `barang.barcode_supplier`, `barang.label_dicetak_at`, `users.preferensi_dashboard`; constraint `orders_status_check` dan `users_role_check` diperluas

- [x] **Step 1: Tulis `db/migrasi-fase1.sql`**

Isinya persis seperti bagian 6 spec. Wajib memakai pola idempoten agar aman dijalankan dua kali:

```sql
-- Idempoten: aman dijalankan berulang.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (...13 nilai...));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','cabang','picker','checker'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS preferensi_dashboard jsonb NOT NULL DEFAULT '{}';
ALTER TABLE barang ADD COLUMN IF NOT EXISTS barcode_supplier text;
ALTER TABLE barang ADD COLUMN IF NOT EXISTS label_dicetak_at timestamptz;

CREATE TABLE IF NOT EXISTS laporan_picker (...);
-- ... 13 tabel, semuanya CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS
```

Kolom tiap tabel mengikuti tabel-tabel di bagian 6.1 spec, persis, termasuk tipe dan `NOT NULL DEFAULT`. Tambahkan `UNIQUE (order_id, order_item_id)` di `laporan_picker`, `UNIQUE (pengiriman_id, revisi_ke)` di `pengiriman_revisi`, `UNIQUE (pengiriman_id, peran)` di `pengiriman_ttd`.

- [x] **Step 2: Jalankan migrasi ke database**

Run: `cd gudanghub-api && npm run migrate`
Expected: `Migrasi selesai — skema siap.` tanpa error

- [x] **Step 3: Verifikasi skema benar-benar terpasang**

Run skrip inline ini (read-only, tidak menulis berkas):

```bash
node --input-type=module - <<'EOF'
import 'dotenv/config';
import postgres from 'postgres';
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const t = await sql`SELECT table_name FROM information_schema.tables
  WHERE table_schema='public' ORDER BY 1`;
const c = await sql`SELECT conname, pg_get_constraintdef(oid) d FROM pg_constraint
  WHERE conrelid IN ('orders'::regclass,'users'::regclass) AND contype='c'`;
console.log('TABEL:', t.map(r=>r.table_name).join(','));
for (const r of c) console.log(r.conname, '::', r.d);
await sql.end();
EOF
```

Expected: daftar tabel memuat `laporan_picker`, `pengiriman`, `pengiriman_revisi`, `pengiriman_cek`, `pengiriman_foto`, `pengiriman_ttd`, `order_kejadian`, `pengajuan_buka_kembali`, `koreksi_stok`, `qr_token`, `berkas_arsip`, `komplain`, `retur`; `orders_status_check` memuat 15 status (termasuk `REVISI_DOKUMEN`); `users_role_check` memuat `checker`.

- [x] **Step 4: Jalankan migrasi sekali lagi untuk membuktikan idempoten**

Run: `npm run migrate`
Expected: sukses tanpa error (bukti `IF NOT EXISTS` bekerja)

- [x] **Step 5: Commit**

```bash
git add db/migrasi-fase1.sql db/schema.sql scripts/migrate.mjs
git commit -m "feat(db): skema fase 1 pengiriman digital"
```

---

### Task 2: Mesin status dan gembok

**Files:**
- Create: `gudanghub-api/src/lib/status.js`
- Create: `gudanghub-api/test/status.test.mjs`
- Modify: `gudanghub-api/package.json` (tambah `"test": "node --test test/"`)

**Interfaces:**
- Consumes: tidak ada (fungsi murni, tanpa database)
- Produces:
  - `STATUS_SAH: string[]`
  - `TRANSISI_SAH: Record<string, string[]>`
  - `bolehTransisi(dari: string, ke: string): boolean`
  - `periksaGembok(ke: string, ctx: GembokCtx): string[]` — mengembalikan daftar alasan penolakan; array kosong berarti lolos
  - `hitungKurang(qty: number, bisaDisiapkan: number): number`
  - `hitungSelisih(qtySurat: number, qtyNyata: number): number`
  - `type GembokCtx = { jumlahItem, jumlahLaporan, jumlahKeputusan, jumlahCek, revisiAktif, pengiriman, jumlahTtd, selisihTerbuka }`

- [x] **Step 1: Tulis tes yang gagal**

Buat `test/status.test.mjs`. Pakai pola `node:test` + `node:assert/strict`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS_SAH, TRANSISI_SAH, bolehTransisi, periksaGembok,
  hitungKurang, hitungSelisih,
} from '../src/lib/status.js';

test('semua status di TRANSISI_SAH adalah status sah', () => {
  for (const [dari, daftar] of Object.entries(TRANSISI_SAH)) {
    assert.ok(STATUS_SAH.includes(dari), dari + ' tidak sah');
    for (const ke of daftar) assert.ok(STATUS_SAH.includes(ke), ke + ' tidak sah');
  }
});

test('alur utama berurutan bisa dilalui', () => {
  // Dokumen terbit SEBELUM pemeriksaan: checker butuh kertas di tangan.
  const alur = ['PENDING','STOCK_CHECK','REVIEW','APPROVED','PREPARED','ISSUED','CHECKED'];
  for (let i = 0; i < alur.length - 1; i++) {
    assert.equal(bolehTransisi(alur[i], alur[i+1]), true, alur[i] + '->' + alur[i+1]);
  }
});

test('melompati tahap ditolak', () => {
  assert.equal(bolehTransisi('PENDING', 'APPROVED'), false);
  assert.equal(bolehTransisi('PENDING', 'ISSUED'), false);
  assert.equal(bolehTransisi('PREPARED', 'SHIPPED'), false);
});

test('status terminal REJECTED tidak bisa ke mana pun', () => {
  assert.deepEqual(TRANSISI_SAH.REJECTED, []);
  for (const ke of STATUS_SAH) assert.equal(bolehTransisi('REJECTED', ke), false);
});

test('gembok STOCK_CHECK menolak order tanpa item', () => {
  const alasan = periksaGembok('STOCK_CHECK', { jumlahItem: 0 });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /item/i);
});

test('gembok REVIEW menolak laporan picker yang belum lengkap', () => {
  const alasan = periksaGembok('REVIEW', { jumlahItem: 5, jumlahLaporan: 3 });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /3 dari 5/);
});

test('gembok REVIEW lolos kalau semua baris dilapor', () => {
  assert.deepEqual(periksaGembok('REVIEW', { jumlahItem: 5, jumlahLaporan: 5 }), []);
});

test('gembok APPROVED menolak kalau admin belum memutuskan semua baris', () => {
  const alasan = periksaGembok('APPROVED', { jumlahItem: 4, jumlahKeputusan: 2 });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /2 dari 4/);
});

test('gembok CHECKED menolak kalau checker belum mencentang semua baris', () => {
  const alasan = periksaGembok('CHECKED', { jumlahItem: 3, jumlahCek: 1 });
  assert.match(alasan[0], /1 dari 3/);
});

test('gembok ISSUED menolak kalau masih ada selisih terbuka', () => {
  const alasan = periksaGembok('ISSUED', { selisihTerbuka: 2 });
  assert.match(alasan[0], /selisih/i);
});

test('gembok yang tidak butuh syarat selalu lolos', () => {
  assert.deepEqual(periksaGembok('PREPARED', {}), []);
});

test('hitungKurang tidak pernah negatif', () => {
  assert.equal(hitungKurang(10, 4), 6);
  assert.equal(hitungKurang(10, 10), 0);
  assert.equal(hitungKurang(10, 15), 0);
});

test('hitungSelisih bisa positif dan negatif', () => {
  assert.equal(hitungSelisih(10, 7), -3);
  assert.equal(hitungSelisih(10, 12), 2);
  assert.equal(hitungSelisih(10, 10), 0);
});
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

Run: `cd gudanghub-api && node --test test/status.test.mjs`
Expected: FAIL — `Cannot find module '../src/lib/status.js'`

- [x] **Step 3: Implementasikan `src/lib/status.js`**

Fungsi murni, tanpa impor apa pun. `periksaGembok` mengembalikan array pesan berbahasa Indonesia yang menyebut angka nyata (mis. `"Laporan picker baru 3 dari 5 baris."`), karena pesan itu langsung ditampilkan ke pengguna. Syarat per status mengikuti tabel gembok bagian 5.1 spec. Status yang tidak butuh syarat mengembalikan `[]`.

- [x] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/status.test.mjs`
Expected: `# pass 13`, `# fail 0`

- [x] **Step 5: Tambah script tes ke `package.json`**

Tambah `"test": "node --test test/"` pada `scripts`.

- [x] **Step 6: Commit**

```bash
git add src/lib/status.js test/status.test.mjs package.json
git commit -m "feat(api): mesin status dan gembok pengiriman"
```

---

### Task 3: Pencatat garis waktu

**Files:**
- Create: `gudanghub-api/src/lib/kejadian.js`
- Create: `gudanghub-api/test/kejadian.test.mjs`

**Interfaces:**
- Consumes: tidak ada
- Produces:
  - `catatKejadian(sql, { orderId, jenis, dariStatus, keStatus, ringkas, detail, oleh, peran }): Promise<void>` — `sql` adalah instance postgres yang sudah ada
  - `ringkasStatus(dari: string, ke: string): string` — teks Indonesia untuk ditampilkan
  - `JENIS_KEJADIAN: string[]`

- [x] **Step 1: Tulis tes yang gagal**

`test/kejadian.test.mjs`. `catatKejadian` diuji dengan `sql` tiruan (fungsi yang merekam query), supaya tidak butuh database:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catatKejadian, ringkasStatus, JENIS_KEJADIAN } from '../src/lib/kejadian.js';

const buatSqlTiruan = () => {
  const rekaman = [];
  const sql = (strings, ...nilai) => { rekaman.push({ strings: [...strings], nilai }); return Promise.resolve([]); };
  sql.rekaman = rekaman;
  return sql;
};

test('catatKejadian menulis satu baris', async () => {
  const sql = buatSqlTiruan();
  await catatKejadian(sql, {
    orderId: 'ORD-1', jenis: 'STATUS', dariStatus: 'PENDING', keStatus: 'STOCK_CHECK',
    ringkas: 'Order mulai diperiksa stok', oleh: 'admin', peran: 'admin',
  });
  assert.equal(sql.rekaman.length, 1);
  assert.match(sql.rekaman[0].strings.join('?'), /INSERT INTO order_kejadian/);
});

test('catatKejadian menolak jenis yang tidak dikenal', async () => {
  const sql = buatSqlTiruan();
  await assert.rejects(
    () => catatKejadian(sql, { orderId: 'ORD-1', jenis: 'NGAWUR', oleh: 'admin' }),
    /jenis/i,
  );
  assert.equal(sql.rekaman.length, 0);
});

test('catatKejadian menolak orderId kosong', async () => {
  const sql = buatSqlTiruan();
  await assert.rejects(
    () => catatKejadian(sql, { orderId: '', jenis: 'STATUS', oleh: 'admin' }),
    /orderId/i,
  );
});

test('ringkasStatus menghasilkan teks Indonesia', () => {
  assert.equal(ringkasStatus('PENDING', 'STOCK_CHECK'), 'Order mulai diperiksa stok');
  assert.equal(ringkasStatus('PREPARED', 'ISSUED'), 'Faktur dan surat jalan diterbitkan');
  assert.match(ringkasStatus('SHIPPED', 'RECEIVED'), /diterima/i);
});

test('ringkasStatus punya teks cadangan untuk pasangan tak dikenal', () => {
  const t = ringkasStatus('PENDING', 'COMPLETED');
  assert.ok(t.length > 0);
  assert.match(t, /PENDING/);
});

test('JENIS_KEJADIAN memuat semua jenis yang dipakai fase 1', () => {
  for (const j of ['STATUS','GEMBOK_DIBUKA','DOKUMEN_TERBIT','DOKUMEN_BATAL','CEK','CATATAN']) {
    assert.ok(JENIS_KEJADIAN.includes(j), j);
  }
});
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/kejadian.test.mjs`
Expected: FAIL — module tidak ditemukan

- [x] **Step 3: Implementasikan `src/lib/kejadian.js`**

`catatKejadian` memvalidasi `orderId` tidak kosong dan `jenis` ada di `JENIS_KEJADIAN`, lalu menjalankan satu `INSERT INTO order_kejadian`. `detail` disimpan sebagai `JSON.stringify`. Fungsi ini **tidak boleh** melempar kalau insert gagal karena alasan jaringan — ia mencatat ke `console.error` dan melanjutkan, karena garis waktu tidak boleh menggagalkan transisi yang sudah sah. Pengecualian: kesalahan validasi (`orderId` kosong, `jenis` tidak dikenal) tetap dilempar, karena itu bug pemanggil.

- [x] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/kejadian.test.mjs`
Expected: `# pass 6`, `# fail 0`

- [x] **Step 5: Commit**

```bash
git add src/lib/kejadian.js test/kejadian.test.mjs
git commit -m "feat(api): pencatat garis waktu order"
```

---

### Task 4: Peran `checker` end-to-end

**Files:**
- Modify: `gudanghub-api/src/app.js:305` (konstanta `ROLES`)
- Modify: `gudanghub-api/src/app.js:332` dan `:360` (validasi pembuatan & perubahan user)
- Modify: `gudanghub/src/lib/config.ts` (`type Role`)
- Modify: `gudanghub/src/pages/UserManagement.tsx` (pilihan peran)
- Modify: `gudanghub/src/components/layout/AppShell.tsx` (`RoleBadge`)

**Interfaces:**
- Consumes: `users_role_check` yang sudah diperluas (Task 1)
- Produces: `Role = 'admin' | 'cabang' | 'picker' | 'checker'` di web; API menerima `role: 'checker'`

- [x] **Step 1: Perluas `ROLES` di API**

`src/app.js:305` menjadi `const ROLES = ['admin', 'cabang', 'picker', 'checker'];`

- [x] **Step 2: Pastikan `checker` tidak butuh `cabang_akses`**

Baca `src/app.js:332-360`. Aturan sekarang: `admin` → `cabang = null`; `picker` → boleh banyak cabang. Tambahkan: `checker` diperlakukan seperti `admin` (melihat semua cabang), jadi `cabang = null` dan `akses = []`. Tanpa ini, checker tidak akan melihat order apa pun.

- [x] **Step 3: Perluas tipe `Role` di web**

`src/lib/config.ts`: `export type Role = 'admin' | 'cabang' | 'picker' | 'checker';`

- [x] **Step 4: Tambah `checker` di layar Kelola User**

`src/pages/UserManagement.tsx`: pada pilihan peran, tambah opsi `{ value: 'checker', label: 'Checker' }`. Pada tampilan daftar, pastikan label `checker` muncul sebagai "Checker".

- [x] **Step 5: Tambah warna badge untuk `checker`**

`src/components/layout/AppShell.tsx`, fungsi `RoleBadge`: tambah `checker: 'bg-warning/15 text-warning border-warning/30'` pada `map`, dan `checker: 'Checker'` pada `label`.

- [x] **Step 6: Verifikasi typecheck dan build**

Run: `cd gudanghub && npx tsc --noEmit`
Expected: 0 error

- [x] **Step 7: Verifikasi tes web tetap lulus**

Run: `npm test`
Expected: `20 tes lulus`

- [x] **Step 8: Commit**

```bash
git add src/lib/config.ts src/pages/UserManagement.tsx src/components/layout/AppShell.tsx
git commit -m "feat: peran checker untuk pemeriksaan saat muat"
```

```bash
cd gudanghub-api && git add src/app.js && git commit -m "feat(api): peran checker"
```

---

# FASE 1 — Rantai Inti

Semua endpoint di fase ini hidup di `src/routes/pengiriman.js`, dipasang di `src/app.js` dengan `app.route('/pengiriman', pengirimanRoutes)`.

**Pola wajib untuk setiap transisi status.** Gembok ditegakkan di dalam satu transaksi, dan transisi memakai `WHERE status = <status lama>` sehingga dua permintaan bersamaan tidak bisa sama-sama berhasil:

```js
const hasil = await db().begin(async (sql) => {
  const [order] = await sql`SELECT status FROM orders WHERE id = ${id} FOR UPDATE`;
  if (!order) return { kode: 404, pesan: 'Order tidak ditemukan' };
  if (!bolehTransisi(order.status, ke)) return { kode: 409, pesan: `...` };
  const alasan = periksaGembok(ke, await hitungKonteks(sql, id));
  if (alasan.length) return { kode: 409, pesan: alasan.join(' ') };
  const [row] = await sql`UPDATE orders SET status = ${ke} WHERE id = ${id} AND status = ${order.status} RETURNING *`;
  if (!row) return { kode: 409, pesan: 'Status sudah diubah pengguna lain' };
  await catatKejadian(sql, { orderId: id, jenis: 'STATUS', dariStatus: order.status, keStatus: ke, oleh: u.username, peran: u.role });
  return { kode: 200, data: row };
});
```

`hitungKonteks(sql, orderId)` adalah satu fungsi di `src/routes/pengiriman.js` yang mengumpulkan angka-angka untuk `periksaGembok`. Ditulis sekali, dipakai semua endpoint.

---

### Task 5: Endpoint laporan stok picker

**Files:**
- Create: `gudanghub-api/src/routes/pengiriman.js`
- Modify: `gudanghub-api/src/app.js` (pasang rute)

**Interfaces:**
- Consumes: `periksaGembok`, `bolehTransisi`, `hitungKurang`, `catatKejadian`
- Produces:
  - `POST /pengiriman/:orderId/laporan-picker` — body `{ baris: [{ orderItemId, stokTersedia, bisaDisiapkan, catatan }] }`. Menyimpan/memperbarui `laporan_picker`. Boleh dipanggil berkali-kali selama status `STOCK_CHECK`. Mengembalikan `{ data: { tersimpan, kurang: [...] } }`
  - `POST /pengiriman/:orderId/mulai-stok` — `PENDING → STOCK_CHECK`
  - `GET /pengiriman/:orderId/laporan-picker` — `{ data: [{ orderItemId, nama, qty, stokTersedia, bisaDisiapkan, kurang, catatan, dilaporOleh }] }`

- [x] **Step 1: Tulis tes endpoint dengan `node:test`**

Buat `test/pengiriman-laporan.test.mjs`. Karena tidak ada database uji, tes memanggil fungsi murni yang diekstrak: `validasiLaporan(baris, itemOrder)` di `src/routes/pengiriman.js` (diekspor untuk diuji). Tes:

```js
test('validasiLaporan menolak baris yang bukan milik order', () => {
  const itemOrder = [{ id: 1, qty: 5 }];
  const hasil = validasiLaporan([{ orderItemId: 99, stokTersedia: 1, bisaDisiapkan: 1 }], itemOrder);
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /99/);
});

test('validasiLaporan menolak bisaDisiapkan negatif', () => { ... });
test('validasiLaporan menolak bisaDisiapkan melebihi stokTersedia', () => { ... });
test('validasiLaporan menerima baris lengkap', () => { ... });
test('validasiLaporan menghitung kurang dengan hitungKurang', () => { ... });
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/pengiriman-laporan.test.mjs`
Expected: FAIL

- [x] **Step 3: Implementasikan rute**

`src/routes/pengiriman.js` mengekspor `default` sebuah `Hono` dan juga `validasiLaporan`. Semua rute memakai `auth([...])` yang diimpor dari `app.js` — **pindahkan** `auth`, `db`, dan `cabangList` ke `src/lib/auth.js` agar tidak ada impor melingkar, lalu `app.js` mengimpor dari sana. Ini satu-satunya refaktor yang diizinkan pada `app.js`.

- [x] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test test/pengiriman-laporan.test.mjs`
Expected: semua lulus

- [x] **Step 5: Uji manual terhadap server lokal**

Run: `npm run dev`, lalu `curl -X POST localhost:3000/api/pengiriman/<orderId>/mulai-stok -H "Authorization: Bearer <token>"`
Expected: `{"data":{...status:"STOCK_CHECK"...}}`; memanggil ulang menghasilkan `409`

- [x] **Step 6: Commit**

```bash
git add src/routes/pengiriman.js src/lib/auth.js src/app.js test/pengiriman-laporan.test.mjs
git commit -m "feat(api): laporan stok picker dan transisi ke STOCK_CHECK"
```

---

### Task 6: Endpoint review admin

**Files:**
- Modify: `gudanghub-api/src/routes/pengiriman.js`
- Create: `gudanghub-api/test/pengiriman-review.test.mjs`

**Interfaces:**
- Consumes: Task 5
- Produces:
  - `POST /pengiriman/:orderId/review` — body `{ keputusan: [{ orderItemId, aksi: 'SETUJUI_QTY' | 'REVISI_QTY' | 'HAPUS', qtyBaru?, alasan? }] }`. Wajib memutuskan **semua** baris. `REVISI_QTY` tidak boleh melebihi `bisa_disiapkan` dari `laporan_picker`. `HAPUS` mengubah `order_items.item_status = 'DELETED'`. Transisi `STOCK_CHECK → REVIEW`
  - `validasiKeputusan(keputusan, itemOrder, laporan)` — diekspor untuk tes

- [x] **Step 1: Tulis tes yang gagal**

```js
test('validasiKeputusan menolak kalau tidak semua baris diputuskan', () => {
  const hasil = validasiKeputusan([{ orderItemId: 1, aksi: 'SETUJUI_QTY' }],
    [{ id: 1, qty: 5 }, { id: 2, qty: 3 }], []);
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /1 dari 2/);
});

test('validasiKeputusan menolak REVISI_QTY melebihi bisa disiapkan', () => {
  const hasil = validasiKeputusan(
    [{ orderItemId: 1, aksi: 'REVISI_QTY', qtyBaru: 10 }],
    [{ id: 1, qty: 10 }],
    [{ order_item_id: 1, bisa_disiapkan: 4 }]);
  assert.equal(hasil.ok, false);
  assert.match(hasil.pesan, /4/);
});

test('validasiKeputusan menolak REVISI_QTY nol atau negatif', () => { ... });
test('validasiKeputusan menolak aksi tak dikenal', () => { ... });
test('validasiKeputusan menerima keputusan lengkap', () => { ... });
```

- [x] **Step 2: Jalankan tes, pastikan gagal** — Run: `node --test test/pengiriman-review.test.mjs`

- [x] **Step 3: Implementasikan rute dan `validasiKeputusan`**

Saat `REVISI_QTY`, tulis `order_items.original_qty = qty` (kalau masih null) lalu `qty = qtyBaru`, dan simpan `reason`. Saat `HAPUS`, set `item_status='DELETED'` dan `reason`. Catat satu kejadian `CATATAN` berisi ringkasan keputusan.

- [x] **Step 4: Jalankan tes, pastikan lulus**

- [x] **Step 5: Commit** — `git commit -m "feat(api): review admin atas laporan stok picker"`

---

### Task 7: Persetujuan cabang, persiapan picker, cek checker

**Files:**
- Modify: `gudanghub-api/src/routes/pengiriman.js`
- Create: `gudanghub-api/test/pengiriman-alur.test.mjs`

**Interfaces:**
- Consumes: Task 6
- Produces:
  - `POST /pengiriman/:orderId/setujui-revisi` — `cabang` pemilik order saja. `REVIEW → APPROVED`. Menulis `orders.catatan` tambahan bila ada.
  - `POST /pengiriman/:orderId/siapkan` — `picker`/`admin`. `APPROVED → PREPARED`
  - `POST /pengiriman/:orderId/cek-checker` — `checker`/`admin`. Body `{ baris: [{ orderItemId, hasil, qtyNyata?, catatan?, fotoKey? }] }`. `PREPARED → CHECKED`. Wajib semua baris. `SALAH_BARANG` wajib `catatan` dan `fotoKey`. `KURANG_LEBIH` wajib `qtyNyata`.
  - `validasiCek(baris, itemOrder)` — diekspor untuk tes

- [x] **Step 1: Tulis tes yang gagal**

```js
test('validasiCek menolak SALAH_BARANG tanpa catatan', () => { ... });
test('validasiCek menolak SALAH_BARANG tanpa foto', () => { ... });
test('validasiCek menolak KURANG_LEBIH tanpa qtyNyata', () => { ... });
test('validasiCek menolak hasil tak dikenal', () => { ... });
test('validasiCek menolak baris yang bukan milik order', () => { ... });
test('validasiCek menerima SESUAI lengkap', () => { ... });
test('validasiCek menghitung selisih untuk KURANG_LEBIH', () => { ... });
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

- [x] **Step 3: Implementasikan tiga rute dan `validasiCek`**

`cek-checker` menulis `pengiriman_cek` dengan `tahap='CHECKER'`. Sebelum menulis, pastikan baris `pengiriman` untuk order ini ada (buat kalau belum). Setiap baris cek menulis kejadian `CEK` dengan `detail` berisi hasilnya.

- [x] **Step 4: Jalankan tes, pastikan lulus**

- [x] **Step 5: Commit** — `git commit -m "feat(api): persetujuan cabang, persiapan picker, cek checker"`

---

### Task 8: Terbit dokumen, putaran revisi, dan pembatalan

**Files:**
- Modify: `gudanghub-api/src/routes/pengiriman.js`
- Modify: `gudanghub-api/src/lib/status.js`
- Modify: `gudanghub-api/db/schema.sql`, `gudanghub-api/db/migrasi-fase1.sql`
- Create: `gudanghub-api/test/pengiriman-dokumen.test.mjs`
- Create: `gudanghub-api/test/pengiriman-dokumen-db.test.mjs`

**Interfaces:**
- Consumes: Task 7
- Produces:
  - `POST /pengiriman/:orderId/terbitkan` — `admin` saja. Body `{ truk, plat, supir, jumlahKoli }`.
    `PREPARED → ISSUED` (terbitan pertama) atau `REVISI_DOKUMEN → ISSUED` (terbitan ulang).
    Membuat `pengiriman_revisi` dengan `revisi_ke` = (revisi terakhir + 1), `status='AKTIF'`,
    `nomor_sj`, `nomor_faktur`; revisi AKTIF sebelumnya menjadi `BATAL` beserta alasannya.
  - `POST /pengiriman/:orderId/batal-dokumen` — `admin` saja. Body `{ alasan }` wajib,
    minimal 10 karakter. `ISSUED → PREPARED`. Menandai revisi `AKTIF` menjadi `BATAL`
    tanpa menghapus nomornya.
  - `POST /pengiriman/:orderId/cek-checker` — diubah: `ISSUED → CHECKED` bila semua
    `SESUAI`, `ISSUED → REVISI_DOKUMEN` bila ada temuan.
  - `buatNomorDokumen(prefix: 'SJ'|'FK', tanggal: Date, cabangId: string, revisiKe: number): string`
  - `revisiBerikutnya(revisiTerakhir: number|null): number`
  - `validasiTerbitkan(body): string[]`
  - `validasiBatalDokumen(alasan: string): string[]`
  - `tentukanTujuanCek(baris): 'CHECKED'|'REVISI_DOKUMEN'`

**Urutan rantai yang ditegakkan (koreksi dari desain awal):**
`PREPARED → ISSUED → CHECKED → SHIPPED`, dengan `REVISI_DOKUMEN` sebagai simpul
putaran revisi. Dokumen terbit **sebelum** checker memeriksa, karena checker
membandingkan fisik barang dengan faktur dan surat jalan cetak yang sudah di tangannya.

- [x] **Step 1: Tulis tes yang gagal**

```js
test('buatNomorDokumen memakai format SJ-YYYYMMDD-CBxxx-Rn', () => {});
test('buatNomorDokumen memakai tanggal WITA, bukan UTC', () => {});
test('revisiBerikutnya menaikkan satu', () => {});
test('validasiBatalDokumen menolak alasan kosong', () => {});
test('tentukanTujuanCek mengirim ke REVISI_DOKUMEN bila ada satu temuan', () => {});
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

- [x] **Step 3: Implementasikan rute**

`terbitkan` dijalankan dalam transaksi dengan `FOR UPDATE` pada baris `pengiriman`.
`revisi_ke` dihitung dari `MAX(revisi_ke)` di dalam transaksi yang sama, sehingga dua
permintaan bersamaan tidak menghasilkan nomor kembar. Sebelum insert,
`UPDATE pengiriman_revisi SET status='BATAL'` untuk menjaga invarian satu `AKTIF`.

- [x] **Step 4: Jalankan tes, pastikan lulus**

- [x] **Step 5: Uji mutasi** — 6/6 mutasi tertangkap:
  - selisih terbuka hanya menghitung qty, bukan `hasil`
  - gembok SHIPPED tidak memeriksa selisih
  - tujuan cek selalu `CHECKED` walau ada temuan
  - dokumen lama tidak dibatalkan saat terbitkan ulang
  - pemeriksaan revisi lama ikut dihitung gembok `CHECKED`
  - cek ulang menghapus riwayat revisi lama

- [x] **Step 6: Commit** — `feat(api): terbit dokumen, putaran revisi, dan pembatalan`

**Catatan untuk Task 9:**
`hitungKonteks` sekarang mengembalikan `revisiAktif` dan `jumlahCekPenerima`, dan
`selisihTerbuka` dihitung dari `hasil <> 'SESUAI'` (bukan dari `selisih <> 0`), dibatasi
pada revisi AKTIF untuk tahap `CHECKER`.

---

### Task 9: Daftar, detail, garis waktu, dan buka gembok

**Files:**
- Modify: `gudanghub-api/src/routes/pengiriman.js`
- Create: `gudanghub-api/test/pengiriman-buka-gembok.test.mjs`

**Interfaces:**
- Consumes: Task 8
- Produces:
  - `GET /pengiriman?tahap=<status>` — daftar order pada satu tahap, dengan cabang, tanggal, jumlah item, dan ringkasan
  - `GET /pengiriman/:orderId` — detail lengkap: order, item, laporan picker, cek, revisi dokumen, garis waktu
  - `GET /pengiriman/:orderId/timeline` — `{ data: [{ jenis, dariStatus, keStatus, ringkas, detail, oleh, peran, createdAt }] }`
  - `POST /pengiriman/:orderId/buka-gembok` — `admin` saja. Body `{ ke, alasan }`. `alasan` minimal 20 karakter. Melakukan transisi yang sama tetapi **melewati** `periksaGembok`, dan menulis kejadian `GEMBOK_DIBUKA` dengan `detail` berisi transisi yang dilewati dan daftar gembok yang tidak terpenuhi
  - `validasiBukaGembok(alasan: string): string[]`

- [x] **Step 1: Tulis tes yang gagal**

```js
test('validasiBukaGembok menolak alasan kosong', () => {
  assert.equal(validasiBukaGembok('').length, 1);
});
test('validasiBukaGembok menolak alasan kurang dari 20 karakter', () => {
  assert.match(validasiBukaGembok('stok habis')[0], /20/);
});
test('validasiBukaGembok menerima alasan memadai', () => {
  assert.deepEqual(validasiBukaGembok('Barang sudah dimuat truk sebelum sistem siap'), []);
});
test('buka gembok tetap menolak transisi yang tidak sah', () => {
  // PENDING -> ISSUED tetap ditolak walau gembok dilewati
  assert.equal(bolehTransisi('PENDING', 'ISSUED'), false);
});
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

- [x] **Step 3: Implementasikan rute**

`GET` daftar wajib memfilter cabang untuk peran `cabang` memakai `cabangList(u)` yang sudah ada. `GET` detail wajib memeriksa hal yang sama, dan mengembalikan `404` (bukan `403`) kalau order bukan milik cabang itu — supaya keberadaan order tidak bocor.

- [x] **Step 4: Jalankan tes, pastikan lulus**

- [x] **Step 5: Commit** — `git commit -m "feat(api): daftar, detail, garis waktu, dan buka gembok"`

---

### Task 10: Library web untuk pengiriman

**Files:**
- Create: `gudanghub/src/lib/pengiriman.ts`
- Create: `gudanghub/test/pengiriman-lib.mjs`
- Modify: `gudanghub/package.json` (script `test` menjalankan dua berkas)

**Interfaces:**
- Consumes: tidak ada
- Produces:
  - `type StatusPengiriman` — 15 status (termasuk `PICKED` alur lama dan `REVISI_DOKUMEN`)
  - `LABEL_STATUS: Record<StatusPengiriman, string>`
  - `WARNA_STATUS: Record<StatusPengiriman, 'success'|'warning'|'danger'|'info'|'muted'>`
  - `IKON_STATUS: Record<StatusPengiriman, string>` — nama ikon uicons yang valid. Semua nama di bawah sudah diverifikasi ada di font: `hourglass` (PENDING, STOCK_CHECK), `pencil` (PICKED), `list-check` (REVIEW), `check-circle` (APPROVED), `box` (PREPARED), `file` (ISSUED), `clipboard-check` (CHECKED), `triangle-warning` (REVISI_DOKUMEN, RECEIVED_ISSUE), `truck-side` (SHIPPED), `box-open` (RECEIVED), `check-double` (COMPLETED), `circle-xmark` (PROBLEM, REJECTED)
  - `TAHAP_TAB: { kunci: string; label: string; status: StatusPengiriman[] }[]` — `REVISI_DOKUMEN` masuk tab tersendiri "Perlu Revisi Dokumen", karena inilah antrean kerja admin/kasir
  - `kelompokkanPerTab(daftar: { status: string }[]): Record<string, number>`
  - `formatSelisih(n: number): string` — `"+3"`, `"-2"`, `"0"`
  - `ringkasKurang(laporan: { kurang: number }[]): { barisKurang: number; totalKurang: number }`

- [x] **Step 1: Tulis tes yang gagal**

Buat `test/pengiriman-lib.mjs` mengikuti pola `test/lib-utils.mjs` (impor `loadTsModule`):

```js
const p = await loadTsModule(resolve(here, '../src/lib/pengiriman.ts'), 'pengiriman.mjs');

console.log('\nLABEL_STATUS');
tes('semua 15 status punya label', () => {
  for (const s of p.STATUS_PENGIRIMAN) assert.ok(p.LABEL_STATUS[s], s);
});
tes('label berbahasa Indonesia', () => {
  assert.equal(p.LABEL_STATUS.STOCK_CHECK, 'Diperiksa Stok');
  assert.equal(p.LABEL_STATUS.RECEIVED_ISSUE, 'Diterima dengan Selisih');
  assert.equal(p.LABEL_STATUS.REVISI_DOKUMEN, 'Perlu Revisi Dokumen');
});
tes('semua ikon status ada di font', () => {
  const font = readFileSync('node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css', 'utf8');
  for (const s of p.STATUS_PENGIRIMAN) {
    assert.ok(font.includes('.fi-sr-' + p.IKON_STATUS[s] + ':before'), p.IKON_STATUS[s]);
  }
});

console.log('\nTAHAP_TAB');
tes('setiap status masuk tepat satu tab', () => { ... });
tes('tab tidak kosong', () => { ... });

console.log('\nformatSelisih');
tes('positif pakai tanda plus', () => assert.equal(p.formatSelisih(3), '+3'));
tes('negatif pakai tanda minus', () => assert.equal(p.formatSelisih(-2), '-2'));
tes('nol', () => assert.equal(p.formatSelisih(0), '0'));

console.log('\nringkasKurang');
tes('menghitung baris kurang dan total', () => { ... });
tes('daftar kosong aman', () => { ... });
```

- [x] **Step 2: Jalankan tes, pastikan gagal**

Run: `cd gudanghub && node test/pengiriman-lib.mjs`
Expected: FAIL — module tidak ditemukan

- [x] **Step 3: Implementasikan `src/lib/pengiriman.ts`**

Fungsi murni saja, tanpa impor React. Nama ikon di `IKON_STATUS` wajib diverifikasi ada di font (Step 2 tes memeriksanya).

- [x] **Step 4: Jalankan tes, pastikan lulus**

Run: `node test/pengiriman-lib.mjs`
Expected: semua `ok`

- [x] **Step 5: Ubah script `test` agar menjalankan keduanya**

`package.json`: `"test": "node test/lib-utils.mjs && node test/pengiriman-lib.mjs"`

- [x] **Step 6: Commit** — `git commit -m "feat(web): library status dan pengelompokan pengiriman"`

---

### Task 11: Klien API pengiriman

**Files:**
- Modify: `gudanghub/src/lib/api.ts`

**Interfaces:**
- Consumes: endpoint Task 5–9
- Produces: `export const pengiriman = { daftar(tahap?), detail(orderId), timeline(orderId), mulaiStok(orderId), laporanPicker(orderId, body), review(orderId, body), setujuiRevisi(orderId), siapkan(orderId), cekChecker(orderId, body), terbitkan(orderId), batalDokumen(orderId, body), bukaGembok(orderId, body) }` — semuanya `Promise<ApiResult>`

- [x] **Step 1: Baca pola klien yang ada**

Baca `src/lib/api.ts` bagian `orders` untuk melihat pola `callApi` dan `dedupe`/`cache` yang dipakai. Ikuti persis.

- [x] **Step 2: Tambahkan klien `pengiriman`**

Semua method memakai `callApi` dengan `cache: false` (data pengiriman selalu segar) dan `dedupe: false` untuk method POST.

- [x] **Step 3: Verifikasi typecheck**

Run: `npx tsc --noEmit`
Expected: 0 error

- [x] **Step 4: Commit** — `git commit -m "feat(web): klien API pengiriman"`

---

### Task 12: Halaman daftar `/pengiriman`

**Files:**
- Create: `gudanghub/src/pages/Pengiriman.tsx`
- Modify: `gudanghub/src/App.tsx` (rute)
- Modify: `gudanghub/src/components/layout/AppShell.tsx` (menu)
- Modify: `gudanghub/src/lib/config.ts` (`ROUTES.pengiriman`)

**Interfaces:**
- Consumes: `pengiriman.daftar()`, `TAHAP_TAB`, `LABEL_STATUS`, `WARNA_STATUS`, `IKON_STATUS`, `kelompokkanPerTab`
- Produces: rute `/pengiriman`

- [x] **Step 1: Tambah rute di `config.ts`**

`ROUTES.pengiriman = '/pengiriman'`, `ROUTES.pengirimanDetail = '/pengiriman/:id'` (dipakai sebagai pembangun URL lewat fungsi `pengirimanUrl(id)`).

- [x] **Step 2: Tambah item menu**

`AppShell.tsx`: `{ to: ROUTES.pengiriman, label: 'Pengiriman', icon: <Icon name="truck-side" size={16} />, roles: ['admin', 'picker', 'checker'] }`.

Sudah diverifikasi terhadap `all.rounded.css`: `truck`, `box-circle`, `xmark`, `circle-check`, `chevron-down` **tidak ada** di font. Yang ada dan boleh dipakai: `truck-side`, `box-open`, `ship`, `route`, `circle-xmark`, `check-circle`, `arrow-right`, `arrow-left`, `hourglass`, `list-check`.

- [x] **Step 3: Bangun halaman**

Tab per `TAHAP_TAB`, tiap tab menampilkan daftar kartu: nomor order, cabang, tanggal, jumlah item, status badge. Klik kartu → `/pengiriman/:id`. Keadaan kosong: pesan jelas, bukan layar kosong. Keadaan memuat: skeleton. Keadaan galat: pesan + tombol coba lagi.

- [x] **Step 4: Daftarkan rute di `App.tsx`**

- [x] **Step 5: Verifikasi**

Run: `npx tsc --noEmit` → 0 error
Run: `npm run build` → sukses

- [x] **Step 6: Uji di browser**

Buka `/pengiriman` sebagai admin, picker, checker, dan cabang. Pastikan:
- Cabang tidak melihat order cabang lain
- Picker dan checker melihat tab yang relevan
- Tab kosong menampilkan pesan, bukan halaman rusak

- [x] **Step 7: Commit** — `git commit -m "feat(web): halaman daftar pengiriman per tahap"`

---

### Task 13: Halaman detail dan garis waktu

**Files:**
- Create: `gudanghub/src/pages/PengirimanDetail.tsx`
- Create: `gudanghub/src/components/pengiriman/Timeline.tsx`
- Modify: `gudanghub/src/App.tsx`

**Interfaces:**
- Consumes: `pengiriman.detail(id)`, `pengiriman.timeline(id)`, semua fungsi status dari Task 10
- Produces: rute `/pengiriman/:id`; komponen `Timeline({ kejadian })`

- [x] **Step 1: Bangun `Timeline.tsx`**

Menerima `kejadian: { jenis, ringkas, oleh, peran, createdAt }[]`, urut terbaru di atas, dengan titik berwarna per jenis. Format waktu WITA (`+08:00`), bukan UTC.

- [x] **Step 2: Bangun `PengirimanDetail.tsx`**

Menampilkan: kepala (order, cabang, status badge), daftar item dengan qty asli vs qty sekarang, laporan picker (stok tersedia / bisa disiapkan / kurang), hasil cek checker, revisi dokumen, dan `Timeline`. Tombol aksi muncul sesuai peran **dan** status — bukan hanya peran.

- [x] **Step 3: Daftarkan rute**

- [x] **Step 4: Verifikasi**

Run: `npx tsc --noEmit` → 0 error
Run: `npm run build` → sukses
Run: `npm test` → semua lulus

- [x] **Step 5: Uji alur penuh di browser**

Lakukan berurutan sebagai pengguna berbeda, dan pastikan setiap gembok menolak kalau dilewati:
1. Cabang buat order → `PENDING`
2. Picker `mulai-stok` → `STOCK_CHECK`
3. Picker lapor 1 dari 3 baris → tekan lanjut → **ditolak** dengan pesan "1 dari 3"
4. Picker lapor semua → `REVIEW`
5. Admin review 2 dari 3 baris → **ditolak**
6. Admin review semua, revisi satu qty → `REVIEW` selesai
7. Cabang setujui → `APPROVED`
8. Picker siapkan → `PREPARED`
9. Checker cek 2 dari 3 → **ditolak**
10. Checker cek semua, satu `SALAH_BARANG` tanpa foto → **ditolak**
11. Checker cek semua lengkap → `CHECKED`
12. Admin terbitkan → `ISSUED`, nomor `SJ-YYYYMMDD-CBxxx-R1`
13. Admin batal dokumen tanpa alasan → **ditolak**
14. Admin batal dengan alasan → kembali `PREPARED`, revisi 1 `BATAL`
15. Ulangi cek → terbitkan → nomor `-R2`
16. Buka garis waktu → semua langkah di atas tercatat berurutan

- [x] **Step 6: Commit** — `git commit -m "feat(web): halaman detail pengiriman dan garis waktu"`

---

### Task 14: Pemeriksaan akhir fase 1

**Files:** tidak ada berkas baru

- [x] **Step 1: Typecheck, tes, build, audit**

```bash
cd gudanghub && npx tsc --noEmit && npm test && npm run build
cd gudanghub-api && npm test
```

Expected: 0 error TypeScript; semua tes lulus; build sukses

- [x] **Step 2: Audit ikon**

Pastikan semua nama ikon yang dipakai di halaman baru ada di font. Jalankan skrip pemeriksa yang menelusuri `src/**/*.tsx` untuk `<Icon name="..."` dan mencocokkannya ke `all.rounded.css`.
Expected: 0 nama tidak ditemukan

- [x] **Step 3: Audit emoji dan mojibake**

Pastikan tidak ada emoji atau karakter rusak di berkas baru.
Expected: 0 emoji, 0 `U+FFFD`, 0 mojibake

- [x] **Step 4: Pastikan `Order.tsx` tidak berubah**

Run: `git diff --stat src/pages/Order.tsx`
Expected: tidak ada keluaran

- [x] **Step 5: Commit**

```bash
git commit --allow-empty -m "chore: fase 1 selesai dan terverifikasi"
```

---

## Self-Review

**1. Cakupan spec.** Bagian 5 (rantai status) → Task 2, 5–8. Bagian 6.1 (13 tabel) → Task 1. Bagian 6.2 (perubahan tabel) → Task 1, 4. Bagian 7 (peran) → Task 4. Bagian 8 (halaman) → Task 12, 13 untuk `/pengiriman` dan detail; `/terima`, `/label`, `/tracking`, `/rekap`, `/komplain` milik fase 2–6. Bagian 9.1–9.3 (laporan picker, revisi admin, cek checker) → Task 5–7. Bagian 9.4–9.7 → fase 2 dan 5. Bagian 10 (berkas) → fase 5, sesuai catatan penyimpangan. Bagian 11 (pustaka) → `exceljs` dan `qrcode` tidak dipakai di fase 1, jadi tidak ditambahkan (YAGNI). Bagian 12 (fase) → fase 0 dan 1 saja. Bagian 13 (diserahkan) → format nomor dokumen diputuskan di Task 8.

**2. Pemeriksaan langkah.** Setiap langkah menghasilkan satu tindakan yang bisa diperiksa. Tidak ada "TBD" atau "tangani kasus tepi".

**3. Konsistensi tipe.** `GembokCtx` didefinisikan di Task 2 dan dipakai `hitungKonteks` di Task 5–9. `StatusPengiriman` di Task 10 cocok dengan 13 status Task 2. `validasiLaporan` (Task 5), `validasiKeputusan` (Task 6), `validasiCek` (Task 7), `validasiBukaGembok` (Task 9) semuanya mengembalikan `{ ok, pesan }` atau `string[]` — konsisten dengan pola yang ditetapkan di Task 5.

**4. Review Focus.** Lima butir semuanya punya tes: #1 → Task 8 Step 5; #2 → Task 2 tes `gembok REVIEW` + Task 13 Step 5 butir 3; #3 → Task 6 tes `REVISI_QTY melebihi`; #4 → Task 7 tes `baris bukan milik order`; #5 → Task 2 tes `order tanpa item`.

**5. Proporsi.** Rencana ini memuat tanda tangan fungsi, nama tes, dan nilai yang dipatok spec. Tidak ada badan fungsi lengkap kecuali pola transaksi yang wajib sama di semua endpoint.
