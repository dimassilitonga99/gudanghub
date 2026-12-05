# Digitalisasi Rantai Order → Pengiriman → Penerimaan

**Tanggal:** 2026-12-04
**Status:** Disetujui
**Repositori:** `gudanghub` (web), `gudanghub-api` (API), `gudanghub-proxy` (Worker)

---

## 1. Intent dan alasan

### Kondisi hari ini

Rantai kerja nyata di lapangan berjalan sembilan langkah, tetapi aplikasi berhenti di
langkah ketiga. `orders.status` hanya punya empat nilai: `PENDING`, `APPROVED`,
`REJECTED`, `PICKED`. Setelah picker menyiapkan barang, seluruh jejaknya hilang:

- Admin pusat mencetak form order dari **foto yang dikirim ke grup WhatsApp**.
- Faktur dan surat jalan dibuat manual, tidak ada versi digitalnya.
- Tidak ada catatan truk, supir, jumlah koli, atau foto barang sebelum/sesudah bongkar.
- Cabang tidak pernah mengakui penerimaan secara digital, sehingga klaim terima
  selalu sepihak.
- Selisih kurang/lebih dan barang salah kirim tidak tercatat, sehingga tidak bisa
  ditagih, diretur, atau dibuktikan.
- Kalau ada kesalahan, tidak ada cara mengetahui siapa yang memeriksa apa.

### Yang ingin dicapai

Satu rantai digital yang **transparan, terbuka, terpercaya, bisa dicek, dan bisa dicari
dengan mudah dan real-time** — dari order cabang sampai barang diterima, tanpa perlu
mencari-cari kertas fisik. Data master tersimpan, bisa ditelusuri dari paling awal
sampai akhir, bisa diunduh, dan bisa dicetak.

### Prinsip kerja

**Setiap tahap digembok.** Sistem menolak melanjutkan kalau syarat tahap sebelumnya
belum lengkap — bukan sekadar memperingatkan. Satu pintu darurat: admin boleh membuka
satu gembok, wajib menulis alasan, dan tindakan itu tercatat permanen.

---

## 2. Goals, non-goals, anti-goals

### Goals

1. Rantai status 12 tahap yang menolak dilewati.
2. Picker melaporkan ketersediaan stok **sebelum** admin menyetujui, sehingga revisi
   qty terjadi sebelum ada dokumen tercetak.
3. Checker memeriksa fisik terhadap dokumen kertas dan data online di titik muat.
4. Faktur dan surat jalan terbit sebagai dokumen bernomor, dengan revisi kalau ada
   pembatalan.
5. Cabang menerima barang lewat HP/tablet sendiri, dengan dua tanda tangan
   (supir lalu PIC) di layar PIC.
6. Setiap selisih menggantung sampai admin memutuskan; tidak ada order yang bisa
   selesai dengan selisih terbuka.
7. Order yang sudah selesai bisa dibuka kembali menjadi bermasalah, dengan pengajuan
   dari cabang dan keputusan admin.
8. Dashboard admin yang bisa ditembus sampai detail, dengan preferensi per akun.
9. Berkas master per order dan tiga jenis rekap lintas order, diarsipkan di server dan
   bisa diunduh satu klik dengan rentang tanggal.

### Non-goals

- Aplikasi terpisah untuk supir. Supir tidak punya akun dan tidak login.
- Peran `kasir` terpisah. Admin merangkap kasir.
- Ritase / perjalanan truk sebagai entitas sendiri. Satu truk boleh membawa beberapa
  cabang dengan jam berbeda; foto dan supir dicatat per pengiriman.
- Pemecahan satu order menjadi beberapa pengiriman. Satu order = satu pengiriman utuh.
- Pembangun halaman (drag-and-drop kartu) di dashboard.

### Anti-goals

Rancangan ini **gagal** kalau:

- Ada tahap yang bisa dilewati tanpa jejak.
- Ada selisih yang bisa hilang tanpa keputusan.
- Ada angka stok yang berubah tanpa manusia memutuskan.
- Dokumen sah yang isinya salah dibiarkan beredar.
- Bukti terima bisa diklaim sepihak oleh gudang.
- Fitur tidak bisa dipakai karena menunggu 5.289 label barcode selesai ditempel.

---

## 3. Constraint

