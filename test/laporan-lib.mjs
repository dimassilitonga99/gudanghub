// test/laporan-lib.mjs
//
// Tes perilaku `src/lib/laporan.ts`. Semua tes memeriksa NILAI KEMBALIAN, bukan
// teks berkas: mutan yang membalik satu perbandingan tetap mempertahankan teks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const berkasModul = process.env.LAPORAN_MODUL || resolve(akar, 'src/lib/laporan.ts');
const m = await loadTsModule(berkasModul, 'laporan.mjs');

let lulus = 0;
let gagal = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.error('  GAGAL  ' + nama);
    console.error('         ' + (e && e.message ? e.message : String(e)));
    process.exitCode = 1;
  }
};

console.log('\nKEADAAN ISI HALAMAN');

tes('belum ada data dan masih memuat -> skeleton', () => {
  assert.equal(m.keadaanLaporan(true, '', 0), 'memuat');
});

tes('data sudah ada -> siap, walau masih menyegarkan', () => {
  // Skeleton di atas tabel yang sudah tampil = F5: posisi gulir hilang dan
  // filter yang sedang diisi terbuang.
  assert.equal(m.keadaanLaporan(true, '', 12), 'siap');
});

tes('galat tanpa data -> layar galat', () => {
  assert.equal(m.keadaanLaporan(false, 'jaringan putus', 0), 'galat');
});

tes('galat DI ATAS data -> tetap siap, bukan layar galat', () => {
  // Laporan yang sudah benar tidak boleh disembunyikan karena satu permintaan
  // gagal. Galatnya tampil sebagai bilah di atas tabel.
  assert.equal(m.keadaanLaporan(false, 'jaringan putus', 5), 'siap');
  assert.equal(m.keadaanLaporan(true, 'jaringan putus', 5), 'siap');
});

tes('daftar KOSONG dari server yang sukses -> siap, bukan memuat selamanya', () => {
  // Laporan kosong itu sah. Menggantungkannya pada skeleton membuat pengguna
  // mengira halaman rusak.
  assert.equal(m.keadaanLaporan(false, '', 0), 'siap');
});

tes('galat berisi spasi saja tidak dianggap galat', () => {
  assert.equal(m.keadaanLaporan(false, '   ', 0), 'siap');
  assert.equal(m.keadaanLaporan(true, '   ', 0), 'memuat');
});

tes('jumlah baris negatif atau bukan angka diperlakukan sebagai kosong', () => {
  // Nilai asing tidak boleh lolos sebagai "ada baris": `NaN > 0` bernilai false,
  // tetapi pemeriksaan yang salah (`!== 0`) akan menganggapnya ada data.
  assert.equal(m.keadaanLaporan(true, '', -3), 'memuat');
  assert.equal(m.keadaanLaporan(false, 'x', NaN), 'galat');
  assert.equal(m.keadaanLaporan(false, '', NaN), 'siap');
});

tes('satu baris saja sudah cukup untuk dianggap siap', () => {
  // Batas `> 0` vs `>= 1` sama; yang diuji di sini bahwa ambangnya 1, bukan 2.
  assert.equal(m.keadaanLaporan(true, '', 1), 'siap');
});

console.log('\nHEADER RINGKASAN');

tes('header menampilkan angka hanya setelah data server pernah ada', () => {
  assert.equal(m.headerSudahSiap(true), true);
  assert.equal(m.headerSudahSiap(false), false);
});

tes('nilai selain boolean true tidak dianggap siap', () => {
  // `Boolean('false')` bernilai true. Header yang salah di sini menampilkan
  // "0 order" untuk laporan yang sedang dimuat - angka menyesatkan.
  assert.equal(m.headerSudahSiap('false'), false);
  assert.equal(m.headerSudahSiap(1), false);
  assert.equal(m.headerSudahSiap(undefined), false);
  assert.equal(m.headerSudahSiap(null), false);
});

console.log('\nPEMAKAIAN DI HALAMAN');

tes('Laporan.tsx memakai aturan bersama, bukan menyalin logikanya', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Laporan.tsx'), 'utf8');
  // Asersi pernyataan UTUH: mutan yang memanggil fungsi lalu membuang hasilnya
  // (`void f(...); return x;`) tidak lolos.
  for (const pola of [
    'const keadaan = keadaanLaporan(memuat, galat, ordersList.length);',
    'const siapHeader = headerSudahSiap(dataOrder !== undefined);',
    "{keadaan === 'memuat' ? (",
    ") : keadaan === 'galat' ? (",
  ]) {
    assert.ok(halaman.includes(pola), 'pola wajib ada: ' + pola);
  }
});

tes('Laporan.tsx memakai bilah tampilan BERSAMA dan urutan bersama', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Laporan.tsx'), 'utf8');
  assert.ok(
    halaman.includes("from '@/components/tampilan/bilah-tampilan'"),
    'halaman harus memakai komponen bilah bersama, bukan membuat kontrol sendiri',
  );
  assert.ok(halaman.includes('<BilahTampilan'), 'komponen bilah tidak dirender');
  assert.ok(halaman.includes('saringOrder(list, bilah.cari)'), 'pencarian tidak memakai fungsi bersama');
  assert.ok(
    halaman.includes('urutkan(filtered, bilah.kunciUrut, bilah.arah'),
    'urutan tidak memakai fungsi bersama',
  );
});

tes('Laporan.tsx TIDAK punya kontrol cabang kedua', () => {
  // Dua kontrol cabang untuk satu daftar bisa menampilkan dua nilai berbeda di
  // layar yang sama, dan pengguna tidak punya cara tahu mana yang berlaku.
  // Cabang sekarang HANYA lewat bilah bersama.
  const halaman = readFileSync(resolve(akar, 'src/pages/Laporan.tsx'), 'utf8');
  assert.ok(
    !halaman.includes('setFilterCabang'),
    'state filterCabang berdiri sendiri harus sudah dihapus',
  );
  assert.ok(
    !halaman.includes('value={filterCabang}'),
    'dropdown cabang berdiri sendiri harus sudah dihapus',
  );
});

