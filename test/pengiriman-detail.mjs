// Tes aturan pengisian isian pemeriksaan di halaman detail pengiriman.
//
// Kenapa diuji: kesalahan di sini TIDAK menimbulkan error. Halaman tetap tampil,
// isian tetap bisa diketik, dan hasil akhirnya benar - hanya saja ketikan
// petugas hilang di tengah jalan setiap kali penyegaran latar datang. Itu
// persis keluhan "seperti menekan F5" yang task ini hapus, dan tidak ada tes
// lain yang bisa menangkapnya.
//
// Jalankan: node test/pengiriman-detail.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Jalur bisa diganti lewat env supaya harness uji mutasi bisa menunjuk salinan
// modul yang sudah dimutasi tanpa menyalin berkas tes ini.
const berkasModul =
  process.env.PENGIRIMAN_DETAIL_MODUL || resolve(here, '../src/lib/pengiriman-detail.ts');
const p = await loadTsModule(berkasModul, 'pengiriman-detail.mjs');

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

/** Sumber isian minimal: dua baris order, satu revisi AKTIF, satu laporan. */
const sumber = (ubah = {}) => ({
  item: [{ id: 11 }, { id: 22 }],
  revisi: [
    {
      id: 5,
      status: 'AKTIF',
      pemeriksaan: [
        { orderItemId: 11, hasil: 'KURANG_LEBIH', qtyNyata: 3, catatan: 'kurang satu', fotoKey: 'k/11.jpg' },
      ],
    },
  ],
  laporan: [
    {
      orderItemId: 11,
      stokTersedia: 8,
      bisaDisiapkan: 7,
      catatan: 'ada di rak B',
      keputusan: 'REVISI_QTY',
      qtyBaru: 7,
      alasanKeputusan: 'stok kurang',
    },
  ],
  pengiriman: { truk: 'Truk A', plat: 'B 1234 XY', supir: 'Budi', jumlahKoli: 4 },
  ...ubah,
});

// Nilai konstanta ini dikirim/dibandingkan dengan server: `SESUAI` dan
// `SETUJUI_QTY` adalah nilai yang dikenal backend, dan `tanpa-revisi` hanya
// penanda lokal. Kalau nilainya berubah, halaman mengirim hasil yang tidak
// dikenali server - jadi diuji harfiah, bukan lewat konstanta itu sendiri.
console.log('\nkonstanta');
tes('HASIL_BAWAAN persis "SESUAI"', () => {
  assert.equal(p.HASIL_BAWAAN, 'SESUAI');
});
tes('AKSI_BAWAAN persis "SETUJUI_QTY"', () => {
  assert.equal(p.AKSI_BAWAAN, 'SETUJUI_QTY');
});
tes('KUNCI_TANPA_REVISI persis "tanpa-revisi"', () => {
  assert.equal(p.KUNCI_TANPA_REVISI, 'tanpa-revisi');
});

