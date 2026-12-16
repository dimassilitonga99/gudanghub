# Jebatan — 30+ cacat nyata dan akar penyebabnya

Setiap entri adalah cacat yang benar-benar terjadi di proyek ini, bukan hipotesis.
Pola berulangnya di bagian bawah. Baca ini sebelum mendesain apa pun yang menyentuh
status, dokumen, atau tampilan.

## Cacat per kejadian

1. **Constraint mempersempit** — migrasi menambah CHECK yang menolak nilai sah lama.
2. **Field gembok gagal-terbuka** — nama field tidak cocok, gembok tidak pernah terbuka.
3. **`APPROVED -> REJECTED` permanen** — transisi sah tapi tidak ada jalan balik.
4. **COMMIT saat `sesudah` menolak** — perubahan tersimpan padahal hook menolak.
5. **Bentuk baris `order_item_id` vs `orderItemId`** — dua ejaan untuk satu field.
6. **`PETA_RINGKAS` menyimpang dari `TRANSISI_SAH`** — dua daftar, satu basi.
7. **Klien kirim `baris`, server baca `keputusan`** — "Daftar keputusan kosong".
8. **`runAction` tidak menerima `request`** — unggahan tidak pernah sampai.
9. **Worker hanya baca FormData** — payload JSON ter-wrap dan hilang.
10. **Token cabang lain dijawab 410** — pesan membocorkan keberadaan order.
11. **Cek token setelah cek urutan status** — token sah ditolak karena status.
12. **Penolakan `return` menghabiskan klaim token** — klaim sekali pakai terbakar.
13. **Helper tes menghitung kata di komentar sebagai field** — tes kontrak palsu.
14. **QR dibuat saat berangkat** — seharusnya bersamaan dengan `terbitkan`.
15. **Asersi `null` vs `''`** — dua makna "kosong" dianggap sama.
16. **`DOKUMEN_BATAL` tidak dicatat saat revisi** — jejak audit bolong.
17. **Tes memeriksa angka pendek di token acak** — lolos secara kebetulan.
18. **Tes kontrak memotong blok lewat teks bebas** — batas blok salah.
19. **`code39()` menerima `*`** — karakter pembatas masuk ke data.
20. **Regex uji terlalu kasar** — menandai kode yang benar.
21. **Asersi jumlah GLOBAL** — DB tes = DB produksi, angka berubah sendiri.
22. **Satu nama field untuk dua makna (`token`)** — sesi vs token penerimaan.
23. **Dua daftar label status menyimpang** — satu diperbarui, satu tidak.
24. **Cabang `else` menebak "Ditolak"** — status tak dikenal jadi salah arti.
25. **Tiga jalur tulis untuk satu peristiwa bisnis** — status tidak konsisten.
26. **Label `REVIEW` menyebut aktor salah** — "Menunggu Review Admin" padahal
    yang ditunggu cabang. Tombol "Setujui Revisi" hanya dirender untuk cabang,
    jadi pekerjaan itu tidak pernah dikerjakan.
27. **Satu kartu mencampur dua cakupan angka** — `diJalan` (hari ini) dengan
    keterangan `trukDiJalan` (semua tanggal) -> terbaca "0" dengan "1 truk belum sampai".
28. **Angka 0 tampil saat data belum siap** — laporan terlihat kosong padahal memuat.
29. **Pola muat-ulang penuh** — `setMemuat(true)` global membuat isian pengguna
    hilang dan posisi gulir reset. Efeknya identik dengan F5.
30. **Penjaga yang dibayangi lapisan lain** — validasi klien hijau, server menolak.
31. **Perbatasan lewat string tanpa tipe** — status diketik sebagai `string`.
32. **`if (loading) return` disamakan dengan muat ulang** — penjaga klik-ganda pada
    Login ditandai sebagai pelanggaran; tes melatih orang mengabaikannya.
33. **`window.location.reload()` disamakan dengan muat ulang** — di `Settings.tsx`
    itu justru BENAR, karena dipanggil setelah seluruh cache lokal dihapus.
