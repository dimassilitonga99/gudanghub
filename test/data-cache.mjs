// test/data-cache.mjs
//
// Modul cache adalah janji kepada pengguna: "penyegaran tidak akan pernah
// mengosongkan layar". Janji itu tidak bisa dijaga oleh tes peramban karena
// hasil akhirnya selalu terlihat benar - yang hilang hanya rasa mulus. Jadi
// janji itu diuji di sini, pada modul murni tanpa React.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const c = await loadTsModule(resolve(here, '../src/lib/data-cache.ts'), 'data-cache.mjs');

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
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

console.log('\nBACA DAN TULIS');
tes('kunci yang belum pernah ditulis punya data undefined', () => {
  c.bersihkanSemua();
  const e = c.baca('x');
  assert.equal(e.data, undefined);
  assert.equal(e.galat, '');
  assert.equal(e.menyegarkan, false);
  assert.equal(e.versi, 0);
});
tes('tulis menyimpan data dan menaikkan versi', () => {
  c.bersihkanSemua();
  c.tulis('x', [1, 2]);
  const e = c.baca('x');
  assert.deepEqual(e.data, [1, 2]);
  assert.equal(e.versi, 1);
  c.tulis('x', [3]);
  assert.equal(c.baca('x').versi, 2);
});
tes('tulis dengan data yang sama tetap menaikkan versi', () => {
  // Versi dipakai useSyncExternalStore sebagai penanda perubahan. Kalau nilai
  // yang sama tidak menaikkan versi, layar tidak dirender ulang setelah
  // penyegaran yang hasilnya identik - dan penanda "menyegarkan" tertinggal.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  c.tulis('x', [1]);
  assert.equal(c.baca('x').versi, 2);
});
tes('tulis mengosongkan galat lama', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  c.catatGalat('x', 'jaringan putus');
  c.tulis('x', [2]);
  assert.equal(c.baca('x').galat, '');
});

console.log('\nTAMBAL');
tes('tambal mengubah data secara sinkron', () => {
  c.bersihkanSemua();
  c.tulis('x', [{ id: 'a', status: 'PENDING' }]);
  c.tambal('x', (lama) => lama.map((b) => (b.id === 'a' ? { ...b, status: 'APPROVED' } : b)));
  assert.equal(c.baca('x').data[0].status, 'APPROVED');
});
tes('tambal pada kunci yang belum ada tidak membuat data palsu', () => {
  // Mengembalikan undefined berarti "tidak ada yang berubah". Ini yang membuat
  // gulung balik aman: kalau data belum pernah ada, tidak ada yang perlu
  // dikembalikan.
  c.bersihkanSemua();
  const sebelum = c.baca('x').versi;
  c.tambal('x', (lama) => (lama ? [] : undefined));
  assert.equal(c.baca('x').data, undefined);
  assert.equal(c.baca('x').versi, sebelum, 'tambal tanpa hasil tidak boleh menaikkan versi');
});

console.log('\nGALAT DAN SEGAR');
tes('catatGalat mempertahankan data lama', () => {
  // Inilah inti janji kepada pengguna: penyegaran yang gagal TIDAK boleh
  // mengosongkan layar.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  c.catatGalat('x', 'jaringan putus');
  assert.deepEqual(c.baca('x').data, [1]);
  assert.equal(c.baca('x').galat, 'jaringan putus');
});
tes('tandaiSegar mengubah penanda tanpa menyentuh data', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  c.tandaiSegar('x', true);
  assert.equal(c.baca('x').menyegarkan, true);
  assert.deepEqual(c.baca('x').data, [1]);
  c.tandaiSegar('x', false);
  assert.equal(c.baca('x').menyegarkan, false);
  assert.deepEqual(c.baca('x').data, [1]);
});

console.log('\nPELANGGAN');
tes('pelanggan dipanggil saat tulis dan tambal', () => {
  c.bersihkanSemua();
  let n = 0;
  const lepas = c.langgan('x', () => { n++; });
  c.tulis('x', [1]);
  c.tambal('x', () => [2]);
  assert.equal(n, 2);
  lepas();
  c.tulis('x', [3]);
  assert.equal(n, 2, 'setelah lepas, pelanggan tidak boleh dipanggil lagi');
});
tes('pelanggan kunci lain tidak ikut dipanggil', () => {
  c.bersihkanSemua();
  let n = 0;
  const lepas = c.langgan('x', () => { n++; });
  c.tulis('y', [1]);
  assert.equal(n, 0);
  lepas();
});
tes('dua pelanggan pada kunci yang sama sama-sama dipanggil', () => {
  c.bersihkanSemua();
  let a = 0;
  let b = 0;
  const l1 = c.langgan('x', () => { a++; });
  const l2 = c.langgan('x', () => { b++; });
  c.tulis('x', [1]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  l1();
  l2();
});
tes('melepas dua kali tidak melempar', () => {
  // Komponen React boleh memanggil pelepas lebih dari sekali (StrictMode).
  // Kalau melempar, seluruh pohon komponen jatuh.
  c.bersihkanSemua();
  const lepas = c.langgan('x', () => {});
  lepas();
  lepas();
});
tes('lupakan mengosongkan data dan memberi tahu pelanggan', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  let n = 0;
  const lepas = c.langgan('x', () => { n++; });
  c.lupakan('x');
  assert.equal(c.baca('x').data, undefined);
  assert.equal(c.baca('x').galat, '');
  assert.equal(n, 1);
  lepas();
});

console.log('\nKUNCI');
tes('kunci detail memuat orderId dan berbeda per order', () => {
  assert.notEqual(c.KUNCI.pengirimanDetail('a'), c.KUNCI.pengirimanDetail('b'));
  assert.ok(c.KUNCI.pengirimanDetail('a').includes('a'));
});
tes('tidak ada kunci kembar', () => {
  const daftar = [
    c.KUNCI.pengirimanDaftar,
    c.KUNCI.dashboard,
    c.KUNCI.laporan,
    c.KUNCI.rekap,
    c.KUNCI.label,
    c.KUNCI.picker,
  ];
  assert.equal(new Set(daftar).size, daftar.length);
});
tes('kunci detail tidak bertabrakan dengan kunci daftar', () => {
  assert.notEqual(c.KUNCI.pengirimanDetail('x'), c.KUNCI.pengirimanDaftar);
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
