# Dua katalog iPos di halaman Order

## Tujuan

Akun cabang dapat mencari dan memesan barang dari katalog iPos toko sendiri maupun iPos Central Perabot (CP) di halaman Order. Kedua tab mengisi satu keranjang. Sebelum memilih barang CP, cabang bisa melihat apakah barang itu sudah terdaftar di iPos tokonya.

```text
Order
[ Katalog Toko ] [ Central Perabot ] [ Order Massal ] [ Ambil Barang ] [ Riwayat ]

Central Perabot
Cari nama atau kode…
NN1234  Gelas  PCS  Stok CP: 50  Harga: –  [Sudah ada di katalog toko]  [Tambah]
NN5678  Piring PCS  Stok CP: 20  Harga: –  [Belum ada di katalog toko]   [Tambah]

Keranjang · 2 item
```

Cabang yang belum punya sambungan iPos tetap dapat memesan dari CP. Tab Katalog Toko menunjukkan status sambungan. Menu katalog terpisah disembunyikan bagi akun cabang dan tautan lamanya mengarah ke Order. Admin tetap dapat memilih cabang di halaman katalog referensi; alur Order admin yang lama tidak diperluas oleh perubahan ini. Perpindahan tab, penambahan, serta penyegaran tidak memuat ulang halaman.

## Pendekatan

1. **Pilihan yang diusulkan:** gunakan salinan iPos yang sudah disinkronkan, tambahkan sumber pada baris keranjang dan pesanan, lalu gunakan jalur kirim order yang ada. Harga dan identitas item diverifikasi server; data pesanan lama tetap terbaca.
2. **Pakai tabel master lama untuk semua item:** lebih sedikit perubahan pada halaman Order, tetapi master lama hanya mempunyai kunci kode barang. Item dari sumber berbeda bisa saling menimpa atau salah membawa HPP cabang lain.
3. **Masukkan item CP sebagai barang manual:** lebih cepat, tetapi order kehilangan kode iPos asli dan picker harus menebak barang yang dimaksud. Label dan tindakan berbasis kode juga tidak lagi andal.

## Aturan harga dan stok

- **Katalog Toko:** harga di tab, keranjang, dan pesanan memakai HPP asli iPos cabang. Tambahkan HPP pada sinkronisasi khusus sumber toko, terpisah dari harga jual. Jangan membaca HPP dari katalog pusat atau data cabang lain. HPP `0` dari sumber dipertahankan; bila iPos belum memberi HPP, tampilkan `–` tanpa menebak harga dan simpan sebagai nilai kosong.
- **Central Perabot:** barang dari tab CP tidak memiliki harga pesanan, walaupun kode yang sama sudah terdaftar di toko. Tampilkan `–` pada harga dan subtotal baris CP, jangan simpan sebagai Rp0. Bila keranjang/order bercampur, jumlah hanya untuk baris yang punya harga dan diberi label **Total item berharga**; keranjang/order yang seluruhnya tanpa harga menampilkan `–`. Harga kosong harus tetap demikian setelah dibuka ulang, diedit, atau diekspor. Harga lama termasuk nilai nol tetap bermakna seperti sebelumnya.
- HPP baru hanya dikirim API kepada admin dan akun cabang pemilik pesanan. Picker dan checker tetap dapat memproses item baru, dengan kode, nama, satuan, dan jumlah, tanpa HPP. Harga item pesanan lama tetap mengikuti akses sebelumnya.
- Stok sistem dan stok fisik tetap dibedakan. Penambahan dari tab toko boleh membawa stok iPos toko yang diketahui sebagai referensi dan membantu pengisian stok toko. Untuk baris CP, setiap angka stok yang tampil di katalog adalah stok CP; angka itu tidak pernah disalin ke `Stok Toko` atau `Stok Gudang` milik cabang.
- **Isi Stok Otomatis** untuk baris CP memakai stok dari iPos toko bila identitas cocok dan snapshot segar. Bila snapshot segar memastikan item belum terdaftar, nilai bawaan `Stok Toko` adalah `0`, tetap bisa diedit atau dikosongkan. Bila belum bisa dicek, perlu cek, atau item cocok tetapi iPos tidak memberi angka stok, biarkan kosong; pengguna masih dapat mengisi `0` atau hasil hitung sendiri. Jangan menimpa nilai yang sudah diisi pengguna.
- Baris CP boleh dikirim dengan `Stok Toko` dan/atau `Stok Gudang` kosong. Simpan nilai kosong sebagai `NULL` dan tampilkan `–`, sedangkan stok nol tetap `0`. Jumlah pesanan tetap wajib lebih dari nol; validasi stok untuk baris sumber lain tidak berubah.
- Koreksi pada stok master lama hanya berlaku untuk baris order lama. Untuk item dari kedua katalog iPos baru, arahkan koreksi stok ke iPos sumbernya; jangan menerapkan koreksi berbasis kode pada tabel `barang` atau menulis balik ke iPos dari GudangHub. Pemeriksaan picker, temuan, keputusan penerimaan, dan rantai pengiriman tetap bisa memproses item baru.