34. **Butir rencana yang tidak pernah ditulis sebagai tes** — rencana Fase 2-5
    Task 14 butir 6 & 7 berbunyi "setelah PROBLEM, dokumen baru wajib terbit
    ulang" dan "order bermasalah tidak boleh ditutup tanpa dokumen baru", tetapi
    keduanya tidak pernah menjadi tes. Akibatnya rantai BUNTU sekaligus BOCOR
    selama berbulan-bulan: revisi 2 mustahil terbit (`TRANSISI_SAH.PROBLEM`
    hanya `COMPLETED`, `terbitkan` hanya melayani `PREPARED`/`REVISI_DOKUMEN`),
    TETAPI `selesaikanPengiriman` dari `PROBLEM` justru LOLOS tanpa dokumen baru.
    Riwayat berbunyi "selesai" padahal tidak ada kertas yang mencerminkan keadaan
    setelah dibuka kembali. **Butir rencana bukan tes sampai ia ditulis sebagai
    tes.**

## Cacat TES saat verifikasi produksi (sesi deploy 2026-12-12)

Semua di bawah ini adalah cacat TES, bukan cacat aplikasi. Aplikasi BENAR di
setiap kasus; teslah yang menuduh kode sah. Ini pola yang paling sering
menghabiskan waktu, jadi diperiksa lebih dulu sebelum menyimpulkan ada bug.

35. **Selector `table tbody tr` menangkap tabel yang salah** — halaman Laporan
    merender DUA tabel: rekap per cabang (7 baris, tidak ikut pencarian) dan
    tabel order (8 baris, ikut pencarian). Mengambil `tbody tr` pertama
    menghasilkan "pencarian tidak menyaring" padahal tabel order memang kosong.
    Kenali tabel dari KEPALANYA (`thead th` berisi `ORDER ID`), bukan urutannya.
36. **0 hasil menghapus elemen `<table>`** — saat filter tidak menghasilkan baris,
    tabel diganti pesan "Tidak ada", sehingga pencari mengembalikan `null` bukan
    `[]`. Tes harus memperlakukan `null` sebagai 0 baris; itu perilaku BENAR.
37. **Tab Dashboard bukan `role="tab"`** — mereka `<button>` biasa di bawah
    spanduk. `[role="tab"]` tidak pernah ketemu. Kenali dari label teksnya.
38. **Detail pengiriman butuh >6 detik** — skeleton tampil lebih lama daripada
    jeda tetap yang dipakai tes. `waitForFunction(() => body.innerText.length > 500)`,
    bukan `waitForTimeout(6000)`.
39. **Regex ID order pada baris tabel** — kolom kedua tabel Laporan adalah NAMA
    TOKO, bukan ID. Regex `[A-Z]{2,}-[A-Z0-9-]{6,}` tidak cocok, tes gagal padahal
    penyaringan bekerja.
40. **Mutan ekuivalen dikira tertangkap** — pola `rute === 'terbitkan-revisi'`
    muncul DUA kali di berkas (keputusan rute dan pemilihan pesan sukses).
    Mengganti dengan indentasi tertentu hanya mengenai yang kedua, sehingga
    perilakunya tidak berubah dan tesnya tetap hijau — lalu dilaporkan sebagai
    "mutan lolos", padahal mutannya memang tidak mengubah apa pun. Ganti pola
    TANPA indentasi, dan cetak JUMLAH kemunculan sebelum menyimpulkan. Mutan yang
    lolos ke dalam commit adalah kegagalan proses; mutan ekuivalen yang dikira
    tertangkap adalah kegagalan verifikasi.

## Cacat saat regresi surat jalan PER LEMBAR (Task 13)

Dua yang pertama adalah CACAT APLIKASI nyata yang hanya ketahuan karena tes lama
dipaksa menempuh jalur yang dipakai manusia. Keduanya lolos seluruh tes satuan
sebelumnya karena tes satuan memanggil FUNGSI, bukan RUTE.

41. **Skalar diteruskan ke parameter yang menuntut larik** — rute
    `POST /:orderId/terbitkan-lembar` meneruskan `body.lembarId` apa adanya ke
    `terbitkanLembar({ lembarIds })`, padahal fungsi itu menuntut `Array` atau
    `null`. Setiap permintaan yang SAH (satu nomor lembar, persis yang dikirim
    tombol "Terbitkan Ulang Lembar Ini" di web) dijawab `400 Pilih dulu lembar
    surat jalan`. Tombolnya ada, tampak bisa diklik, dan tidak pernah berhasil.
    **Bentuk data di perbatasan rute WAJIB diuji lewat rute**, bukan lewat
    pemanggilan fungsi langsung: `terbitkanLembar(sql, { lembarIds: [id] })`
    hijau tidak membuktikan rute mengirim larik.

