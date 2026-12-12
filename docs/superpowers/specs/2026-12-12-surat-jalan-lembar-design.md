# Surat Jalan Dipecah per Lembar, Penomoran Toko, dan Cetak Tanpa Faktur

**Tanggal:** 2026-12-12
**Status:** Disetujui 2026-12-12
**Repositori:** `gudanghub` (web), `gudanghub-api` (API), `gudanghub-proxy` (Worker)

---

## 1. Intent dan alasan

### Yang diminta

> "Orderan 40 item bahkan 100 item dipecah-pecah surat jalannya menjadi beberapa
> bagian, tidak digabung jadi 1 surat jalan. Masing-masing 1 surat jalan memuat
> maksimal 16 item barang. Website ini hanya mengeluarkan surat jalan. Faktur
> resmi dikeluarkan cetak tersendiri di komputer lain menggunakan iPOS. Nomor
> surat jalan: ELT 000001-1226. Semua cabang nomor urutnya gabung; hanya kode
> toko yang berganti. Desain surat jalan ikuti persis foto. Keterangan revisi
> hanya muncul kalau memang ada revisi."

### Kenapa

Faktur resmi diterbitkan iPOS di komputer lain. Kalau website juga menerbitkan
faktur, ada dua sumber nomor faktur untuk satu penjualan, dan yang tercetak di
gudang bisa berbeda dari yang dipakai bagian keuangan. Surat jalan adalah
satu-satunya dokumen yang dipegang supir dan cabang, jadi hanya surat jalan yang
dicetak di sini.

Pemecahan 16 item bukan soal selera tata letak: satu lembar surat jalan yang
memuat 100 baris tidak bisa diperiksa checker satu per satu di atas meja muat,
dan tidak bisa ditandatangani penerima per bagian. Kertas yang dipegang orang
memang satu lembar untuk 16 baris.

### Keputusan yang sudah diambil bersama

| Pertanyaan | Keputusan |
|---|---|
| Tiap lembar berdiri sendiri atau satu pemeriksaan untuk semua? | **Tiap lembar berdiri sendiri** — nomor, QR, pemeriksaan, dan tanda tangan sendiri |
| Kalau satu lembar bermasalah, apa yang terbit ulang? | **Hanya lembar itu** — lembar lain tetap berlaku |

### Kondisi kode sekarang (hasil pemeriksaan, bukan dugaan)

| Hal | Keadaan sekarang | Akibat bila tidak diubah |
|---|---|---|
| Dokumen | `pengiriman_revisi` — satu baris per putaran revisi, `UNIQUE (pengiriman_id, revisi_ke)`, satu `AKTIF` per pengiriman | Tidak bisa menyatakan "lembar 2 batal, lembar 1 dan 3 masih sah" |
| Nomor | `buatNomorDokumen('SJ', ...)` → `SJ-20261212-CB004-R4` | Tidak ada nomor urut global, tidak ada kode toko |
| Cetak | `cetak-dokumen.tsx` mencetak FAKTUR + SURAT JALAN dalam satu jendela | Faktur ganda dengan iPOS |
| QR | `qr_token.pengiriman_id` — satu token hidup per pengiriman | Tiga lembar tidak bisa punya tiga QR |
| Pemeriksaan | `pengiriman_cek.revisi_id`, satu pemeriksaan untuk semua baris order | Checker tidak bisa memeriksa per kertas |
| Tanda tangan | `pengiriman_ttd` unik `(pengiriman_id, peran)` | Dua lembar tidak bisa ditandatangani terpisah |
| Penerimaan | `POST /terima/:token` menerima seluruh order | Satu lembar hilang di jalan tidak bisa ditandai |
| Gembok | `periksaGembok` memakai `jumlahCek`/`jumlahCekPenerima` per order | Rantai tidak mengenal lembar |
| Revisi di kertas | Selalu tercetak `Revisi ke-N`, termasuk `Revisi ke-1` | Melanggar permintaan "kalau tidak ada revisi jangan tampilkan" |

Fakta pendukung yang mengubah rencana:

- **Rekap keuangan tidak memakai nomor faktur.** `src/routes/rekap.js` menghitung
  nilai dari `orders`/`order_items`. Jadi faktur aman berhenti diterbitkan tanpa
  merusak angka laporan.
- **`pengiriman_cek` sudah punya kolom revisi** — jalur pemeriksaan per dokumen
  sudah ada, tinggal diarahkan ke lembar.
- **Dua kolom laporan ikut berubah arti dan wajib ikut diperbaiki.** Ini bukan
  daerah yang aman ditinggalkan:
  - `rekap.js` `barisAudit` menghitung `jumlah_ttd` sebagai
    `count(*) FROM pengiriman_ttd WHERE pengiriman_id = ...` dan
    mendokumentasikannya "0, 1, atau 2". Dengan TTD per lembar, order tiga lembar
    menghasilkan 6 — angka itu akan terbaca sebagai pelanggaran padahal tidak.
  - `dashboard.js` menghitung `revisi_aktif` sebagai
    `count(*) FROM pengiriman_revisi WHERE status='AKTIF'`, dan
    `tab-pengiriman.tsx` menampilkan `revisi_aktif > 1 ? 'revisi N'`. Order baru
    dengan tiga lembar akan tampil "revisi 3" padahal belum pernah direvisi.

  Keduanya ditangani di §2.11.

---

## 1b. Pendekatan yang dipertimbangkan

Tiga cara membangun dokumen per lembar, sebelum sampai ke rancangan di §2:

**Cara 1 — tabel `pengiriman_lembar` di bawah `pengiriman_revisi`.**
Putaran revisi tetap satu baris per order, lembar jadi anaknya. Kelihatannya
paling sedikit mengubah kode, tetapi begitu satu lembar boleh direvisi sendirian
(§1 keputusan kedua), status AKTIF/BATAL hidup di tingkat lembar — sehingga
`pengiriman_revisi` menyimpan baris AKTIF yang tidak lagi mewakili apa pun.
Dua tempat sama-sama mengaku sebagai dokumen sah. Ditolak.

