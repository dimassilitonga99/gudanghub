# Surat Jalan per Lembar, Penomoran Toko, Cetak Tanpa Faktur — Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memecah surat jalan menjadi lembar berisi maksimal 16 item, masing-masing bernomor `<KODE> <NNNNNN>-<MMYY>` dengan urutan global lintas cabang, memeriksa/menerima/menandatangani per lembar, dan mencetak hanya surat jalan dengan tata letak mengikuti foto acuan.

**Architecture:** Tabel `pengiriman_surat_jalan` menggantikan `pengiriman_revisi`. Satu baris = satu kertas; `urutan` adalah identitas kertas, `revisi_ke` adalah berapa kali kertas itu terbit ulang. `qr_token`, `pengiriman_cek`, dan `pengiriman_ttd` masing-masing menunjuk `lembar_id`. Nomor diambil dari tabel penghitung `nomor_surat_jalan_urut` dalam satu pernyataan per blok lembar.

**Tech Stack:** Hono + postgres.js (API), React 19 + Vite 6 + Tailwind (web), Cloudflare Worker (proxy), node:test, playwright-core + Chromium.

**Spec:** `docs/superpowers/specs/2026-12-12-surat-jalan-lembar-design.md`

## Global Constraints

- Semua teks UI dan pesan galat dalam bahasa Indonesia. Tidak ada emoji di kode maupun teks UI.
- Commit di `main`/`master` ketiga repo. **Push dan deploy hanya setelah persetujuan eksplisit pengguna.**
- `git add` per berkas. Dilarang `git add -A` (harness mutasi bisa menyisipkan berkas).
- Nilai yang tidak terbaca **tidak boleh** jatuh ke nilai yang menguntungkan. Fungsi murni melempar galat; rute menjawab 4xx dengan pesan yang bisa dibaca, bukan 500.
- Satu peristiwa bisnis = satu jalur tulis. Satu daftar = satu sumber kebenaran.
- Semua aksi UI optimistis: tanpa muat ulang halaman. Aksi yang mengubah sub-entitas memakai `await segarkan(true)`.
- Batas pemecahan: **16 item per lembar** (`MAKS_ITEM_LEMBAR = 16`).
- `revisi_ke` berbasis 0: `0` = terbitan pertama. Label cetak `Revisi N` hanya untuk `revisi_ke >= 1`.
- Nama cabang CB001 = `Toko Nasional Kitchen` — disimpan di kolom baru
  `cabang.nama_pelanggan`, **bukan** di `cabang.nama` (yang berisi akhiran PIC)
  dan **bukan** di `config.ts`. Kode pelanggan cetak = `cabang.id`.
- Format nomor: `ELT 000001-1226` (`nomor_sj`) dan `000001-1226` (`nomor_transaksi`).
- Zona waktu dokumen = WITA (UTC+8).
- Tes API butuh `DATABASE_URL` + `JWT_SECRET` dari `C:\Users\kassa\Documents\gudanghub-api\.env`; jalankan `node --test --test-concurrency=1` atau per berkas.
- Repo: web `C:\Users\kassa\gudanghub`, API `C:\Users\kassa\Documents\gudanghub-api`, Worker `C:\Users\kassa\Documents\cf-workers\gudanghub-proxy`.

## Review Focus

1. **Order dengan item persis 0, 16, 17, dan 100** — harus jadi 1, 1, 2, 7 lembar tanpa lembar kosong dan tanpa item hilang.
2. **Dua cabang menerbitkan pada detik yang sama** — nomor urut tidak boleh kembar; hanya kode toko yang berbeda.
3. **Lembar yang tidak pernah diterima (hilang di jalan)** — order tidak boleh menggantung di `SHIPPED` tanpa jalan keluar, tetapi 16 item yang hilang tetap harus memblokir `COMPLETED` sampai diputuskan.
4. **`revisi_ke = 0`** — kertas terbitan pertama tidak boleh memuat kata "Revisi" sama sekali.
5. **Baris pemeriksaan tidak lengkap** — memeriksa 15 dari 16 item lalu menekan selesai harus ditolak, bukan diterima sebagai "selesai".

---

## Task 1: Fungsi murni penomoran dan pemecahan lembar

**Files:**
- Create: `C:\Users\kassa\Documents\gudanghub-api\src\lib\nomor.js`
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\nomor.test.mjs`

**Interfaces:**
- Consumes: tidak ada (berkas tanpa impor).
- Produces:
  - `periodeDari(tanggal: Date) -> string` — `'MMYY'` menurut WITA.
  - `susunNomor({ kodeToko: string, urut: number, periode: string }) -> { nomorSj: string, nomorTransaksi: string }`
  - `bagiLembar(items: unknown[], maks?: number) -> unknown[][]` — pembungkus tipis di atas `chunkArray` milik web **tidak** dipakai: API tidak boleh bergantung pada repo web. Implementasinya berdiri sendiri di `nomor.js`.
  - `labelRevisi(revisiKe: number) -> string`
  - `ringkasLembar(lembar: Array<{status:string, revisi_ke:number, urutan:number, nomor_sj:string}>) -> { jumlahAktif: number, revisiMaks: number, nomorPertama: string }`
  - `terbitanKe(revisiMaks: number) -> number` - `0 -> 1`, `2 -> 3`; melempar untuk nilai asing.
  - `MAKS_ITEM_LEMBAR = 16`

**Catatan penamaan (jangan disamakan):** `ringkasLembar` mengembalikan
`jumlahAktif`/`revisiMaks`/`nomorPertama`. Dua hal lain **bukan** bentuk itu dan
tidak boleh memakai nama yang sama:

| Nama | Bentuk | Dipakai oleh |
|---|---|---|
| `ringkasLembar(...)` | `{ jumlahAktif, revisiMaks, nomorPertama }` | Task 9 (payload detail) |
| `konteks.lembarAktif` | `{ jumlah, terbitTerakhir }` | Task 4 (gembok `COMPLETED`) |
| `data.lembarAktif` | `{ jumlah, terbitTerakhir, revisiMaks }` | Task 9 (payload API ke web) |

Task 9 membangun `data.lembarAktif` dari hasil `ringkasLembar` **dan** query
`max(created_at)`; ia tidak boleh menyerahkan hasil `ringkasLembar` apa adanya.

- [ ] **Step 1: Tulis tes yang gagal**

```js
// test/nomor.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAKS_ITEM_LEMBAR, periodeDari, susunNomor, bagiLembar, labelRevisi, ringkasLembar, terbitanKe,
} from '../src/lib/nomor.js';

test('MAKS_ITEM_LEMBAR adalah 16', () => {
  assert.equal(MAKS_ITEM_LEMBAR, 16);
});

test('periodeDari memakai WITA, bukan UTC', () => {
  // 31 Des 2026 23.30 UTC = 1 Jan 2027 07.30 WITA
  assert.equal(periodeDari(new Date('2026-12-31T23:30:00Z')), '0127');
  // 30 Des 2026 15.59 UTC = 30 Des 23.59 WITA
  assert.equal(periodeDari(new Date('2026-12-30T15:59:00Z')), '1226');
  // 30 Des 2026 16.00 UTC = 31 Des 00.00 WITA
  assert.equal(periodeDari(new Date('2026-12-30T16:00:00Z')), '1226');
});

test('periodeDari menolak tanggal tidak terbaca', () => {
  assert.throws(() => periodeDari(new Date('bukan tanggal')));
  assert.throws(() => periodeDari('2026-12-12'));
  assert.throws(() => periodeDari(null));
});

test('susunNomor menghasilkan format ELT 000001-1226', () => {
  assert.deepEqual(susunNomor({ kodeToko: 'ELT', urut: 1, periode: '1226' }), {
    nomorSj: 'ELT 000001-1226',
    nomorTransaksi: '000001-1226',
  });
  assert.deepEqual(susunNomor({ kodeToko: 'KEF', urut: 123456, periode: '0127' }), {
    nomorSj: 'KEF 123456-0127',
    nomorTransaksi: '123456-0127',
  });
});

test('susunNomor menolak masukan tidak sah', () => {
  const sah = { kodeToko: 'ELT', urut: 1, periode: '1226' };
  assert.throws(() => susunNomor({ ...sah, kodeToko: '' }));
  assert.throws(() => susunNomor({ ...sah, kodeToko: '   ' }));
  assert.throws(() => susunNomor({ ...sah, kodeToko: 123 }));
  assert.throws(() => susunNomor({ ...sah, urut: 0 }));
  assert.throws(() => susunNomor({ ...sah, urut: -1 }));
  assert.throws(() => susunNomor({ ...sah, urut: 1.5 }));
  assert.throws(() => susunNomor({ ...sah, urut: 1000000 }));
  assert.throws(() => susunNomor({ ...sah, periode: '126' }));
  assert.throws(() => susunNomor({ ...sah, periode: '12261' }));
  assert.throws(() => susunNomor({ ...sah, periode: 'ab26' }));
});

test('bagiLembar memecah tepat 16 per lembar', () => {
  const buat = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
  assert.equal(bagiLembar(buat(1)).length, 1);
  assert.equal(bagiLembar(buat(16)).length, 1);
  assert.equal(bagiLembar(buat(17)).length, 2);
  assert.deepEqual(bagiLembar(buat(17)).map((l) => l.length), [16, 1]);
  assert.deepEqual(bagiLembar(buat(40)).map((l) => l.length), [16, 16, 8]);
  assert.deepEqual(bagiLembar(buat(100)).map((l) => l.length), [16, 16, 16, 16, 16, 16, 4]);
});

test('bagiLembar menjaga urutan dan tidak menghilangkan item', () => {
  const buat = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
  const hasil = bagiLembar(buat(100)).flat();
  assert.equal(hasil.length, 100);
  assert.deepEqual(hasil.map((x) => x.id), buat(100).map((x) => x.id));
});

test('bagiLembar menolak masukan tidak sah', () => {
  assert.throws(() => bagiLembar([]));
  assert.throws(() => bagiLembar(null));
  assert.throws(() => bagiLembar(undefined));
  assert.throws(() => bagiLembar([{ id: 1 }], 0));
  assert.throws(() => bagiLembar([{ id: 1 }], 1.5));
});

test('bagiLembar tidak mengubah larik masukan', () => {
  // Kalau implementasinya memakai splice, larik pemanggil akan kosong dan
  // penerbitan berikutnya kehilangan item tanpa galat apa pun. Tes ini yang
  // membedakan slice dari splice; tes urutan di atas TIDAK bisa.
  const asli = Array.from({ length: 17 }, (_, i) => ({ id: i + 1 }));
  const salinan = JSON.parse(JSON.stringify(asli));
  bagiLembar(asli);
  assert.deepEqual(asli, salinan, 'larik masukan harus utuh');
  assert.equal(asli.length, 17);
});

test('labelRevisi hanya muncul kalau memang ada revisi', () => {
  assert.equal(labelRevisi(0), '');
  assert.equal(labelRevisi(1), 'Revisi 1');
  assert.equal(labelRevisi(2), 'Revisi 2');
  assert.equal(labelRevisi(10), 'Revisi 10');
});

test('labelRevisi menolak nilai asing', () => {
  assert.throws(() => labelRevisi(-1));
  assert.throws(() => labelRevisi(1.5));
  assert.throws(() => labelRevisi('1'));
  assert.throws(() => labelRevisi(null));
});

test('ringkasLembar menghitung dari lembar AKTIF saja', () => {
  const lembar = [
    { status: 'AKTIF', revisi_ke: 0, urutan: 1, nomor_sj: 'ELT 000001-1226' },
    { status: 'AKTIF', revisi_ke: 2, urutan: 2, nomor_sj: 'ELT 000005-1226' },
    { status: 'BATAL', revisi_ke: 0, urutan: 2, nomor_sj: 'ELT 000002-1226' },
    { status: 'HILANG', revisi_ke: 0, urutan: 3, nomor_sj: 'ELT 000003-1226' },
  ];
  assert.deepEqual(ringkasLembar(lembar), {
    jumlahAktif: 2,
    revisiMaks: 2,
    nomorPertama: 'ELT 000001-1226',
  });
});

test('ringkasLembar pada daftar kosong tidak mengarang angka', () => {
  assert.deepEqual(ringkasLembar([]), { jumlahAktif: 0, revisiMaks: 0, nomorPertama: '' });
  assert.deepEqual(ringkasLembar(null), { jumlahAktif: 0, revisiMaks: 0, nomorPertama: '' });
});

test('terbitanKe mengubah basis 0 menjadi terbitan ke-berapa', () => {
  assert.equal(terbitanKe(0), 1, 'terbitan pertama tetap dilaporkan sebagai 1');
  assert.equal(terbitanKe(1), 2);
  assert.equal(terbitanKe(2), 3);
});

test('terbitanKe menolak nilai asing, tidak jatuh ke 1', () => {
  for (const buruk of [-1, 1.5, NaN, Infinity, '2', null, undefined]) {
    assert.throws(() => terbitanKe(buruk), `terbitanKe(${String(buruk)}) harus melempar`);
  }
});
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `cd C:\Users\kassa\Documents\gudanghub-api; node --test test/nomor.test.mjs`
Expected: FAIL — `Cannot find module '../src/lib/nomor.js'`

- [ ] **Step 3: Implementasikan `src/lib/nomor.js`**

Tanpa impor apa pun (supaya bisa diuji tanpa DB dan tanpa env). Semua nilai tak terbaca dilempar sebagai `Error` dengan pesan Indonesia yang menyebut nilai yang salah.

- `periodeDari(tanggal)`: tolak bila bukan `Date` atau `getTime()` bukan `Number.isFinite`. Geser `+8 * 3600 * 1000`, lalu baca `getUTCMonth() + 1` dan `getUTCFullYear()`, hasilkan `String(bulan).padStart(2,'0') + String(tahun % 100).padStart(2,'0')`.
- `susunNomor({kodeToko, urut, periode})`: `kodeToko` wajib string yang setelah `trim()` tidak kosong; `urut` wajib `Number.isInteger` dan `1 <= urut <= 999999`; `periode` wajib `/^\d{4}$/`. `nomorTransaksi = String(urut).padStart(6,'0') + '-' + periode`; `nomorSj = kodeToko.trim() + ' ' + nomorTransaksi`.
- `bagiLembar(items, maks = MAKS_ITEM_LEMBAR)`: tolak bila `items` bukan array atau kosong, atau `maks` bukan bilangan bulat `>= 1`. Potong dengan `slice` berurutan; jangan menyalin/mengubah isi.
- `labelRevisi(revisiKe)`: tolak bila bukan `Number.isInteger` atau `< 0`. `0` → `''`, selain itu `'Revisi ' + revisiKe`.
- `ringkasLembar(lembar)`: `null`/bukan array → angka nol. Lembar aktif = `status === 'AKTIF'`. `revisiMaks` = `Math.max(0, ...aktif.map(l => l.revisi_ke))`. `nomorPertama` = `nomor_sj` lembar aktif dengan `urutan` terkecil, atau `''`. **`revisiMaks` dikembalikan MENTAH (berbasis 0); jangan menambahkan 1 di sini** — badge dashboard membacanya sebagai "belum pernah direvisi" saat 0.
- `terbitanKe(revisiMaks)`: tolak bila bukan `Number.isInteger` atau `< 0`; kembalikan `revisiMaks + 1`. Hanya rekap yang memakainya.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `cd C:\Users\kassa\Documents\gudanghub-api; node --test test/nomor.test.mjs`
Expected: PASS, semua tes hijau.

- [ ] **Step 5: Kendali negatif mutan**

Ubah sementara `periodeDari` agar memakai UTC (hapus geseran 8 jam). Tes `'0127'` harus GAGAL. Kembalikan.

Ulangi untuk tiap mutan berikut; tiap mutan harus membuat tes bernama itu GAGAL,
dan setelah dikembalikan seluruh berkas harus hijau lagi:

| Mutan | Tes yang harus GAGAL |
|---|---|
| `labelRevisi` menerima `revisiKe >= 0` (bukan `>= 1`) | `labelRevisi hanya muncul kalau memang ada revisi` |
| `bagiLembar` memakai `maks = 15` | `bagiLembar memecah tepat 16 per lembar` |
| `bagiLembar` memakai `splice` sehingga larik masukan berubah | `bagiLembar tidak mengubah larik masukan` |
| `terbitanKe` mengembalikan `revisiMaks` apa adanya | `terbitanKe mengubah basis 0 menjadi terbitan ke-berapa` |
| `terbitanKe` mengembalikan `1` untuk nilai asing (bukan melempar) | `terbitanKe menolak nilai asing, tidak jatuh ke 1` |
| `ringkasLembar` menambahkan `+1` ke `revisiMaks` | `ringkasLembar menghitung dari lembar AKTIF saja` |

- [ ] **Step 6: Commit**

```powershell
git add src/lib/nomor.js test/nomor.test.mjs
git commit -F .tmp-pesan.txt
```

Isi `.tmp-pesan.txt`: `feat(nomor): fungsi murni penomoran surat jalan dan pemecahan lembar`

---

## Task 2: Skema, migrasi, dan kode toko cabang

**Files:**
- Create: `C:\Users\kassa\Documents\gudanghub-api\db\migrasi-fase4.sql`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\scripts\migrate.mjs:14`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\db\schema.sql` (tabel baru, dan hapus `pengiriman_revisi`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\app.js:416-449` (terima `kode_toko`/`nama_pelanggan`)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\skema.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 1 (`MAKS_ITEM_LEMBAR` tidak dipakai di sini).
- Produces: tabel `nomor_surat_jalan_urut`, `pengiriman_surat_jalan`, `pengiriman_surat_jalan_item`; kolom `cabang.kode_toko`, `cabang.nama_pelanggan`; kolom `lembar_id` pada `qr_token`, `pengiriman_cek`, `pengiriman_ttd`; kolom `pengiriman_revisi` hilang.

- [ ] **Step 1: Tulis DDL di `db/migrasi-fase4.sql`**

```sql
-- Fase 4: surat jalan dipecah per lembar.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE cabang ADD COLUMN IF NOT EXISTS kode_toko text NOT NULL DEFAULT '';
ALTER TABLE cabang ADD COLUMN IF NOT EXISTS nama_pelanggan text NOT NULL DEFAULT '';

UPDATE cabang SET kode_toko = 'ELT' WHERE id = 'CB001' AND kode_toko = '';
UPDATE cabang SET kode_toko = 'PM'  WHERE id = 'CB002' AND kode_toko = '';
UPDATE cabang SET kode_toko = 'TDM' WHERE id = 'CB003' AND kode_toko = '';
UPDATE cabang SET kode_toko = 'KEF' WHERE id = 'CB004' AND kode_toko = '';

-- `nama_pelanggan` adalah nama yang TERCETAK di surat jalan. Ia sengaja
-- dipisah dari `cabang.nama` karena `nama` di produksi memuat akhiran PIC
-- ("Toko Nasional Kitchen – Arfa") yang tidak boleh ikut ke kertas, dan
-- karena mengubah `nama` akan mengubah seluruh layar aplikasi.
-- Kolom `nama` TIDAK disentuh oleh migrasi ini.
UPDATE cabang SET nama_pelanggan = 'Toko Nasional Kitchen'
  WHERE id = 'CB001' AND nama_pelanggan = '';
UPDATE cabang SET nama_pelanggan = 'Toko Perabot Mama Oesapa'
  WHERE id = 'CB002' AND nama_pelanggan = '';
UPDATE cabang SET nama_pelanggan = 'Toko Perabot Mama TDM'
  WHERE id = 'CB003' AND nama_pelanggan = '';
UPDATE cabang SET nama_pelanggan = 'Toko Perabot Mama Kefamenanu'
  WHERE id = 'CB004' AND nama_pelanggan = '';

-- Cabang lain (termasuk cabang uji dan cabang baru) memakai `nama` apa adanya,
-- dibersihkan dari akhiran " – <PIC>" bila ada. Baris tanpa akhiran tidak
-- berubah. Ini cadangan, bukan pengganti: empat cabang di atas sudah diisi
-- eksplisit supaya hasilnya tidak bergantung pada tebakan pola.
UPDATE cabang
SET nama_pelanggan = btrim(regexp_replace(nama, '\s+[–—-]\s+.*$', ''))
WHERE nama_pelanggan = '' AND nama <> '';

CREATE TABLE IF NOT EXISTS nomor_surat_jalan_urut (
  periode  text PRIMARY KEY,
  terakhir integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pengiriman_surat_jalan (
  id               bigserial PRIMARY KEY,
  pengiriman_id    bigint NOT NULL REFERENCES pengiriman(id),
  urutan           integer NOT NULL,
  revisi_ke        integer NOT NULL DEFAULT 0,
  kode_toko        text NOT NULL DEFAULT '',
  nomor_urut       integer,
  periode          text NOT NULL DEFAULT '',
  nomor_sj         text NOT NULL,
  nomor_transaksi  text NOT NULL DEFAULT '',
  status           text NOT NULL DEFAULT 'AKTIF'
                   CHECK (status IN ('AKTIF','BATAL','HILANG')),
  alasan_batal     text NOT NULL DEFAULT '',
  dibatalkan_oleh  text NOT NULL DEFAULT '',
  dibatalkan_at    timestamptz,
  diterbitkan_oleh text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pengiriman_id, urutan, revisi_ke)
);

CREATE UNIQUE INDEX IF NOT EXISTS pengiriman_surat_jalan_satu_aktif
  ON pengiriman_surat_jalan (pengiriman_id, urutan)
  WHERE status = 'AKTIF';

CREATE UNIQUE INDEX IF NOT EXISTS pengiriman_surat_jalan_nomor_unik
  ON pengiriman_surat_jalan (periode, nomor_urut)
  WHERE nomor_urut IS NOT NULL;

CREATE TABLE IF NOT EXISTS pengiriman_surat_jalan_item (
  id            bigserial PRIMARY KEY,
  lembar_id     bigint NOT NULL REFERENCES pengiriman_surat_jalan(id) ON DELETE CASCADE,
  order_item_id bigint NOT NULL REFERENCES order_items(id),
  urutan_baris  integer NOT NULL,
  UNIQUE (lembar_id, order_item_id)
);

-- Pindahkan dokumen lama. Setiap pengiriman hanya punya satu dokumen AKTIF,
-- jadi urutan=1 untuk semuanya; revisi lama menjadi riwayat BATAL.
INSERT INTO pengiriman_surat_jalan
  (pengiriman_id, urutan, revisi_ke, kode_toko, nomor_sj, nomor_transaksi,
   status, alasan_batal, dibatalkan_oleh, dibatalkan_at, diterbitkan_oleh, created_at)
SELECT r.pengiriman_id, 1, GREATEST(r.revisi_ke - 1, 0),
       COALESCE(c.kode_toko, ''),
       r.nomor_sj, r.nomor_sj,
       r.status, r.alasan_batal, r.dibatalkan_oleh, r.dibatalkan_at,
       r.diterbitkan_oleh, r.created_at
FROM pengiriman_revisi r
JOIN pengiriman p ON p.id = r.pengiriman_id
JOIN orders o ON o.id = p.order_id
JOIN cabang c ON c.id = o.cabang_id
WHERE NOT EXISTS (
  SELECT 1 FROM pengiriman_surat_jalan s
  WHERE s.pengiriman_id = r.pengiriman_id
    AND s.urutan = 1
    AND s.revisi_ke = GREATEST(r.revisi_ke - 1, 0)
);

INSERT INTO pengiriman_surat_jalan_item (lembar_id, order_item_id, urutan_baris)
SELECT s.id, oi.id, ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY oi.id)
FROM pengiriman_surat_jalan s
JOIN pengiriman p ON p.id = s.pengiriman_id
JOIN order_items oi ON oi.order_id = p.order_id AND oi.item_status <> 'DELETED'
WHERE NOT EXISTS (
  SELECT 1 FROM pengiriman_surat_jalan_item x
  WHERE x.lembar_id = s.id AND x.order_item_id = oi.id
);

ALTER TABLE pengiriman_cek ADD COLUMN IF NOT EXISTS lembar_id bigint
  REFERENCES pengiriman_surat_jalan(id);

UPDATE pengiriman_cek pc
SET lembar_id = r.id
FROM pengiriman_revisi lr
JOIN pengiriman_surat_jalan r
  ON r.pengiriman_id = lr.pengiriman_id
 AND r.urutan = 1
 AND r.revisi_ke = GREATEST(lr.revisi_ke - 1, 0)
WHERE pc.revisi_id = lr.id AND pc.lembar_id IS NULL;

UPDATE pengiriman_cek pc
SET lembar_id = s.id
FROM pengiriman_surat_jalan s
WHERE pc.lembar_id IS NULL
  AND pc.pengiriman_id = s.pengiriman_id
  AND s.status = 'AKTIF';

ALTER TABLE pengiriman_cek DROP COLUMN IF EXISTS revisi_id;

ALTER TABLE pengiriman_ttd ADD COLUMN IF NOT EXISTS lembar_id bigint
  REFERENCES pengiriman_surat_jalan(id);

UPDATE pengiriman_ttd t
SET lembar_id = s.id
FROM pengiriman_surat_jalan s
WHERE t.lembar_id IS NULL
  AND t.pengiriman_id = s.pengiriman_id
  AND s.status = 'AKTIF';

ALTER TABLE pengiriman_ttd DROP CONSTRAINT IF EXISTS pengiriman_ttd_pengiriman_id_peran_key;
CREATE UNIQUE INDEX IF NOT EXISTS pengiriman_ttd_lembar_peran
  ON pengiriman_ttd (lembar_id, peran)
  WHERE lembar_id IS NOT NULL;

ALTER TABLE qr_token ADD COLUMN IF NOT EXISTS lembar_id bigint
  REFERENCES pengiriman_surat_jalan(id);

UPDATE qr_token q
SET lembar_id = s.id
FROM pengiriman_surat_jalan s
WHERE q.lembar_id IS NULL
  AND q.pengiriman_id = s.pengiriman_id
  AND s.status = 'AKTIF';

CREATE UNIQUE INDEX IF NOT EXISTS qr_token_satu_hidup_per_lembar
  ON qr_token (lembar_id)
  WHERE dipakai_at IS NULL AND lembar_id IS NOT NULL;

DROP TABLE IF EXISTS pengiriman_revisi;
```

- [ ] **Step 2: Daftarkan berkas migrasi**

Di `scripts/migrate.mjs`, ubah daftar `berkas` menjadi:

```js
const berkas = ['schema.sql', 'migrasi-fase1.sql', 'migrasi-fase2.sql', 'migrasi-fase3.sql', 'migrasi-fase4.sql'];
```

- [ ] **Step 3: Perbarui `db/schema.sql` untuk instalasi baru**

- Hapus blok `CREATE TABLE IF NOT EXISTS pengiriman_revisi (...)`.
- Tambahkan DDL tabel baru dari Step 1 (tanpa bagian `UPDATE`/`INSERT ... SELECT` data lama, karena instalasi baru tidak punya data lama), dan kolom `lembar_id` langsung di definisi `pengiriman_cek`, `pengiriman_ttd`, `qr_token`.
- `pengiriman_ttd` pada instalasi baru: `UNIQUE (lembar_id, peran)`.
- `qr_token` pada instalasi baru: indeks unik parsial `(lembar_id) WHERE dipakai_at IS NULL AND lembar_id IS NOT NULL`.

- [ ] **Step 4: Terima `kode_toko` dan `nama_pelanggan` di rute cabang**

`src/app.js:416-449` sudah punya `POST /cabang` dan `PATCH /cabang/:id`
(admin). Tambahkan dua kolom baru ke keduanya:

- `POST /cabang`: `INSERT INTO cabang (id, nama, pic, telepon, alamat, kode_toko, nama_pelanggan)`
  dengan `kode_toko` di-`trim()` lalu di-`toUpperCase()`, `nama_pelanggan`
  di-`trim()`. `RETURNING` ikut mengembalikan keduanya.
- `PATCH /cabang/:id`: sertakan `kode_toko` dan `nama_pelanggan` di `SET`,
  dengan normalisasi yang sama. Field yang tidak dikirim (`undefined`) TIDAK
  boleh menimpa nilai lama — pakai pola `COALESCE` yang sudah dipakai kolom
  lain di rute itu, atau lewati kolom tersebut dari `SET`.
- `GET /cabang`: tambahkan `kode_toko, nama_pelanggan` ke `SELECT` supaya
  halaman Kelola Cabang bisa menampilkannya.

Tambahkan ke `test/skema.test.mjs` (teks sumber, bukan DB). Berkas itu sudah punya
`root` dan `baca(nama)`; pakai `readFileSync` yang sudah diimpor di baris 15:

```js
test('rute cabang menerima kode_toko dan nama_pelanggan', () => {
  const src = readFileSync(join(root, 'src', 'app.js'), 'utf8');
  const post = src.slice(src.indexOf("app.post('/cabang'"), src.indexOf("app.patch('/cabang/:id'"));
  assert.match(post, /kode_toko/, 'POST /cabang harus menulis kode_toko');
  assert.match(post, /nama_pelanggan/, 'POST /cabang harus menulis nama_pelanggan');
  const patch = src.slice(src.indexOf("app.patch('/cabang/:id'"), src.indexOf("app.delete('/cabang/:id'"));
  assert.match(patch, /kode_toko/);
  assert.match(patch, /nama_pelanggan/);
  const get = src.slice(src.indexOf("app.get('/cabang'"), src.indexOf('// ORDERS'));
  assert.match(get, /kode_toko/);
  assert.match(get, /nama_pelanggan/);
});
```

Tes ini **tidak** memastikan perilakunya benar; ia hanya menjaga agar kolomnya
tidak terlupa. Perilaku sebenarnya diuji di Task 3 lewat `terbitkan` yang
membaca `cabang.kode_toko`.

- [ ] **Step 5: Perluas `test/skema.test.mjs`**

Berkas itu sudah punya `baca(nama)`, `tanpaKomentar`, `ambilTabel`, `normal`.
Pakai helper itu — jangan menulis pembaca SQL kedua.

```js
test('pengiriman_surat_jalan menerima status HILANG', () => {
  const t = ambilTabel(baca('schema.sql')).get('pengiriman_surat_jalan');
  assert.ok(t, 'tabel pengiriman_surat_jalan harus ada di schema.sql');
  for (const s of ['AKTIF', 'BATAL', 'HILANG']) {
    assert.match(normal(t), new RegExp(`'${s}'`), `status ${s} harus diizinkan`);
  }
});

test('pengiriman_revisi sudah tidak ada di schema.sql', () => {
  assert.equal(ambilTabel(baca('schema.sql')).has('pengiriman_revisi'), false);
  assert.equal(/CREATE TABLE[^;]*pengiriman_revisi/i.test(tanpaKomentar(baca('schema.sql'))), false);
});

test('cek, ttd, dan qr_token menunjuk lembar_id', () => {
  const tabel = ambilTabel(baca('schema.sql'));
  for (const nama of ['pengiriman_cek', 'pengiriman_ttd', 'qr_token']) {
    assert.match(normal(tabel.get(nama)), /lembar_id/, `${nama} harus punya lembar_id`);
  }
});

test('pengiriman_ttd unik per lembar, bukan per pengiriman', () => {
  const isi = normal(baca('schema.sql'));
  assert.match(isi, /UNIQUE \(lembar_id, peran\)/);
  assert.equal(/UNIQUE \(pengiriman_id, peran\)/.test(isi), false);
});

test('migrasi memuat drop tabel lama dan kode toko empat cabang', () => {
  const mig = tanpaKomentar(baca('migrasi-fase4.sql'));
  assert.match(mig, /DROP TABLE IF EXISTS pengiriman_revisi/);
  for (const [id, kode] of [['CB001', 'ELT'], ['CB002', 'PM'], ['CB003', 'TDM'], ['CB004', 'KEF']]) {
    assert.match(mig, new RegExp(`'${id}'[^;]*'${kode}'`, 'i'), `${id} harus mendapat ${kode}`);
  }
});