| Constraint | Nilai | Dampak |
|---|---|---|
| R2 dari API | **belum ada** | Berkas harus lewat Worker; perlu endpoint internal baru |
| Batas unggah Worker | 400 KB, png/jpeg/webp | Foto HP wajib dikompresi di perangkat |
| `orders.status` | `CHECK` 4 nilai | Perlu migrasi constraint ke 12 nilai |
| Pustaka API | hanya hono, postgres, jose, nodemailer, dotenv | `exceljs` + pembuat PDF baru |
| Pustaka web | ada html2canvas, window.print; tidak ada QR/barcode | Perlu pustaka QR & pemindai |
| Format kode barang | 5.289 `NN` + digit, 7–8 char, tanpa spasi, 0 duplikat | Aman untuk Code128 |
| Kode `SO` lama | 12 barang | Pengecualian: centang manual, bertanda "kode lama" |
| Data lama | 4 order, 4 order_item | Tidak perlu migrasi data |
| Batas waktu Vercel | 300 detik | Cukup untuk membuat laporan |

---

## 4. Pendekatan yang dipertimbangkan

### 4.1 Model data

**Cara 1 — Tabel `pengiriman` + tabel anak per kebutuhan** *(dipilih)*

```
orders ──1:1──► pengiriman
                  ├── pengiriman_revisi   (dokumen, dengan revisi)
                  ├── pengiriman_cek      (cek per baris)
                  ├── pengiriman_foto     (foto per kejadian)
                  └── pengiriman_ttd      (2 tanda tangan)
```

*Kelebihan:* nama tabel menjelaskan isinya; query sederhana; mudah ditelusuri saat ada
masalah; tidak ada lapisan tafsir.
*Kekurangan:* lebih banyak tabel; pola berulang ditulis eksplisit.

**Cara 2 — Model dokumen generik.** Satu tabel `dokumen` untuk faktur, surat jalan,
berita acara, retur, dibedakan kolom `jenis`.
*Kelebihan:* sangat fleksibel. *Kekurangan:* abstrak; butuh lebih banyak kode aplikasi;
orang harus menafsirkan model dulu sebelum bisa menelusuri. Berlebihan untuk 4 cabang.

**Cara 3 — Semua tahap jadi kolom di `orders`.** Tambah `checker_nama`, `supir_nama`,
`jumlah_koli`, `foto_mobil`, `ttd_supir`, dst. langsung di `orders`.
*Kelebihan:* paling cepat. *Kekurangan:* satu order hanya bisa punya satu pengiriman;
foto berupa teks tunggal sehingga tidak bisa menyimpan beberapa foto per kejadian;
`orders` menanggung lima urusan sekaligus.

**Dipilih Cara 1** karena kerapian yang penting bukan pada kode, melainkan pada
kemampuan orang menelusuri saat ada masalah.

### 4.2 Pembuatan berkas

**Cara 1 — Server, diarsipkan.** API buat `.xlsx` + PDF, simpan di R2.
*Kelebihan:* semua perangkat melihat berkas identik; terarsip. *Kekurangan:* dua
pustaka baru; layout PDF di server butuh kerja tersendiri.

**Cara 2 — Browser.** `xlsx` + `jsPDF` di frontend.
*Kelebihan:* tidak membebani API. *Kekurangan:* tiap perangkat menghasilkan berkas
berbeda; tidak ada arsip; HP lemah tersendat; bundle membengkak.

**Cara 3 — Excel diarsipkan server, PDF lewat cetak browser** *(dipilih)*

**Dipilih Cara 3:** yang harus tidak bisa berubah adalah datanya, dan itu dijamin oleh
`.xlsx` yang diarsipkan. PDF di sini untuk dibaca dan dicetak, bukan bukti hukum, jadi
cetak browser memadai. Konsisten dengan cara aplikasi ini sudah mencetak faktur.

### 4.3 Bentuk dashboard

**Cara 1 — Satu halaman panjang, semua kartu ditumpuk.** Tidak dipilih: "lengkap"
berubah jadi "tidak terbaca"; mata tidak tahu harus melihat ke mana.

**Cara 2 — Enam tab berurusan, default "Hari Ini" + angka merah** *(dipilih)*