**Cara 2 — satu baris revisi per lembar.** `revisi_ke` dipakai sebagai nomor
lembar: 40 item jadi tiga baris dengan `revisi_ke` 1, 2, 3. Tidak perlu tabel
baru. Tetapi `revisi_ke` lalu berarti dua hal sekaligus — nomor revisi **dan**
nomor lembar — sehingga saat lembar 2 direvisi, angkanya tidak bisa dibedakan
dari lembar 1. Ini persis cacat "satu nama field untuk dua makna" yang sudah
berulang di proyek ini. Ditolak.

**Cara 3 — nomor dibuat saat mencetak.** Tidak disimpan, dihitung saat tombol
cetak ditekan. Paling sedikit perubahan, tetapi mencetak ulang menghasilkan nomor
berbeda dan tidak ada jejak nomor mana yang dipegang supir. Melanggar aturan yang
sudah berlaku: semua yang tercetak berasal dari data tersimpan. Ditolak.

**Yang dipilih: `pengiriman_surat_jalan` menggantikan `pengiriman_revisi`.**
Satu baris = satu kertas pada satu putaran terbitnya, dengan `urutan` (identitas
kertas) terpisah dari `revisi_ke` (berapa kali kertas itu diterbitkan ulang).
Dua konsep yang memang berbeda mendapat dua kolom yang berbeda.

---

## 2. Keputusan rancangan

### 2.1 Satu tabel dokumen: `pengiriman_surat_jalan`

`pengiriman_revisi` **diganti** (bukan didampingi) oleh `pengiriman_surat_jalan`.
Satu baris = satu kertas surat jalan pada satu putaran terbitnya.

Kenapa diganti, bukan ditambah tabel anak: dengan keputusan "hanya lembar yang
bermasalah yang terbit ulang", status AKTIF/BATAL hidup di tingkat **lembar**.
Kalau `pengiriman_revisi` tetap menyimpan satu baris AKTIF per pengiriman, ada
dua tempat yang sama-sama mengaku sebagai "dokumen yang sah" — persis cacat
"dua sumber kebenaran untuk satu daftar" yang sudah berulang di proyek ini.

```sql
CREATE TABLE pengiriman_surat_jalan (
  id               bigserial PRIMARY KEY,
  pengiriman_id    bigint NOT NULL REFERENCES pengiriman(id),
  urutan           integer NOT NULL,        -- identitas KERTAS: 1..N, tetap antar revisi
  revisi_ke        integer NOT NULL DEFAULT 0, -- berapa kali kertas INI diterbitkan ulang
  kode_toko        text NOT NULL DEFAULT '',   -- snapshot, mis. 'ELT'
  nomor_urut       integer,                    -- nomor urut global pada periode
  periode          text NOT NULL DEFAULT '',   -- 'MMYY', mis. '1226'
  nomor_sj         text NOT NULL,              -- identitas cetak: 'ELT 000001-1226'
  nomor_transaksi  text NOT NULL DEFAULT '',   -- yang tercetak di kolom No Transaksi: '000001-1226'
  status           text NOT NULL DEFAULT 'AKTIF'
                   CHECK (status IN ('AKTIF','BATAL')),
  alasan_batal     text NOT NULL DEFAULT '',
  dibatalkan_oleh  text NOT NULL DEFAULT '',
  dibatalkan_at    timestamptz,
  diterbitkan_oleh text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pengiriman_id, urutan, revisi_ke)
);

-- Satu kertas hanya boleh punya SATU versi yang berlaku.
CREATE UNIQUE INDEX pengiriman_surat_jalan_satu_aktif
  ON pengiriman_surat_jalan (pengiriman_id, urutan)
  WHERE status = 'AKTIF';

-- Nomor tidak boleh kembar dalam satu periode.
CREATE UNIQUE INDEX pengiriman_surat_jalan_nomor_unik
  ON pengiriman_surat_jalan (periode, nomor_urut)
  WHERE nomor_urut IS NOT NULL;
```

`revisi_ke` **berarti jumlah kali kertas ini diterbitkan ulang**: `0` = terbitan
pertama, `1` = revisi pertama, `2` = revisi kedua. Ini dipilih supaya label di
kertas tidak perlu dihitung ulang di layar: `revisi_ke = 1` → `Revisi 1`.

`nomor_sj`, `nomor_transaksi`, dan `kode_toko` **disimpan**, bukan dihitung saat
cetak. Alasannya: dokumen lama yang dimigrasi tidak bisa dibuat ulang mengikuti
format baru tanpa mengubah nomor yang pernah tercetak, dan mengubah nomor
historis merusak jejak audit. Ketiganya disusun sekali oleh satu fungsi
`susunNomor()` saat terbit; cetak tidak pernah memotong atau menyusun string.

### 2.2 Pembagian item ke lembar

```sql
CREATE TABLE pengiriman_surat_jalan_item (
  id            bigserial PRIMARY KEY,
  lembar_id     bigint NOT NULL REFERENCES pengiriman_surat_jalan(id) ON DELETE CASCADE,
  order_item_id bigint NOT NULL REFERENCES order_items(id),
  urutan_baris  integer NOT NULL,
  UNIQUE (lembar_id, order_item_id)
);
```

Aturan pembagian, satu fungsi murni `bagiLembar(items, maks = 16)`:

- Baris diambil dari `order_items` dengan `item_status <> 'DELETED'`, urut `id`.
- Dipotong 16 per lembar, berurutan. 40 item → 16 + 16 + 8 (3 lembar).
- Tidak ada pengecualian per qty: satu baris item tidak pernah dipecah ke dua
  lembar, karena checker menghitung per baris dan satu baris yang muncul di dua
  kertas membuat qty terbaca dua kali.

Saat satu lembar diterbitkan ulang, daftar itemnya **disalin** dari lembar
sebelumnya, tidak dihitung ulang. Kalau dihitung ulang dan suatu saat urutan
baris order berubah, kertas revisi bisa memuat barang yang berbeda dari kertas
yang sedang dipegang checker.

### 2.3 Penomoran

Format: `<KODE> <NNNNNN>-<MMYY>` → `ELT 000001-1226`.

- `KODE` = kolom baru `cabang.kode_toko`. Isi awal: CB001 `ELT`, CB002 `PM`,
  CB003 `TDM`, CB004 `KEF`.
- `NNNNNN` = nomor urut **global lintas cabang**, 6 digit berawalan nol.
- `MMYY` = bulan dan tahun dua digit, mengikuti **WITA**, bukan UTC.