console.log('\nkunciRevisi');
tes('memakai id revisi AKTIF, bukan revisiKe', () => {
  // `revisiKe` sengaja diberi angka yang berbeda dari `id`: kalau implementasi
  // memakai `revisiKe`, hasilnya akan berbeda dan tes ini gagal.
  const kunci = p.kunciRevisi('ORD-1', [
    { id: 7, status: 'BATAL', revisiKe: 1, pemeriksaan: [] },
    { id: 9, status: 'AKTIF', revisiKe: 2, pemeriksaan: [] },
  ]);
  assert.equal(kunci, 'ORD-1:9');
});
tes('tanpa revisi AKTIF memakai penanda tetap', () => {
  const kunci = p.kunciRevisi('ORD-1', [
    { id: 7, status: 'BATAL', pemeriksaan: [] },
  ]);
  assert.equal(kunci, 'ORD-1:' + p.KUNCI_TANPA_REVISI);
});
tes('daftar revisi kosong tidak melempar', () => {
  assert.equal(p.kunciRevisi('ORD-1', []), 'ORD-1:' + p.KUNCI_TANPA_REVISI);
  assert.equal(p.kunciRevisi('ORD-1', null), 'ORD-1:' + p.KUNCI_TANPA_REVISI);
});
tes('dua order berbeda tidak pernah punya kunci sama', () => {
  // Tanpa `orderId` di kunci, berpindah dari order A ke order B yang sama-sama
  // belum punya dokumen akan menghasilkan kunci identik, dan isian order A
  // tertinggal di layar order B.
  const a = p.kunciRevisi('ORD-A', []);
  const b = p.kunciRevisi('ORD-B', []);
  assert.notEqual(a, b);
});
tes('revisi AKTIF kedua yang dipakai, bukan yang pertama', () => {
  // Data cacat bisa memuat lebih dari satu baris AKTIF. Yang dipakai harus baris
  // pertama yang AKTIF - dan bukan baris BATAL yang kebetulan lebih dulu.
  const kunci = p.kunciRevisi('ORD-1', [
    { id: 3, status: 'BATAL', pemeriksaan: [] },
    { id: 4, status: 'AKTIF', pemeriksaan: [] },
    { id: 5, status: 'AKTIF', pemeriksaan: [] },
  ]);
  assert.equal(kunci, 'ORD-1:4');
});
tes('entri revisi null tidak melempar', () => {
  // Halaman memanggil ini pada SETIAP render lewat useMemo. Satu entri null
  // (mis. hasil gabungan dua respons) tidak boleh membuat seluruh halaman gagal
  // render; entri itu hanya dilewati.
  const kunci = p.kunciRevisi('ORD-1', [null, { id: 6, status: 'AKTIF', pemeriksaan: [] }]);
  assert.equal(kunci, 'ORD-1:6');
  assert.equal(p.kunciRevisi('ORD-1', [null]), 'ORD-1:' + p.KUNCI_TANPA_REVISI);
});

console.log('\nperluIsiUlang');
tes('kunci berubah berarti perlu isi ulang', () => {
  assert.equal(p.perluIsiUlang('ORD-1:5', 'ORD-1:9'), true);
});
tes('kunci sama berarti TIDAK perlu isi ulang', () => {
  // Inilah inti task: penyegaran biasa tidak boleh mengisi ulang isian.
  assert.equal(p.perluIsiUlang('ORD-1:5', 'ORD-1:5'), false);
});
tes('kunci kosong (belum pernah diisi) selalu perlu isi ulang', () => {
  assert.equal(p.perluIsiUlang('', 'ORD-1:5'), true);
  assert.equal(p.perluIsiUlang('', ''), false);
});
tes('setiap perbedaan kunci dianggap perlu isi ulang, termasuk kunci kosong di kanan', () => {
  // Kontraknya sederhana dan sengaja tidak punya pengecualian: kunci berbeda
  // berarti dokumen berbeda. Kalau kelak `kunciRevisi` mengembalikan string
  // kosong untuk satu keadaan, isian tetap harus diisi ulang - bukan dibiarkan
  // memakai isian dokumen sebelumnya.
  const kunci = ['', 'ORD-1:5', 'ORD-1:tanpa-revisi', 'ORD-2:5'];
  for (const a of kunci) {
    for (const b of kunci) {
      assert.equal(p.perluIsiUlang(a, b), a !== b, `pasangan ${JSON.stringify([a, b])}`);
    }
  }
});