**Cara 3 — Pembangun halaman penuh (Tingkat 3).** Tidak dipilih: proyek tersendiri;
admin akan mengaturnya sekali lalu tidak pernah lagi.

**Dipilih Cara 2** dengan pengaturan Tingkat 2: tab pembuka, urutan tab, sembunyikan tab.
Tab **Perlu Tindakan** tidak boleh disembunyikan.

---

## 5. Rantai status

```
PENDING      cabang ajukan order
   │
   ▼
STOCK_CHECK  picker lapor per item: stok tersedia, bisa disiapkan, kurang berapa
   │
   ▼
REVIEW       admin lihat laporan picker → revisi qty / hapus item
   │
   ▼
APPROVED     cabang setuju revisi (satu ketukan)
   │
   ▼
PREPARED     picker siapkan sesuai hasil revisi
   │
   ▼
ISSUED       admin/kasir terbitkan faktur + surat jalan (kertas + digital)
   │           checker memegang kertasnya dari titik ini
   ▼
CHECKED      checker cek saat muat: kertas faktur + kertas SJ + online + fisik
   │
   │  ada yang tidak sesuai?
   │        │
   │        ├── ya ──► REVISI_DOKUMEN   admin batalkan dokumen, terbitkan revisi,
   │        │                            checker cek ulang (kembali ke ISSUED)
   │        ▼
   ▼  semua sesuai
SHIPPED      truk, plat, supir, koli, foto supir/mobil/sebelum & sesudah bongkar
   │
   ├──► RECEIVED ──────► COMPLETED            semua sesuai
   └──► RECEIVED_ISSUE ─► (admin putuskan) ─► COMPLETED   ada selisih

COMPLETED ──► PROBLEM ──► (koreksi, revisi 2) ──► COMPLETED
```

`REJECTED` dipertahankan sebagai status terminal untuk order yang ditolak seluruhnya.

**Mengapa dokumen terbit sebelum pemeriksaan.** Checker membandingkan fisik barang
dengan faktur dan surat jalan **cetak** yang sudah ada di tangannya. Kalau dokumen
baru terbit setelah pemeriksaan, checker tidak punya pembanding apa pun dan
pemeriksaannya tidak bisa dipertanggungjawabkan.

**Mengapa ada `REVISI_DOKUMEN`.** Saat checker menemukan selisih, barang tidak boleh
keluar gudang. Status tersendiri memberi admin antrean yang jelas - terpisah dari
order yang sudah bersih - dan membuat tiap putaran revisi terbaca sebagai peristiwa
sendiri di garis waktu.

### 5.1 Gembok

| Transisi | Syarat lolos |
|---|---|
| `PENDING → STOCK_CHECK` | Order punya minimal 1 item |
| `STOCK_CHECK → REVIEW` | Picker sudah melapor **semua** baris (stok tersedia, bisa disiapkan) |
| `REVIEW → APPROVED` | Admin sudah memutuskan tiap baris; cabang sudah menyetujui revisi |
| `APPROVED → PREPARED` | — |
| `PREPARED → ISSUED` | Truk, plat, supir, dan jumlah koli terisi (nomor surat jalan dicetak dengan data itu) |
| `ISSUED → CHECKED` | Ada revisi dokumen AKTIF; semua baris dicentang checker; **semua** hasilnya SESUAI |
| `ISSUED → REVISI_DOKUMEN` | Ada revisi dokumen AKTIF; semua baris dicentang; minimal satu hasilnya tidak SESUAI |
| `REVISI_DOKUMEN → ISSUED` | Admin menerbitkan revisi baru; revisi lama menjadi BATAL (nomornya tetap tersimpan) |
| `ISSUED → PREPARED` | Admin membatalkan dokumen secara manual dengan alasan tertulis |
| `CHECKED → SHIPPED` | Truk, plat, supir, jumlah koli, dan 4 foto wajib ada; **tidak ada selisih terbuka** |
| `SHIPPED → RECEIVED/RECEIVED_ISSUE` | Semua baris dicek PIC; 2 tanda tangan ada (supir lalu penerima) |
| `RECEIVED → COMPLETED` | Semua baris SESUAI |
| `RECEIVED_ISSUE → COMPLETED` | Admin sudah memutuskan tiap selisih; koreksi stok sudah diputuskan |
| `COMPLETED → PROBLEM` | Ada pengajuan buka kembali dari cabang yang disetujui admin |