Penghitung global, reset per bulan:

```sql
CREATE TABLE nomor_surat_jalan_urut (
  periode  text PRIMARY KEY,      -- 'MMYY'
  terakhir integer NOT NULL DEFAULT 0
);
```

Pengambilan nomor selalu SATU pernyataan untuk seluruh blok lembar, sehingga
tiga lembar dari satu penerbitan mendapat tiga nomor berurutan dan tidak ada
permintaan lain yang menyelip di antaranya:

```sql
INSERT INTO nomor_surat_jalan_urut (periode, terakhir)
VALUES ($1, $2)
ON CONFLICT (periode)
DO UPDATE SET terakhir = nomor_surat_jalan_urut.terakhir + $2
RETURNING terakhir;
```

Kembaliannya nomor terakhir; nomor pertama = `terakhir - jumlah + 1`.

Kenapa dihitung di tabel, bukan dari `MAX(nomor_urut)` dokumen yang ada: nomor
yang dibatalkan tetap terpakai. Menghitung dari dokumen AKTIF akan memakai ulang
nomor kertas yang sudah tercetak dan beredar.

Fungsi murni (berkas baru `src/lib/nomor.js`, tanpa impor apa pun):

| Fungsi | Masukan | Keluaran |
|---|---|---|
| `periodeDari(tanggal)` | `Date` | `'1226'` (WITA) |
| `susunNomor({ kodeToko, urut, periode })` | komponen | `{ nomorSj: 'ELT 000001-1226', nomorTransaksi: '000001-1226' }` |
| `bagiLembar(items, maks)` | daftar item | `Item[][]` |
| `labelRevisi(revisiKe)` | `0`, `1`, `2` | `''`, `'Revisi 1'`, `'Revisi 2'` |

Nilai yang tidak terbaca **melempar galat**, tidak jatuh ke nilai yang
menguntungkan (Ruling 30/31). `kodeToko` kosong, `urut` bukan bilangan bulat
positif, atau `periode` bukan 4 digit → lempar.

Karena `susunNomor()` melempar, jalur terbit wajib memeriksa lebih dulu dan
menjawab **409 dengan pesan yang bisa dibaca**, bukan membiarkan galat itu naik
sebagai 500:

> `Kode toko cabang CB005 belum diisi. Lengkapi kode toko cabang sebelum menerbitkan surat jalan.`

Kolom `cabang.kode_toko` / `nama_pelanggan` **tidak punya halaman pengaturan
sendiri**. Rute tulis `cabang` ternyata **ada** di `src/app.js:416-449`
(`POST /cabang`, `PATCH /cabang/:id`, `DELETE /cabang/:id`), tetapi tidak
menerima dua kolom baru itu. Karena itu keduanya ditambahkan ke `POST` dan
`PATCH /cabang` (masing-masing satu baris di daftar kolom dan satu di
`INSERT`/`UPDATE`), sehingga admin yang sudah memakai halaman Kelola Cabang
dapat mengisinya tanpa SQL manual. Pengisian awal empat cabang tetap lewat
migrasi. Ini koreksi atas dugaan awal saya bahwa tidak ada rute tulis `cabang`.

### 2.4 Pemeriksaan per lembar

`pengiriman_cek.revisi_id` diganti nama menjadi `lembar_id`.

`POST /:orderId/cek-checker` menerima `{ lembarId, baris[] }`.

- Lembar wajib milik order itu, berstatus AKTIF.
- Baris yang dikirim wajib **tepat** sama dengan item lembar itu. Kurang satu
  baris ditolak: memeriksa 15 dari 16 baris lalu menekan "selesai" adalah
  pemeriksaan yang tidak sah.
- Baris lama untuk lembar itu dihapus lebih dulu (memeriksa ulang mengulang dari
  bersih), tetapi baris lembar lain tidak disentuh.

Status order setelah pemeriksaan:

| Keadaan setelah penulisan | Status order |
|---|---|
| Ada baris ≠ SESUAI di lembar ini | `REVISI_DOKUMEN` |
| Semua lembar aktif sudah lengkap diperiksa, semua sesuai | `CHECKED` |
| Selain itu | **tidak berpindah** — hanya baris pemeriksaan yang tersimpan |

Cabang ketiga sengaja tidak berpindah status: memeriksa lembar 1 dari 3 bukan
"selesai memeriksa". Yang menulis status tetap hanya `transisiStatus`; jalur
"belum selesai" hanya menulis baris pemeriksaan lewat fungsi bersama
`tulisCekChecker(sql, ...)` yang dipakai kedua jalur.

### 2.5 Penerbitan ulang per lembar

Rute baru `POST /:orderId/terbitkan-lembar`, admin saja:

```
body: { lembarId: number[], truk?, plat?, supir?, jumlahKoli? }
```

- Setiap `lembarId` wajib AKTIF dan milik order itu.
- Untuk tiap lembar: baris lama → `BATAL` (alasan + siapa + kapan), baris baru →
  `revisi_ke` lama + 1, nomor baru dari penghitung global, item disalin.
- Satu QR baru per lembar baru; QR lembar lama dimatikan.
- Status order: `REVISI_DOKUMEN → ISSUED` bila dipanggil dari status itu;
  `PROBLEM → PROBLEM` bila dipanggil dari PROBLEM (barang sudah di cabang, tidak
  dikirim ulang — sama seperti aturan `terbitkan-revisi` yang sudah ada);
  `ISSUED → ISSUED` dan `CHECKED → CHECKED` untuk lembar yang salah cetak atau
  kertasnya rusak, dengan status **tidak berpindah**.
- **Data truk tidak wajib di sini.** Data truk sudah tersimpan sejak terbit
  pertama dan tidak tercetak di surat jalan. Kalau field truk tidak dikirim,
  baris `pengiriman` tidak disentuh sama sekali. Kalau dikirim, nilainya harus
  lolos `validasiDataTruk` sebelum ditulis — bukan `validasiTerbitkan`, karena
  yang diuji hanya isi yang benar-benar dikirim. Menulis string kosong ke kolom
  truk akan menghapus data yang masih dipakai gembok `SHIPPED`.