console.log('\nisiCekBaris');
tes('memakai hasil pemeriksaan revisi AKTIF', () => {
  const h = p.isiCekBaris(sumber());
  assert.equal(h[11].hasil, 'KURANG_LEBIH');
  assert.equal(h[11].qtyNyata, '3');
  assert.equal(h[11].catatan, 'kurang satu');
  assert.equal(h[11].fotoKey, 'k/11.jpg');
});
tes('baris tanpa pemeriksaan memakai bawaan SESUAI', () => {
  const h = p.isiCekBaris(sumber());
  assert.equal(h[22].hasil, p.HASIL_BAWAAN);
  assert.equal(h[22].qtyNyata, '');
  assert.equal(h[22].catatan, '');
  assert.equal(h[22].fotoKey, '');
});
tes('pemeriksaan dicocokkan lewat orderItemId, bukan urutan baris', () => {
  // Kalau pencocokan memakai indeks item, checker melihat TEMUAN MILIK BARANG
  // LAIN: barang yang sebenarnya sesuai tampil sebagai salah barang beserta foto
  // dan catatan barang sebelahnya. Kesalahan ini tidak menimbulkan error apa pun,
  // dan yang tercetak di dokumen adalah temuan yang tidak pernah terjadi.
  const h = p.isiCekBaris(
    sumber({
      item: [{ id: 11 }, { id: 22 }],
      revisi: [
        {
          id: 5,
          status: 'AKTIF',
          pemeriksaan: [
            {
              orderItemId: 22,
              hasil: 'SALAH_BARANG',
              qtyNyata: 9,
              catatan: 'milik dua puluh dua',
              fotoKey: 'k/22.jpg',
            },
          ],
        },
      ],
    }),
  );
  assert.equal(h[11].hasil, p.HASIL_BAWAAN, 'item 11 tidak boleh mewarisi temuan item 22');
  assert.equal(h[11].catatan, '');
  assert.equal(h[11].fotoKey, '');
  assert.equal(h[22].hasil, 'SALAH_BARANG');
  assert.equal(h[22].catatan, 'milik dua puluh dua');
});
tes('memilih baris pemeriksaan yang benar di antara beberapa baris', () => {
  // Satu revisi bisa memuat pemeriksaan untuk banyak barang. Mengambil baris
  // pertama saja akan memberi semua barang temuan milik barang pertama.
  const h = p.isiCekBaris(
    sumber({
      item: [{ id: 11 }, { id: 22 }, { id: 33 }],
      revisi: [
        {
          id: 5,
          status: 'AKTIF',
          pemeriksaan: [
            { orderItemId: 11, hasil: 'SESUAI', qtyNyata: null, catatan: '', fotoKey: '' },
            { orderItemId: 22, hasil: 'KURANG_LEBIH', qtyNyata: 4, catatan: 'kurang', fotoKey: 'a' },
            { orderItemId: 33, hasil: 'SALAH_BARANG', qtyNyata: null, catatan: 'salah', fotoKey: 'b' },
          ],
        },
      ],
    }),
  );
  assert.equal(h[11].hasil, 'SESUAI');
  assert.equal(h[22].hasil, 'KURANG_LEBIH');
  assert.equal(h[22].qtyNyata, '4');
  assert.equal(h[33].hasil, 'SALAH_BARANG');
  assert.equal(h[33].fotoKey, 'b');
});
tes('qtyNyata nol menjadi "0", bukan string kosong', () => {
  // Nol adalah hasil hitung yang sah dan berbeda artinya dari "belum diisi".
  // Menyamakan keduanya membuat checker yang menghitung nol barang tampak belum
  // mengisi apa pun, dan tombol simpan menolak dengan pesan yang membingungkan.
  const h = p.isiCekBaris(
    sumber({
      revisi: [
        {
          id: 5,
          status: 'AKTIF',
          pemeriksaan: [
            { orderItemId: 11, hasil: 'KURANG_LEBIH', qtyNyata: 0, catatan: '', fotoKey: '' },
          ],
        },
      ],
    }),
  );
  assert.equal(h[11].qtyNyata, '0');
});
tes('qtyNyata null menjadi string kosong', () => {
  const h = p.isiCekBaris(
    sumber({
      revisi: [
        {
          id: 5,
          status: 'AKTIF',
          pemeriksaan: [
            { orderItemId: 11, hasil: 'SESUAI', qtyNyata: null, catatan: '', fotoKey: '' },
          ],
        },
      ],
    }),
  );
  assert.equal(h[11].qtyNyata, '');
});
tes('hanya membaca pemeriksaan revisi AKTIF', () => {
  // Pemeriksaan atas dokumen BATAL tidak boleh dipakai: kertasnya sudah tidak
  // berlaku, dan mengisinya berarti checker memeriksa terhadap nomor yang salah.
  const h = p.isiCekBaris(
    sumber({
      revisi: [
        {
          id: 4,
          status: 'BATAL',
          pemeriksaan: [
            { orderItemId: 11, hasil: 'SALAH_BARANG', qtyNyata: 9, catatan: 'lama', fotoKey: 'x' },
          ],
        },
      ],
    }),
  );
  assert.equal(h[11].hasil, p.HASIL_BAWAAN);
  assert.equal(h[11].qtyNyata, '');
});
tes('tanpa item menghasilkan objek kosong', () => {
  assert.deepEqual(p.isiCekBaris(sumber({ item: [] })), {});
});
tes('masukan cacat tidak melempar', () => {
  assert.deepEqual(p.isiCekBaris({ item: null, revisi: null, laporan: null, pengiriman: null }), {});
});
tes('sumber undefined tidak melempar', () => {
  // Halaman memanggil ini dari dalam efek yang dijaga `if (!data)`, tetapi
  // aturannya tetap harus aman sendiri: satu perubahan urutan efek tidak boleh
  // membuat seluruh halaman gagal render.
  assert.deepEqual(p.isiCekBaris(undefined), {});
});

