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

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