- Satu jalur tulis: `terbitkanLembar(sql, { orderId, pengguna, body, lembarIds })`.
  Rute `terbitkan` (terbit pertama) dan `terbitkan-revisi` (PROBLEM) memakai
  fungsi yang sama dengan `lembarIds = null` (artinya: seluruh lembar).

**`terbitkan` dipersempit ke `PREPARED` saja.** Hari ini rute itu melayani
`PREPARED` dan `REVISI_DOKUMEN` sekaligus, sehingga satu klik dari
`REVISI_DOKUMEN` akan menerbitkan ulang SEMUA lembar dan membakar nomor untuk
lembar yang tidak pernah dipersalahkan checker. Itu bertentangan langsung dengan
keputusan "hanya lembar yang bermasalah". Karena itu:

| Dari status | Rute | Lembar yang diterbitkan |
|---|---|---|
| `PREPARED` | `terbitkan` | seluruh lembar (set pertama) |
| `REVISI_DOKUMEN` | `terbitkan-lembar` | hanya lembar yang dipilih |
| `PROBLEM` | `terbitkan-revisi` | seluruh lembar |
| `ISSUED`, `CHECKED` | `terbitkan-lembar` | hanya lembar yang dipilih (salah cetak) |

`ruteTerbitkan(status)` di `src/lib/pengiriman.ts` mengikuti tabel ini, dan
`TRANSISI_SAH` tetap tidak berubah: `terbitkan-lembar` bukan perpindahan status,
melainkan penggantian dokumen — presedennya `terbitkan-revisi` yang juga tidak
masuk `AKSI_SAH`.


`POST /:orderId/batal-dokumen` membatalkan **seluruh** lembar aktif (barang
kembali ke antrean siap); terbit berikutnya membuat set baru dengan `revisi_ke`
naik satu per urutan. Pembatalan satu lembar saja tidak disediakan di sini —
kalau yang salah hanya satu kertas, jalurnya `terbitkan-lembar`.

### 2.6 QR dan penerimaan per lembar

- `qr_token.lembar_id` ditambahkan; **satu token hidup per lembar**, bukan per
  pengiriman. Indeks unik parsial `(lembar_id) WHERE dipakai_at IS NULL`.
- QR tidak lagi dikembalikan sebagai satu `qr` di tingkat order. Bentuknya
  berpindah ke dalam tiap lembar: `lembar[].qr = { token, expiresAt, cabangTujuan } | null`.
  Ini yang dibaca layar untuk mencetak, jadi tidak ada lagi `data.qr` yang bisa
  tertukar antar lembar.
- `POST /:orderId/berangkat` **tidak lagi mengembalikan `qr`**. Token sudah
  terbit bersama dokumen; mengembalikan satu token di sini hanya masuk akal
  ketika satu order punya satu lembar.
- `POST /:orderId/pulihkan-qr` menerima `{ lembarId? }`:
  - dengan `lembarId` → hanya lembar itu;
  - tanpa `lembarId` → **semua** lembar AKTIF yang tokennya mati/kedaluwarsa.
  Jawabannya `{ dipulihkan: [{ lembarId, nomorSj, token, expiresAt, baru }] }`,
    bukan satu token. `pastikanTokenQrHidup` dipanggil per lembar.
- `POST /terima/:token` menerima `{ baris[] }` yang wajib tepat sama dengan item
  lembar milik token itu.
- `pengiriman_ttd.lembar_id` ditambahkan; unik `(lembar_id, peran)`.
  `JUMLAH_TTD_WAJIB = 2` tetap, tetapi **per lembar**.
- Status order setelah penerimaan: `RECEIVED`/`RECEIVED_ISSUE` hanya bila
  **semua** lembar aktif sudah diterima; selain itu tidak berpindah.

**Lembar yang hilang di jalan.** Tanpa jalan keluar, satu lembar yang hilang
membuat order menggantung di `SHIPPED` selamanya dan `COMPLETED` tidak pernah
tercapai — persis jalan buntu yang dilarang aturan proyek. Karena itu lembar
punya status ketiga:

```
status text NOT NULL DEFAULT 'AKTIF'
  CHECK (status IN ('AKTIF','BATAL','HILANG'))
```

- `POST /:orderId/lembar-hilang`, admin saja, body `{ lembarId, alasan }`
  (alasan wajib, minimal 10 karakter, sama seperti `validasiBatalDokumen`).
- Hanya dari status `SHIPPED` atau sesudahnya. Lembar jadi `HILANG`, QR-nya
  dimatikan, dan kejadian `LEMBAR_HILANG` masuk garis waktu.
- Lembar `HILANG` **tidak** dihitung sebagai lembar aktif untuk gembok
  penerimaan, tetapi **selisihnya tetap terbuka**: setiap item di lembar itu
  ditulis sebagai temuan `SELISIH` tahap `PENERIMA` dengan qty nyata 0, sehingga
  gembok `COMPLETED` tetap menolak sampai admin memutuskan koreksi stoknya.
  Menghilangnya 16 item tidak boleh selesai hanya karena statusnya diubah.
- `bolehTransisi` dan `TRANSISI_SAH` tidak berubah: ini penggantian keadaan
  dokumen, bukan perpindahan status order.

### 2.7 Gembok

`hitungKonteks` mengembalikan kumpulan angka baru; yang lama dihapus supaya
tidak ada field mati:

| Field lama | Pengganti |
|---|---|
| `jumlahCek` | `jumlahLembarCekLengkap` |
| `jumlahCekPenerima` | `jumlahLembarTerima` |
| `jumlahTtd` | `jumlahLembarTtdLengkap` |
| `revisiAktif` | `lembarAktif` — `{ jumlah, terbitTerakhir }` atau `null` |

"Lembar aktif" di sini **tidak** termasuk lembar `HILANG`.

| Gembok | Syarat baru |
|---|---|
| `CHECKED` | ada lembar aktif; `jumlahLembarCekLengkap >= jumlahLembarAktif` |
| `REVISI_DOKUMEN` | ada lembar aktif; `selisihTerbuka > 0` |
| `SHIPPED` | tidak berubah (data truk, foto, `selisihTerbuka`) |
| `RECEIVED` / `RECEIVED_ISSUE` | `jumlahLembarTerima >= jumlahLembarAktif`; `jumlahLembarTtdLengkap >= jumlahLembarAktif` |
| `COMPLETED` | `selisihTerbuka`; `lembarAktif.terbitTerakhir > problemAt` |