**Selisih terbuka dihitung dari `hasil`, bukan dari `selisih` qty.** `SALAH_BARANG`
tidak punya hitungan qty sehingga `selisih`-nya nol; kalau dihitung dari qty, salah
kirim akan dianggap "tidak ada masalah" dan truk boleh berangkat membawa barang yang
salah. Temuan checker dianggap selesai ketika dokumen direvisi dan diperiksa ulang,
sehingga hanya temuan atas revisi AKTIF yang dihitung. Temuan penerima dianggap
selesai ketika admin memutuskan koreksi stok atas baris itu.

**Pintu darurat:** admin boleh membuka satu gembok dengan `alasan_buka` wajib diisi.
Tercatat di `order_kejadian` sebagai `GEMBOK_DIBUKA` beserta nama admin, waktu, alasan,
dan transisi yang dilewati.

---

## 6. Model data

### 6.1 Tabel baru

#### `laporan_picker`
Laporan ketersediaan stok per baris order, dibuat picker sebelum admin menyetujui.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `order_id` | text FK orders | |
| `order_item_id` | bigint FK order_items | |
| `stok_tersedia` | integer | Menurut hitungan picker |
| `bisa_disiapkan` | numeric(12,2) | Jumlah yang benar-benar bisa disiapkan |
| `kurang` | numeric(12,2) | `qty - bisa_disiapkan`, tidak pernah negatif |
| `catatan` | text | |
| `dilapor_oleh` | text | Username picker |
| `created_at` | timestamptz | |

Unik pada `(order_id, order_item_id)` — satu laporan per baris, boleh diperbarui
selama status masih `STOCK_CHECK`.

#### `pengiriman`
Satu baris per order.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `order_id` | text FK orders UNIQUE | 1:1 dengan order |
| `truk` | text | Nama/jenis kendaraan |
| `plat` | text | Nomor polisi |
| `supir` | text | Nama supir |
| `jumlah_koli` | integer | |
| `berangkat_at` | timestamptz | |
| `sampai_at` | timestamptz | |
| `checker` | text | Username checker yang memeriksa saat muat |
| `penerima` | text | Nama PIC cabang yang menerima |
| `catatan` | text | |
| `created_at` / `updated_at` | timestamptz | |

#### `pengiriman_revisi`
Tiap terbitan dokumen. Satu order bisa punya beberapa revisi.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `pengiriman_id` | bigint FK pengiriman | |
| `revisi_ke` | integer | Mulai dari 1 |
| `nomor_sj` | text | Nomor surat jalan |
| `nomor_faktur` | text | Nomor faktur |
| `status` | text | `AKTIF` / `BATAL` |
| `alasan_batal` | text | Wajib kalau BATAL |
| `dibatalkan_oleh` | text | |
| `dibatalkan_at` | timestamptz | |
| `diterbitkan_oleh` | text | |
| `created_at` | timestamptz | |

Unik pada `(pengiriman_id, revisi_ke)`. Hanya satu baris `AKTIF` per pengiriman.

#### `pengiriman_cek`
Hasil pemeriksaan per baris, dipakai checker **dan** penerima.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `pengiriman_id` | bigint FK | |
| `revisi_id` | bigint FK pengiriman_revisi | Dokumen yang dicek |
| `order_item_id` | bigint FK order_items | |
| `tahap` | text | `CHECKER` / `PENERIMA` |
| `hasil` | text | `SESUAI` / `KURANG_LEBIH` / `SALAH_BARANG` |
| `qty_surat` | numeric(12,2) | Menurut dokumen |
| `qty_nyata` | numeric(12,2) | Diisi kalau `KURANG_LEBIH` |
| `selisih` | numeric(12,2) | `qty_nyata - qty_surat` |
| `catatan` | text | Wajib kalau `SALAH_BARANG` |
| `foto_key` | text | Wajib kalau `SALAH_BARANG` |
| `diperiksa_oleh` | text | |
| `created_at` | timestamptz | |

#### `pengiriman_foto`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `pengiriman_id` | bigint FK | |
| `jenis` | text | `SUPIR` / `MOBIL` / `SEBELUM_BONGKAR` / `SESUDAH_BONGKAR` / `KOLI` / `LAIN` |
| `r2_key` | text | |
| `diambil_oleh` | text | |
| `created_at` | timestamptz | |