test('nama pelanggan cetak bersih dari akhiran PIC', () => {
  const mig = tanpaKomentar(baca('migrasi-fase4.sql'));
  // CB001 wajib diisi eksplisit; kalau jatuh ke pola "= nama", hasilnya
  // "Toko Nasional Kitchen - Arfa" dan akhiran PIC ikut tercetak.
  assert.match(mig, /SET nama_pelanggan = 'Toko Nasional Kitchen'/);
  assert.equal(/SET nama = 'Toko Nasional Kitchen'/.test(mig), false,
    'kolom nama TIDAK boleh diubah - ia dipakai seluruh layar aplikasi');
});
```

- [ ] **Step 6: Jalankan tes skema**

Run: `cd C:\Users\kassa\Documents\gudanghub-api; node --test test/skema.test.mjs`
Expected: PASS.

- [ ] **Step 7: Terapkan migrasi ke database uji**

Run: `cd C:\Users\kassa\Documents\gudanghub-api; npm run migrate`
Expected: `Berkas migrasi-fase4.sql diterapkan.` lalu `Migrasi selesai`. Jalankan DUA KALI — jalan kedua harus tetap sukses (idempoten).

- [ ] **Step 8: Kendali negatif mutan dan kendali positif data**

Jalankan tiap mutan berikut, pastikan tes yang disebut GAGAL, lalu kembalikan:

| Mutan | Tes yang harus GAGAL |
|---|---|
| Hapus `nama_pelanggan` dari `POST /cabang` | `rute cabang menerima kode_toko dan nama_pelanggan` |
| Hapus `DROP TABLE IF EXISTS pengiriman_revisi` | `pengiriman_revisi sudah tidak ada di schema.sql` |
| Ubah `CHECK (status IN (...))` agar tanpa `HILANG` | `pengiriman_surat_jalan menerima status HILANG` |
| Ganti `UPDATE cabang SET nama_pelanggan = 'Toko Nasional Kitchen'` menjadi `= nama` | `nama pelanggan cetak bersih dari akhiran PIC` |
| Kembalikan `UNIQUE (pengiriman_id, peran)` pada `pengiriman_ttd` | `pengiriman_ttd unik per lembar, bukan per pengiriman` |

**Kendali POSITIF pada data nyata** (dijalankan sekali sesudah migrasi, lewat
`node -e` atau skrip sementara; jangan di-commit):

```js
const [c] = await sql`SELECT nama, nama_pelanggan, kode_toko FROM cabang WHERE id = 'CB001'`;
assert.equal(c.nama, 'Toko Nasional Kitchen – Arfa');   // nama TIDAK berubah
assert.equal(c.nama_pelanggan, 'Toko Nasional Kitchen'); // cetak bersih dari PIC
assert.equal(c.kode_toko, 'ELT');
```

Kalau asersi pertama gagal, migrasi telah merusak data dan harus diperbaiki
sebelum lanjut. Ini kendali positif yang membuktikan `nama` memang tidak
disentuh — bukan sekadar "migrasi selesai tanpa galat".

- [ ] **Step 9: Commit**

```powershell
git add db/migrasi-fase4.sql db/schema.sql scripts/migrate.mjs src/app.js test/skema.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(db): tabel surat jalan per lembar, penghitung nomor global, kode toko cabang`

---

## Task 3: Penerbitan lembar — satu jalur tulis

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:1218-1379` (ganti `terbitkanRevisi` dengan `terbitkanLembar`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:1762-1874` (rute `terbitkan`, `terbitkan-revisi`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:1886-1954` (`batal-dokumen`)
- Create: route `POST /:orderId/terbitkan-lembar`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:59,77-118` (hapus `PREFIX_DOKUMEN`, `buatNomorDokumen`)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\surat-jalan-lembar-db.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`periodeDari`, `susunNomor`, `bagiLembar`, `MAKS_ITEM_LEMBAR`), Task 2 (tabel).
- Produces:
  - `async terbitkanLembar(sql, { orderId, pengguna, body, lembarIds }) -> { lembar: LembarTerbit[], menggantikan: object[] }` dengan `LembarTerbit = { id, urutan, revisiKe, kodeToko, nomorSj, nomorTransaksi, periode, qr: { token, expiresAt, cabangTujuan }, item: Array<{ orderItemId, urutanBaris }> }`
  - `async ambilNomorUrut(sql, periode, jumlah) -> number[]`
  - `async ambilLembarAktif(sql, pengirimanId) -> row[]`
  - Rute `POST /pengiriman/:orderId/terbitkan-lembar` → `{ data: null, lembar: LembarTerbit[] }`
  - `POST /pengiriman/:orderId/terbitkan` → `{ data: LembarTerbit[0], lembar: LembarTerbit[] }`
  - `POST /pengiriman/:orderId/terbitkan-revisi` → `{ data: null, lembar: LembarTerbit[] }`

- [ ] **Step 1: Tulis tes DB yang gagal**

Berkas `test/surat-jalan-lembar-db.test.mjs`. Ikuti pola **persis**
`test/pengiriman-buka-kembali-db.test.mjs`: `import 'dotenv/config'`, `postgres(...)`,
`randomBytes`+`scryptSync` untuk hash password, `SignJWT` dari `jose`, dan
`new Hono().basePath('/api')` yang hanya memasang `pengirimanRoutes`. Berkas itu
juga memberi contoh `bersihkan()`, `siapkan()`, `kirim(siapa, path, metode, body)`,
dan `statusDb()`.

Helper yang WAJIB ditulis di berkas ini sebelum tes pertama (jangan mengandalkan
helper dari berkas tes lain — tiap berkas tes berdiri sendiri):

| Helper | Tugas |
|---|---|
| `bersihkan()` | hapus `pengiriman_surat_jalan_item`, `pengiriman_surat_jalan`, `pengiriman_cek`, `pengiriman_ttd`, `qr_token`, `pengiriman_foto`, `order_kejadian`, `koreksi_stok`, `pengiriman`, `order_items`, `orders`, `users`, `cabang` untuk kode uji |
| `siapkanCabang()` | sisipkan `CB001`..`CB004` (kode uji berprefix `__UJI_SJ_` TIDAK dipakai — tes ini butuh kode toko nyata) beserta `kode_toko` dan `nama_pelanggan`; hapus di `after` |
| `buatOrder({ cabang, jumlahItem, status })` | sisipkan `orders` + `jumlahItem` baris `order_items` (qty 1, harga 1000), kembalikan `{ id }` |
| `terbitkan(orderId, dataTruk)` | `POST /pengiriman/:id/terbitkan` sebagai admin |
| `terbitkanLembar(orderId, body)` | `POST /pengiriman/:id/terbitkan-lembar` sebagai admin |
| `cekChecker(orderId, body)` | `POST /pengiriman/:id/cek-checker` sebagai checker |
| `setStatus(orderId, status)` | `UPDATE orders SET status = ...` langsung (menyiapkan keadaan awal, bukan menguji transisi) |
| `ambilLembar(orderId)` | `SELECT * FROM pengiriman_surat_jalan` milik order itu |
| `ambilPengiriman(orderId)` | `SELECT * FROM pengiriman WHERE order_id = ...` |
| `statusOrder(orderId)` | `SELECT status FROM orders WHERE id = ...` |

Nomor order uji memakai prefix unik (mis. `__UJI_SJ_<n>__`) supaya
`bersihkan()` tidak menyentuh data lain.

Tes yang ditulis di task ini:

```js
// Order 40 item -> 3 lembar 16/16/8, nomor berurutan
test('terbitkan memecah 40 item menjadi 3 lembar 16/16/8', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const r = await terbitkan(order.id, { truk: 'T1', plat: 'B1', supir: 'S', jumlahKoli: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.lembar.length, 3);
  const jumlah = r.body.lembar.map((l) => l.item.length);
  assert.deepEqual(jumlah, [16, 16, 8]);
  // nomor berurutan tanpa lompatan
  const urut = r.body.lembar.map((l) => Number(l.nomorTransaksi.split('-')[0]));
  assert.deepEqual(urut, [urut[0], urut[0] + 1, urut[0] + 2]);
  assert.match(r.body.lembar[0].nomorSj, /^ELT \d{6}-\d{4}$/);
});

test('item persis 16 tetap satu lembar, 17 menjadi dua', async () => {
  const a = await buatOrder({ cabang: 'CB001', jumlahItem: 16, status: 'PREPARED' });
  assert.equal((await terbitkan(a.id, dataTruk)).body.lembar.length, 1);
  const b = await buatOrder({ cabang: 'CB001', jumlahItem: 17, status: 'PREPARED' });
  assert.equal((await terbitkan(b.id, dataTruk)).body.lembar.length, 2);
});

test('nomor urut global lintas cabang, hanya kode toko berganti', async () => {
  const a = await buatOrder({ cabang: 'CB001', jumlahItem: 3, status: 'PREPARED' });
  const b = await buatOrder({ cabang: 'CB002', jumlahItem: 3, status: 'PREPARED' });
  const ra = await terbitkan(a.id, dataTruk);
  const rb = await terbitkan(b.id, dataTruk);
  const ua = Number(ra.body.lembar[0].nomorTransaksi.split('-')[0]);
  const ub = Number(rb.body.lembar[0].nomorTransaksi.split('-')[0]);
  assert.equal(ub, ua + 1);
  assert.match(ra.body.lembar[0].nomorSj, /^ELT /);
  assert.match(rb.body.lembar[0].nomorSj, /^PM /);
});

test('dua cabang menerbitkan serentak tidak mendapat nomor kembar', async () => {
  // Kendali NEGATIF untuk Review Focus 2. Penghitung diambil dalam satu
  // pernyataan, jadi 6 permintaan serentak harus menghasilkan 6 nomor berbeda.
  const order = [];
  for (let i = 0; i < 6; i++) {
    order.push(await buatOrder({ cabang: i % 2 === 0 ? 'CB001' : 'CB002', jumlahItem: 2, status: 'PREPARED' }));
  }
  const hasil = await Promise.all(order.map((o) => terbitkan(o.id, dataTruk)));
  for (const r of hasil) assert.equal(r.status, 200);
  const nomor = hasil.map((r) => r.body.lembar[0].nomorTransaksi);
  assert.equal(new Set(nomor).size, 6, 'nomor transaksi tidak boleh kembar');
  const urut = nomor.map((n) => Number(n.split('-')[0])).sort((a, b) => a - b);
  for (let i = 1; i < urut.length; i++) {
    assert.equal(urut[i], urut[i - 1] + 1, 'nomor harus berurutan tanpa lompatan');
  }
  // kode toko mengikuti cabang masing-masing, bukan cabang pertama
  assert.match(hasil[0].body.lembar[0].nomorSj, /^ELT /);
  assert.match(hasil[1].body.lembar[0].nomorSj, /^PM /);
});

test('terbitkan dari REVISI_DOKUMEN ditolak, jalurnya terbitkan-lembar', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'REVISI_DOKUMEN' });
  const r = await terbitkan(order.id, dataTruk);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /terbitkan-lembar/);
});

test('terbitkan-lembar hanya mengganti lembar yang dipilih', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const awal = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  const r = await terbitkanLembar(order.id, { lembarId: [awal[1].id] });
  assert.equal(r.status, 200);
  assert.equal(r.body.lembar.length, 1);
  const sesudah = await ambilLembar(order.id);
  const aktif = sesudah.filter((l) => l.status === 'AKTIF');
  assert.equal(aktif.length, 3);
  assert.equal(aktif.find((l) => l.urutan === 1).nomor_sj, awal[0].nomorSj);
  assert.equal(aktif.find((l) => l.urutan === 3).nomor_sj, awal[2].nomorSj);
  assert.notEqual(aktif.find((l) => l.urutan === 2).nomor_sj, awal[1].nomorSj);
  assert.equal(aktif.find((l) => l.urutan === 2).revisi_ke, 1);
  assert.equal(aktif.find((l) => l.urutan === 1).revisi_ke, 0);
});

test('terbitkan-lembar tanpa data truk tidak mengubah data truk', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  await terbitkan(order.id, { truk: 'Truk Lama', plat: 'B 1', supir: 'Budi', jumlahKoli: 2 });
  await setStatus(order.id, 'REVISI_DOKUMEN');
  const r = await terbitkanLembar(order.id, { lembarId: [1] }); // tanpa field truk
  assert.equal(r.status, 200);
  const p = await ambilPengiriman(order.id);
  assert.equal(p.truk, 'Truk Lama');
  assert.equal(p.supir, 'Budi');
});

test('terbitkan-lembar dengan truk kosong ditolak dan data lama utuh', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  await terbitkan(order.id, { truk: 'Truk Lama', plat: 'B 1', supir: 'Budi', jumlahKoli: 2 });
  await setStatus(order.id, 'REVISI_DOKUMEN');
  const r = await terbitkanLembar(order.id, { lembarId: [1], truk: '', plat: '', supir: '', jumlahKoli: 0 });
  assert.equal(r.status, 400);
  const p = await ambilPengiriman(order.id);
  assert.equal(p.truk, 'Truk Lama');
});

test('cabang tanpa kode toko ditolak dengan pesan yang terbaca', async () => {
  await sql`UPDATE cabang SET kode_toko = '' WHERE id = 'CB003'`;
  const order = await buatOrder({ cabang: 'CB003', jumlahItem: 2, status: 'PREPARED' });
  const r = await terbitkan(order.id, dataTruk);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /kode toko/i);
  assert.match(r.body.error, /CB003/);
  await sql`UPDATE cabang SET kode_toko = 'TDM' WHERE id = 'CB003'`;
});

test('terbitkan-lembar menolak lembar milik order lain', async () => {
  const a = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const b = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const la = (await terbitkan(a.id, dataTruk)).body.lembar;
  await terbitkan(b.id, dataTruk);
  await setStatus(b.id, 'REVISI_DOKUMEN');
  const r = await terbitkanLembar(b.id, { lembarId: [la[0].id] });
  assert.equal(r.status, 400);
});

test('terbitkan-lembar dari ISSUED (salah cetak) tidak memindahkan status', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const awal = (await terbitkan(order.id, dataTruk)).body.lembar;
  // status sekarang ISSUED; jangan diperiksa dulu, ini kasus "kertas rusak"
  const r = await terbitkanLembar(order.id, { lembarId: [awal[0].id] });
  assert.equal(r.status, 200);
  assert.equal(await statusOrder(order.id), 'ISSUED');
  const aktif = (await ambilLembar(order.id)).filter((l) => l.status === 'AKTIF');
  assert.equal(aktif.length, 3);
  assert.notEqual(aktif.find((l) => l.urutan === 1).nomor_sj, awal[0].nomorSj);
  assert.equal(aktif.find((l) => l.urutan === 1).revisi_ke, 1);
  assert.equal(aktif.find((l) => l.urutan === 2).nomor_sj, awal[1].nomorSj);
});

test('nomor yang sudah dibatalkan tidak dipakai ulang', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const awal = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  const baru = (await terbitkanLembar(order.id, { lembarId: [awal[1].id] })).body.lembar;
  const semuaNomor = [...awal.map((l) => l.nomorTransaksi), ...baru.map((l) => l.nomorTransaksi)];
  assert.equal(new Set(semuaNomor).size, semuaNomor.length, 'nomor kertas yang sudah tercetak tidak boleh dipakai lagi');
  const urutBaru = Number(baru[0].nomorTransaksi.split('-')[0]);
  const urutTerbesar = Math.max(...awal.map((l) => Number(l.nomorTransaksi.split('-')[0])));
  assert.ok(urutBaru > urutTerbesar, 'nomor baru harus sesudah seluruh nomor yang pernah terbit');
});

