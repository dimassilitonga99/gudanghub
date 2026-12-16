# GudangHub — Referensi Padat

Fakta yang diverifikasi langsung dari kode. Perbarui bila kode berubah.

## 1. Peran

| Peran | `SCOPED_ROLES` | Arti |
|---|---|---|
| `admin` | tidak | Menembus semua cabang, satu-satunya yang menerbitkan/membatalkan dokumen dan mencatat keberangkatan |
| `cabang` | ya | Hanya cabang sendiri; menerima barang lewat `/terima/:token` |
| `picker` | ya | Hanya cabang aksesnya; melapor stok |
| `checker` | tidak | Memeriksa fisik; TIDAK boleh menerbitkan dokumen yang ia periksa |

`SCOPED_ROLES = ['cabang', 'picker']` di `src/lib/auth.js`. Admin dan checker tidak dibatasi.

`cabangList(u)` = `cabang_id` + `cabang_akses[]`. Kosong berarti cabang_id saja.

## 2. Rantai status

15 status sah (`STATUS_SAH` di `src/lib/status.js`, `STATUS_PENGIRIMAN` di
`src/lib/pengiriman.ts`). Keduanya dijaga tes kesetaraan — JANGAN menambah di satu
sisi saja.

```
PENDING      -> STOCK_CHECK, PICKED(legacy), REJECTED
PICKED       -> APPROVED            (legacy, jangan ditulis lagi)
STOCK_CHECK  -> REVIEW, REJECTED
REVIEW       -> APPROVED, REJECTED
APPROVED     -> PREPARED, REJECTED
PREPARED     -> ISSUED, REJECTED
ISSUED       -> CHECKED, REVISI_DOKUMEN, REJECTED
CHECKED      -> SHIPPED, REVISI_DOKUMEN
REVISI_DOKUMEN -> ISSUED, REJECTED
SHIPPED      -> RECEIVED, RECEIVED_ISSUE, PROBLEM
RECEIVED     -> COMPLETED
RECEIVED_ISSUE -> COMPLETED, PROBLEM
COMPLETED    -> PROBLEM (buka kembali)
PROBLEM      -> ISSUED (revisi 2), REJECTED
REJECTED     -> terminal
```

Aktor tiap tahap (dari label yang benar):
- `STOCK_CHECK` = "Diperiksa Stok" — antrean kerja ADMIN (picker sudah melapor)
- `REVIEW` = "Menunggu Persetujuan Cabang" — admin sudah memutuskan, CABANG menekan "Setujui Revisi"
- `APPROVED` = "Disetujui Cabang" — admin menyiapkan barang

## 3. Kontrak Worker

Semua aksi lewat `POST` ke Worker dengan `{ action, ...payload, token }`.
HTTP **hampir selalu 200**; kegagalan bisnis di `{status:'error', code, message}`.

Pengecualian:
- `updateStatus` -> HTTP **410** + `LEWAT_RANTAI` (endpoint sengaja dimatikan)
- `getOrders` -> `GZ1:` + base64(gzip), wajib `gunzipSync`/`DecompressionStream`

Bentuk respons per aksi:

| Aksi | Bentuk |
|---|---|
| `login` | objek user dengan `idCabang` (bukan `cabangId`) |
| `getOrders` | array, kunci HURUF BESAR: `ORDER_ID`, `ID_CABANG`, `NOMOR_ORDER`, `STATUS`, `DETAIL`, `ITEM_STATUS`, `STOK_PICKER` |
| `getPengiriman` | array, kunci huruf kecil: `id`, `cabangId`, `nomorSj`, `revisiKe`, `temuanChecker` |
| `getPengirimanDetail` | `data.order`, `data.item`, `data.laporan`, `data.revisi`, `data.cekChecker`, `data.cekPenerima`, `data.koreksiStok`, `data.bukaKembali`, `data.qr`, `data.gembok`, `data.foto`, `data.ttd`, `data.timeline` |
| `berangkat` | `qr` di TINGKAT ATAS respons |
| `terbitkanDokumen` | API menjawab `{ data: <dokumen>, dokumen: <salinan> }`. Worker HANYA meneruskan `data` dan MEMBUANG kunci `dokumen`. Jadi di browser nomor dokumen ada di `r.data`, BUKAN `r.dokumen`. Kode lama membaca `r.dokumen` sehingga tidak pernah menampilkan nomor yang baru terbit. |
| `getArsipRekap` | hanya admin; cabang/picker `FORBIDDEN` |
| `unduhRekap`/`ambilArsip` | biner + `content-disposition: attachment`; verifikasi SHA-256; 409 bila tidak cocok |