#### `pengiriman_ttd`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `pengiriman_id` | bigint FK | |
| `peran` | text | `SUPIR` / `PENERIMA` |
| `nama` | text | |
| `ttd_key` | text | Gambar tanda tangan di R2 |
| `perangkat` | text | User-agent ringkas |
| `ip` | text | |
| `ditandatangani_at` | timestamptz | |

Unik pada `(pengiriman_id, peran)`. Tanda tangan `PENERIMA` hanya boleh dibuat setelah
`SUPIR` ada.

#### `order_kejadian`
Garis waktu. Ini yang menjawab "tracking dari paling awal sampai akhir".

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `order_id` | text FK orders | |
| `jenis` | text | `STATUS`, `GEMBOK_DIBUKA`, `DOKUMEN_TERBIT`, `DOKUMEN_BATAL`, `CEK`, `TTD`, `FOTO`, `KOREKSI`, `PENGAJUAN`, `CATATAN` |
| `dari_status` / `ke_status` | text | |
| `ringkas` | text | Satu baris untuk ditampilkan |
| `detail` | jsonb | Data terstruktur |
| `oleh` | text | Username |
| `peran` | text | |
| `created_at` | timestamptz | |

Indeks pada `(order_id, created_at)`.

#### `pengajuan_buka_kembali`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `order_id` | text FK | |
| `alasan` | text | Wajib |
| `foto_key` | text | |
| `diajukan_oleh` | text | Username cabang |
| `status` | text | `MENUNGGU` / `DISETUJUI` / `DITOLAK` |
| `diputuskan_oleh` | text | |
| `catatan_keputusan` | text | |
| `diputuskan_at` | timestamptz | |
| `created_at` | timestamptz | |

#### `koreksi_stok`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `order_id` | text FK | |
| `order_item_id` | bigint FK | |
| `kode_barang` | text | |
| `stok_sebelum` | integer | |
| `selisih` | integer | |
| `stok_sesudah` | integer | |
| `alasan` | text | |
| `diajukan_oleh` | text | Username cabang |
| `status` | text | `MENUNGGU` / `DISETUJUI` / `DITOLAK` |
| `diputuskan_oleh` / `diputuskan_at` | | |
| `created_at` | timestamptz | |

#### `qr_token`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `token` | text PK | Acak, tidak mengandung nomor SJ |
| `pengiriman_id` | bigint FK | |
| `cabang_tujuan` | text FK cabang | Hanya cabang ini yang boleh membuka |
| `expires_at` | timestamptz | |
| `dipakai_at` | timestamptz | Sekali pakai |
| `dibuat_oleh` | text | |
| `created_at` | timestamptz | |

#### `berkas_arsip`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigserial PK | |
| `jenis` | text | `MASTER_ORDER` / `REKAP_HARIAN` / `REKAP_BULANAN` / `REKAP_AUDIT` |
| `format` | text | `XLSX` / `PDF` |
| `order_id` | text | Nullable (rekap tidak terikat order) |
| `parameter` | jsonb | Rentang tanggal, filter yang dipakai |
| `r2_key` | text | |
| `sidik_jari` | text | SHA-256 isi berkas |
| `ukuran` | integer | Byte |
| `dibuat_oleh` | text | |
| `created_at` | timestamptz | |

#### `komplain` dan `retur`
Dirancang rincinya di fase 6. Kolom inti: `id`, `order_id`, `order_item_id`,
`jenis`, `alasan`, `foto_key`, `status`, `diajukan_oleh`, `diputuskan_oleh`,
`created_at`, `diputuskan_at`.

### 6.2 Perubahan tabel yang ada

```sql
-- orders: perluas status
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN (
    'PENDING','PICKED','STOCK_CHECK','REVIEW','APPROVED','PREPARED','ISSUED',
    'CHECKED','REVISI_DOKUMEN','SHIPPED','RECEIVED','RECEIVED_ISSUE',
    'COMPLETED','PROBLEM','REJECTED'
  ));

-- users: peran checker
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin','cabang','picker','checker'));
ALTER TABLE users ADD COLUMN preferensi_dashboard jsonb NOT NULL DEFAULT '{}';

-- barang: barcode pabrik & penanda label
ALTER TABLE barang ADD COLUMN barcode_supplier text;
ALTER TABLE barang ADD COLUMN label_dicetak_at timestamptz;
CREATE INDEX barang_barcode_supplier_idx ON barang (barcode_supplier)
  WHERE barcode_supplier IS NOT NULL;
```