tes('Laporan.tsx tidak lagi memegang state pemuatan sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Laporan.tsx'), 'utf8');
  for (const terlarang of ['setLoading(', 'const loadData', 'setLoadError(', 'setOrdersList(']) {
    assert.ok(!halaman.includes(terlarang), 'tidak boleh ada: ' + terlarang);
  }
});

tes('Laporan.tsx membaca lewat useResource dengan kunci daftar laporan', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Laporan.tsx'), 'utf8');
  assert.ok(halaman.includes('= useResource<Order[]>('));
  assert.ok(halaman.includes('KUNCI.laporanDaftar'));
  assert.ok(halaman.includes('void segarkan(true)'));
});

console.log('\nPENCARIAN ORDER');

const ord = (ubahan = {}) => ({
  ORDER_ID: 'ORD-A',
  NOMOR_ORDER: 'NT-001',
  ID_CABANG: 'CB004',
  STATUS: 'SHIPPED',
  DETAIL: [{ NAMA_BARANG: 'Kursi Lipat', KODE_BARANG: 'BK-1' }],
  ...ubahan,
});

tes('kata kunci kosong mengembalikan SELURUH daftar, bukan kosong', () => {
  // Mengembalikan daftar kosong di sini membuat laporan tampak tidak punya data
  // begitu kotak pencarian dibuka lalu dikosongkan kembali.
  const daftar = [ord(), ord({ ORDER_ID: 'ORD-B' })];
  assert.equal(m.saringOrder(daftar, '').length, 2);
  assert.equal(m.saringOrder(daftar, '   ').length, 2);
  assert.equal(m.saringOrder(daftar, null).length, 2);
  assert.equal(m.saringOrder(daftar, undefined).length, 2);
});

tes('kata kunci kosong mengembalikan SALINAN, bukan larik yang sama', () => {
  // Kalau larik asli dikembalikan, pemanggil yang mengurutkannya mengubah data
  // di cache - dan halaman lain melihat urutan yang tidak pernah ia minta.
  const daftar = [ord()];
  const hasil = m.saringOrder(daftar, '');
  assert.notEqual(hasil, daftar);
  assert.deepEqual(hasil, daftar);
});

tes('mencari nomor order, nomor nota, cabang, dan status', () => {
  const daftar = [ord(), ord({ ORDER_ID: 'ORD-B', NOMOR_ORDER: 'NT-002', ID_CABANG: 'CB001', STATUS: 'PENDING' })];
  assert.deepEqual(m.saringOrder(daftar, 'ord-a').map((o) => o.ORDER_ID), ['ORD-A']);
  assert.deepEqual(m.saringOrder(daftar, 'NT-002').map((o) => o.ORDER_ID), ['ORD-B']);
  assert.deepEqual(m.saringOrder(daftar, 'cb001').map((o) => o.ORDER_ID), ['ORD-B']);
  assert.deepEqual(m.saringOrder(daftar, 'pending').map((o) => o.ORDER_ID), ['ORD-B']);
});

tes('mencari NAMA BARANG di dalam DETAIL', () => {
  // Pertanyaan yang paling sering muncul: "order mana yang memuat barang ini?"
  // Jawabannya tidak ada di medan order mana pun.
  const daftar = [
    ord(),
    ord({ ORDER_ID: 'ORD-B', DETAIL: [{ NAMA_BARANG: 'Meja Kerja', KODE_BARANG: 'MK-9' }] }),
  ];
  assert.deepEqual(m.saringOrder(daftar, 'meja').map((o) => o.ORDER_ID), ['ORD-B']);
  assert.deepEqual(m.saringOrder(daftar, 'BK-1').map((o) => o.ORDER_ID), ['ORD-A']);
});

tes('pencarian tidak membedakan huruf besar-kecil dan mengabaikan spasi tepi', () => {
  const daftar = [ord()];
  assert.equal(m.saringOrder(daftar, 'KURSI').length, 1);
  assert.equal(m.saringOrder(daftar, '  kursi  ').length, 1);
});

tes('DETAIL yang bukan larik atau berisi sampah tidak menjatuhkan pencarian', () => {
  const daftar = [
    ord({ DETAIL: 'bukan larik' }),
    ord({ ORDER_ID: 'ORD-B', DETAIL: [null, 42, { NAMA_BARANG: 'Lemari' }] }),
  ];
  assert.deepEqual(m.saringOrder(daftar, 'lemari').map((o) => o.ORDER_ID), ['ORD-B']);
  assert.equal(m.saringOrder(daftar, 'ord-a').length, 1);
});

tes('daftar bukan larik diperlakukan sebagai kosong', () => {
  assert.deepEqual(m.saringOrder(null, 'x'), []);
  assert.deepEqual(m.saringOrder(undefined, 'x'), []);
  assert.deepEqual(m.saringOrder('bukan larik', 'x'), []);
});

tes('teksCariOrder memuat SEMUA medan yang bisa dicari', () => {
  // Penjaga cakupan: medan yang lupa dicantumkan membuat order tertentu tidak
  // pernah ketemu, dan pengguna menyimpulkan datanya hilang.
  const teks = m.teksCariOrder(ord());
  for (const bagian of ['ord-a', 'nt-001', 'cb004', 'shipped', 'kursi lipat', 'bk-1']) {
    assert.ok(teks.includes(bagian), 'teks cari harus memuat ' + bagian + ', dapat: ' + teks);
  }
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