42. **Versi berikutnya dihitung dari lembar AKTIF, bukan dari riwayat** — jalur
    "penerbitan pertama" menulis `revisi_ke = 0` tanpa melihat versi yang pernah
    ada. Jalur itu juga dipakai SESUDAH `batal-dokumen` (status kembali
    `PREPARED`, semua lembar `BATAL`), sehingga penerbitan ulang menabrak indeks
    unik `(pengiriman_id, urutan, revisi_ke)` dan admin mendapat galat 500 —
    jalan buntu tepat pada keadaan paling wajar: salah cetak lalu cetak ulang.
    Nomor versi WAJIB dihitung `max(revisi_ke) + 1` per `urutan` dari SELURUH
    versi (termasuk `BATAL`/`HILANG`), karena riwayat tidak pernah dihapus.

43. **Asersi kunci berkas memakai bentuk lama tanpa id lembar** — tes
    penerimaan memeriksa `ttd/<ORDER>/SUPIR.png`, padahal kunci yang benar
    memuat `-L<lembarId>`. Tes gagal menuduh kode sah. Yang diperbaiki TESNYA,
    DAN ditambahkan KENDALI NEGATIF: kunci tanpa akhiran lembar harus TIDAK ADA,
    supaya bentuk lama tidak bisa kembali diam-diam.

44. **Dua proses tes DB serentak pada satu schema** — dua `jalankan-tes.mjs`
    berjalan bersamaan di schema `uji` yang sama: fixture saling menghapus, dan
    kegagalan yang muncul menunjuk kode yang salah. Sebelum menjalankan tes DB,
    periksa `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match
    'jalankan-tes|--test' }` dan hentikan yang lama. Sama seperti larangan dua
    harness mutan pada satu berkas.

45. **Berkas tes mengimpor nama yang sudah dihapus -> SELURUH tes di berkas itu
    tidak pernah berjalan.** `test/pengiriman-dokumen.test.mjs` masih mengimpor
    `buatNomorDokumen` dan `revisiBerikutnya` yang dihapus di Task 3. Modul
    gagal DIMUAT, sehingga TUJUH tes sah di dalamnya (`tentukanTujuanCek`,
    `validasiTerbitkan`, `validasiBatalDokumen`) tidak pernah berjalan sejak
    saat itu — dan `npm test` melaporkannya sebagai satu kegagalan berkas yang
    mudah diabaikan. Penjaga BARU `test/impor-tes.test.mjs` memindai semua
    berkas tes: setiap impor bernama wajib benar-benar diekspor, dengan kendali
    POSITIF (pemindaian membaca banyak berkas) dan NEGATIF (nama karangan
    terdeteksi). Penjaga mengecualikan DIRINYA SENDIRI karena string kendali
    negatifnya akan terbaca sebagai impor nyata.

46. **Nomor transaksi adalah SUMBER KEDUA untuk satu nomor.** `nomor_transaksi`
    disimpan sebagai kolom di samping `nomor_sj`, dan pernah menyimpang: migrasi
    mengisinya dengan nomor surat jalan LENGKAP termasuk kode toko, dan fixture
    tangkapan layar memakai nomor surat jalan `ELT 000001-1226` dengan nomor
    transaksi `000187-0926`. Aturannya menurut pengguna: nomor transaksi = nomor
    surat jalan TANPA kode toko (`ELT 000187-0926` -> `000187-0926`). Perbaikan
    struktural: nomor transaksi DITURUNKAN lewat satu fungsi per repo
    (`nomorTransaksiDari` di API MELEMPAR untuk nilai asing; versi web TIDAK
    melempar dan menghasilkan kosong), field `nomorTransaksi` DIHAPUS dari
    `LembarCetak`, dan `nomorTransaksiLembar()` menangani bentuk lama
    (`SJ-20261212-CB004-R4`) dengan memakai kolom tersimpan apa adanya — membaca
    riwayat TIDAK boleh melempar. Fixture tangkapan layar adalah bagian dari
    bukti: fixture yang tidak konsisten menghasilkan gambar yang membuktikan hal
    yang salah.

47. **Kegagalan `ETIMEDOUT` Neon saat dua suite berat berjalan paralel** bukan
    cacat kode. Tes DB API dan `npm test` web penuh tidak boleh dijalankan
    bersamaan; jalankan ulang berkas yang gagal sendirian untuk memastikan.
    Sama seperti larangan dua proses tes DB serentak.