console.log('\nisiLaporanBaris');
tes('memakai laporan yang sudah ada', () => {
  const h = p.isiLaporanBaris(sumber());
  assert.equal(h[11].stokTersedia, '8');
  assert.equal(h[11].bisaDisiapkan, '7');
  assert.equal(h[11].catatan, 'ada di rak B');
});
tes('baris tanpa laporan kosong semua', () => {
  const h = p.isiLaporanBaris(sumber());
  assert.equal(h[22].stokTersedia, '');
  assert.equal(h[22].bisaDisiapkan, '');
  assert.equal(h[22].catatan, '');
});
tes('stok nol menjadi "0"', () => {
  const h = p.isiLaporanBaris(
    sumber({
      laporan: [
        {
          orderItemId: 11,
          stokTersedia: 0,
          bisaDisiapkan: 0,
          catatan: '',
          keputusan: '',
          qtyBaru: null,
          alasanKeputusan: '',
        },
      ],
    }),
  );
  assert.equal(h[11].stokTersedia, '0');
  assert.equal(h[11].bisaDisiapkan, '0');
});
tes('null menjadi string kosong', () => {
  const h = p.isiLaporanBaris(
    sumber({
      laporan: [
        {
          orderItemId: 11,
          stokTersedia: null,
          bisaDisiapkan: null,
          catatan: '',
          keputusan: '',
          qtyBaru: null,
          alasanKeputusan: '',
        },
      ],
    }),
  );
  assert.equal(h[11].stokTersedia, '');
  assert.equal(h[11].bisaDisiapkan, '');
});
tes('laporan dicocokkan lewat orderItemId, bukan urutan', () => {
  // Server mengembalikan `laporan` terurut menurut tabelnya sendiri. Kalau
  // implementasi mencocokkan berdasarkan indeks, laporan baris 22 akan menempel
  // di baris 11 dan picker melihat angka barang yang salah.
  const h = p.isiLaporanBaris(
    sumber({
      laporan: [
        {
          orderItemId: 22,
          stokTersedia: 4,
          bisaDisiapkan: 3,
          catatan: 'baris dua',
          keputusan: '',
          qtyBaru: null,
          alasanKeputusan: '',
        },
      ],
    }),
  );
  assert.equal(h[22].stokTersedia, '4');
  assert.equal(h[11].stokTersedia, '');
});
tes('masukan cacat tidak melempar', () => {
  assert.deepEqual(p.isiLaporanBaris({ item: null, laporan: null }), {});
  assert.deepEqual(p.isiLaporanBaris(undefined), {});
});