Tidak ada aksi `me` maupun `arsipDaftar`. Jangan menebak nama aksi.

## 4. Nama aksi Worker (73, terverifikasi dari `case` di worker.js)

Auth: `login`, `changePassword`, `forgotPassword`, `pickerVerify`

Order: `submitOrder`, `getOrders`, `getOrderDetail`, `editOrder`, `resetAllOrders`,
`scanOrderItems`, `sendEmailNotif`, `updateStatus` (410)

Pengiriman: `getPengiriman`, `getPengirimanDetail`, `getPengirimanTimeline`,
`mulaiStok`, `laporanPicker`, `getLaporanPicker`, `reviewPengiriman`, `setujuiRevisi`,
`siapkanPengiriman`, `cekChecker`, `terbitkanDokumen`, `batalDokumen`, `bukaGembok`,
`pulihkanQr`, `unggahFoto`, `unggahFotoBaris`, `berangkat`, `terimaDetail`,
`unggahTtd`, `unggahFotoBarisToken`, `terima`, `putuskanSelisih`, `koreksiStok`,
`putuskanKoreksiStok`, `selesaikanPengiriman`, `bukaKembali`, `putuskanBukaKembali`

Dashboard: `ringkasanDashboard`, `getPreferensiDashboard`, `simpanPreferensiDashboard`

Rekap/arsip: `getRekap`, `arsipkanRekap`, `getArsipRekap`, `unduhRekap`, `arsip`,
`ambilArsip`, `hapusArsip`

Label: `getLabel`, `tandaiLabel`

Master: `getBarang`, `createBarang`, `updateBarang`, `deleteBarang`, `importBarang`,
`getCabang`, `createCabang`, `updateCabang`, `deleteCabang`, `getUsers`, `createUser`,
`updateUser`, `deleteUser`, `resetUserPassword`, `getGambar`, `sweepOrphanImages`

Lain: `getCart`, `syncCart`, `getStoreTakes`, `submitStoreTake`, `submitFeedback`

## 5. Peta berkas web

```
src/lib/config.ts        ROUTES, getHomeRoute, SETTINGS, CABANG bawaan, ikon kategori
src/lib/pengiriman.ts    STATUS_PENGIRIMAN, LABEL_STATUS, WARNA_STATUS, IKON_STATUS,
                         TAHAP_TAB, kelompokkanPerTab, perluTindakan, formatSelisih, ringkasKurang
src/lib/api.ts           callApi, parseResponse/decompressGz, objek per domain:
                         auth, katalog, cabang, users, cart, orders, pengiriman,
                         dashboard, rekap, label, scan, storeTakes
src/lib/barcode.ts       Code 39 digambar sendiri
src/lib/kompres-foto.ts  SASARAN_BYTE=260KB, SISI_MAKS=1600, kualitas [0.82,0.72,0.62,0.5]
src/lib/cabang-store.ts  reloadCabang(), useCabangMap()
src/lib/dialog.tsx       useDialog() -> { prompt, confirm, dialog }
src/lib/session.ts       sesi + refresh token
src/lib/toast.ts         toastSuccess, toastError
src/components/layout/AppShell.tsx   NAV_ITEMS datar 12 item + sidebar/mobile
src/components/dashboard/preferensi.ts  TAB_DASHBOARD, susunTab, tabPembukaValid, rapikanPreferensiKlien
```