48. **`git checkout -- <berkas>` untuk memulihkan MUTAN menghapus SELURUH
    perubahan belum-commit di berkas itu.** Saat menguji kendali negatif penjaga
    satu pintu, `git checkout -- src/routes/pengiriman.js` dipakai untuk
    membatalkan mutan — dan ikut membuang 18 edit belum-commit (perbaikan Task
    13, No Transaksi, satu pintu). **Cara memulihkan**: database sesi opencode
    (`C:\Users\kassa\.local\share\opencode\opencode.db`, tabel
    `session_message`) menyimpan SETIAP tool call `edit` lengkap dengan
    `oldString`/`newString`. Ambil semua baris `type='assistant'` berurutan
    `time_created, seq`, saring `content[].type==='tool'` dengan `name==='edit'`
    dan `filePath` berkas itu, saring yang `time_created` > waktu commit HEAD
    (`git log -1 --format=%ct`), lalu putar ulang dari `git show HEAD:<berkas>`.
    18/18 berhasil, berkas kembali identik (204+/104-). **Aturan**: kendali
    negatif mutan WAJIB memakai cadangan `.mutan-backup` + `Copy-Item`, BUKAN
    `git checkout`. Dan setiap sesi terputus di tengah harness: periksa
    `git diff` berkas produksi SEBELUM apa pun.