console.log('\nisiReviewBaris');
tes('memakai keputusan yang sudah ada', () => {
  const h = p.isiReviewBaris(sumber());
  assert.equal(h[11].aksi, 'REVISI_QTY');
  assert.equal(h[11].qtyBaru, '7');
  assert.equal(h[11].alasan, 'stok kurang');
});
tes('baris tanpa keputusan memakai bawaan SETUJUI_QTY', () => {
  const h = p.isiReviewBaris(sumber());
  assert.equal(h[22].aksi, p.AKSI_BAWAAN);
  assert.equal(h[22].qtyBaru, '');
  assert.equal(h[22].alasan, '');
});
tes('keputusan string kosong memakai bawaan', () => {
  // Server memakai DEFAULT '' (bukan null) untuk kolom keputusan. Tanpa
  // `|| AKSI_BAWAAN`, admin melihat tombol tanpa pilihan aktif dan harus
  // memilih ulang setiap baris.
  const h = p.isiReviewBaris(
    sumber({
      laporan: [
        {
          orderItemId: 11,
          stokTersedia: 1,
          bisaDisiapkan: 1,
          catatan: '',
          keputusan: '',
          qtyBaru: null,
          alasanKeputusan: '',
        },
      ],
    }),
  );
  assert.equal(h[11].aksi, p.AKSI_BAWAAN);
});
tes('qtyBaru nol menjadi "0"', () => {
  const h = p.isiReviewBaris(
    sumber({
      laporan: [
        {
          orderItemId: 11,
          stokTersedia: 1,
          bisaDisiapkan: 1,
          catatan: '',
          keputusan: 'REVISI_QTY',
          qtyBaru: 0,
          alasanKeputusan: 'habis',
        },
      ],
    }),
  );
  assert.equal(h[11].qtyBaru, '0');
});
tes('qtyBaru null menjadi string kosong', () => {
  // `null` berarti admin belum mengisi qty baru. String "null" akan dikirim
  // balik sebagai NaN dan ditolak server dengan pesan yang membingungkan.
  const h = p.isiReviewBaris(
    sumber({
      laporan: [
        {
          orderItemId: 11,
          stokTersedia: 1,
          bisaDisiapkan: 1,
          catatan: '',
          keputusan: 'SETUJUI_QTY',
          qtyBaru: null,
          alasanKeputusan: '',
        },
      ],
    }),
  );
  assert.equal(h[11].qtyBaru, '');
});
tes('laporan dicocokkan lewat orderItemId, bukan urutan', () => {
  const h = p.isiReviewBaris(
    sumber({
      laporan: [
        {
          orderItemId: 22,
          stokTersedia: 2,
          bisaDisiapkan: 2,
          catatan: '',
          keputusan: 'HAPUS',
          qtyBaru: null,
          alasanKeputusan: 'rusak',
        },
      ],
    }),
  );
  assert.equal(h[22].aksi, 'HAPUS');
  assert.equal(h[22].alasan, 'rusak');
  assert.equal(h[11].aksi, p.AKSI_BAWAAN);
});
tes('masukan cacat tidak melempar', () => {
  assert.deepEqual(p.isiReviewBaris({ item: null, laporan: null }), {});
  assert.deepEqual(p.isiReviewBaris(undefined), {});
});