test('penghitung nomor reset saat periode berganti', async () => {
  // Menguji perilaku tabel penghitung, bukan jam dinding: periode adalah kunci
  // primer, jadi periode baru wajib mulai dari 1 tanpa menyentuh periode lama.
  const periodeLama = '1126';
  await sql`
    INSERT INTO nomor_surat_jalan_urut (periode, terakhir) VALUES (${periodeLama}, 41)
    ON CONFLICT (periode) DO UPDATE SET terakhir = 41`;
  const nomor = await ambilNomorUrut(sql, '1226', 2);
  assert.deepEqual(nomor, [1, 2], 'periode baru harus mulai dari 1, bukan melanjutkan 42');
  const nomorLagi = await ambilNomorUrut(sql, '1226', 3);
  assert.deepEqual(nomorLagi, [3, 4, 5]);
  const lama = await sql`SELECT terakhir FROM nomor_surat_jalan_urut WHERE periode = ${periodeLama}`;
  assert.equal(lama[0].terakhir, 41, 'periode lama tidak boleh tersentuh');
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: FAIL — tabel `pengiriman_surat_jalan` ada tetapi `lembar` tidak dikembalikan rute.

- [ ] **Step 3: Hapus penomoran lama**

Hapus `PREFIX_DOKUMEN` (baris 59) dan seluruh fungsi `buatNomorDokumen` (baris 66-118). Hapus semua pemanggilan `buatNomorDokumen` — `nomor_faktur` tidak lagi dibuat.

- [ ] **Step 4: Implementasikan `ambilNomorUrut` dan `terbitkanLembar`**

`ambilNomorUrut(sql, periode, jumlah)`: satu pernyataan `INSERT ... ON CONFLICT DO UPDATE SET terakhir = nomor_surat_jalan_urut.terakhir + $jumlah RETURNING terakhir`; kembalikan `Array.from({length: jumlah}, (_, i) => akhir - jumlah + 1 + i)`.

`terbitkanLembar(sql, { orderId, pengguna, body, lembarIds })` — WAJIB dipanggil di dalam transaksi yang sudah mengunci baris order:

1. `pengirimanId = await pastikanPengiriman(sql, orderId)`.
2. Baca order + cabang: `kode_toko`, `nama_pelanggan`, `cabang_id`, `catatan`. Bila `kode_toko` kosong → lempar `BatalkanTransisi({ kode: 409, pesan: 'Kode toko cabang <ID> belum diisi. Lengkapi kode toko cabang sebelum menerbitkan surat jalan.' })`.
3. Bila `body` memuat salah satu dari `truk/plat/supir/jumlahKoli` (bukan `undefined`), jalankan `validasiDataTruk(body)`; bila ada salah → `BatalkanTransisi({ kode: 400, pesan: salah.join(' ') })`. Lalu `UPDATE pengiriman SET ...`. Bila tidak ada field truk sama sekali, JANGAN sentuh baris `pengiriman`.
4. `aktif = await ambilLembarAktif(sql, pengirimanId)`.
5. Tentukan himpunan kerja:
   - `lembarIds` null/undefined → seluruh `aktif`.
   - `lembarIds` array → cocokkan tiap id ke `aktif`; id yang tidak ada atau bukan milik order → `BatalkanTransisi({ kode: 400, pesan: 'Lembar <id> bukan lembar aktif order ini.' })`. Array kosong → 400.
6. Bila `aktif` kosong (terbit pertama): `items = await ambilItemOrder(sql, orderId)`; `kelompok = bagiLembar(items)`; `nomor = await ambilNomorUrut(sql, periodeDari(sekarang), kelompok.length)`; lalu untuk tiap kelompok buat baris `pengiriman_surat_jalan` dengan `urutan = i+1`, `revisi_ke = 0`, nomor dari `susunNomor`, dan `pengiriman_surat_jalan_item` dari item kelompok itu (`urutan_baris = j+1`).
7. Bila `aktif` tidak kosong: untuk tiap lembar kerja → `UPDATE ... SET status='BATAL', alasan_batal=<sebab>, dibatalkan_oleh, dibatalkan_at=now()`; salin itemnya ke baris baru dengan `urutan` sama, `revisi_ke` lama + 1, nomor baru. Alasan batal: temuan checker lembar itu bila ada (`pengiriman_cek` tahap CHECKER `hasil <> 'SESUAI'`), selain itu `'Dokumen diterbitkan ulang oleh admin.'`.
8. Nomor untuk seluruh lembar kerja diambil dalam SATU panggilan `ambilNomorUrut` (bukan per lembar).
9. Untuk tiap lembar baru: matikan token lamanya (`UPDATE qr_token SET dipakai_at = now() WHERE lembar_id = <lembar lama> AND dipakai_at IS NULL`), buat token baru `buatTokenQr({ pengirimanId, cabangTujuan, dibuatOleh })`, `INSERT INTO qr_token (token, pengiriman_id, cabang_tujuan, expires_at, dibuat_oleh, lembar_id)`.
10. `catatKejadian` jenis `DOKUMEN_TERBIT` (atau `DOKUMEN_BATAL` untuk tiap lembar lama), dengan `detail.lembar = [{urutan, revisiKe, nomorSj}]`.
11. Kembalikan `{ lembar, menggantikan }`.

- [ ] **Step 5: Pasang rute**

- `POST /:orderId/terbitkan` — `auth(['admin'])`, `transisiStatus({ ke: 'ISSUED', sebelum: <tulis truk + validasiTerbitkan>, sesudah: <terbitkanLembar dengan lembarIds=null> })`. Balas `{ data: hasil.dataSesudah.lembar[0] ?? null, lembar: hasil.dataSesudah.lembar }`.
- `POST /:orderId/terbitkan-lembar` — `auth(['admin'])`, TANPA `transisiStatus`:
  - kunci order `FOR UPDATE`; 404 bila tidak ada; 403 bila `!bolehCabang`.
  - status sah: `REVISI_DOKUMEN` → setelah selesai `UPDATE orders SET status='ISSUED'`; `ISSUED` dan `CHECKED` → status dibiarkan; `PROBLEM` → status dibiarkan. Status lain → 409 dengan pesan yang menyebut status sebenarnya.
  - panggil `terbitkanLembar(sql, { ..., lembarIds: body.lembarId })`; balas `{ data: null, lembar }`.
- `POST /:orderId/terbitkan-revisi` — tetap hanya `PROBLEM`, panggil `terbitkanLembar` dengan `lembarIds = null`, balas `{ data: null, lembar }`.
- `POST /:orderId/batal-dokumen` — batalkan SELURUH lembar aktif (bukan memanggil `terbitkanLembar`), status `ISSUED → PREPARED` lewat `transisiStatus` seperti sekarang.

- [ ] **Step 6: Jalankan tes, pastikan lulus**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: PASS.

- [ ] **Step 7: Kendali negatif mutan**

- Ubah `MAKS_ITEM_LEMBAR` menjadi 15 sementara → tes 16/16/8 harus GAGAL.
- Ubah `ambilNomorUrut` agar memakai `SELECT max(nomor_urut)+1` (bukan penghitung) → tes "nomor yang sudah dibatalkan tidak dipakai ulang" harus GAGAL.
- Ubah `lembarIds` agar selalu diabaikan (selalu semua) → tes "hanya mengganti lembar yang dipilih" harus GAGAL.
- Hapus `ON CONFLICT (periode)` sehingga satu periode dipakai untuk semua bulan → tes "reset saat periode berganti" harus GAGAL.
- Biarkan `terbitkan-lembar` memindahkan status dari `ISSUED` → tes "salah cetak" harus GAGAL.

- [ ] **Step 8: Commit**

```powershell
git add src/routes/pengiriman.js test/surat-jalan-lembar-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(api): terbitkan surat jalan per lembar dengan nomor global`

---

## Task 4: Gembok berbasis lembar

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\lib\status.js:173-332,378-426`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:900-1029` (`hitungKonteks`)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\status.test.mjs` (perluas)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\pengiriman-gembok-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 2 (tabel).
- Produces: `hitungKonteks` mengembalikan `{ jumlahItem, jumlahLaporan, jumlahKeputusan, jumlahLembarAktif, jumlahLembarCekLengkap, jumlahLembarTerima, jumlahLembarTtdLengkap, lembarAktif, pengiriman, problemAt, fotoAda, selisihTerbuka }`. Field lama `jumlahCek`, `jumlahCekPenerima`, `jumlahTtd`, `revisiAktif` dihapus.

- [ ] **Step 1: Tulis tes murni yang gagal**

Tambahkan ke `test/status.test.mjs`:

```js
test('CHECKED lolos hanya bila semua lembar lengkap diperiksa', () => {
  assert.deepEqual(periksaGembok('CHECKED', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarCekLengkap: 3,
  }), []);
  const kurang = periksaGembok('CHECKED', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarCekLengkap: 2,
  });
  assert.equal(kurang.length, 1);
  assert.match(kurang[0], /2 dari 3 lembar/);
});

test('CHECKED menolak bila tidak ada lembar aktif', () => {
  const alasan = periksaGembok('CHECKED', {
    jumlahItem: 40, jumlahLembarAktif: 0, jumlahLembarCekLengkap: 0,
  });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /Belum ada surat jalan aktif/);
});

test('REVISI_DOKUMEN lolos walau belum semua lembar diperiksa', () => {
  // kendali POSITIF: temuan di satu lembar cukup
  assert.deepEqual(periksaGembok('REVISI_DOKUMEN', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarCekLengkap: 1, selisihTerbuka: 1,
  }), []);
});

test('REVISI_DOKUMEN menolak bila tidak ada selisih', () => {
  // kendali NEGATIF
  const alasan = periksaGembok('REVISI_DOKUMEN', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarCekLengkap: 3, selisihTerbuka: 0,
  });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /Tidak ada selisih/);
});

test('RECEIVED menolak bila baru sebagian lembar diterima', () => {
  const alasan = periksaGembok('RECEIVED', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarTerima: 2, jumlahLembarTtdLengkap: 3,
  });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /2 dari 3 lembar/);
});

test('RECEIVED menolak bila TTD belum lengkap di semua lembar', () => {
  const alasan = periksaGembok('RECEIVED', {
    jumlahItem: 40, jumlahLembarAktif: 3, jumlahLembarTerima: 3, jumlahLembarTtdLengkap: 2,
  });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /Tanda tangan/);
});

test('COMPLETED tetap menolak bila lembar aktif terbit sebelum PROBLEM', () => {
  const alasan = periksaGembok('COMPLETED', {
    selisihTerbuka: 0,
    problemAt: new Date('2026-12-12T10:00:00Z'),
    lembarAktif: { jumlah: 3, terbitTerakhir: new Date('2026-12-12T09:00:00Z') },
  });
  assert.equal(alasan.length, 1);
  assert.match(alasan[0], /dokumen LAMA/);
});

test('COMPLETED lolos bila lembar aktif terbit sesudah PROBLEM', () => {
  assert.deepEqual(periksaGembok('COMPLETED', {
    selisihTerbuka: 0,
    problemAt: new Date('2026-12-12T10:00:00Z'),
    lembarAktif: { jumlah: 3, terbitTerakhir: new Date('2026-12-12T11:00:00Z') },
  }), []);
});

test('COMPLETED menolak waktu terbit yang tidak terbaca', () => {
  const alasan = periksaGembok('COMPLETED', {
    selisihTerbuka: 0,
    problemAt: new Date('2026-12-12T10:00:00Z'),
    lembarAktif: { jumlah: 1, terbitTerakhir: 'bukan tanggal' },
  });
  assert.equal(alasan.length, 1);
});

test('COMPLETED tanpa problemAt tidak menuntut apa pun', () => {
  assert.deepEqual(periksaGembok('COMPLETED', { selisihTerbuka: 0, problemAt: null, lembarAktif: null }), []);
});
```

Tambahkan juga ke `test/pengiriman-gembok-db.test.mjs` (berkas DB; `periksaGembok`
murni tidak bisa membuktikan `hitungKonteks` membaca tabel dengan benar):

```js
test('lembar HILANG tidak dihitung sebagai lembar aktif', async () => {
  // Kendali NEGATIF untuk hitungKonteks. Kalau lembar HILANG ikut dihitung,
  // order yang satu lembarnya hilang akan menuntut pemeriksaan/penerimaan
  // lembar yang tidak ada lagi kertasnya - jalan buntu yang tidak bisa
  // diselesaikan siapa pun.
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  assert.equal(lembar.length, 3);
  const k0 = await hitungKonteks(sql, order.id);
  assert.equal(k0.jumlahLembarAktif, 3);
  assert.equal(k0.lembarAktif.jumlah, 3);

  await sql`
    UPDATE pengiriman_surat_jalan SET status = 'HILANG'
    WHERE id = ${lembar[2].id}`;
  const k1 = await hitungKonteks(sql, order.id);
  assert.equal(k1.jumlahLembarAktif, 2, 'lembar HILANG tidak boleh ikut dihitung');
  assert.equal(k1.lembarAktif.jumlah, 2);
});

