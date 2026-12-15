// Tes aturan pengisian isian pemeriksaan di halaman detail pengiriman.
//
// Kenapa diuji: kesalahan di sini TIDAK menimbulkan error. Halaman tetap tampil,
// isian tetap bisa diketik, dan hasil akhirnya benar - hanya saja ketikan
// petugas hilang di tengah jalan setiap kali penyegaran latar datang. Itu
// persis keluhan "seperti menekan F5" yang task ini hapus, dan tidak ada tes
// lain yang bisa menangkapnya.
//
// Sejak satu surat jalan berdiri sendiri (Opsi A), pemeriksaan berjalan PER
// LEMBAR: checker memegang satu kertas, bukan seluruh order. Karena itu isian
// pemeriksaan terikat pada `lembarId`, dan kuncinya berubah bila kertas aktif
// berganti.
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

/**
 * Sumber isian minimal: tiga baris order, dua lembar AKTIF.
 *
 * Lembar 7 memuat barang 11 dan 22; lembar 8 memuat barang 33. Pemeriksaan
 * hanya ada di lembar 7, dan hanya untuk barang 11 - supaya bisa dibedakan
 * "temuan milik barang lain" dari "temuan milik lembar lain".
 */
const sumber = (ubah = {}) => ({
  item: [{ id: 11 }, { id: 22 }, { id: 33 }],
  lembar: [
    {
      id: 7,
      urutan: 1,
      status: 'AKTIF',
      revisiKe: 0,
      lengkapDiperiksa: false,
      item: [{ orderItemId: 11 }, { orderItemId: 22 }],
      cekChecker: [
        {
          orderItemId: 11,
          hasil: 'KURANG_LEBIH',
          qtyNyata: 3,
          catatan: 'kurang satu',
          fotoKey: 'k/11.jpg',
        },
      ],
    },
    {
      id: 8,
      urutan: 2,
      status: 'AKTIF',
      revisiKe: 0,
      lengkapDiperiksa: false,
      item: [{ orderItemId: 33 }],
      cekChecker: [],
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
// `SETUJUI_QTY` adalah nilai yang dikenal backend, dan `tanpa-lembar` hanya
// penanda lokal. Kalau nilainya berubah, halaman mengirim hasil yang tidak
// dikenali server - jadi diuji harfiah, bukan lewat konstanta itu sendiri.
console.log('\nkonstanta');
tes('HASIL_BAWAAN persis "SESUAI"', () => {
  assert.equal(p.HASIL_BAWAAN, 'SESUAI');
});
tes('AKSI_BAWAAN persis "SETUJUI_QTY"', () => {
  assert.equal(p.AKSI_BAWAAN, 'SETUJUI_QTY');
});
tes('KUNCI_TANPA_LEMBAR persis "tanpa-lembar"', () => {
  assert.equal(p.KUNCI_TANPA_LEMBAR, 'tanpa-lembar');
});

console.log('\nlembarAktif');
tes('hanya lembar AKTIF, urut menurut urutan', () => {
  const h = p.lembarAktif([
    { id: 9, urutan: 3, status: 'HILANG' },
    { id: 8, urutan: 2, status: 'AKTIF' },
    { id: 7, urutan: 1, status: 'AKTIF' },
    { id: 6, urutan: 1, status: 'BATAL' },
  ]);
  assert.deepEqual(
    h.map((l) => l.id),
    [7, 8],
  );
});
tes('daftar kosong atau cacat tidak melempar', () => {
  assert.deepEqual(p.lembarAktif([]), []);
  assert.deepEqual(p.lembarAktif(null), []);
  assert.deepEqual(p.lembarAktif(undefined), []);
  assert.deepEqual(p.lembarAktif([null, { id: 1, urutan: 1, status: 'AKTIF' }]).length, 1);
});

console.log('\nlembarUntukDiperiksa');
tes('memilih lembar AKTIF pertama yang belum lengkap', () => {
  // Checker memeriksa SATU kertas. Kalau halaman memilih lembar pertama tanpa
  // melihat `lengkapDiperiksa`, checker yang sudah selesai dengan kertas 1 akan
  // disodori kertas 1 lagi dan tidak pernah sampai ke kertas 2.
  const h = p.lembarUntukDiperiksa([
    { id: 7, urutan: 1, status: 'AKTIF', lengkapDiperiksa: true, item: [{}] },
    { id: 8, urutan: 2, status: 'AKTIF', lengkapDiperiksa: false, item: [{}] },
  ]);
  assert.equal(h ? h.id : null, 8);
});
tes('melewati lembar BATAL dan HILANG', () => {
  const h = p.lembarUntukDiperiksa([
    { id: 5, urutan: 1, status: 'BATAL', lengkapDiperiksa: false, item: [{}] },
    { id: 6, urutan: 2, status: 'HILANG', lengkapDiperiksa: false, item: [{}] },
    { id: 7, urutan: 3, status: 'AKTIF', lengkapDiperiksa: false, item: [{}] },
  ]);
  assert.equal(h ? h.id : null, 7);
});
tes('semua sudah lengkap mengembalikan null', () => {
  const h = p.lembarUntukDiperiksa([
    { id: 7, urutan: 1, status: 'AKTIF', lengkapDiperiksa: true, item: [{}] },
  ]);
  assert.equal(h, null);
});
tes('lembar tanpa item TIDAK dipilih', () => {
  // Lembar kosong tidak pernah bisa "lengkap diperiksa" - server menolak
  // pemeriksaan tanpa baris. Memilihnya membuat tombol simpan selalu gagal.
  const h = p.lembarUntukDiperiksa([
    { id: 7, urutan: 1, status: 'AKTIF', lengkapDiperiksa: false, item: [] },
    { id: 8, urutan: 2, status: 'AKTIF', lengkapDiperiksa: false, item: [{}] },
  ]);
  assert.equal(h ? h.id : null, 8);
});
tes('daftar kosong atau cacat tidak melempar', () => {
  assert.equal(p.lembarUntukDiperiksa([]), null);
  assert.equal(p.lembarUntukDiperiksa(null), null);
  assert.equal(p.lembarUntukDiperiksa(undefined), null);
});

console.log('\nkunciRevisi');
tes('memakai id SELURUH lembar AKTIF, bukan revisiKe', () => {
  // `revisiKe` sengaja diberi angka yang berbeda dari `id`: kalau implementasi
  // memakai `revisiKe`, hasilnya akan berbeda dan tes ini gagal.
  const kunci = p.kunciRevisi('ORD-1', [
    { id: 7, urutan: 2, status: 'AKTIF', revisiKe: 5, item: [], cekChecker: [] },
    { id: 9, urutan: 1, status: 'AKTIF', revisiKe: 9, item: [], cekChecker: [] },
    { id: 8, urutan: 1, status: 'BATAL', revisiKe: 1, item: [], cekChecker: [] },
  ]);
  assert.equal(kunci, 'ORD-1:7,9', 'id diurutkan supaya urutan kiriman tidak mengubah kunci');
});
tes('tanpa lembar AKTIF memakai penanda tetap', () => {
  const kunci = p.kunciRevisi('ORD-1', [
    { id: 7, status: 'BATAL', item: [], cekChecker: [] },
  ]);
  assert.equal(kunci, 'ORD-1:' + p.KUNCI_TANPA_LEMBAR);
});
tes('daftar lembar kosong tidak melempar', () => {
  assert.equal(p.kunciRevisi('ORD-1', []), 'ORD-1:' + p.KUNCI_TANPA_LEMBAR);
  assert.equal(p.kunciRevisi('ORD-1', null), 'ORD-1:' + p.KUNCI_TANPA_LEMBAR);
});
tes('dua order berbeda tidak pernah punya kunci sama', () => {
  const a = p.kunciRevisi('ORD-A', []);
  const b = p.kunciRevisi('ORD-B', []);
  assert.notEqual(a, b);
});
tes('kunci berubah bila SATU lembar terbit ulang', () => {
  // Inilah inti Opsi A2: hanya kertas yang bermasalah diganti. Kalau kuncinya
  // tidak berubah, isian pemeriksaan kertas lama tetap terpakai untuk kertas
  // baru - dan checker bisa menekan simpan tanpa memeriksa ulang apa pun.
  const sebelum = p.kunciRevisi('ORD-1', [
    { id: 7, urutan: 1, status: 'AKTIF', item: [], cekChecker: [] },
    { id: 8, urutan: 2, status: 'AKTIF', item: [], cekChecker: [] },
  ]);
  const sesudah = p.kunciRevisi('ORD-1', [
    { id: 7, urutan: 1, status: 'AKTIF', item: [], cekChecker: [] },
    { id: 12, urutan: 2, status: 'AKTIF', item: [], cekChecker: [] },
  ]);
  assert.notEqual(sebelum, sesudah);
});
tes('lembar BATAL tidak ikut menentukan kunci', () => {
  // Versi BATAL hanya riwayat. Kalau ia ikut dihitung, kunci berubah setiap
  // kali halaman menyegarkan dan isian checker terhapus tanpa sebab.
  const a = p.kunciRevisi('ORD-1', [
    { id: 7, urutan: 1, status: 'AKTIF', item: [], cekChecker: [] },
  ]);
  const b = p.kunciRevisi('ORD-1', [
    { id: 7, urutan: 1, status: 'AKTIF', item: [], cekChecker: [] },
    { id: 6, urutan: 1, status: 'BATAL', item: [], cekChecker: [] },
  ]);
  assert.equal(a, b);
});
tes('entri lembar null tidak melempar', () => {
  assert.equal(
    p.kunciRevisi('ORD-1', [null, { id: 6, status: 'AKTIF', item: [], cekChecker: [] }]),
    'ORD-1:6',
  );
  assert.equal(p.kunciRevisi('ORD-1', [null]), 'ORD-1:' + p.KUNCI_TANPA_LEMBAR);
});

console.log('\nperluIsiUlang');
tes('kunci berubah berarti perlu isi ulang', () => {
  assert.equal(p.perluIsiUlang('ORD-1:5', 'ORD-1:6'), true);
});
tes('kunci sama berarti TIDAK perlu isi ulang', () => {
  assert.equal(p.perluIsiUlang('ORD-1:5', 'ORD-1:5'), false);
});
tes('kunci kosong (belum pernah diisi) selalu perlu isi ulang', () => {
  assert.equal(p.perluIsiUlang('', 'ORD-1:5'), true);
  assert.equal(p.perluIsiUlang('', ''), false);
});
tes('setiap perbedaan kunci dianggap perlu isi ulang, termasuk kunci kosong di kanan', () => {
  // Penjaga: `perluIsiUlang` TIDAK boleh punya daftar nilai khusus. Kunci yang
  // berbeda selalu berarti dokumen berbeda. Kalau kelak `kunciRevisi`
  // mengembalikan bentuk baru, aturan ini tetap benar tanpa diubah.
  const kunci = ['', 'ORD-1:5', 'ORD-1:' + p.KUNCI_TANPA_LEMBAR, 'ORD-2:5'];
  for (const a of kunci) {
    for (const b of kunci) {
      assert.equal(p.perluIsiUlang(a, b), a !== b, a + ' vs ' + b);
    }
  }
});

console.log('\nisiCekBaris');
tes('memakai hasil pemeriksaan lembar yang dipilih', () => {
  const h = p.isiCekBaris(sumber(), 7);
  assert.equal(h[11].hasil, 'KURANG_LEBIH');
  assert.equal(h[11].qtyNyata, '3');
  assert.equal(h[11].catatan, 'kurang satu');
  assert.equal(h[11].fotoKey, 'k/11.jpg');
});
tes('baris tanpa pemeriksaan memakai bawaan SESUAI', () => {
  const h = p.isiCekBaris(sumber(), 7);
  assert.equal(h[22].hasil, p.HASIL_BAWAAN);
  assert.equal(h[22].qtyNyata, '');
  assert.equal(h[22].catatan, '');
  assert.equal(h[22].fotoKey, '');
});
tes('hanya memuat item LEMBAR itu', () => {
  // Kalau isian memuat seluruh item order, checker melihat barang yang tidak
  // ada di kertas yang ia pegang - dan bisa melaporkan temuan untuk barang
  // yang tidak pernah ia periksa.
  const h = p.isiCekBaris(sumber(), 7);
  assert.deepEqual(Object.keys(h).sort(), ['11', '22']);
  assert.equal(h[33], undefined, 'barang lembar lain tidak boleh ikut');
});
tes('temuan lembar lain tidak bocor ke lembar ini', () => {
  const h = p.isiCekBaris(
    sumber({
      lembar: [
        {
          id: 7,
          urutan: 1,
          status: 'AKTIF',
          item: [{ orderItemId: 11 }],
          cekChecker: [],
        },
        {
          id: 8,
          urutan: 2,
          status: 'AKTIF',
          item: [{ orderItemId: 33 }],
          cekChecker: [
            { orderItemId: 33, hasil: 'SALAH_BARANG', qtyNyata: 9, catatan: 'salah', fotoKey: 'x' },
          ],
        },
      ],
    }),
    7,
  );
  assert.equal(h[11].hasil, p.HASIL_BAWAAN, 'barang 11 tidak boleh mewarisi temuan lembar 2');
  assert.equal(h[33], undefined);
});
tes('pemeriksaan dicocokkan lewat orderItemId, bukan urutan baris', () => {
  // Kalau pencocokan memakai indeks item, checker melihat TEMUAN MILIK BARANG
  // LAIN: barang yang sebenarnya sesuai tampil sebagai salah barang beserta foto
  // dan catatan barang sebelahnya.
  const h = p.isiCekBaris(
    sumber({
      lembar: [
        {
          id: 7,
          urutan: 1,
          status: 'AKTIF',
          item: [{ orderItemId: 11 }, { orderItemId: 22 }],
          cekChecker: [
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
    7,
  );
  assert.equal(h[11].hasil, p.HASIL_BAWAAN);
  assert.equal(h[11].catatan, '');
  assert.equal(h[22].hasil, 'SALAH_BARANG');
  assert.equal(h[22].catatan, 'milik dua puluh dua');
});
tes('qtyNyata nol menjadi "0", bukan string kosong', () => {
  // Nol adalah hasil hitung yang sah dan berbeda artinya dari "belum diisi".
  const h = p.isiCekBaris(
    sumber({
      lembar: [
        {
          id: 7,
          urutan: 1,
          status: 'AKTIF',
          item: [{ orderItemId: 11 }],
          cekChecker: [
            { orderItemId: 11, hasil: 'KURANG_LEBIH', qtyNyata: 0, catatan: '', fotoKey: '' },
          ],
        },
      ],
    }),
    7,
  );
  assert.equal(h[11].qtyNyata, '0');
});
tes('qtyNyata null menjadi string kosong', () => {
  const h = p.isiCekBaris(
    sumber({
      lembar: [
        {
          id: 7,
          urutan: 1,
          status: 'AKTIF',
          item: [{ orderItemId: 11 }],
          cekChecker: [
            { orderItemId: 11, hasil: 'SESUAI', qtyNyata: null, catatan: '', fotoKey: '' },
          ],
        },
      ],
    }),
    7,
  );
  assert.equal(h[11].qtyNyata, '');
});
tes('lembar BATAL tidak pernah dipakai sebagai sumber isian', () => {
  // Pemeriksaan atas kertas BATAL tidak boleh dipakai: kertasnya sudah tidak
  // berlaku, dan mengisinya berarti checker memeriksa terhadap nomor yang salah.
  const h = p.isiCekBaris(
    sumber({
      lembar: [
        {
          id: 6,
          urutan: 1,
          status: 'BATAL',
          item: [{ orderItemId: 11 }],
          cekChecker: [
            { orderItemId: 11, hasil: 'SALAH_BARANG', qtyNyata: 9, catatan: 'lama', fotoKey: 'x' },
          ],
        },
      ],
    }),
    6,
  );
  assert.deepEqual(h, {});
});
tes('lembarId tidak dikenal menghasilkan objek kosong', () => {
  assert.deepEqual(p.isiCekBaris(sumber(), 999), {});
  assert.deepEqual(p.isiCekBaris(sumber(), null), {});
  assert.deepEqual(p.isiCekBaris(sumber(), undefined), {});
});
tes('tanpa item menghasilkan objek kosong', () => {
  assert.deepEqual(p.isiCekBaris(sumber({ lembar: [] }), 7), {});
});
tes('masukan cacat tidak melempar', () => {
  assert.deepEqual(
    p.isiCekBaris({ item: null, lembar: null, laporan: null, pengiriman: null }, 7),
    {},
  );
});
tes('sumber undefined tidak melempar', () => {
  assert.deepEqual(p.isiCekBaris(undefined, 7), {});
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
  // ada data truk" dari "data truknya kosong".
  assert.equal(p.isiFormTruk(sumber({ pengiriman: null })), null);
});
tes('FORM_TRUK_KOSONG berisi string kosong semua', () => {
  assert.deepEqual(p.FORM_TRUK_KOSONG, { truk: '', plat: '', supir: '', jumlahKoli: '' });
});
tes('FORM_TRUK_KOSONG tidak bisa diubah', () => {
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
  // berisi `undefined` dan React memasang input tak terkendali.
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
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-1:5'), false);
});
tes('form yang disentuh pada dokumen LAIN boleh diisi', () => {
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-2:9'), true);
  assert.equal(p.bolehIsiFormTruk('ORD-1:5', 'ORD-1:6'), true);
});
tes('dokumen yang sama pada order berbeda boleh diisi', () => {
  assert.equal(p.bolehIsiFormTruk('ORD-1:tanpa-lembar', 'ORD-2:tanpa-lembar'), true);
});

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