Semua migrasi **aditif**. Tidak ada data lama yang dihapus atau diubah bentuknya.

---

## 7. Peran dan hak akses

| Peran | Boleh |
|---|---|
| `cabang` | Buat order · setujui revisi qty · terima barang (cek per item + 2 ttd) · ajukan buka kembali · ajukan koreksi stok · lihat order miliknya saja |
| `admin` | Semua. Setujui order · revisi qty · terbitkan dokumen · batalkan dokumen · catat keberangkatan · putuskan selisih / koreksi stok / buka kembali · ekspor & arsip · buka gembok darurat |
| `picker` | Lapor ketersediaan stok · siapkan barang · catat kurang/lebih |
| `checker` | Cek saat muat · bandingkan dokumen kertas vs online vs fisik |

Pemisahan tugas yang dijaga sistem:

- Yang menyiapkan (picker) tidak boleh memeriksa (checker).
- Yang menerbitkan dokumen (admin) tidak boleh mengaku menerima (cabang).
- Bukti terima hanya bisa dibuat dari akun cabang tujuan.

---

## 8. Halaman dan menu

| Rute | Nama | Peran | Isi |
|---|---|---|---|
| `/pengiriman` | Pengiriman | admin, checker, picker | Tab per tahap |
| `/pengiriman/:id` | Detail pengiriman | admin, checker, cabang (miliknya) | Seluruh bukti + garis waktu |
| `/terima/:token` | Terima barang | cabang tujuan | Mobile-first, dibuka dari QR |
| `/label` | Cetak label | admin | Layout A4 / thermal, tandai sudah dicetak |
| `/tracking` | Tracking | admin, cabang (miliknya) | Cari order / SJ / cabang / tanggal |
| `/rekap` | Rekap & ekspor | admin | 3 ekspor + arsip + rentang tanggal |
| `/komplain` | Komplain & retur | admin, cabang | Fase 6 |

`Order.tsx` (2.906 baris) **tidak disentuh**. `Dashboard.tsx` (2.176 baris) **dipecah**
ke `src/components/dashboard/`.

### 8.1 Dashboard admin — enam tab

| Tab | Isi |
|---|---|
| **Hari Ini** | Order masuk, pengiriman berangkat, yang harus diterima, yang lewat tenggat |
| **Perlu Tindakan** (angka merah) | Menunggu approve, selisih belum diputuskan, koreksi stok, pengajuan buka kembali. **Tidak bisa disembunyikan.** |
| **Pengiriman** | Semua pengiriman: truk, supir, koli, jam, status |
| **Selisih & Masalah** | Semua kurang/lebih/salah barang/bermasalah + foto |
| **Stok** | Koreksi menunggu, stok kritis, barang belum berlabel |
| **Performa & Ekspor** | Chart yang sudah ada + 3 rekap + arsip |

Default tab pembuka: **Hari Ini**, dengan angka merah "Perlu Tindakan" menempel di atas.
Preferensi per akun disimpan di `users.preferensi_dashboard` (jsonb), berisi
`{ tabPembuka, urutanTab[], tabTersembunyi[] }`. Tab `Perlu Tindakan` ditolak server
kalau ada di `tabTersembunyi`.

---

## 9. Alur rinci per tahap

### 9.1 Laporan stok picker

1. Order masuk `STOCK_CHECK`.
2. Picker membuka order, melihat semua baris.
3. Per baris: isi `stok_tersedia` dan `bisa_disiapkan`. `kurang` dihitung server.
4. Gembok: semua baris wajib terisi sebelum bisa lanjut ke `REVIEW`.

### 9.2 Revisi admin

1. Admin melihat laporan picker per baris, dengan sorotan pada baris yang kurang.
2. Admin memutuskan per baris: `SETUJUI_QTY` (pakai qty order), `REVISI_QTY` (isi qty
   baru, tidak boleh melebihi `bisa_disiapkan`), atau `HAPUS`.