console.log('\nisiFormTruk');
tes('mengisi dari data pengiriman', () => {
  assert.deepEqual(p.isiFormTruk(sumber()), {
    truk: 'Truk A',
    plat: 'B 1234 XY',
    supir: 'Budi',
    jumlahKoli: '4',
  });
});
tes('tanpa data pengiriman mengembalikan null', () => {
  // `null`, bukan objek berisi string kosong: pemanggil bisa membedakan "belum
  // ada data truk" dari "data truknya kosong". Pemanggil yang berpindah dokumen
  // memakai FORM_TRUK_KOSONG untuk mengosongkan form di keadaan ini.
  assert.equal(p.isiFormTruk(sumber({ pengiriman: null })), null);
});
tes('FORM_TRUK_KOSONG berisi string kosong semua', () => {
  assert.deepEqual(p.FORM_TRUK_KOSONG, { truk: '', plat: '', supir: '', jumlahKoli: '' });
});
tes('FORM_TRUK_KOSONG tidak bisa diubah', () => {
  // Konstanta ini dipakai langsung sebagai nilai state. Kalau bisa diubah, satu
  // penulisan tak sengaja di satu tempat akan mengubah "form kosong" untuk
  // seluruh aplikasi, dan form truk order berikutnya mewarisi nilai itu.
  assert.equal(Object.isFrozen(p.FORM_TRUK_KOSONG), true);
  assert.throws(() => {
    p.FORM_TRUK_KOSONG.truk = 'x';
  }, TypeError);
});
tes('jumlahKoli null menjadi string kosong', () => {
  const h = p.isiFormTruk(
    sumber({ pengiriman: { truk: 'A', plat: 'B', supir: 'C', jumlahKoli: null } }),
  );
  assert.equal(h.jumlahKoli, '');
});
tes('jumlahKoli nol menjadi "0"', () => {
  const h = p.isiFormTruk(
    sumber({ pengiriman: { truk: 'A', plat: 'B', supir: 'C', jumlahKoli: 0 } }),
  );
  assert.equal(h.jumlahKoli, '0');
});
tes('field kosong menjadi string kosong, bukan undefined', () => {
  const h = p.isiFormTruk(sumber({ pengiriman: { jumlahKoli: null } }));
  assert.equal(h.truk, '');
  assert.equal(h.plat, '');
  assert.equal(h.supir, '');
});
tes('pengiriman undefined mengembalikan null', () => {
  assert.equal(p.isiFormTruk(sumber({ pengiriman: undefined })), null);
  assert.equal(p.isiFormTruk(undefined), null);
});
tes('truk, plat, dan supir kosong menjadi string kosong', () => {
  // Server memakai DEFAULT '' untuk kolom teks ini. Tanpa `|| ''`, isian truk
  // berisi `undefined` dan React memasang input tak terkendali - pengguna bisa
  // mengetik tetapi nilainya tidak pernah terbaca handler.
  const h = p.isiFormTruk(
    sumber({ pengiriman: { truk: '', plat: '', supir: '', jumlahKoli: 2 } }),
  );
  assert.equal(h.truk, '');
  assert.equal(h.plat, '');
  assert.equal(h.supir, '');
  assert.equal(h.jumlahKoli, '2');
});

console.log('\nbolehIsiFormTruk');
tes('form yang belum disentuh boleh diisi', () => {
  assert.equal(p.bolehIsiFormTruk('', 'ORD-1:5'), true);
});
tes('form yang disentuh pada dokumen yang SAMA tidak boleh ditimpa', () => {
  // Inilah yang menjaga ketikan admin: penyegaran latar datang dengan kunci
  // yang sama, dan isian yang sedang diketik tidak boleh hilang.
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-1:5'), false);
});
tes('form yang disentuh pada dokumen LAIN boleh diisi', () => {
  // Komponen dipakai ulang saat pengguna berpindah order pada rute yang sama.
  // Kalau penandanya boolean, form truk order baru tidak akan pernah terisi.
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-2:9'), true);
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-1:6'), true);
});
tes('dokumen yang sama pada order berbeda boleh diisi', () => {
  // `kunciRevisi` selalu memuat orderId, jadi dua order tidak pernah berbagi
  // kunci - termasuk saat keduanya belum punya dokumen.
  assert.equal(p.bolehIsiFormTruk('ORD-1:tanpa-revisi', 'ORD-2:tanpa-revisi'), true);
});

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