test('lembar BATAL tidak dihitung sebagai lembar aktif', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await sql`
    UPDATE pengiriman_surat_jalan SET status = 'BATAL'
    WHERE id = ${lembar[0].id}`;
  const k = await hitungKonteks(sql, order.id);
  assert.equal(k.jumlahLembarAktif, 2);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test test/status.test.mjs`
Expected: FAIL — gembok masih memakai `jumlahCek`/`revisiAktif`.

- [ ] **Step 3: Ubah `periksaGembok` di `src/lib/status.js`**

- `CHECKED`: bila `keAngka(isi.jumlahLembarAktif) < 1` → `'Belum ada surat jalan aktif untuk diperiksa.'` dan berhenti. Selain itu `periksaHitungan(isi.jumlahLembarCekLengkap, isi.jumlahLembarAktif, (baru,total) => 'Pemeriksaan checker baru ' + baru + ' dari ' + total + ' lembar.', alasan)`.
- `REVISI_DOKUMEN`: bila tidak ada lembar aktif → `'Tidak ada surat jalan aktif yang bisa direvisi.'`; lalu `periksaAdaItem`; lalu `periksaSelisih(isi.selisihTerbuka, alasan)`. **Hapus** pemeriksaan kelengkapan pemeriksaan di sini.
- `RECEIVED`/`RECEIVED_ISSUE`: `periksaAdaItem`, lalu `periksaHitungan(jumlahLembarTerima, jumlahLembarAktif, 'Penerimaan baru X dari Y lembar.')`, lalu `periksaHitungan(jumlahLembarTtdLengkap, jumlahLembarAktif, 'Tanda tangan baru lengkap di X dari Y lembar.')`.
- `periksaRevisiSetelahProblem`: ganti `isi.revisiAktif` menjadi `isi.lembarAktif`; baca `isi.lembarAktif.terbitTerakhir`; pesan `'Order ini dibuka kembali dan belum punya surat jalan pengganti. Terbitkan surat jalan revisi baru sebelum menutup order.'` dan `'Surat jalan aktif masih dokumen LAMA dari sebelum order dibuka kembali. Terbitkan revisi baru sebagai penggantinya sebelum menutup order.'`.
- Perbarui typedef `GembokCtx`.

- [ ] **Step 4: Ubah `hitungKonteks`**

Ganti tiga query hitungan menjadi hitungan per lembar. Bentuk yang dipakai untuk ketiganya:

```sql
SELECT count(*)::int AS jumlah FROM (
  SELECT l.id FROM pengiriman_surat_jalan l
  WHERE l.pengiriman_id = ${pengirimanId} AND l.status = 'AKTIF'
    AND (SELECT count(*) FROM pengiriman_surat_jalan_item li WHERE li.lembar_id = l.id)
      <= (SELECT count(DISTINCT pc.order_item_id) FROM pengiriman_cek pc
          WHERE pc.lembar_id = l.id AND pc.tahap = ${tahap})
) t
```

untuk `tahap = 'CHECKER'` dan `tahap = 'PENERIMA'`. Untuk TTD:

```sql
SELECT count(*)::int AS jumlah FROM (
  SELECT l.id FROM pengiriman_surat_jalan l
  WHERE l.pengiriman_id = ${pengirimanId} AND l.status = 'AKTIF'
    AND (SELECT count(*) FROM pengiriman_ttd t WHERE t.lembar_id = l.id) >= ${JUMLAH_TTD_WAJIB}
) t
```

`lembarAktif` = `{ jumlah, terbitTerakhir }` dari `SELECT count(*)::int AS jumlah, max(created_at) AS terbit FROM pengiriman_surat_jalan WHERE pengiriman_id = $1 AND status = 'AKTIF'`; `null` bila `jumlah === 0`.

`selisihTerbuka`: ganti `pc.revisi_id IS NOT DISTINCT FROM ...` menjadi `pc.lembar_id IN (SELECT id FROM pengiriman_surat_jalan WHERE pengiriman_id = $1 AND status = 'AKTIF')`.

Hapus field `jumlahCek`, `jumlahCekPenerima`, `jumlahTtd`, `revisiAktif` dari objek kembalian.

- [ ] **Step 5: Jalankan tes**

Run: `node --test test/status.test.mjs`
Expected: PASS.

- [ ] **Step 6: Kendali negatif mutan**

- Balik `periksaHitungan(jumlahLembarCekLengkap, jumlahLembarAktif)` menjadi `>` → tes "2 dari 3" harus GAGAL.
- Hapus `periksaSelisih` dari `REVISI_DOKUMEN` → tes kendali negatif harus GAGAL.
- Ubah `terbitTerakhir` agar memakai `min(created_at)` → tes "dokumen LAMA" harus GAGAL.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/status.js src/routes/pengiriman.js test/status.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(status): gembok memakai hitungan per lembar`

---

## Task 5: Pemeriksaan checker per lembar

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:730-900` (`validasiCek`, `tentukanTujuanCek`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:1635-1746` (rute `cek-checker`)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\surat-jalan-lembar-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 3 (`ambilLembarAktif`), Task 4 (`hitungKonteks`).
- Produces:
  - `validasiCekLembar(baris, itemLembar) -> { ok: boolean, pesan?: string, baris?: BarisCek[] }` — sama seperti `validasiCek` tetapi menuntut himpunan `orderItemId` **tepat sama** dengan item lembar.
  - `tentukanTujuanCekLembar({ adaTemuan, semuaLembarLengkap }) -> 'CHECKED' | 'REVISI_DOKUMEN' | null`
  - `async tulisCekChecker(sql, { pengirimanId, lembarId, pengguna, baris })`
  - Rute `POST /:orderId/cek-checker` body `{ lembarId, baris[] }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
test('memeriksa satu lembar tidak memindahkan status', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const r = await cekChecker(order.id, {
    lembarId: lembar[0].id,
    baris: lembar[0].item.map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' })),
  });
  assert.equal(r.status, 200);
  assert.equal(await statusOrder(order.id), 'ISSUED');
});

test('memeriksa semua lembar sesuai memindahkan status ke CHECKED', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  for (const l of lembar) {
    await cekChecker(order.id, { lembarId: l.id, baris: l.item.map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' })) });
  }
  assert.equal(await statusOrder(order.id), 'CHECKED');
});

test('temuan di satu lembar langsung membuka revisi tanpa menunggu lembar lain', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const baris = lembar[1].item.map((it, i) => ({
    orderItemId: it.orderItemId,
    hasil: i === 0 ? 'KURANG_LEBIH' : 'SESUAI',
    qtyNyata: i === 0 ? 1 : undefined,
  }));
  const r = await cekChecker(order.id, { lembarId: lembar[1].id, baris });
  assert.equal(r.status, 200);
  assert.equal(await statusOrder(order.id), 'REVISI_DOKUMEN');
});

test('memeriksa 15 dari 16 item ditolak', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const r = await cekChecker(order.id, {
    lembarId: lembar[0].id,
    baris: lembar[0].item.slice(0, 15).map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' })),
  });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /16/);
});

test('memeriksa dengan item lembar lain ditolak', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const r = await cekChecker(order.id, {
    lembarId: lembar[0].id,
    baris: [...lembar[0].item.slice(1), lembar[1].item[0]].map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' })),
  });
  assert.equal(r.status, 400);
});

test('pemeriksaan ulang lembar yang sama mengganti baris, bukan menumpuk', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const baris = lembar[0].item.map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' }));
  await cekChecker(order.id, { lembarId: lembar[0].id, baris });
  await cekChecker(order.id, { lembarId: lembar[0].id, baris });
  const jumlah = await sql`
    SELECT count(*)::int AS n FROM pengiriman_cek
    WHERE lembar_id = ${lembar[0].id} AND tahap = 'CHECKER'`;
  assert.equal(jumlah[0].n, lembar[0].item.length);
});

test('memeriksa lembar yang sudah BATAL ditolak', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  await terbitkanLembar(order.id, { lembarId: [lembar[0].id] });
  const r = await cekChecker(order.id, {
    lembarId: lembar[0].id,
    baris: lembar[0].item.map((it) => ({ orderItemId: it.orderItemId, hasil: 'SESUAI' })),
  });
  assert.equal(r.status, 409);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasikan**

`validasiCekLembar(baris, itemLembar)`: panggil `validasiCek` yang sudah ada untuk validasi per baris (hasil sah, qty nyata wajib untuk KURANG_LEBIH, catatan + foto wajib untuk SALAH_BARANG), lalu tambahan:
- himpunan `orderItemId` kiriman harus **sama persis** dengan himpunan id item lembar; kurang/lebih → `{ ok: false, pesan: 'Lembar ini memuat N item. Periksa seluruh N item sebelum menyelesaikan, bukan M.' }`.
- `qtySurat` diambil dari `order_items.qty` (server), bukan dari kiriman klien.

`tentukanTujuanCekLembar({ adaTemuan, semuaLembarLengkap })`: `adaTemuan` → `'REVISI_DOKUMEN'`; selain itu `semuaLembarLengkap` → `'CHECKED'`; selain itu `null`.

`tulisCekChecker(sql, { pengirimanId, lembarId, pengguna, baris })`: `DELETE FROM pengiriman_cek WHERE lembar_id = $lembarId AND tahap = 'CHECKER'`, lalu `INSERT` per baris dengan `lembar_id`, lalu `UPDATE pengiriman SET checker = ..., updated_at = now()`.

Rute `cek-checker`:
1. Ambil `lembarId` dari body. Tanpa `lembarId` → 400 `'Sertakan lembarId. Satu pemeriksaan berlaku untuk satu lembar surat jalan.'`.
2. Ambil lembar + itemnya di luar transaksi untuk validasi awal (balas 400/409 lebih cepat).
3. Hitung `semuaLembarLengkap`: setelah menulis lembar ini, apakah setiap lembar aktif punya seluruh itemnya di `pengiriman_cek` tahap CHECKER. Hitung di dalam transaksi pada `sebelum`.
4. Bila tujuan `null`: jalankan `db().begin` sendiri — tulis baris + `catatKejadian` jenis `CEK`, JANGAN pindahkan status. Balas 200 `{ data: { status: <status sekarang> } }`.
5. Bila tujuan bukan `null`: pakai `transisiStatus` dengan `sebelum` yang memvalidasi + mengembalikan `konteks: { jumlahLembarCekLengkap: <setelah tulis>, jumlahLembarAktif, selisihTerbuka: <beda.length> }` dan `sesudah` yang memanggil `tulisCekChecker`.
6. Lembar yang tidak AKTIF → 409 `'Lembar ini sudah dibatalkan atau hilang. Periksa lembar yang berlaku.'`

- [ ] **Step 4: Jalankan tes**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: PASS.

- [ ] **Step 5: Kendali negatif mutan**

- Longgarkan perbandingan himpunan menjadi `>=` pada jumlah → tes "15 dari 16" harus GAGAL.
- Buat `tentukanTujuanCekLembar` selalu `'CHECKED'` → tes "temuan di satu lembar" harus GAGAL.
- Hapus `DELETE` sebelum `INSERT` → tes "tidak menumpuk" harus GAGAL.

- [ ] **Step 6: Commit**

```powershell
git add src/routes/pengiriman.js test/surat-jalan-lembar-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(api): pemeriksaan checker per lembar surat jalan`

---

## Task 6: QR per lembar dan pemulihan

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\lib\qr.js:232-265` (`pastikanTokenQrHidup` menerima `lembarId`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:2120-2183` (`berangkat`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:2202-2283` (`pulihkan-qr`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:3631-3640` (detail: `qr` per lembar)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\surat-jalan-lembar-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `pastikanTokenQrHidup(sql, { pengirimanId, lembarId, cabangTujuan, dibuatOleh })`
  - `POST /pengiriman/:orderId/pulihkan-qr` body `{ lembarId? }` → `{ data: { dipulihkan: [{ lembarId, nomorSj, token, expiresAt, cabangTujuan, baru }] } }`
  - `POST /pengiriman/:orderId/berangkat` → `{ data: {...} }` tanpa `qr`

- [ ] **Step 1: Tulis tes yang gagal**

```js
test('setiap lembar punya token QR sendiri', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const token = lembar.map((l) => l.qr && l.qr.token);
  assert.equal(token.filter(Boolean).length, 3);
  assert.equal(new Set(token).size, 3);
});

test('menerbitkan ulang satu lembar mematikan QR lembar itu saja', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  const baru = (await terbitkanLembar(order.id, { lembarId: [lembar[1].id] })).body.lembar;
  const mati = await sql`SELECT dipakai_at FROM qr_token WHERE token = ${lembar[1].qr.token}`;
  assert.ok(mati[0].dipakai_at);
  const hidup = await sql`SELECT dipakai_at FROM qr_token WHERE token = ${lembar[0].qr.token}`;
  assert.equal(hidup[0].dipakai_at, null);
  assert.notEqual(baru[0].qr.token, lembar[1].qr.token);
});

test('pulihkan-qr tanpa lembarId memulihkan semua lembar yang tokennya mati', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'SHIPPED');
  await sql`UPDATE qr_token SET dipakai_at = now() WHERE lembar_id = ANY(${sql.array(lembar.map((l) => l.id))})`;
  const r = await pulihkanQr(order.id, {});
  assert.equal(r.status, 200);
  assert.equal(r.body.data.dipulihkan.length, 3);
});

test('pulihkan-qr dengan lembarId hanya memulihkan lembar itu', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'SHIPPED');
  await sql`UPDATE qr_token SET dipakai_at = now() WHERE lembar_id = ANY(${sql.array(lembar.map((l) => l.id))})`;
  const r = await pulihkanQr(order.id, { lembarId: lembar[1].id });
  assert.equal(r.body.data.dipulihkan.length, 1);
  assert.equal(r.body.data.dipulihkan[0].lembarId, lembar[1].id);
});

test('pulihkan-qr tidak membuat token baru bila masih hidup', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'SHIPPED');
  const r = await pulihkanQr(order.id, {});
  assert.equal(r.body.data.dipulihkan[0].baru, false);
  assert.equal(r.body.data.dipulihkan[0].token, lembar[0].qr.token);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasikan**

- `pastikanTokenQrHidup`: tambahkan parameter wajib `lembarId`; semua query memakai `WHERE lembar_id = $lembarId` (bukan `pengiriman_id`), termasuk `UPDATE qr_token SET dipakai_at = now() WHERE lembar_id = $lembarId AND dipakai_at IS NULL`. `INSERT` menyertakan `lembar_id`.
- `pulihkan-qr`: tentukan daftar lembar target — `body.lembarId` bila ada (wajib AKTIF dan milik order; selain itu 409), atau seluruh lembar AKTIF. Panggil `pastikanTokenQrHidup` per lembar. Satu `catatKejadian` jenis `QR_DIPULIHKAN` yang menyebut jumlah lembar. Balas `{ data: { dipulihkan: [...] } }`.
- `berangkat`: hapus pengambilan `qrHidup` dan field `qr` dari balasan. Balas `{ data: hasil.data }`.
- Detail `GET /:orderId`: hapus blok `qrAktif` tingkat order; token dibaca per lembar (lihat Task 11).

- [ ] **Step 4: Jalankan tes**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: PASS.

- [ ] **Step 5: Kendali negatif mutan**

- Buat `pastikanTokenQrHidup` mengabaikan `lembarId` (memakai `pengiriman_id`) → tes "memulihkan semua" harus GAGAL karena hanya satu token per pengiriman.
- Hapus `AND dipakai_at IS NULL` pada `UPDATE` → tes "token lembar lain tetap hidup" harus GAGAL.

- [ ] **Step 6: Commit**

```powershell
git add src/lib/qr.js src/routes/pengiriman.js test/surat-jalan-lembar-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(api): token QR per lembar surat jalan`

---

## Task 7: Penerimaan per lembar, TTD per lembar, lembar hilang

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:2294-2410` (`GET /terima/:token`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:2410-2570` (unggah TTD, unggah foto)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:2571-2698` (`POST /terima/:token`)
- Create: route `POST /:orderId/lembar-hilang`
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\surat-jalan-lembar-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - `GET /pengiriman/terima/:token` → `{ data: { order, pengiriman, lembar: { id, urutan, revisiKe, nomorSj, nomorTransaksi, kodeToko, tanggal }, baris, ttd, cek, token } }`
  - `POST /pengiriman/:orderId/lembar-hilang` body `{ lembarId, alasan }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
test('menerima satu lembar tidak memindahkan status', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar); // periksa semua + foto + berangkat
  const r = await terima(lembar[0].qr.token, barisSesuai(lembar[0]));
  assert.equal(r.status, 200);
  assert.equal(await statusOrder(order.id), 'SHIPPED');
});

test('menerima lembar terakhir memindahkan status ke RECEIVED', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar);
  for (const l of lembar) await terima(l.qr.token, barisSesuai(l));
  assert.equal(await statusOrder(order.id), 'RECEIVED');
});

test('token lembar 2 ditolak untuk baris lembar 1', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar);
  const r = await terima(lembar[1].qr.token, barisSesuai(lembar[0]));
  assert.equal(r.status, 400);
});

test('tanda tangan per lembar: dua lembar punya TTD masing-masing', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar);
  for (const l of lembar.slice(0, 2)) {
    await unggahTtd(l.qr.token, { peran: 'SUPIR', nama: 'Budi', ttd: 'data:image/png;base64,AAA' });
    await unggahTtd(l.qr.token, { peran: 'PENERIMA', nama: 'Akmal', ttd: 'data:image/png;base64,BBB' });
  }
  const n = await sql`
    SELECT lembar_id, count(*)::int AS n FROM pengiriman_ttd
    WHERE lembar_id = ANY(${sql.array(lembar.slice(0, 2).map((l) => l.id))})
    GROUP BY lembar_id`;
  assert.equal(n.length, 2);
  assert.deepEqual(n.map((x) => x.n), [2, 2]);
});

test('lembar hilang menutup jalan buntu tetapi selisihnya tetap memblokir', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar);
  await terima(lembar[0].qr.token, barisSesuai(lembar[0]));
  await terima(lembar[2].qr.token, barisSesuai(lembar[2]));
  const r = await lembarHilang(order.id, { lembarId: lembar[1].id, alasan: 'Kertas jatuh di jalan, barang tidak ditemukan' });
  assert.equal(r.status, 200);
  assert.equal(await statusOrder(order.id), 'RECEIVED_ISSUE');
  const selesai = await selesaikan(order.id);
  assert.equal(selesai.status, 409);
  assert.match(selesai.body.error, /selisih/i);
});

test('lembar hilang ditolak sebelum berangkat', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const r = await lembarHilang(order.id, { lembarId: lembar[0].id, alasan: 'Alasan yang cukup panjang' });
  assert.equal(r.status, 409);
});