49. **Tes gagal-acak karena MENGHITUNG berapa kali rAF kebagian giliran.**
    `test/transisi-peramban.mjs` menghitung "berapa kali `transform` berubah"
    selama 400 ms dan menuntut >= 2. Di bawah beban (bersamaan dengan tes web
    lain) rAF hanya kebagian 1-2 kali sehingga tes gagal dengan pesan "pengukuran
    tidak sah" — padahal animasinya berjalan. Jeda tetap DAN penghitung berbasis
    jumlah sampel sama-sama bergantung kecepatan mesin. **Perbaikan**: ukur FAKTA
    BINER yang tidak bergantung waktu — "apakah `transform` PERNAH bukan `none`"
    — diamati lewat rAF **dan** `MutationObserver` (atribut `style`), dan tunggu
    KONDISI (`waitForFunction`) bukan jeda tetap. Kendali negatif tetap
    menangkap mutan `useReducedMotion()` -> `false` ("reduced-motion masih
    beranimasi: transform pernah bukan none").

## Bentuk data & nama aksi NYATA di produksi

Dipakai agar alat verifikasi tidak menebak (setiap tebakan = satu putaran gagal).

- `getPengiriman?bentuk=lengkap` → `{ pengiriman: [...], items: [...] }`.
- `pengiriman[].id` adalah **ORDER ID** (`ORD-…`/`CID-CO-…`), bukan id pengiriman.
  Tidak ada `pengirimanId`; relasi baris ke induk lewat `items[].orderId`.
- `items[]` = `{ orderId, orderItemId, nomor, cabangId, tanggal, status,
  namaBarang, kodeBarang, qty, satuan, stokPicker }`.
- `getPengirimanDetail` → kunci: `order, item, laporan, pengiriman, revisi,
  cekChecker, cekPenerima, koreksiStok, bukaKembali, qr, gembok, foto, ttd,
  timeline`. **Dokumen ada di `revisi[]`** (`nomorSj`, `nomorFaktur`, `status:
  'AKTIF'`), BUKAN di `pengiriman.dokumen` (selalu `null`).
- `gembok` = `{ berikutnya: string[], syaratKurang: string[] }` — cara tercepat
  membaca APA yang menahan order, tanpa menebak.
- Aksi Worker: `terbitkanDokumen`, `cekChecker`, `berangkat`, `terima`
  (`tokenTerima`), `unggahTtd`, `unggahFoto`, `selesaikanPengiriman`,
  `putuskanSelisih`, `getPengirimanDetail`.
- `terbitkanDokumen` menuntut `truk, plat, supir, jumlahKoli` (koli >= 1).
- `unggahFoto` menuntut `jenis` ∈ `SUPIR|MOBIL|SEBELUM_BONGKAR|SESUDAH_BONGKAR`
  dan `dataUrl` berawalan `data:image/(png|jpe?g|webp);base64,`.
- `unggahTtd` menuntut `peran` ∈ `SUPIR|PENERIMA`, `nama`, `dataUrl`; hanya saat
  status `SHIPPED`.
- `putuskanSelisih` menuntut `keputusan` ∈ **`TAGIH|GANTI|RETUR`** dan `alasan`
  (min 10 karakter, maks 500) — medannya `alasan`, BUKAN `catatan`.
- `cekChecker`/`terima` menuntut `baris: [{ orderItemId, hasil, qtyNyata }]`,
  `hasil` ∈ `SESUAI|KURANG_LEBIH|SALAH_BARANG`.
- `terbitkanRevisi` → `POST /pengiriman/:id/terbitkan-revisi`; menjawab
  `{ data: null, dokumen: { revisiKe, nomorSj, nomorFaktur, qr: { token,
  expiresAt, cabangTujuan } } }`. Hanya untuk status `PROBLEM`.

## Gembok yang TERBUKTI bekerja di produksi

- `SHIPPED` menolak tanpa 4 foto: "Foto wajib belum lengkap: 0 dari 4".
- `RECEIVED` menolak tanpa 2 tanda tangan: "Tanda tangan belum lengkap: 0 dari 2".
- `COMPLETED` menolak selama selisih terbuka: "Masih ada 1 selisih yang belum
  diputuskan."
- `updateStatus` (jalur lama) menjawab **410 + `kode: LEWAT_RANTAI`**.
- `cekChecker` dari `PREPARED` ditolak penjaga STATUS ("Tidak bisa pindah dari
  PREPARED ke CHECKED"), bukan karena daftar kosong — bedakan keduanya.
- `putuskanSelisih` idempoten: percobaan kedua menjawab `baru: false` dan TIDAK
  menambah kejadian di garis waktu.
- QR terbit BERSAMAAN dokumen dan tokennya TETAP SAMA saat `berangkat`.

## Deploy

- **Vercel**: auth ada di `%APPDATA%\com.vercel.cli\Data\auth.json` (bukan
  `~/.vercel`). `vercel deploy --prod --yes` dijawab "Not authorized" bila tim
  tidak disebut; pakai `--scope gudang-hub-production`.
- **Cloudflare Pages**: `npm run deploy` (vite build + build-sw + wrangler pages).
  Verifikasi dengan membandingkan nama aset `/assets/index-*.js` di produksi
  dengan `dist/assets/`.
- **Worker**: `npx wrangler deploy`. `wrangler deployments list` memotong
  keluarannya (exit 1) — jangan dipakai sebagai bukti; buktikan lewat perilaku
  (aksi baru menjawab, bukan "Action tidak dikenal").
- **PowerShell + npm test**: keluaran mengandung mojibake (`✔` jadi `�o"`), jadi
  `Select-String "✔"` menghasilkan 0. Tulis ke log lalu cari `pass N` / `fail N`.

## Menyunting berkas ber-UTF-8 (jebakan MERUSAK BERKAS)

- **JANGAN** menulis ulang berkas ber-UTF-8 lewat
  `[System.IO.File]::WriteAllLines(path, (Get-Content path), UTF8Encoding)`.
  `Get-Content` tanpa `-Encoding utf8` membaca UTF-8 sebagai ANSI/Windows-1252,
  sehingga `—` (U+2014) menjadi tiga karakter `â€"` dan `→` menjadi `â†'`.
  Berkasnya tetap "terbaca" tetapi ISI-nya rusak permanen — dan
  `git diff` menampilkan seluruh berkas berubah.
- **Pakai** `edit`/`write` (alat bawaan) untuk menyunting, atau Node:
  `fs.readFileSync(p,'utf8')` lalu `fs.writeFileSync(p, isi, 'utf8')`.
- Bila sudah terlanjur rusak: balikkan transformasinya — petakan tiap karakter
  >127 kembali ke byte cp1252-nya, lalu `Buffer.from(byte).toString('utf8')`.
  Tolak menulis bila hasilnya memuat U+FFFD.
- **Verifikasi** selalu lewat Node (`fs.readFileSync(p,'utf8')`), bukan lewat
  tampilan PowerShell: PowerShell juga menampilkan UTF-8 sehat sebagai mojibake,
  jadi tampilan rusak bukan bukti berkas rusak — dan sebaliknya.

## Akar penyebab berulang

| Akar | Cara mencegah |
|---|---|
| Perbatasan lewat string/tanpa tipe | konstanta `as const` + tipe turunan; tes kesetaraan dua daftar |
| Penjaga yang dibayangi lapisan lain | tegakkan di server DAN klien, uji keduanya |
| Dua jalur paralel untuk satu peristiwa | satu fungsi penulis; endpoint lama dijawab 410 |
| Dua sumber kebenaran untuk satu daftar | satu definisi; daftar kedua dihapus atau diturunkan |
| Aktor/kelompok salah pada label | label menyebut pihak yang PUNYA tombol |
| Satu tampilan mencampur dua cakupan | sebut cakupan eksplisit di keterangan |
| Angka 0 saat data belum siap | bedakan "belum ada" dari "nol" |
| Fixture tes tidak menyerupai data nyata | ambil satu contoh dari produksi, jadikan fixture |
| Selector tes mengandalkan urutan/posisi | kenali elemen dari ISI/atributnya |
| Jeda tetap untuk menunggu muat | tunggu KONDISI isi, bukan waktu |
| Tes murni dianggap cukup untuk WIRING | halaman WAJIB dirender di peramban sungguhan; fungsi murni hanya membuktikan aturannya, bukan bahwa halaman memakainya |
| Halaman tidak pernah diuji langsung | satu berkas tes peramban per halaman yang punya tombol penentu rantai |

## Aturan turunan

- Semua penolakan di `transisiStatus` DILEMPAR sebagai `BatalkanTransisi`, bukan
  `return` — `return` di dalam transaksi DB meninggalkan COMMIT setengah jalan.
- Hook `periksaAwal` berjalan SETELAH lock baris order tetapi SEBELUM cek urutan.
- `sesudah` tidak boleh menyentuh `qr_token`.
- Klaim token penerimaan dilakukan di `periksaAwal`, atomik.
- Selisih PENERIMA selesai bila `pengiriman_cek.keputusan <> ''` ATAU ada
  `koreksi_stok` berstatus `DISETUJUI`/`DITOLAK`.
- Koreksi stok: pengajuan TIDAK menyentuh stok; persetujuan menerapkan
  `stokSekarang + (stok_sesudah - stok_sebelum)`.
- Pengajuan `MENUNGGU` untuk baris/order sama diganti (DELETE lalu INSERT).
- Buka kembali hanya dari `COMPLETED`; persetujuan memakai `transisiStatus` ke `PROBLEM`.
- **Jalan keluar dari `PROBLEM` = KOREKSI DOKUMEN SAJA**, bukan kirim ulang penuh.
  Status TETAP `PROBLEM`; admin menerbitkan faktur + surat jalan revisi 2
  (`SJ-...-R2`) lewat `POST /pengiriman/:id/terbitkan-revisi`, dokumen lama
  menjadi `BATAL`, QR terbit ulang, barang TIDAK dikirim ulang, tidak ada
  pemeriksaan ulang. `terbitkan-revisi` hanya untuk `PROBLEM` (409 bila bukan),
  hanya admin (403), dan TIDAK memakai `transisiStatus`.
- **Gembok `COMPLETED` membandingkan WAKTU, bukan nomor revisi**: `problemAt` =
  `max(created_at)` dari `order_kejadian` dengan `ke_status = 'PROBLEM'`, dan
  revisi AKTIF wajib `created_at > problemAt`. Order yang sejak awal punya dua
  revisi karena salah cetak tidak boleh lolos hanya karena nomornya besar.
  `problemAt` kosong = belum pernah dibuka kembali (jalur normal tidak dituntut
  apa pun); nilai waktu TAK TERBACA = MENOLAK.
- **Satu jalur tulis dokumen**: `terbitkanRevisi(sql, { orderId, pengguna, body })`
  dipakai `POST /:orderId/terbitkan` DAN `POST /:orderId/terbitkan-revisi`. Dua
  salinan akan menyimpang, dan yang paling berbahaya: satu jalur lupa mematikan
  QR lama sehingga cabang bisa menerima dengan kertas revisi yang sudah batal.
- `stok_sebelum` dibaca ULANG di dalam transaksi sebelum UPDATE.
- `kurang`/`selisih` DIHITUNG SERVER.
- Unlock darurat admin hanya melewati GEMBOK, bukan urutan rantai; alasannya dicatat permanen.
- Admin TIDAK boleh membuka `/terima/:token` (403).
- Checker tidak boleh menerbitkan dokumen yang ia periksa sendiri.