Halaman: Dashboard, Order (125 KB, JANGAN disentuh), Pengiriman, PengirimanDetail,
Picker, Label, Laporan, Rekap, Terima, Notifikasi, Profil, Settings, UserManagement,
ItemManagement, Login, Landing, GantiPassword.

## 6. Peta berkas API

```
src/app.js               rakit rute
src/lib/auth.js          SCOPED_ROLES, cabangList, bolehCabang
src/lib/status.js        STATUS_SAH, TRANSISI_SAH, periksaGembok
src/lib/qr.js            pastikanTokenQrHidup, klaimTokenPenerimaan, periksaTokenQr
src/lib/rekap.js         tiga jenis rekap
src/lib/pdf-tabel.js     PDF buatan sendiri
src/lib/berkas.js        BATAS_BERKAS=400KB, BATAS_ARSIP=8MB, verifikasi SHA-256
src/lib/migrasi-picker.js migrasiPickerTertinggal (idempoten)
src/routes/pengiriman.js transisiStatus, hitungKonteks, simpanLaporanPicker,
                         laporStokLewatJalurPicker, /terima/:token, /:orderId/pulihkan-qr
src/routes/dashboard.js  ringkasanHariIni (di_jalan vs truk_di_jalan), perluTindakan,
                         rapikanPreferensi, susunTabTampil
src/routes/rekap.js      getRekap, arsipkanRekap, unduhRekap
```

Migrasi: `db/migrasi-fase1.sql`, `db/migrasi-fase2.sql` (aditif, idempoten).

## 7. Tes web (`npm test`)

```
lib-utils, peran-web, pengiriman-lib, ikon-teks, kompres-foto,
cetak-dokumen, kontrak-api, dashboard-preferensi, label-barcode
```

`test/helpers/load-ts.mjs` mem-bundle `src/lib/*.ts` lewat esbuild lalu mengimpornya
di Node — jadi tes menguji kode asli, bukan salinan.

## 8. Jebakan lingkungan

| Jebakan | Penanganan |
|---|---|
| `cd` dalam shell tidak selalu berlaku | pakai `workdir` + path absolut |
| `>` PowerShell menghasilkan UTF-16 | `Out-File -Encoding utf8`; BOM membuat `vite build` gagal |
| `git commit -m` dengan tanda kutip memecah argumen | `git commit -F .tmp-pesan.txt` |
| `node -e` kadang stdout kosong | alihkan ke berkas lalu `Get-Content` |
| ESM dinamis di skrip `.tmp-*.mjs` | wajib `file:///C:/...` |
| `"$BASE?action=x"` | PowerShell membaca `$BASE?action` -> pakai `"${BASE}?action=x"` |
| Service worker menyajikan aset lama | `navigator.serviceWorker.getRegistrations()` -> unregister, hapus caches, navigasi ulang |
| Ref browser `@eNNNNN` basi | selalu `snapshot` terbaru sebelum klik; `depth` maks 20 |
| Tes paralel | JANGAN jalankan tes DB lain saat `npm test` penuh; DB tes = DB produksi |

Alat browser: `evaluate` pakai field `script` (bukan `expression`); `fill` pakai
`text`; `network.get` pakai `id`; `wait` pakai `condition`+`timeoutMs`.

## 9. Modul tampilan instan (fase D)

Empat modul fondasi, semuanya teruji di Node kecuali hook:

```ts
// src/lib/data-cache.ts  (29 tes)
baca<T>(kunci): Entri<T>        // identitas objek STABIL bila tak ada perubahan
tulis<T>(kunci, data)           // menaikkan versi + memberi tahu pelanggan
tambal<T>(kunci, fn)            // fn -> undefined berarti tidak ada perubahan
catatGalat(kunci, pesan)        // TIDAK menyentuh data, TIDAK menaikkan versi
tandaiSegar(kunci, bool)        // TIDAK menyentuh data, TIDAK menaikkan versi
langgan(kunci, fn): () => void
lupakan(kunci)                  // mengosongkan data + versi kembali 0
KUNCI: { pengirimanDaftar, pengirimanDetail(orderId), terima(token),
         dashboard, laporanDaftar, rekapPratinjau(kunci), rekapArsip,
         labelDaftar(q, belum), pickerDaftar }

// src/lib/aksi.ts  (21 tes)
jalankanAksi<T>(kunci, aksi, { tambal?, gulungBalik?, sukses? }, efek): Promise<HasilApi<T> | null>
// tambal SEBELUM await; klik ganda per kunci ditolak tanpa memanggil aksi();
// kunci selalu dilepas di finally; gulungBalik sebelum efek.galat.

// src/lib/use-resource.ts  (dijaga tsc+build)
useResource<T>(kunci, ambil, opsi?: { awal?, autoSegar? }): {
  data, memuat, menyegarkan, galat, segarkan(paksa?), ubah(fn)
}
// memuat = data === undefined && galat === ''
// segarkan tidak pernah mengosongkan data; penjaga GENERASI mencegah respons
// basi menimpa tambalan optimistis.

// src/lib/pengiriman.ts
tambalStatus(daftar, id, status)   // daftar DATAR { id, status }
tambalDokumen(daftar, id, dok)     // nomor dokumen tidak pernah ditebak klien
```

**Aturan yang mengikat:**
- `getSnapshot` = identitas objek entri dari `baca()`, BUKAN `versi`. `catatGalat` dan
  `tandaiSegar` sengaja tidak menaikkan `versi`.
- Bentuk data `getOrders` (HURUF BESAR) dan `getPengiriman` (huruf kecil) TIDAK boleh
  berbagi kunci cache. Picker memakai `KUNCI.pickerDaftar`, bukan `pengirimanDaftar`.
- Isian pengguna diisi sekali per KUNCI REVISI (`orderId + ':' + revisiAktifId`), bukan
  setiap data berubah. Penyegaran tidak boleh menimpa ketikan.
- Status yang hasilnya bergantung pada temuan (`cekChecker`: CHECKED atau
  REVISI_DOKUMEN) TIDAK PERNAH ditambal — hanya `segarkan()`.
- `tambalStatus` hanya untuk daftar datar. Status bersarang (`data.order.status`) ditambal
  manual lewat `ubah`.

## 10. Ikon

Valid: `pencil`, `triangle-warning`, `file`, `box`, `hourglass`, `list-check`,
`check-circle`, `clipboard-check`, `truck-side`, `box-open`, `check-double`,
`circle-xmark`, `ship`, `route`, `refresh`, `eye`, `arrow-left`, `bell`, `user`,
`settings`, `signature`, `spinner`, `camera`, `lock`, `clock`, `dashboard`, `boxes`,
`users`, `shopping-cart`, `phone-call`, `paper-plane`.

Tidak valid: `truck`, `box-check`, `box-circle`, `xmark`, `circle-check`,
`circle-info`, `chevron-down`, `pin`, `floppy-disk`, `ellipsis`, `sparkles`.

## 11. Kredensial uji

Jangan cetak sandi ke berkas yang di-commit. Pakai env var:
`UJI_ADMIN_USER`, `UJI_ADMIN_PASS`, `UJI_PICKER_USER`, `UJI_PICKER_PASS`,
`UJI_CABANG_USER`, `UJI_CABANG_PASS`, `UJI_TOKEN_QR`, `UJI_ORDER`.

Data produksi saat ini: 7 order; CB004 punya 4. `pengiriman_cek` PENERIMA = 0,
`pengiriman_ttd` = 0, `COMPLETED` = 0 — fitur terima belum pernah tuntas di produksi.