## Cara menentukan label di tab Central Perabot

Bandingkan item CP dengan snapshot **cabang akun aktif**. Server memakai kode yang dinormalisasi (pangkas spasi dan huruf besar); nama dan satuan yang dinormalisasi mencegah kode sama dengan identitas berbeda diberi label pasti. Jika nama atau satuan berbeda, tampilkan **Perlu cek**. Jangan menyimpulkan barang sama dari nama saja.

| Kondisi | Label |
|---|---|
| Snapshot toko segar, kode, nama, dan satuan cocok | **Sudah ada di katalog toko** |
| Snapshot toko segar, kode tidak ditemukan | **Belum ada di katalog toko** |
| Snapshot toko segar, kode sama tetapi nama atau satuan berbeda | **Perlu cek** |
| Belum pernah sinkron atau snapshot toko sudah basi | **Belum bisa dicek** |

Status berlaku terhadap katalog, bukan stok: barang dengan stok nol masih dapat berlabel **Sudah ada di katalog toko**. Cabang tidak boleh meminta label hasil pembandingan terhadap cabang lain.

## Keranjang dan penyimpanan

- Tombol **Tambah** dari dua tab memakai keranjang bersama dan menampilkan sumber setiap baris. Tambah ulang dari sumber yang sama menaikkan jumlah. Kunci keranjang mengenali sumber dan kode agar draf tidak saling menimpa; draf lama dan barang manual tetap dapat dibuka.
- Kode yang sama hanya boleh masuk sekali dalam satu pesanan karena pemindaian dan sejumlah tampilan lama mengenali item dari kode. Bila pengguna sudah memilih kode itu dari tab lain, tunjukkan sumber yang sudah dipilih dan minta pengguna menghapus baris atau mengubah jumlahnya. Server memvalidasi aturan ini untuk baris katalog iPos baru; pesanan lama tetap bisa dibaca.
- API memvalidasi cabang tujuan dari keanggotaan akun aktif terbaru, mencari kode hanya pada sumber yang disahkan (`toko` = cabang tujuan; `cp` = pusat), dan menyimpan sumber, kode asli, nama/kategori, harga, dan stok referensi sebagai snapshot. HPP terbaru diverifikasi saat submit; jika yang dilihat pengguna sudah berubah, beri tahu dan pertahankan keranjangnya agar bisa dikonfirmasi lagi. Worker meneruskan sumber melalui submit, detail, riwayat, dan edit. Tambahan item dari katalog yang sudah dihapus tidak lolos submit; perubahan pada pesanan yang telah disimpan tetap mempertahankan snapshot lama dan tidak menghitung ulang harga diam-diam.
- Jika snapshot toko sudah basi, daftar terakhir tetap terlihat dan keranjang tetap tersimpan, tetapi kirim baris toko setelah sinkronisasi kembali segar agar HPP yang dicatat tidak basi. Baris CP dari snapshot terakhir tetap boleh dipesan dengan penanda stok basi, karena stok aktual diperiksa picker dan harga pesanan tidak bergantung pada snapshot pusat. Barang harus masih ada dalam snapshot sah terakhir.
- Migrasi bersifat aditif, kecuali kolom harga order perlu mengizinkan `NULL` agar harga kosong tetap bermakna. Pantau setiap pembaca harga/subtotal, termasuk total rekap, agar tidak menyulap `NULL` menjadi harga Rp0 atau melaporkan total parsial sebagai total lengkap.
- Order Massal, Ambil Barang, barang manual, dan alur penetapan status tetap tersedia seperti saat ini. Tab baca-saja admin tidak ikut menjadi jalur tulis order.

## Verifikasi

- Kedua tab menambah ke keranjang yang sama; pergantian tab dan pencarian tidak menghapus keranjang. Akun lain tidak mewarisi data cabang.
- Server menyimpan HPP asli toko dan harga `NULL` untuk sumber CP; harga yang dikirim peramban tidak dapat menggantikan kebijakan ini. Status dan harga benar untuk CP yang sudah terdaftar, benar-benar baru, kodenya bentrok, dan cabangnya belum sinkron.
- Pengisian otomatis baris CP menggunakan stok toko yang cocok, `0` untuk barang baru yang terkonfirmasi, atau nilai kosong bila belum diketahui; `NULL` dan `0` dapat dikirim dan dibedakan setelah pesanan dibuka ulang. Jumlah stok CP tidak ikut tersalin ke stok toko atau gudang cabang.
- Picker dan checker tidak menerima HPP cabang. HPP baru atau snapshot toko basi tidak dapat masuk ke pesanan tanpa konfirmasi ulang yang sesuai.
- Uji submit → riwayat → edit → pemeriksaan picker dengan barang CP yang tidak ada di `barang`, serta order lama dan barang manual. Cek bahwa koreksi stok tidak bisa mengubah barang lain yang kebetulan berkode sama.
- Tidak ada perubahan sumber live untuk Oesapa, TDM, atau Kefamenanu. Commit dan push menunggu izin; tujuan GitHub hanya `dimassilitonga99`.