test('lembar hilang menuntut alasan yang cukup', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await siapkanSampaiBerangkat(order.id, lembar);
  const r = await lembarHilang(order.id, { lembarId: lembar[0].id, alasan: 'x' });
  assert.equal(r.status, 400);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasikan**

- `GET /terima/:token`: setelah token sah, baca `lembar_id` dari `qr_token`, ambil lembar + itemnya. `baris` = item lembar itu saja (bukan seluruh order). `ttd` dan `cek` dibatasi `lembar_id`. Balas `lembar` sebagai objek (bukan `dokumen`).
- Unggah TTD: `INSERT INTO pengiriman_ttd (pengiriman_id, lembar_id, peran, nama, ttd_key, perangkat)`; hapus baris lama dengan `(lembar_id, peran)` yang sama lebih dulu.
- Unggah foto: `lembar_id` TIDAK wajib (foto boleh milik order); biarkan apa adanya.
- `POST /terima/:token`: `validasiCekLembar(body.baris, itemLembar)`; hitung `semuaLembarDiterima` setelah menulis; `tentukanTujuanPenerimaan` tetap; `transisiStatus` dengan `periksaAwal` (klaim token), `sebelum` (konteks `{ jumlahLembarTerima, jumlahLembarAktif, jumlahLembarTtdLengkap }`), `sesudah` (`DELETE ... WHERE lembar_id = $lembar AND tahap='PENERIMA'` lalu INSERT per baris dengan `lembar_id`). Bila belum semua lembar diterima → tulis baris tanpa pindah status (pola sama seperti Task 5).
- `POST /:orderId/lembar-hilang`: `auth(['admin'])`; `validasiBatalDokumen(body.alasan)`; status order wajib `SHIPPED`, `RECEIVED`, `RECEIVED_ISSUE`, atau `PROBLEM` (selain itu 409); lembar wajib AKTIF milik order; `UPDATE ... SET status='HILANG', alasan_batal, dibatalkan_oleh, dibatalkan_at`; matikan tokennya; untuk SETIAP item lembar tulis `pengiriman_cek` tahap PENERIMA `hasil='KURANG_LEBIH'`, `qty_surat = item.qty`, `qty_nyata = 0`, `selisih = -item.qty`, `catatan = 'Lembar hilang: ' + alasan`; `catatKejadian` jenis `LEMBAR_HILANG`; lalu bila status order `SHIPPED` dan semua lembar aktif sudah diterima/hilang → pindahkan ke `RECEIVED_ISSUE` lewat `transisiStatus` (bukan `UPDATE` langsung), supaya garis waktunya tercatat.

- [ ] **Step 4: Jalankan tes**

Run: `node --test --test-concurrency=1 test/surat-jalan-lembar-db.test.mjs`
Expected: PASS.

- [ ] **Step 5: Kendali negatif mutan**

- Hapus penulisan `pengiriman_cek` pada `lembar-hilang` → tes "selisihnya tetap memblokir" harus GAGAL.
- Ganti `jumlahLembarTerima` dengan `1` pada tujuan penerimaan → tes "lembar terakhir" harus GAGAL.
- Hapus `lembar_id` dari `WHERE` pada `DELETE` pemeriksaan penerima → tes TTD/pemeriksaan per lembar harus GAGAL.

- [ ] **Step 6: Commit**

```powershell
git add src/routes/pengiriman.js test/surat-jalan-lembar-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(api): penerimaan dan tanda tangan per lembar, penandaan lembar hilang`

---

## Task 8: Rekap dan dashboard memakai lembar

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\rekap.js:197-240`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\dashboard.js:200-240`
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\lib\rekap.js` (definisi kolom audit bila menyebut TTD)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\rekap-db.test.mjs` (perluas), `test\dashboard-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 1 (`terbitanKe`), Task 2.
- Produces:
  - `barisAudit` mengembalikan `jumlah_ttd` = jumlah lembar AKTIF yang TTD-nya lengkap; `revisi_ke` = `terbitanKe(max(revisi_ke) lembar AKTIF)` → terbitan pertama = 1.
  - `dashboard` mengembalikan `jumlah_lembar` dan `revisi_maks` (bukan `revisi_aktif`). `revisi_maks` dikembalikan **mentah** (0 = belum pernah direvisi), karena badge web membacanya begitu.

- [ ] **Step 1: Tulis tes yang gagal**

```js
test('rekap audit menghitung lembar yang TTD-nya lengkap, bukan baris TTD', async () => {
  const order = await buatOrderLengkap({ jumlahItem: 40 }); // 3 lembar, semua diterima + 2 TTD per lembar
  const baris = await ambilBarisAudit(order.id);
  assert.equal(baris.jumlah_ttd, 3);   // bukan 6
  assert.equal(baris.revisi_ke, 1);    // terbitan pertama = 1
});

test('dashboard melaporkan jumlah lembar dan revisi maks', async () => {
  const order = await buatOrderLengkap({ jumlahItem: 40 });
  const d = await ambilDashboard(order.id);
  assert.equal(d.jumlah_lembar, 3);
  assert.equal(d.revisi_maks, 0);
  assert.equal(d.revisi_aktif, undefined);
});

test('rekap tidak menghitung lembar HILANG sebagai lembar ber-TTD lengkap', async () => {
  // Kendali NEGATIF. Lembar yang hilang di jalan tidak punya tanda tangan dan
  // tidak akan pernah punya; kalau ia ikut dihitung, laporan audit melaporkan
  // dokumen yang tidak ada. Jumlah lembar aktifnya juga harus turun.
  const order = await buatOrderLengkap({ jumlahItem: 40 });
  await sql`
    UPDATE pengiriman_surat_jalan SET status = 'HILANG'
    WHERE pengiriman_id = (SELECT id FROM pengiriman WHERE order_id = ${order.id})
      AND urutan = 3`;
  const baris = await ambilBarisAudit(order.id);
  assert.equal(baris.jumlah_ttd, 2, 'lembar hilang tidak boleh dihitung');
  const d = await ambilDashboard(order.id);
  assert.equal(d.jumlah_lembar, 2);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/rekap-db.test.mjs`
Expected: FAIL — kolom `revisi_aktif` masih ada / `jumlah_ttd` bernilai 6.

- [ ] **Step 3: Implementasikan**

`rekap.js`:
```sql
(SELECT count(*)::int FROM (
   SELECT l.id FROM pengiriman_surat_jalan l
   WHERE l.pengiriman_id = p.id AND l.status = 'AKTIF'
     AND (SELECT count(*) FROM pengiriman_ttd t WHERE t.lembar_id = l.id) >= 2
 ) x) AS jumlah_ttd,
(COALESCE((SELECT max(l.revisi_ke) FROM pengiriman_surat_jalan l
   WHERE l.pengiriman_id = p.id AND l.status = 'AKTIF'), 0)) AS revisi_maks
```
Perbarui komentar kolom agar menyebut "jumlah lembar yang TTD-nya lengkap (0..N)".

Lalu, di tempat baris audit dibentuk, ubah `revisi_ke` menjadi
`terbitanKe(angka(r.revisi_maks))` — **jangan** menulis `+ 1` di SQL. Query
mengembalikan `revisi_maks` mentah; konversi basis dilakukan satu kali di
`src/lib/nomor.js` supaya rekap dan surat jalan tidak bisa berbeda pendapat.

```js
import { terbitanKe } from '../lib/nomor.js';
// ...
revisi_ke: terbitanKe(angka(r.revisi_maks)),
```

`dashboard.js`:
```sql
(SELECT count(*)::int FROM pengiriman_surat_jalan l
  WHERE l.pengiriman_id = p.id AND l.status = 'AKTIF') AS jumlah_lembar,
(COALESCE((SELECT max(l.revisi_ke) FROM pengiriman_surat_jalan l
  WHERE l.pengiriman_id = p.id AND l.status = 'AKTIF'), 0)) AS revisi_maks
```
Hapus `revisi_aktif`.

- [ ] **Step 4: Jalankan tes**

Run: `node --test --test-concurrency=1 test/rekap-db.test.mjs` lalu `test/dashboard-db.test.mjs`
Expected: PASS.

- [ ] **Step 5: Kendali negatif mutan**

| Mutan | Tes yang harus GAGAL |
|---|---|
| Kembalikan `count(*) FROM pengiriman_ttd WHERE pengiriman_id = p.id` | `rekap audit menghitung lembar yang TTD-nya lengkap, bukan baris TTD` (menghasilkan 6, bukan 3) |
| `terbitanKe` mengembalikan `revisiMaks` apa adanya (hapus `+1`) | `rekap audit menghitung lembar yang TTD-nya lengkap, bukan baris TTD` (menghasilkan 0, bukan 1) |
| `dashboard.js` mengembalikan `revisi_maks` sudah ditambah 1 | `dashboard melaporkan jumlah lembar dan revisi maks` (menghasilkan 1, bukan 0) |
| Kembalikan `revisi_aktif` di samping field baru | `dashboard melaporkan jumlah lembar dan revisi maks` (`revisi_aktif` harus `undefined`) |
| `jumlah_ttd` menghitung lembar `HILANG` juga | `rekap tidak menghitung lembar HILANG sebagai lembar ber-TTD lengkap` |

- [ ] **Step 6: Commit**

```powershell
git add src/routes/rekap.js src/routes/dashboard.js src/lib/rekap.js test/rekap-db.test.mjs test/dashboard-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `fix(rekap): hitungan TTD dan revisi memakai lembar surat jalan`

---

## Task 9: Bentuk data detail dengan lembar

**Files:**
- Modify: `C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js:3559-3800` (`GET /:orderId`)
- Test: `C:\Users\kassa\Documents\gudanghub-api\test\pengiriman-detail-db.test.mjs` (perluas)

**Interfaces:**
- Consumes: Task 4 (`hitungKonteks`).
- Produces: payload detail dengan `lembar[]` (semua versi) dan `lembarAktif`, tanpa `revisi[]`. Bentuk persis seperti §2.12 spec.

**Tambahan yang dibutuhkan Task 10 (cetak):** `order` pada payload wajib memuat
`cabangId`, `catatan`, `namaPelanggan`, dan `alamatCabang`, karena
`cetak-dokumen.tsx` tidak boleh membaca API sendiri. Tambahkan ke query order
yang sudah ada:

```sql
SELECT o.*, c.nama_pelanggan AS nama_pelanggan, c.alamat AS alamat_cabang
FROM orders o LEFT JOIN cabang c ON c.id = o.cabang_id
WHERE o.id = ${orderId}
```

lalu petakan ke `order.namaPelanggan` dan `order.alamatCabang` (`''` bila
`NULL`). Setiap `lembar[]` juga memuat `kodeToko`, `diterbitkanOleh`, dan
`createdAt` — ketiganya dipakai Task 10 sebagai `kodeToko`, `kasir`, dan
`tanggal`.

- [ ] **Step 1: Tulis tes yang gagal**

```js
test('detail mengembalikan semua versi lembar, bukan hanya yang aktif', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  await terbitkanLembar(order.id, { lembarId: [lembar[1].id] });
  const d = (await detail(order.id)).body.data;
  assert.equal(d.lembar.length, 4);            // 3 aktif + 1 batal
  assert.equal(d.lembar.filter((l) => l.status === 'AKTIF').length, 3);
  assert.equal(d.revisi, undefined);
  assert.deepEqual(Object.keys(d.lembarAktif).sort(), ['jumlah', 'revisiMaks', 'terbitTerakhir']);
  assert.equal(d.lembarAktif.jumlah, 3);
  assert.equal(d.lembarAktif.revisiMaks, 1);
});

test('detail menyertakan QR dan item per lembar', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const lembar = (await terbitkan(order.id, dataTruk)).body.lembar;
  const d = (await detail(order.id)).body.data;
  const l1 = d.lembar.find((l) => l.urutan === 1 && l.status === 'AKTIF');
  assert.equal(l1.item.length, 16);
  assert.ok(l1.qr && l1.qr.token);
  assert.equal(l1.lengkapDiperiksa, false);
});

test('detail membawa data cabang yang dibutuhkan cetak', async () => {
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 20, status: 'PREPARED' });
  await terbitkan(order.id, dataTruk);
  const d = (await detail(order.id)).body.data;
  assert.equal(d.order.cabangId, 'CB001');
  assert.equal(d.order.namaPelanggan, 'Toko Nasional Kitchen');
  assert.equal(d.order.alamatCabang, 'Jl. Eltari, Kupang');
  const l1 = d.lembar.find((l) => l.status === 'AKTIF');
  assert.equal(l1.kodeToko, 'ELT');
  assert.ok(l1.diterbitkanOleh, 'kasir cetak berasal dari diterbitkan_oleh');
  assert.ok(l1.createdAt, 'tanggal cetak berasal dari created_at');
});

test('terbitTerakhir adalah WAKTU, bukan nomor revisi', async () => {
  // Dua lembar aktif dengan revisi_ke berbeda, tetapi lembar ber-revisi_ke
  // LEBIH BESAR dibuat LEBIH AWAL. Kalau implementasinya memakai max(revisi_ke),
  // hasilnya akan menunjuk lembar yang salah dan gembok COMPLETED membandingkan
  // waktu yang keliru.
  const order = await buatOrder({ cabang: 'CB001', jumlahItem: 40, status: 'PREPARED' });
  const awal = (await terbitkan(order.id, dataTruk)).body.lembar;
  await setStatus(order.id, 'REVISI_DOKUMEN');
  await terbitkanLembar(order.id, { lembarId: [awal[1].id] });
  // Mundurkan created_at lembar yang revisi_ke-nya paling besar.
  await sql`
    UPDATE pengiriman_surat_jalan SET created_at = created_at - interval '1 hour'
    WHERE pengiriman_id = (SELECT id FROM pengiriman WHERE order_id = ${order.id})
      AND revisi_ke = (SELECT max(revisi_ke) FROM pengiriman_surat_jalan
                       WHERE pengiriman_id = (SELECT id FROM pengiriman WHERE order_id = ${order.id}))`;
  const d = (await detail(order.id)).body.data;
  const semua = d.lembar.filter((l) => l.status === 'AKTIF');
  const terbesar = semua.reduce((a, b) => (a.revisiKe >= b.revisiKe ? a : b));
  const terbaru = semua.reduce((a, b) => (new Date(a.createdAt) >= new Date(b.createdAt) ? a : b));
  assert.notEqual(terbesar.id, terbaru.id, 'fixture harus membuat dua kandidat berbeda');
  assert.equal(
    new Date(d.lembarAktif.terbitTerakhir).getTime(),
    new Date(terbaru.createdAt).getTime(),
    'terbitTerakhir harus waktu terbaru, bukan revisi terbesar',
  );
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test --test-concurrency=1 test/pengiriman-detail-db.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Ganti query `revisi` menjadi query `pengiriman_surat_jalan` + item + token + ttd + cek, lalu susun per lembar. `cek` dan `ttd` tetap dikembalikan di tingkat atas sebagai gabungan (untuk tampilan ringkas) DAN per lembar. Hapus `qrAktif` tingkat order.

`lembarAktif` dibangun eksplisit — **bukan** hasil `ringkasLembar` apa adanya:

```js
const ringkas = ringkasLembar(semuaLembar);
const lembarAktif = ringkas.jumlahAktif === 0 ? null : {
  jumlah: ringkas.jumlahAktif,
  revisiMaks: ringkas.revisiMaks,
  terbitTerakhir: barisTerbit[0]?.terbit ?? null,
};
```

`barisTerbit` berasal dari `SELECT max(created_at) AS terbit FROM pengiriman_surat_jalan WHERE pengiriman_id = $1 AND status = 'AKTIF'`. Nama kuncinya `jumlah`, bukan `jumlahAktif` — payload API memakai `jumlah`; `ringkasLembar` memakai `jumlahAktif`. Perbedaan itu disengaja dan diuji di Task 9 Step 1.

- [ ] **Step 4: Jalankan tes**

Run: `node --test --test-concurrency=1 test/pengiriman-detail-db.test.mjs`
Expected: PASS.

- [ ] **Step 5: Kendali negatif mutan**

| Mutan | Tes yang harus GAGAL |
|---|---|
| Kembalikan `WHERE l.status = 'AKTIF'` pada query lembar (hanya versi aktif) | `detail mengembalikan semua versi lembar, bukan hanya yang aktif` |
| Ganti nama kunci `jumlah` menjadi `jumlahAktif` | `detail mengembalikan semua versi lembar, bukan hanya yang aktif` |
| Hitung `terbitTerakhir` dari `max(revisi_ke)` bukan `max(created_at)` | `terbitTerakhir adalah WAKTU, bukan nomor revisi` |
| Hapus `LEFT JOIN cabang` sehingga `namaPelanggan` kosong | `detail membawa data cabang yang dibutuhkan cetak` |
| Kembalikan `revisi[]` di samping `lembar[]` | `detail mengembalikan semua versi lembar, bukan hanya yang aktif` |

Mutan ketiga dijaga oleh tes `'terbitTerakhir adalah WAKTU, bukan nomor revisi'`
di Step 1 — tes itu sudah ada, bukan ditambahkan sambil jalan.

- [ ] **Step 6: Commit**

```powershell
git add src/routes/pengiriman.js test/pengiriman-detail-db.test.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(api): payload detail memuat lembar surat jalan`

---

## Task 10: Cetak surat jalan mengikuti foto

**Files:**
- Rewrite: `C:\Users\kassa\gudanghub\src\components\pengiriman\cetak-dokumen.tsx`
- Modify: `C:\Users\kassa\gudanghub\src\lib\utils.ts` (tambah `formatJml`)
- Test: `C:\Users\kassa\gudanghub\test\cetak-dokumen.mjs` (tulis ulang), `C:\Users\kassa\gudanghub\test\lib-utils.mjs` (perluas)
- Create: `C:\Users\kassa\gudanghub\test\cetak-surat-jalan-peramban.mjs`

**Interfaces:**
- Consumes: payload detail Task 9.
- Produces:
  - `formatJml(n: number) -> string` — `'1.144,00'`; nilai tak terbaca → `'0,00'`? **Tidak**: melempar, karena angka cetak tidak boleh dikarang. Rute/komponen menangani galatnya.
  - `bangunSuratJalan(lembar: LembarCetak, qrDataUrl?: string) -> string` (HTML satu halaman)
  - `cetakSuratJalan(lembar: LembarCetak[]) -> Promise<boolean>`
  - `LembarCetak = { urutan, revisiKe, nomorSj, nomorTransaksi, kodeToko, tanggal, kasir, pelanggan, alamat, catatan, qrToken?, item: ItemCetak[] }`
  - `ItemCetak = { kodeBarang, nama, qty, satuan }`

**Asal tiap kolom `LembarCetak`** (dikunci supaya tidak ada yang menebak):

| Field | Asal |
|---|---|
| `urutan`, `revisiKe`, `nomorSj`, `nomorTransaksi` | baris `pengiriman_surat_jalan` |
| `kodeToko` | `pengiriman_surat_jalan.kode_toko` (disimpan saat terbit, bukan dibaca ulang dari `cabang`) |
| `tanggal` | `pengiriman_surat_jalan.created_at` |
| `kasir` | `pengiriman_surat_jalan.diterbitkan_oleh` |
| `pelanggan` | `String(cabang.id) + '-' + String(cabang.nama_pelanggan).toUpperCase()` → `CB001-TOKO NASIONAL KITCHEN` |
| `alamat` | `cabang.alamat` |
| `catatan` | `orders.catatan` |
| `qrToken` | `lembar[].qr.token` bila ada |
| `item[]` | `pengiriman_surat_jalan_item` → `order_items` (`kode_barang`, `nama_snapshot`, `qty`, `satuan`) |

`nama_pelanggan` yang kosong **tidak** boleh jatuh ke `cabang.nama`: kalau kosong,
`pelanggan` menjadi `CB001-` dan itu terlihat jelas sebagai data belum lengkap —
lebih jujur daripada mencetak nama yang memuat akhiran PIC.

Pemetaan ini dikerjakan di `PengirimanDetail.tsx` saat menyiapkan `LembarCetak[]`;
`cetak-dokumen.tsx` hanya menerima bentuk jadi dan tidak membaca API sendiri.

- [ ] **Step 1: Tulis tes `formatJml` yang gagal**

Tambahkan ke `test/lib-utils.mjs`. Berkas itu memakai `tes(nama, fn)` dan memuat
modul sebagai `utils` (baris 10), bukan `test`/impor langsung:

```js
tes('formatJml memakai titik ribuan dan koma desimal', () => {
  assert.equal(utils.formatJml(1144), '1.144,00');
  assert.equal(utils.formatJml(0), '0,00');
  assert.equal(utils.formatJml(144), '144,00');
  assert.equal(utils.formatJml(1234567.5), '1.234.567,50');
  assert.equal(utils.formatJml(0.05), '0,05');
});

tes('formatJml menolak nilai tak terbaca', () => {
  assert.throws(() => utils.formatJml(NaN));
  assert.throws(() => utils.formatJml(Infinity));
  assert.throws(() => utils.formatJml('144'));
  assert.throws(() => utils.formatJml(null));
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd C:\Users\kassa\gudanghub; node test/lib-utils.mjs`
Expected: FAIL — `utils.formatJml` tidak ada.

- [ ] **Step 3: Implementasikan `formatJml`**

Di `src/lib/utils.ts`, ekspor `formatJml`. Tolak non-number/`NaN`/`Infinity` dengan `throw new Error(...)`. Pakai `toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`; bila hasil mengandung spasi tak-putus, ganti dengan spasi biasa agar cocok dengan tes dan kertas.

- [ ] **Step 4: Jalankan tes**

Run: `node test/lib-utils.mjs`
Expected: PASS.

- [ ] **Step 5: Tulis tes peramban yang gagal**

`test/cetak-surat-jalan-peramban.mjs` — pola sama seperti `test/pengiriman-detail-peramban.mjs`: Vite dev server + `playwright-core` Chromium, modul diimpor lewat halaman uji, `bangunSuratJalan` dipanggil di peramban dan HTML-nya disuntik ke DOM nyata.

Berkas peramban **tidak** memakai `node:test`; ia punya harness sendiri
(`tes(nama, fn)`, penghitung `lulus`/`gagal`, `process.exitCode = 1`). Ikuti
harness itu — jangan menambah harness kedua di berkas yang sama.

```js
// Potongan tes inti — SEMUA asersi membaca DOM, bukan substring kode sumber.
tes('struktur mengikuti foto, dalam urutan yang benar', async () => {
  const teks = await renderLembar({ revisiKe: 0, jumlahItem: 6 });
  const urut = ['SURAT JALAN', 'Sales', 'No Transaksi', 'Tanggal', 'Pelanggan', 'Kasir', 'No.', 'Kode', 'Nama Item', 'Jml', 'Satuan', 'Total Item', 'Keterangan', 'Diperiksa oleh', 'Mengetahui', 'Penerima', 'MANAGER'];
  let posisi = -1;
  for (const u of urut) {
    const i = teks.indexOf(u);
    assert.ok(i > posisi, `"${u}" harus muncul sesudah unsur sebelumnya`);
    posisi = i;
  }
});

tes('tabel tepat 5 kolom dan tanpa harga', async () => {
  const d = await renderLembarDom({ revisiKe: 0, jumlahItem: 6 });
  assert.deepEqual(d.kolom, ['No.', 'Kode', 'Nama Item', 'Jml', 'Satuan']);
  assert.equal(d.adaHarga, false);
  assert.equal(d.adaSubtotal, false);
});

tes('enam item satu halaman, tujuh belas item dua halaman', async () => {
  assert.equal((await renderHalaman({ jumlahItem: 6 })).jumlahHalaman, 1);
  assert.equal((await renderHalaman({ jumlahItem: 16 })).jumlahHalaman, 1);
  assert.equal((await renderHalaman({ jumlahItem: 17 })).jumlahHalaman, 2);
});

tes('Jml dan Total Item berformat Indonesia', async () => {
  const d = await renderLembarDom({ revisiKe: 0, jumlahItem: 6, qty: [144, 120, 384, 48, 160, 288] });
  assert.deepEqual(d.jml, ['144,00', '120,00', '384,00', '48,00', '160,00', '288,00']);
  assert.equal(d.totalItem, '1.144,00');
});

tes('tanpa revisi tidak ada kata Revisi sama sekali', async () => {
  const teks = await renderLembar({ revisiKe: 0, jumlahItem: 3 });
  assert.equal(/revisi/i.test(teks), false);
});

tes('revisi pertama menampilkan Revisi 1', async () => {
  const teks = await renderLembar({ revisiKe: 1, jumlahItem: 3 });
  assert.match(teks, /Revisi 1/);
});

tes('tidak pernah ada teks FAKTUR', async () => {
  const teks = await renderLembar({ revisiKe: 2, jumlahItem: 3 });
  assert.equal(/faktur/i.test(teks), false);
});

tes('nomor transaksi dan kode toko tercetak terpisah', async () => {
  const d = await renderLembarDom({ revisiKe: 0, jumlahItem: 3 });
  assert.equal(d.sales, 'ELT');
  assert.equal(d.noTransaksi, '000001-1226');
  assert.equal(d.pelanggan, 'CB001-TOKO NASIONAL KITCHEN');
});

tes('QR tercetak di surat jalan', async () => {
  const d = await renderLembarDom({ revisiKe: 0, jumlahItem: 3, qrToken: 'token-uji' });
  assert.ok(d.adaQr);
});
```

Tangkapan layar hasil cetak disimpan ke `docs/superpowers/specs/2026-12-12-surat-jalan-hasil.png` agar bisa dibandingkan berdampingan dengan `2026-12-12-surat-jalan-acuan.png`.

- [ ] **Step 6: Jalankan, pastikan gagal**

Run: `node test/cetak-surat-jalan-peramban.mjs`
Expected: FAIL — `bangunSuratJalan` belum ada.

- [ ] **Step 7: Tulis ulang `cetak-dokumen.tsx`**

- Hapus `bangunLembar` bergaya faktur, `nomorFaktur`, `formatRupiah` dari cetak.
- `bangunSuratJalan(lembar, qrDataUrl)` menghasilkan HTML satu `<section class="lembar">` dengan urutan: judul `SURAT JALAN`; blok kanan `No Transaksi`, `Tanggal`, `Pelanggan`, alamat, `Kasir`; kiri `Sales`; tabel 5 kolom; `Total Item` rata kanan; `Keterangan`; tiga kolom tanda tangan + `MANAGER`; cap waktu kiri bawah; QR kanan bawah; label revisi hanya bila `revisiKe >= 1`.
- `cetakSuratJalan(lembar[])`: buat data URL QR per lembar via `QRCode.toDataURL`, gabungkan semua halaman, tulis ke jendela baru, `window.print()`.
- CSS: `@page { size: A4 landscape; margin: 8mm; }`, `page-break-after: always` per lembar, tabel `border-collapse: collapse` dengan garis tipis seperti foto.
- `TombolCetak` menerima `lembar: LembarCetak[]` dan label bawaan `'Cetak Surat Jalan'`.

- [ ] **Step 8: Jalankan tes**

Run: `node test/cetak-surat-jalan-peramban.mjs`
Expected: PASS.

- [ ] **Step 9: Kendali negatif mutan**

- Tampilkan label revisi selalu (`Revisi ${revisiKe + 1}`) → tes "tanpa revisi" harus GAGAL.
- Tambahkan kolom harga → tes "tepat 5 kolom" harus GAGAL.
- Pakai `formatJml` yang membulatkan tanpa desimal → tes `144,00` harus GAGAL.

- [ ] **Step 10: Commit**

```powershell
git add src/components/pengiriman/cetak-dokumen.tsx src/lib/utils.ts test/cetak-dokumen.mjs test/cetak-surat-jalan-peramban.mjs test/lib-utils.mjs docs/superpowers/specs/2026-12-12-surat-jalan-hasil.png
git commit -F .tmp-pesan.txt
```

Isi: `feat(cetak): surat jalan mengikuti desain acuan, tanpa faktur`

---

## Task 11: Halaman detail menampilkan lembar

**Files:**
- Modify: `C:\Users\kassa\gudanghub\src\pages\PengirimanDetail.tsx`
- Modify: `C:\Users\kassa\gudanghub\src\lib\pengiriman.ts` (`ruteTerbitkan`, tambah `bolehTerbitkanLembar`, `labelRevisi`, `ringkasLembar`)
- Modify: `C:\Users\kassa\gudanghub\src\lib\api.ts`
- Test: `C:\Users\kassa\gudanghub\test\pengiriman-lib.mjs` (perluas), `C:\Users\kassa\gudanghub\test\pengiriman-detail-peramban.mjs` (perluas)

**Interfaces:**
- Consumes: Task 9 (payload), Task 10 (`cetakSuratJalan`, `LembarCetak`).
- Produces:
  - `ruteTerbitkan(status) -> 'terbitkan' | 'terbitkan-revisi' | null` — `PREPARED` → `'terbitkan'`, `PROBLEM` → `'terbitkan-revisi'`, `REVISI_DOKUMEN`/`ISSUED`/`CHECKED` → `null` (jalurnya per lembar).
  - `bolehTerbitkanLembar(status) -> boolean` — `REVISI_DOKUMEN | ISSUED | CHECKED | PROBLEM`.
  - `api.terbitkanLembar(orderId, data)`, `api.tandaiLembarHilang(orderId, data)`, `api.pulihkanQr(orderId, data)`

- [ ] **Step 1: Tulis tes murni yang gagal**

Tambahkan ke `test/pengiriman-lib.mjs`. Berkas itu memakai `tes(nama, fn)` dan
memuat modul sebagai `p` (baris 16), bukan `test`/impor langsung — ikuti gaya
yang ada, jangan menambah harness kedua:

```js
tes('ruteTerbitkan tidak lagi mengarahkan REVISI_DOKUMEN ke terbitkan', () => {
  assert.equal(p.ruteTerbitkan('PREPARED'), 'terbitkan');
  assert.equal(p.ruteTerbitkan('PROBLEM'), 'terbitkan-revisi');
  assert.equal(p.ruteTerbitkan('REVISI_DOKUMEN'), null);
  assert.equal(p.ruteTerbitkan('ISSUED'), null);
  assert.equal(p.ruteTerbitkan('CHECKED'), null);
  assert.equal(p.ruteTerbitkan('SHIPPED'), null);
  assert.equal(p.ruteTerbitkan(''), null);
  assert.equal(p.ruteTerbitkan(undefined), null);
});

tes('bolehTerbitkanLembar hanya untuk status yang punya lembar', () => {
  for (const s of ['REVISI_DOKUMEN', 'ISSUED', 'CHECKED', 'PROBLEM']) assert.equal(p.bolehTerbitkanLembar(s), true, s);
  for (const s of ['PENDING', 'PREPARED', 'SHIPPED', 'RECEIVED', 'COMPLETED', '', undefined]) assert.equal(p.bolehTerbitkanLembar(s), false, String(s));
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node test/pengiriman-lib.mjs`
Expected: FAIL.

- [ ] **Step 3: Tulis tes murni untuk `labelRevisi` dan `ringkasLembar` di web**

Spec §2.9 menaruh keduanya di `src/lib/pengiriman.ts` (web), terpisah dari
`src/lib/nomor.js` di API — dua repo, dua bahasa, tidak bisa saling impor.
Tambahkan ke `test/pengiriman-lib.mjs`:

```js
tes('labelRevisi tidak pernah menampilkan Revisi 0', () => {
  assert.equal(p.labelRevisi(0), '');
  assert.equal(p.labelRevisi(1), 'Revisi 1');
  assert.equal(p.labelRevisi(3), 'Revisi 3');
  for (const buruk of [-1, 1.5, '1', null, undefined, NaN]) {
    assert.equal(p.labelRevisi(buruk), '', `labelRevisi(${String(buruk)}) harus kosong, bukan mengarang`);
  }
});

tes('ringkasLembar memakai lembar AKTIF saja', () => {
  const lembar = [
    { status: 'AKTIF', urutan: 1, revisi_ke: 0, nomor_sj: 'ELT 000001-1226' },
    { status: 'AKTIF', urutan: 2, revisi_ke: 2, nomor_sj: 'ELT 000005-1226' },
    { status: 'BATAL', urutan: 2, revisi_ke: 0, nomor_sj: 'ELT 000002-1226' },
    { status: 'HILANG', urutan: 3, revisi_ke: 0, nomor_sj: 'ELT 000003-1226' },
  ];
  const h = p.ringkasLembar(lembar);
  assert.equal(h.jumlahAktif, 2);
  assert.equal(h.revisiMaks, 2);
  assert.equal(h.nomorPertama, 'ELT 000001-1226');
  assert.equal(p.ringkasLembar([]).jumlahAktif, 0);
  assert.equal(p.ringkasLembar(null).nomorPertama, '');
});
```

Catatan penting: `labelRevisi` di web **tidak melempar** untuk nilai asing,
sedangkan `labelRevisi` di `nomor.js` API **melempar**. Perbedaan itu disengaja:
API harus menolak data yang tidak sah sebelum menulis; web hanya menghias layar,
dan satu nilai aneh tidak boleh menjatuhkan halaman. Jangan menyeragamkan keduanya
dengan menghapus salah satu perilaku — tes di kedua sisi mengunci perbedaan itu.

- [ ] **Step 4: Jalankan, pastikan gagal**

Run: `node test/pengiriman-lib.mjs`
Expected: FAIL — `p.labelRevisi`/`p.ringkasLembar` belum diekspor dari `src/lib/pengiriman.ts`.

- [ ] **Step 5: Implementasikan lib dan api**

- `labelRevisi(revisiKe)`: kembalikan `''` bila bukan bilangan bulat `>= 1`; selain itu `'Revisi ' + revisiKe`.
- `ringkasLembar(lembar)`: bentuk kembalian sama persis dengan versi API (`{ jumlahAktif, revisiMaks, nomorPertama }`); `null`/bukan larik → angka nol.
- `ruteTerbitkan`: hanya `PREPARED` dan `PROBLEM`; selain itu `null`. Jangan `trim()`/ubah huruf status.
- `bolehTerbitkanLembar(status)`: `['REVISI_DOKUMEN','ISSUED','CHECKED','PROBLEM'].includes(status)`.
- `api.terbitkanLembar(orderId, { lembarId, truk?, plat?, supir?, jumlahKoli? })` → aksi Worker `terbitkanLembar`.
- `api.tandaiLembarHilang(orderId, { lembarId, alasan })` → aksi `tandaiLembarHilang`.
- `api.pulihkanQr(orderId, { lembarId? })` → aksi `pulihkanQr`.

- [ ] **Step 6: Jalankan tes**

Run: `node test/pengiriman-lib.mjs`
Expected: PASS.

- [ ] **Step 7: Ubah halaman detail**

- Ganti seluruh blok `revisi` menjadi daftar lembar dikelompokkan per `urutan`: nomor SJ, label revisi (`labelRevisi`), jumlah item, status (`AKTIF`/`BATAL`/`HILANG`), alasan batal.
- Panel pemeriksaan checker berjalan **per lembar**: pilih lembar AKTIF yang belum lengkap, isi 16 baris, kirim `{ lembarId, baris }`.
- Tombol `Cetak Surat Jalan` memanggil `cetakSuratJalan(lembarAktif)`; tombol per lembar mencetak satu lembar.
- Tombol `Terbitkan ulang lembar ini` muncul bila `bolehTerbitkanLembar(status)` dan lembar itu punya temuan checker; memanggil `api.terbitkanLembar` dengan `await segarkan(true)`.
- Tombol `Tandai lembar hilang` muncul saat status `SHIPPED`+; membuka dialog alasan.
- Tombol `Pulihkan QR` memanggil `api.pulihkanQr(orderId, {})`.
- Semua aksi optimistis: perbarui state lokal dulu, verifikasi di latar, gulung balik bila server menolak, dan tampilkan toast.

- [ ] **Step 8: Perluas tes peramban halaman detail**

Tambahkan ke `test/pengiriman-detail-peramban.mjs`:
- Fixture 3 lembar AKTIF + 1 BATAL. Halaman menampilkan 4 nomor.
- Kendali negatif: fixture tanpa temuan → tombol "Terbitkan ulang lembar ini" TIDAK ada.
- Fixture dengan temuan di lembar 2 → tombol itu ada TEPAT satu, dan berada di kartu lembar 2.
- Klik tombol cetak → jendela cetak berisi 3 halaman (dibaca dari `window.__CETAK__` yang dipasang stub).

- [ ] **Step 9: Jalankan tes peramban**

Run: `node test/pengiriman-detail-peramban.mjs`
Expected: PASS.

- [ ] **Step 10: Kendali negatif mutan**

- Buat `ruteTerbitkan('REVISI_DOKUMEN')` kembali `'terbitkan'` → tes harus GAGAL.
- Buat `labelRevisi(0)` menjadi `'Revisi 1'` → tes harus GAGAL.
- Sembunyikan tombol "Terbitkan ulang lembar ini" untuk semua status → tes peramban (fixture dengan temuan) harus GAGAL.

- [ ] **Step 11: Commit**

```powershell
git add src/pages/PengirimanDetail.tsx src/lib/pengiriman.ts src/lib/api.ts test/pengiriman-lib.mjs test/pengiriman-detail-peramban.mjs
git commit -F .tmp-pesan.txt
```

Isi: `feat(web): halaman detail menampilkan dan mencetak surat jalan per lembar`

---

## Task 12: Halaman terima, kartu, pencarian, Worker

**Files:**
- Modify: `C:\Users\kassa\gudanghub\src\lib\terima.ts` (`DataTerima.dokumen` → `lembar`)
- Modify: `C:\Users\kassa\gudanghub\src\pages\Terima.tsx`
- Modify: `C:\Users\kassa\gudanghub\src\components\pengiriman\kartu-pengiriman.tsx`
- Modify: `C:\Users\kassa\gudanghub\src\components\dashboard\tab-pengiriman.tsx`
- Modify: `C:\Users\kassa\gudanghub\src\lib\dashboard.ts` (tambah `badgePengiriman`)
- Modify: `C:\Users\kassa\gudanghub\src\lib\tampilan.ts`
- Modify: `C:\Users\kassa\Documents\cf-workers\gudanghub-proxy\worker.js:944-956,1052-1055`
- Test: `C:\Users\kassa\gudanghub\test\terima.mjs`, `test\dashboard-lib.mjs`, `test\pengiriman-peramban.mjs`

**Interfaces:**
- Consumes: Task 9, 11.
- Produces: `DataTerima.lembar: { id, urutan, revisiKe, nomorSj, nomorTransaksi, kodeToko, tanggal }`; `badgePengiriman(row) -> string` diekspor dari `src/lib/dashboard.ts`; Worker meneruskan `lembar[]`, `dipulihkan[]`, dan dua aksi baru.

**Catatan lokasi `badgePengiriman`:** taruh di `src/lib/dashboard.ts`, bukan di
`tab-pengiriman.tsx`. `test/dashboard-lib.mjs` memuat modul
`src/lib/dashboard.ts` lewat `loadTsModule` (baris 17 berkas itu), jadi fungsi
yang ditulis di dalam JSX tidak akan pernah bisa diuji — dan itu persis cacat
"keputusan bercabang di JSX" yang sudah tercatat.

- [ ] **Step 1: Tulis tes yang gagal**

`test/terima.mjs` — berkas itu memakai `tes(...)` dan modul `t` (baris 23):

```js
tes('kunci isi terima memakai token dan jumlah baris lembar', () => {
  assert.equal(t.kunciIsiTerima('tok', [{ orderItemId: 1 }]), 'tok:1');
  assert.notEqual(
    t.kunciIsiTerima('tok', [{ orderItemId: 1 }]),
    t.kunciIsiTerima('tok', [{ orderItemId: 1 }, { orderItemId: 2 }]),
  );
});
```

(Tes ini sudah ada — pastikan tetap lulus dengan bentuk `baris` per lembar.
Kalau namanya sudah dipakai, jangan menduplikasi; cukup pastikan lulus.)

`test/dashboard-lib.mjs` — berkas itu memakai `tes(...)` dan modul `m` (baris 20):

```js
tes('badge menampilkan jumlah lembar saat belum ada revisi', () => {
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: 0 }), '+3 lembar');
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: 2 }), 'revisi 2');
  assert.equal(m.badgePengiriman({ jumlah_lembar: 1, revisi_maks: 0 }), '');
  assert.equal(m.badgePengiriman({}), '');
  assert.equal(m.badgePengiriman(null), '');
  assert.equal(m.badgePengiriman({ jumlah_lembar: '3', revisi_maks: 0 }), '', 'nilai tak terbaca tidak boleh dikarang');
});
```

`test/pengiriman-peramban.mjs`:
- Kartu pengiriman dengan 3 lembar menampilkan nomor pertama + `+2 lembar`.
- Kendali negatif: 1 lembar → tidak ada `+` tambahan.

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node test/dashboard-lib.mjs`
Expected: FAIL — `badgePengiriman` belum ada.

- [ ] **Step 3: Implementasikan**

- `terima.ts`: ganti `dokumen` menjadi `lembar`; `DataTerima.baris` tetap item lembar itu.
- `Terima.tsx`: tampilkan nomor lembar + label revisi di kepala; kirim `{ baris }` seperti sekarang (token sudah menentukan lembar).
- `kartu-pengiriman.tsx`: `nomorSj` pertama + `+N lembar` bila `jumlah_lembar > 1`; hapus tampilan nomor faktur.
- `src/lib/dashboard.ts`: ekspor `badgePengiriman(row)` murni; `tab-pengiriman.tsx` hanya memanggilnya.
- `tampilan.ts`: pencarian mencocokkan seluruh `nomorSj` lembar (bukan hanya satu).
- Worker: tambah `case "terbitkanLembar"` → `POST /pengiriman/:id/terbitkan-lembar`; `case "tandaiLembarHilang"` → `POST /pengiriman/:id/lembar-hilang`; `pulihkanQr` meneruskan `{ lembarId }` dan mengembalikan `dipulihkan` utuh; `terbitkanDokumen`/`terbitkanRevisi` mengembalikan `lembar` utuh (bukan hanya `dokumen`).

- [ ] **Step 4: Buang `nomorFaktur` dari bentuk data dokumen di web**

Faktur tidak lagi dicetak dan tidak lagi diterbitkan API, jadi `nomorFaktur` harus
hilang dari tipe — bukan dibiarkan `''` yang menyamar sebagai "belum terbit".

Ubah di repo web:

| Berkas | Perubahan |
|---|---|
| `src/lib/pengiriman.ts:388` | `DokumenServer` → `{ nomorSj: string; revisiKe: number \| null; jumlahLembar: number }`; hapus `nomorFaktur` dan seluruh pembacaannya di `tambalDokumen` |
| `src/lib/tampilan.ts:673` | hapus `readonly nomorFaktur?: string` |
| `src/pages/Pengiriman.tsx:472-478` | bentuk `DokumenServer` baru; `jumlahLembar` dari `r.lembar.length` |
| `src/pages/PengirimanDetail.tsx:77,1086,2221` | hapus baris `Faktur: ...` dan field `nomorFaktur` |
| `src/components/pengiriman/kartu-pengiriman.tsx:149-151` | hapus `- Faktur ...` |
| `test/pengiriman-lib.mjs` | semua fixture `nomorFaktur` dihapus; tambahkan `jumlahLembar` |
| `test/pengiriman-detail-peramban.mjs:290`, `test/pengiriman-peramban.mjs:233` | hapus `nomorFaktur` dari fixture |

Tambahkan ke `test/pengiriman-lib.mjs`:

```js
tes('DokumenServer tidak lagi memuat nomorFaktur', () => {
  const h = p.tambalDokumen(
    [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }],
    'a',
    { nomorSj: 'ELT 000001-1226', revisiKe: 0, jumlahLembar: 3 },
  );
  assert.equal(h[0].nomorSj, 'ELT 000001-1226');
  assert.equal(h[0].jumlahLembar, 3);
  assert.equal('nomorFaktur' in h[0], false);
});
```

- [ ] **Step 5: Jalankan tes**

Run: `node test/terima.mjs && node test/dashboard-lib.mjs && node test/pengiriman-peramban.mjs && node test/pengiriman-lib.mjs`
Expected: PASS.

- [ ] **Step 6: Kendali negatif mutan**

- Kembalikan `badgePengiriman` agar memakai `revisi_aktif` → tes harus GAGAL.
- Hapus `+N lembar` → tes kartu harus GAGAL.
- Kembalikan `nomorFaktur` ke `DokumenServer` → tes `'nomorFaktur' in h[0] === false` harus GAGAL.

- [ ] **Step 7: Commit**

```powershell
git add src/lib/terima.ts src/pages/Terima.tsx src/pages/Pengiriman.tsx src/pages/PengirimanDetail.tsx src/components/pengiriman/kartu-pengiriman.tsx src/components/dashboard/tab-pengiriman.tsx src/lib/dashboard.ts src/lib/tampilan.ts src/lib/pengiriman.ts test/terima.mjs test/dashboard-lib.mjs test/pengiriman-peramban.mjs test/pengiriman-lib.mjs test/pengiriman-detail-peramban.mjs
git commit -F .tmp-pesan.txt
```

Worker (repo terpisah):
```powershell
cd C:\Users\kassa\Documents\cf-workers\gudanghub-proxy
git add worker.js
git commit -F .tmp-pesan.txt
```

Isi: `feat(worker): aksi terbitkan lembar dan penandaan lembar hilang`

---

## Task 13: Regresi penuh dan kesiapan deploy

**Files:**
- Modify: `C:\Users\kassa\gudanghub\package.json` (daftar `npm test`)
- Modify: `C:\Users\kassa\Documents\gudanghub-api\test\*.test.mjs` (perbaiki tes yang masih memakai `pengiriman_revisi`/`nomorFaktur`/`revisi_id`)
- Modify: `C:\Users\kassa\.agents\skills\gudanghub-knowledge\JEBATAN.md`

**Interfaces:**
- Consumes: seluruh task sebelumnya.
- Produces: seluruh rangkaian tes hijau, `tsc` bersih, `vite build` sukses, catatan JEBA TAN diperbarui.

- [ ] **Step 1: Cari sisa pemakaian nama lama**

Run:
```powershell
cd C:\Users\kassa\Documents\gudanghub-api; Get-ChildItem -Recurse src,test -Include *.js,*.mjs | Select-String -Pattern "pengiriman_revisi|nomor_faktur|nomorFaktur|revisi_id|revisiAktif|jumlahCek|jumlahCekPenerima|jumlahTtd|buatNomorDokumen|PREFIX_DOKUMEN"
cd C:\Users\kassa\gudanghub; Get-ChildItem -Recurse src,test -Include *.ts,*.tsx,*.mjs | Select-String -Pattern "nomorFaktur|revisiAktif|revisi_aktif|dokumen\.revisiKe"
```
Expected: setiap hasil ditangani — diubah atau dihapus. Tidak boleh ada sisa yang hanya "masih jalan kebetulan".

- [ ] **Step 2: Daftarkan tes web baru**

Tambahkan `&& node test/cetak-surat-jalan-peramban.mjs` ke `scripts.test` di `package.json`, setelah `test/pengiriman-detail-peramban.mjs`.

- [ ] **Step 3: Jalankan seluruh tes API**

Run: `cd C:\Users\kassa\Documents\gudanghub-api; node --test --test-concurrency=1`
Expected: semua PASS. Bila ada `ECONNRESET`/`ETIMEDOUT`, jalankan per berkas.

- [ ] **Step 4: Jalankan seluruh tes web**

Run: `cd C:\Users\kassa\gudanghub; npm test`
Expected: semua PASS.

- [ ] **Step 5: Typecheck dan build**

Run: `cd C:\Users\kassa\gudanghub; npx tsc --noEmit; npx vite build`
Expected: `tsc` tanpa keluaran galat; `vite build` exit 0.

- [ ] **Step 6: Verifikasi jalur penuh di database uji**

Jalankan satu order 40 item lewat seluruh rantai lewat HTTP: terbitkan (3 lembar) → periksa 3 lembar → foto → berangkat → terima 3 lembar → selesaikan. Lalu satu order 20 item yang lembar keduanya ditandai hilang: pastikan `RECEIVED_ISSUE`, `COMPLETED` ditolak sampai koreksi stok diputuskan, lalu diterima.

Catat keluaran nyata (nomor SJ, status tiap langkah) di pesan commit.

- [ ] **Step 7: Kendali negatif mutan lintas rantai**

Regresi hijau belum membuktikan penjaganya bekerja. Jalankan empat mutan berikut
pada kode yang SUDAH selesai, pastikan tes yang disebut GAGAL, lalu kembalikan
dan pastikan hijau lagi:

| Mutan | Tes yang harus GAGAL |
|---|---|
| `hitungKonteks` mengembalikan `jumlahLembarAktif` termasuk lembar `HILANG` | `lembar HILANG tidak dihitung sebagai lembar aktif` |
| `cek-checker` menerima baris kurang dari jumlah item lembar | `memeriksa 15 dari 16 item ditolak` |
| `terima` tidak memeriksa `lembar_id` token | `token lembar 2 ditolak untuk baris lembar 1` |
| `batal-dokumen` membatalkan SEMUA lembar, bukan yang dipilih | `terbitkan-lembar hanya mengganti lembar yang dipilih` |

Bila ada mutan yang lolos, itu cacat tes — perbaiki tesnya sebelum commit, jangan
mencatatnya sebagai "mutan ekuivalen".

- [ ] **Step 8: Perbarui `JEBATAN.md`**

Tambahkan cacat nyata yang ditemukan selama pengerjaan, dengan penomoran lanjut dari 40. Minimal catat bila terjadi: tes lolos hampa, mutan ekuivalen, atau asersi yang dipenuhi sumber lain.

- [ ] **Step 9: Commit**

```powershell
git add package.json test/
git commit -F .tmp-pesan.txt
```

Isi: `test: regresi surat jalan per lembar`

- [ ] **Step 10: Lapor, JANGAN push**

Laporkan hasil regresi ke pengguna dan **tunggu persetujuan eksplisit** sebelum `git push` dan deploy (Vercel API, Cloudflare Worker, Cloudflare Pages).