3. Status jadi `REVIEW`, cabang menerima pemberitahuan.
4. Cabang menekan "Setuju revisi" → `APPROVED`.

### 9.3 Penerbitan dokumen

1. Picker menyiapkan → `PREPARED`.
2. Admin/kasir mengisi data truk (truk, plat, supir, jumlah koli) lalu menerbitkan
   faktur + surat jalan → `ISSUED`. Sistem membuat `pengiriman_revisi` dengan
   `revisi_ke` berurutan dan nomor `SJ-YYYYMMDD-<cabang>-R<n>` /
   `FK-YYYYMMDD-<cabang>-R<n>`, memakai tanggal WITA.
3. Dokumen dicetak (kertas) dan tersedia online. Keduanya berasal dari data yang
   sama di server, jadi kertas dan layar tidak bisa berbeda isi.
4. Hanya **satu** revisi berstatus `AKTIF` per pengiriman. Menerbitkan ulang
   menandai revisi lama `BATAL` dengan alasannya; nomor lama tidak pernah hilang.

### 9.4 Cek checker

1. Checker membuka layar cek. Dokumen kertas (faktur + surat jalan) sudah ada di tangan.
2. Per baris: pindai barcode (kalau berlabel) atau centang manual, pilih hasil:
   `SESUAI` / `KURANG_LEBIH` (isi qty nyata) / `SALAH_BARANG` (catatan + foto).
3. Gembok: semua baris wajib dicek.
4. Semua `SESUAI` → `CHECKED`. Ada satu saja temuan → `REVISI_DOKUMEN`.
5. Saat `REVISI_DOKUMEN`: checker memberi tahu admin di aplikasi dan di lapangan.
   Admin menerbitkan revisi baru (`ISSUED`, revisi `+1`), checker mencetak ulang dan
   memeriksa ulang terhadap dokumen baru. Putaran ini berulang sampai bersih.
6. Hasil pemeriksaan tiap revisi tersimpan menempel pada revisinya, sehingga
   perbandingan "dokumen awal vs dokumen sebelumnya vs temuan lapangan" bisa dibaca
   lengkap. Temuan atas revisi `BATAL` tidak lagi menghalangi, tetapi tidak dihapus.

### 9.5 Keberangkatan

Wajib terisi sebelum `SHIPPED`: truk, plat, supir, jumlah koli, dan 4 foto
(`SUPIR`, `MOBIL`, `SEBELUM_BONGKAR`, `SESUDAH_BONGKAR`). **Selisih terbuka harus nol**:
barang tidak keluar gudang selama masih ada temuan yang belum dibereskan.

### 9.6 Penerimaan cabang

1. Sistem membuat `qr_token` terikat `cabang_tujuan` saat `SHIPPED`.
2. Kasir mencetak surat jalan dengan QR.
3. PIC cabang memindai QR → login → halaman `/terima/:token`.
4. Per baris: `SESUAI` / `KURANG_LEBIH` (ketik qty nyata) / `SALAH_BARANG` (catatan
   detail wajib + foto wajib).
5. Supir tanda tangan di layar PIC, lalu PIC tanda tangan.
6. Tombol "Diterima" baru aktif setelah semua baris dicek dan dua tanda tangan ada.
7. Hasil: `RECEIVED` kalau semua SESUAI, `RECEIVED_ISSUE` kalau ada selisih.

### 9.7 Keputusan selisih

Untuk setiap selisih, admin memilih: `TAGIH`, `GANTI`, atau `RETUR`. Setiap pilihan
membuat baris `koreksi_stok` berstatus `MENUNGGU`. Order baru bisa `COMPLETED` setelah
semua selisih dan koreksi stok diputuskan.

### 9.8 Buka kembali

1. Cabang mengajukan dengan alasan + foto → `pengajuan_buka_kembali` status `MENUNGGU`.
2. Admin memutuskan. Kalau disetujui, order pindah `COMPLETED → PROBLEM`.
3. Garis waktu mencatat: SELESAI (revisi 1, jam X) → BERMASALAH (jam Y, alasan Z) →
   SELESAI (revisi 2). Tidak ada yang dihapus.
4. Nomor dokumen naik revisi (`SJ-...-R2`); dokumen lama ditandai BATAL.

---

## 10. Berkas dan ekspor

### 10.1 Berkas master per order — 9 lembar