Gembok `REVISI_DOKUMEN` **tidak lagi** menuntut "semua lembar sudah diperiksa".
Checker yang menemukan barang salah di lembar 2 harus bisa langsung melaporkannya
tanpa menunggu lembar 3–7 diperiksa; menuntut sebaliknya membuat temuan
sesungguhnya tertahan sampai sisa muatan selesai diperiksa.

Gembok `COMPLETED` tetap membandingkan **waktu**, bukan nomor revisi, dan tetap
menolak bila waktu tidak terbaca (kegagalan terbuka dilarang).

### 2.8 Cetak: hanya surat jalan, desain mengikuti foto

`cetak-dokumen.tsx` ditulis ulang:

- **Faktur tidak dicetak lagi.** `nomorFaktur` tidak dibuat, tidak disimpan,
  tidak ditampilkan. `buatNomorDokumen('FK', ...)` dan `PREFIX_DOKUMEN` dihapus.
- Satu jendela cetak memuat **semua lembar aktif** order itu, satu lembar per
  halaman, masing-masing dengan nomor dan QR-nya sendiri.
- Ukuran kertas **A4 landscape**, margin 8 mm.

Struktur halaman, mengikuti foto:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ SURAT JALAN                     No Transaksi : 000001-1226   Kasir  : x  │
│                                 Tanggal      : 12/12/2026 13.35.10        │
│ Sales        : ELT              Pelanggan    : PL0003-TOKO    JL. ...     │
│                                                NASIONAL                  │
│                                                                          │
│ ┌────┬──────────┬──────────────────────────────────┬──────────┬────────┐ │
│ │No. │Kode      │Nama Item                         │Jml       │Satuan  │ │
│ ├────┼──────────┼──────────────────────────────────┼──────────┼────────┤ │
│ │ 1  │NN12221   │GELAS MULIA GLASS BMK 19006 POLOS │   144,00 │PCS     │ │
│ │ ...│          │                                  │          │        │ │
│ └────┴──────────┴──────────────────────────────────┴──────────┴────────┘ │
│                                                                          │
│                                              Total Item :    1.144,00   │
│                                                                          │
│ Keterangan :        Diperiksa oleh      Mengetahui         Penerima      │
│                     (............)      (............)     (...........) │
│                                                                  MANAGER │
│ 12/12/2026 13:35                                        [QR]             │
└──────────────────────────────────────────────────────────────────────────┘
```

Ketentuan yang dikunci:

| Unsur | Isi | Catatan |
|---|---|---|
| Judul | `SURAT JALAN`, tebal, huruf besar, di kiri atas | posisi seperti foto |
| `Sales` | `kode_toko` | kiri, di bawah judul |
| `No Transaksi` | `nomor_transaksi` (`000001-1226`) | bukan nomor lengkap |
| `Tanggal` | waktu terbit, `DD/MM/YYYY HH.mm.ss` | titik pada jam, seperti foto |
| `Pelanggan` | `<cabang.id>-<nama_pelanggan>` → `CB001-TOKO NASIONAL KITCHEN` | huruf besar, boleh membungkus dua baris |
| alamat | `cabang.alamat` | kanan, sebaris dengan Pelanggan |
| `Kasir` | nama penerbit | kanan atas |
| Kolom tabel | `No.`, `Kode`, `Nama Item`, `Jml`, `Satuan` | tanpa harga sama sekali |
| `Jml` | `1.144,00` — titik ribuan, koma desimal, 2 desimal | rata kanan |
| `Total Item` | jumlah seluruh `Jml` pada lembar itu | rata kanan |
| `Keterangan` | `order.catatan` bila ada; kosong bila tidak | seperti foto |
| Tanda tangan | `Diperiksa oleh`, `Mengetahui`, `Penerima` + `MANAGER` di bawah Penerima | garis titik-titik |
| Cap waktu bawah | `DD/MM/YYYY HH:mm` | kiri bawah, seperti foto |
| `Revisi` | hanya bila `revisi_ke >= 1` → `Revisi 1`, `Revisi 2` | **tidak pernah** `Revisi 0` |

Tambahan yang tidak ada di foto tetapi dibutuhkan rantai:

- **QR penerimaan**, 22 mm, di kanan bawah, dengan teks kecil "Pindai untuk
  menerima barang". Tanpa QR, cabang tidak punya cara mengklaim penerimaan.
- **Data truk tidak dicetak.** Foto tidak memuatnya. Truk, plat, supir, dan
  jumlah koli tetap tersimpan dan tetap tampil di aplikasi. Kalau bagian
  operasional memerlukannya di kertas, ini titik yang harus dikoreksi.

### 2.9 Web

| Berkas | Perubahan |
|---|---|
| `components/pengiriman/cetak-dokumen.tsx` | ditulis ulang; `cetakSuratJalan(lembar[])`, `TombolCetak` per lembar dan "cetak semua" |
| `pages/PengirimanDetail.tsx` | daftar seluruh versi lembar dikelompokkan per `urutan` (nomor, label revisi, jumlah item, status, alasan batal), tombol cetak per lembar, tombol "Terbitkan ulang lembar ini" untuk lembar yang punya temuan, tombol "Tandai lembar hilang" saat `SHIPPED`+, panel pemeriksaan per lembar, riwayat temuan per lembar |
| `pages/Terima.tsx` | menampilkan nomor lembar dan hanya item lembar itu |
| `components/pengiriman/kartu-pengiriman.tsx` | nomor surat jalan pertama + `+N lembar`, badge `revisi_maks` |
| `lib/pengiriman.ts` | `labelRevisi`, `ringkasLembar`, `ruteTerbitkan` mengikuti tabel §2.5 |
| `lib/api.ts` | `terbitkanLembar(orderId, data)`, `tandaiLembarHilang(orderId, data)`, `pulihkanQr(orderId, { lembarId? })` |
| `lib/terima.ts` | bentuk `dokumen` → `lembar` |
| `lib/tampilan.ts` | pencarian ikut mencocokkan semua nomor lembar |
| `components/dashboard/tab-pengiriman.tsx` | badge `+N lembar` / `revisi N` dari field baru |

Semua aksi tetap optimistis (tanpa muat ulang halaman), dan aksi yang mengubah
sub-entitas memakai `await segarkan(true)`.

### 2.10 Worker

- `terbitkanDokumen`, `terbitkanRevisi` → meneruskan `lembar[]` utuh.
- Aksi baru `terbitkanLembar` → `POST /pengiriman/:id/terbitkan-lembar`.
- Aksi baru `tandaiLembarHilang` → `POST /pengiriman/:id/lembar-hilang`.
- `pulihkanQr` → meneruskan `{ lembarId? }` dan `dipulihkan[]` utuh.
- `getPengirimanDetail` → meneruskan `lembar[]` dan `lembarAktif`.

### 2.11 Laporan yang ikut berubah

Dua kolom laporan memakai hitungan yang tidak lagi bermakna setelah dokumen
dipecah. Keduanya diperbaiki di sini, bukan dibiarkan:

**`rekap.js` `barisAudit`**

| Kolom | Sekarang | Menjadi |
|---|---|---|
| `jumlah_ttd` | `count(*) pengiriman_ttd WHERE pengiriman_id = p.id`, didokumentasikan "0, 1, atau 2" | jumlah **lembar** yang TTD-nya lengkap (2 tanda tangan) |
| `revisi_ke` | `max(r.revisi_ke)` atas `pengiriman_revisi` | `max(revisi_ke)` atas lembar AKTIF, lalu `+ 1` |

Karena `revisi_ke` sekarang berbasis 0, angka yang dilaporkan ke rekap adalah
`max(revisi_ke) + 1` supaya kolom "Revisi Ke" tetap berarti "terbitan ke-berapa"
seperti yang dibaca auditor (terbitan pertama = 1).

**Penambahan itu TIDAK boleh ditaruh di `ringkasLembar()`.** `ringkasLembar()`
mengembalikan `revisiMaks` **mentah** (berbasis 0), karena nilai yang sama dipakai
badge dashboard dengan arti sebaliknya: `revisi_maks === 0` berarti "belum pernah
direvisi" dan ditampilkan `+N lembar`. Kalau `ringkasLembar()` menambahkan 1,
setiap order baru akan tampil "revisi 1" padahal kertasnya belum pernah terbit
ulang — persis kebalikan dari yang diminta.

Karena itu penambahan dilakukan oleh fungsi murni tersendiri di
`src/lib/nomor.js`, satu tempat, dan diuji terpisah:

```js
// `revisi_ke` berbasis 0 (0 = terbitan pertama). Rekap dan surat jalan
// berbicara dalam "terbitan ke-berapa" (mulai 1), jadi konversinya dikumpulkan
// di sini - bukan disebar ke tiap query, dan bukan ditumpangkan ke
// `ringkasLembar()` yang juga dipakai badge dashboard.
export function terbitanKe(revisiMaks) { ... }   // 0 -> 1, 2 -> 3
```

**`dashboard.js`**

`revisi_aktif` diganti dua field:

```
jumlah_lembar : count(*) lembar AKTIF
revisi_maks   : max(revisi_ke) lembar AKTIF   -- 0 berarti belum pernah direvisi
```

`tab-pengiriman.tsx` menampilkan
`revisi_maks > 0 ? 'revisi ' + revisi_maks : '+N lembar'` — jadi order baru tiga
lembar tampil `+3 lembar`, bukan "revisi 3".

### 2.12 Bentuk data detail

`GET /pengiriman/:orderId` mengembalikan **seluruh** versi lembar, bukan hanya
yang AKTIF. Halaman detail memang ada untuk membaca riwayat: versi lama, alasan
batal, dan temuan lapangan harus bisa dibaca berdampingan. Membuang versi `BATAL`
menghapus satu-satunya tempat nomor surat jalan lama bisa dipertanggungjawabkan.

```
{
  order, item, laporan, pengiriman,
  lembar: [                        // SEMUA versi, urut (urutan, revisi_ke)
    { id, urutan, revisiKe, kodeToko, nomorSj, nomorTransaksi, periode,
      status, alasanBatal, dibatalkanOleh, dibatalkanAt,
      diterbitkanOleh, createdAt,
      item: [{ orderItemId, urutanBaris }],
      qr: { token, expiresAt, cabangTujuan } | null,
      cekChecker: [...], cekPenerima: [...], ttd: [...],
      lengkapDiperiksa: boolean, diterima: boolean, ttdLengkap: boolean }
  ],
  lembarAktif: { jumlah, terbitTerakhir, revisiMaks },
  cekChecker, cekPenerima,   // gabungan semua lembar, untuk tampilan ringkas
  koreksiStok, bukaKembali, gembok, foto, ttd, timeline
}
```

`revisi[]` dihapus dari payload: tidak ada dua daftar dokumen yang sama-sama
mengaku sebagai sumber kebenaran. `pengiriman.dokumen` tetap `null` seperti
sekarang dan tidak dipakai lagi.

---

## 3. Migrasi data

`db/migrasi-fase4.sql` (ditambahkan ke daftar berkas di `scripts/migrate.mjs`):

1. `ALTER TABLE cabang ADD COLUMN IF NOT EXISTS kode_toko text NOT NULL DEFAULT ''`
   lalu isi: CB001 `ELT`, CB002 `PM`, CB003 `TDM`, CB004 `KEF`.
2. `ALTER TABLE cabang ADD COLUMN IF NOT EXISTS nama_pelanggan text NOT NULL DEFAULT ''`
   lalu isi dari `nama` yang sudah ada, **dibersihkan dari akhiran
   `– <PIC>`**. Tidak ada kolom kode pelanggan: kode pelanggan yang tercetak
   adalah `cabang.id` (`CB001`).
3. **`cabang.nama` TIDAK diubah.** Data produksi berisi
   `Toko Nasional Kitchen – Arfa`, `Toko Perabot Mama Oesapa – Akmal`, dan
   seterusnya — `nama` adalah nama + PIC yang dipakai seluruh layar aplikasi.
   Mengubahnya menjadi `Toko Nasional Kitchen` akan menghapus akhiran PIC dari
   Dashboard, Laporan, dan halaman lain. Yang perlu benar hanya yang **tercetak
   di kertas**, jadi itu ditaruh di kolom tersendiri: `nama_pelanggan` =
   `Toko Nasional Kitchen` untuk CB001. `src/lib/config.ts` juga **tidak**
   diubah karena alasan yang sama; konstanta itu hanya tampilan awal sebelum
   `getCabang` menjawab.
4. Buat `nomor_surat_jalan_urut`, `pengiriman_surat_jalan`,
   `pengiriman_surat_jalan_item`.
5. Salin `pengiriman_revisi` → `pengiriman_surat_jalan`:
   - `urutan = 1`, `revisi_ke = revisi_ke_lama - 1`
   - `nomor_sj` = nomor lama apa adanya, `nomor_transaksi` = nomor lama,
     `kode_toko` = kode cabang order, `nomor_urut`/`periode` = `NULL`/`''`
   - item = seluruh `order_items` order itu (dokumen lama tidak pernah dipecah)
   - Dokumen lama yang sudah `BATAL` ikut disalin sebagai `BATAL` dengan
     `revisi_ke` lamanya, sehingga riwayatnya utuh. Indeks "satu AKTIF per
     urutan" tetap terpenuhi karena tiap pengiriman hanya punya satu dokumen
     AKTIF.
6. `pengiriman_cek`: tambah `lembar_id` (nullable), isi dari pemetaan
   `revisi_id` lama. Baris `tahap = 'PENERIMA'` yang `revisi_id`-nya `NULL`
   diisi ke lembar AKTIF order itu. Lalu hapus kolom `revisi_id`.
7. `pengiriman_ttd`: tambah `lembar_id` (nullable), isi ke lembar AKTIF,
   ganti unique `(pengiriman_id, peran)` → `(lembar_id, peran)`.
   `lembar_id` sengaja nullable: baris TTD lama yang ordernya tidak punya
   dokumen tetap tersimpan apa adanya, tidak dihapus.
8. `qr_token`: tambah `lembar_id` (nullable), isi ke lembar AKTIF.
9. `DROP TABLE pengiriman_revisi`.

Semua langkah idempoten (`IF NOT EXISTS` / `IF EXISTS`) dan dijalankan
`npm run migrate`. Langkah 6–8 mengisi kolom baru dari data lama; bila sebuah
baris tidak bisa dipetakan, nilainya dibiarkan `NULL` dan barisnya **tidak
dihapus** — riwayat tidak boleh hilang karena migrasi.

---

## 4. Rencana pengujian

Tes harus MERENDER dan MENJALANKAN yang diuji, bukan memeriksa substring.
Berkas uji baru:

### API — murni (tanpa DB)

`test/nomor.test.mjs`
- `periodeDari` memakai WITA: 31 Des 2026 23.30 UTC → `'0127'`, bukan `'1226'`.
- `susunNomor` menghasilkan `ELT 000001-1226` dan `000001-1226`.
- `susunNomor` **melempar** untuk kode kosong, urut 0, urut pecahan, periode `'126'`.
- `bagiLembar`: 0 → lempar; 1 → 1 lembar; 16 → 1; 17 → 2; 40 → 16/16/8; 100 → 7.
- `labelRevisi`: 0 → `''`, 1 → `'Revisi 1'`, 2 → `'Revisi 2'`, nilai asing → lempar.

`test/status.test.mjs` (diperluas)
- `CHECKED` lolos hanya bila `jumlahLembarCekLengkap >= jumlahLembarAktif`.
- `CHECKED` menolak bila 0 lembar aktif.
- `REVISI_DOKUMEN` lolos dengan `selisihTerbuka > 0` walau belum semua lembar diperiksa (kendali positif) dan menolak bila `selisihTerbuka = 0` (kendali negatif).
- `RECEIVED` menolak bila baru 2 dari 3 lembar diterima.
- `COMPLETED` tetap menolak bila `terbitTerakhir <= problemAt`.

### API — basis data

`test/surat-jalan-lembar-db.test.mjs`
- Order 40 item → `terbitkan` membuat 3 lembar, item 16/16/8, nomor berurutan.
- Dua order beda cabang → nomor lanjut global, kode toko berganti.
- Ganti bulan → nomor mulai dari 1 lagi.
- `terbitkan-lembar` untuk lembar 2 → hanya lembar 2 BATAL; lembar 1 dan 3 tetap AKTIF; nomor lembar 2 baru; `revisi_ke` lembar 2 = 1, lembar 1 dan 3 tetap 0.
- `cek-checker` lembar 1 → status TETAP `ISSUED`; lembar 2 dengan temuan → `REVISI_DOKUMEN`; setelah terbit ulang dan diperiksa ulang semua → `CHECKED`.
- `cek-checker` menolak bila baris ≠ item lembar (kurang satu baris).
- `terima` per lembar: lembar 1 → status TETAP `SHIPPED`; lembar terakhir → `RECEIVED`.
- `terima` menolak token lembar 2 untuk baris lembar 1.
- TTD per lembar: unik `(lembar_id, peran)`, dua lembar bisa punya TTD masing-masing.
- `terbitkan` dari `REVISI_DOKUMEN` ditolak (409) — jalurnya `terbitkan-lembar`.
- `terbitkan-lembar` dari `ISSUED` (salah cetak) → status TETAP `ISSUED`, hanya
  lembar itu yang berganti nomor.
- `terbitkan-lembar` tanpa field truk → `pengiriman.truk/plat/supir/jumlah_koli`
  TIDAK berubah (dibandingkan sebelum dan sesudah).
- `terbitkan-lembar` dengan `truk: ''` → 400, dan data truk lama tetap utuh.
- `lembar-hilang`: dari `SHIPPED` → lembar `HILANG`, QR mati, `selisihTerbuka`
  bertambah sebanyak item lembar itu; `COMPLETED` ditolak sampai koreksi stok
  diputuskan; dari `ISSUED` → 409.
- Cabang dengan `kode_toko` kosong → 409 dengan pesan yang menyebut nama cabang,
  bukan 500.
- `pulihkan-qr` tanpa `lembarId` memulihkan SEMUA lembar yang tokennya mati;
  dengan `lembarId` hanya satu.
- Rekap audit: order tiga lembar yang semuanya lengkap melaporkan "TTD lengkap 3",
  bukan 6. Dashboard melaporkan `jumlah_lembar = 3` dan `revisi_maks = 0`.

### Web — peramban sungguhan

`test/cetak-surat-jalan-peramban.mjs`
- Merender `cetakSuratJalan` nyata di Chromium, menangkap dokumen jendela cetak.
- Struktur: judul `SURAT JALAN`, `Sales`, `No Transaksi`, `Tanggal`, `Pelanggan`,
  `Kasir`, `Keterangan`, `Diperiksa oleh`, `Mengetahui`, `Penerima`, `MANAGER`,
  `Total Item` — semuanya ada, dalam urutan itu.
- Kolom tabel tepat 5: `No.`, `Kode`, `Nama Item`, `Jml`, `Satuan`; **tidak ada**
  kolom harga.
- 16 item → satu halaman; 17 item (dua lembar) → dua halaman.
- `Jml` dan `Total Item` berformat `1.144,00`.
- **Kendali negatif:** `revisi_ke = 0` → dokumen TIDAK memuat kata `Revisi`;
  `revisi_ke = 1` → memuat `Revisi 1`.
- Tidak ada teks `FAKTUR` sama sekali.
- Tangkapan layar hasil cetak disimpan di
  `docs/superpowers/specs/2026-12-12-surat-jalan-hasil.png` — **bukan**
  `2026-12-12-surat-jalan-acuan.png`; nama itu sudah dipakai foto acuan asli.
  Dua berkas berbeda tidak boleh memakai satu nama.

**Soal "ikuti persis foto".** Foto aslinya ada di
`C:\Users\kassa\Downloads\SJ NK.jpeg` — di luar repo, jadi tidak bisa dipakai
tes. Saya salin ke repo sebagai acuan dan menambahkan tangkapan layar hasil
cetak di sebelahnya. Perbandingannya **manual oleh Anda**: dua gambar
berdampingan, Anda yang memutuskan apakah posisinya sudah sama. Perbandingan
piksel otomatis sengaja tidak dipakai — foto acuan adalah potret miring dengan
pencahayaan tidak rata, sehingga selisih piksel apa pun akan gagal tanpa
memberitahu apa yang sebenarnya salah. Yang diuji otomatis adalah struktur
(urutan unsur, jumlah kolom, format angka, ada/tidaknya label revisi); yang
dinilai mata adalah kemiripan rupa.

`test/pengiriman-detail-peramban.mjs` (diperluas)
- Halaman detail menampilkan 3 lembar dengan nomor masing-masing.
- Tombol "Terbitkan ulang lembar ini" hanya muncul pada lembar yang punya temuan.

### Regresi

- `tsc --noEmit` bersih, `vite build` exit 0.
- Seluruh tes API/Worker/web yang ada tetap hijau setelah disesuaikan.
- Verifikasi di produksi memakai order uji baru (bukan
  `ORD-20260922-224139-CB004` yang sudah COMPLETED dengan R1–R4).

---

## 5. Keputusan pemilik produk

**Dari percakapan:**

- **Kode pelanggan = id cabang.** `CB001-TOKO NASIONAL KITCHEN`,
  `CB002-TOKO PERABOT MAMA OESAPA`, dan seterusnya. Tidak perlu kolom kode
  pelanggan terpisah; `kode_pelanggan` diisi dari `cabang.id`.
- **Nama CB001 yang benar: `Toko Nasional Kitchen`**, bukan
  `Toko Nasional Eltari`. Nama itu yang **tercetak di surat jalan**, jadi ia
  disimpan di kolom `cabang.nama_pelanggan`. Kolom `cabang.nama` (yang di
  produksi berisi `Toko Nasional Kitchen – Arfa`) dan `src/lib/config.ts`
  **tidak** diubah: keduanya dipakai seluruh layar aplikasi, dan menghapus
  akhiran PIC dari sana bukan yang diminta.

**Yang saya putuskan sendiri (silakan koreksi):**

| Hal | Keputusan saya | Alasan |
|---|---|---|
| Data truk di kertas | tidak dicetak | foto tidak memuatnya |
| Format jam | ikut foto apa adanya: `HH.mm.ss` di kepala, `HH:mm` di cap bawah | meniru acuan; menyeragamkan berarti menyimpang dari foto |
| Kode toko/cabang baru | lewat SQL, tanpa halaman pengaturan | tidak ada rute tulis `cabang` sekarang; menambah halaman hanya untuk tiga kolom memperbesar pekerjaan tanpa diminta |
| Lembar hilang di jalan | status `HILANG` + selisih tetap terbuka | tanpa itu order menggantung di `SHIPPED` selamanya |
| `terbitkan` dari `REVISI_DOKUMEN` | ditutup; jalurnya `terbitkan-lembar` | satu klik tidak boleh membatalkan kertas yang tidak dipersalahkan |
| Perbandingan dengan foto | manual oleh Anda, bukan uji piksel | foto acuan miring dan tidak rata cahaya |

---

## 6. Urutan pengerjaan

Dikerjakan bertahap, tiap tahap di-commit di `main` tetapi **push dan deploy
hanya sekali di akhir**, setelah seluruh rantai hijau — supaya produksi tidak
pernah melihat keadaan setengah jadi (lembar sudah ada tetapi pemeriksaan masih
per order).

1. Skema + migrasi + `src/lib/nomor.js` + tes murni.
2. Penerbitan lembar (`terbitkan`, `terbitkan-lembar`, `batal-dokumen`) + tes DB.
3. Pemeriksaan per lembar + gembok baru + tes.
4. QR dan penerimaan per lembar + TTD per lembar + `lembar-hilang` + tes.
5. Cetak baru (tanpa faktur, desain foto) + tes peramban + tangkapan layar.
6. Web (detail, terima, kartu, pencarian) + Worker + `rekap.js`/`dashboard.js` + tes peramban.
7. Regresi penuh, `tsc`, `build`, verifikasi produksi.

Ukuran pekerjaan ini: **proyek besar**, bukan perubahan kecil. Ia menyentuh
skema, mesin status, enam rute, komponen cetak, tiga halaman, Worker, dan dua
laporan. Perkiraan saya sekitar dua kali lipat pekerjaan "buka kembali / revisi 2"
yang baru selesai — itu yang membuat saya mengusulkan push/deploy sekali di
akhir, bukan per tahap.
