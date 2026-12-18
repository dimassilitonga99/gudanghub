# Dua katalog iPos per akun cabang

**Status:** Cakupan menu referensi disetujui pada 18 Desember 2026. Draf 17 Desember tetap menjadi referensi untuk kemungkinan integrasi Order.

## Yang dilihat pengguna

Menu **Katalog iPos** pada akun cabang membuka dua pilihan:

```text
Katalog iPos
[ Katalog Toko ] [ Central Perabot ]
Sumber: iPos · Terakhir sinkron: …
Cari nama atau kode barang
Kode | Nama barang | Kategori | Satuan | Stok iPos | Harga jual
```

- **Toko Nasional Kitchen (`CB001`)**: katalog toko dari iPos NK, kantor `INPR`.
- **Oesapa (`CB002`), TDM (`CB003`), Kefamenanu (`CB004`)**: katalog toko menunggu sumber live masing-masing. Kandidat endpoint Kefamenanu belum bisa dijangkau saat diperiksa. Tab toko menjelaskan bahwa iPos belum terhubung; tab Central Perabot tetap bisa dibuka. Data arsip dan stok toko lain tidak dipakai sebagai pengganti.
- **Central Perabot**, dibagi oleh seluruh akun cabang: iPos `CP2026`, kantor `ALAK`. Tampilkan harga jual kedua jika disediakan iPos; HPP tidak disertakan.
- Admin dapat memilih cabang untuk melihat katalog toko cabang itu. UI menampilkan waktu sinkronisasi yang berhasil dan mempertahankan data terakhir dengan penanda saat sudah tidak segar. Nol hanya ditampilkan jika iPos memberikan nilai stok nol.

## Pendekatan

1. **Usulan: simpan salinan baca khusus katalog iPos di Neon.** Pisahkan katalog berdasarkan sumber dan kode item. Data tetap dapat dibaca dari luar jaringan kantor dan saat satu sumber offline, dengan waktu sinkron terlihat. Ada tambahan penyimpanan snapshot bagi NK, tetapi katalog operasional `barang` tidak perlu dimigrasi untuk menampilkan katalog iPos.
2. **Gabungkan sumber ke `barang` dan sambungkan ke Order**, seperti pada draf sebelumnya. Memungkinkan pemesanan dari kedua katalog, tetapi memerlukan keputusan tambahan tentang harga order, kode sama lintas iPos, dan stok fisik yang dikoreksi. Pesanan lama belum menyimpan identitas sumber iPos.
3. **Baca langsung dari browser atau API cloud.** Mengurangi penyimpanan Neon, tetapi sumber iPos berada di jaringan privat. Saat PC toko offline, katalog langsung tidak tersedia.

## Rancangan teknis

- **Sinkronisasi:** jalankan dari mesin yang sudah dapat membaca iPos NK dan CP. Konfigurasi sisi server mengikat sumber ke cabang, endpoint, dan kode kantor yang spesifik. Ambil snapshot independen per sumber dengan target interval 60 detik. Validasi identitas kantor dan kelengkapan data sebelum mengganti snapshot suatu sumber dalam satu transaksi. Respons invalid, tidak lengkap, atau gagal tidak menghapus snapshot terakhir. Sumber baru bisa dinyalakan lewat konfigurasi setelah endpoint, kredensial, dan kode kantor diverifikasi.
- **Neon dan API:** migrasi aditif untuk item dengan kunci `(sumber, kode)` dan metadata sinkron per sumber. Untuk tab toko, server memakai cabang akun aktif yang diperiksa di database; hanya admin yang boleh menetapkan cabang lewat permintaan. Untuk tab CP, server memakai sumber CP. API mengembalikan hanya kolom katalog yang ditampilkan, bukan alamat sumber atau kredensial. Kode sama di dua iPos tidak dianggap identitas barang yang sama.
- **Worker dan web:** teruskan sesi ke API, gunakan pencarian dan paginasi yang terikat sumber, tanpa cache lintas akun. Tab berganti dan data disegarkan tanpa memuat ulang halaman atau membuang kata pencarian. Bedakan sumber belum terhubung, data terakhir yang sudah tidak segar, hasil pencarian kosong, dan kegagalan permintaan.
- **Batas pekerjaan:** katalog iPos baru adalah referensi baca. Alur order, label, foto, koreksi stok, dan pengiriman tetap memakai kontrak operasional lama. Pembatasan sumber di rancangan ini berlaku pada katalog baru; akses lama melalui `/barang` tetap merupakan persoalan terpisah bila katalog operasional juga harus diisolasi.

## Pemeriksaan sebelum rilis

- Akun NK dan Kefamenanu mendapat data toko yang berbeda saat keduanya aktif; bila Kefamenanu belum aktif, tidak ada data NK atau CP di tab toko Kefamenanu.
- Meminta cabang lain dengan akun cabang ditolak atau tidak mengungkap datanya. Berpindah akun tidak sempat menampilkan stok akun sebelumnya.
- Kedua akun dapat membaca CP. Kode item yang sama tidak saling menimpa. Kegagalan satu sumber mempertahankan snapshot terakhir dan tidak menghentikan sumber lain.
- Jalankan verifikasi API dan web pada lingkungan uji. Migrasi dan rilis produksi mengikuti persetujuan commit, push, dan deploy yang berlaku.