```
1. Ringkasan             5. Penerimaan cabang
2. Order asli vs revisi  6. Faktur & surat jalan
3. Laporan picker        7. Pengiriman
4. Laporan checker       8. Foto & tanda tangan
                         9. Garis waktu
```

### 10.2 Rekap lintas order — 3 jenis

| Jenis | Kolom | Dipakai untuk |
|---|---|---|
| `REKAP_HARIAN` | Per cabang per tanggal: jumlah order, nilai, yang belum diterima | Kerja harian admin |
| `REKAP_BULANAN` | Agregat: total nilai per cabang & kategori, jumlah order, jumlah bermasalah | Penilaian & keuangan |
| `REKAP_AUDIT` | Per item: picker, checker, supir, selisih, siapa tanda tangan | Investigasi |

Semua dengan rentang tanggal + filter, diunduh satu klik, diarsipkan di R2.

### 10.3 Jalur berkas

```
API buat .xlsx / .pdf
   └─► POST ke Worker (endpoint internal, header x-catalog-sync)
          └─► Worker simpan ke R2 (BUCKET)
                 └─► API catat r2_key + sidik_jari (SHA-256) di berkas_arsip
```

Kalau berkas diunduh ulang dan sidik jarinya berbeda, sistem memberi tahu — arsip tidak
pernah diam-diam basi.

Retensi: 2 tahun, lalu dihapus otomatis. Bisa diubah.

---

## 11. Pustaka baru

| Repositori | Pustaka | Untuk |
|---|---|---|
| API | `exceljs` | Membuat `.xlsx` |
| Web | `qrcode` | Membuat QR surat jalan |
| Web | pemindai barcode/QR | `BarcodeDetector` bawaan browser, dengan `zxing-js` sebagai cadangan |

PDF tidak memakai pustaka baru — memakai halaman cetak khusus + `window.print()`,
pola yang sudah dipakai faktur dan surat jalan.

---

## 12. Pembagian fase

| Fase | Isi | Nilai langsung |
|---|---|---|
| **0** | Migrasi skema · peran `checker` · jalur berkas ke R2 · pustaka baru | Fondasi |
| **1** | Laporan picker → revisi admin → setujui cabang → cek checker → terbit dokumen → revisi dokumen → garis waktu | Pusat berhenti mencetak dari foto WA |
| **2** | Keberangkatan (truk/supir/koli/foto) → QR → halaman terima → cek PIC → 2 ttd | Rantai tertutup sampai cabang |
| **3** | Dashboard pusat kendali + preferensi admin | Admin melihat semuanya di satu tempat |
| **4** | Label barcode + scan saat muat + cetak label A4/thermal | Cek lebih cepat & kuat |
| **5** | Selisih → keputusan → koreksi stok → buka kembali + rekap/ekspor + arsip | Transparansi & tarik data |
| **6** | Komplain & retur + tracking lanjutan | Penutup rantai |

Fase 1–2 sudah memberi rantai lengkap sampai cabang. Fase 5 memberi laporan dan ekspor.

---

## 13. Yang diserahkan ke pelaksana

1. Bentuk rinci layar cek checker dan layar terima PIC — pola per item sudah ditetapkan,
   tata letaknya bebas selama tiga hasil dan kewajiban foto/catatan dipertahankan.
2. Format nomor dokumen. Usulan: `SJ-YYYYMMDD-CBxxx-Rn` dan `FK-YYYYMMDD-CBxxx-Rn`.
3. Tampilan garis waktu — urutan terbaru di atas, dengan penanda warna per jenis kejadian.
4. Strategi kompresi foto di perangkat agar di bawah 400 KB (usulan: kanvas, sisi
   terpanjang 1600 px, JPEG kualitas 0,75, ulangi menurunkan kualitas bila perlu).
5. Indeks tambahan yang diperlukan setelah data tumbuh.
6. Bentuk rinci tabel `komplain` dan `retur` (fase 6).

---

## 14. Sengaja belum dirancang

**Komplain & retur (fase 6).** Bentuknya bergantung pada bagaimana fase 1–2 dipakai di
lapangan. Merancangnya sekarang berarti menebak. Yang sudah pasti hanya: komplain
diajukan cabang, diputuskan admin, dan terhubung ke `order_item` tertentu.
