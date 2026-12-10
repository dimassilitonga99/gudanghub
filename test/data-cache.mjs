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
    c.KUNCI.laporanDaftar,
    c.KUNCI.rekap,
    c.KUNCI.rekapArsip,
    // `KUNCI.label` (tanpa pencarian) sudah DIHAPUS: tidak dipakai siapa pun,
    // dan hanya diuji di sini - hijau tanpa membuktikan apa pun. Yang diperiksa
    // sekarang kunci yang benar-benar dipakai halaman.
    c.KUNCI.labelDaftar('', false),
    c.KUNCI.picker,
    c.KUNCI.pickerDaftar,
  ];
  assert.equal(new Set(daftar).size, daftar.length);
});
tes('kunci rekap pratinjau berbeda per filter', () => {
  // Satu kunci untuk semua filter berarti berpindah filter menampilkan hasil
  // filter sebelumnya. Pengguna melihat angka yang benar tetapi untuk periode
  // yang salah - dan itu tidak pernah terlihat sebagai error.
  assert.notEqual(
    c.KUNCI.rekapPratinjau('harian:2026-01-01:2026-01-31:'),
    c.KUNCI.rekapPratinjau('bulanan:2026-01-01:2026-01-31:'),
  );
  assert.notEqual(
    c.KUNCI.rekapPratinjau('harian:2026-01-01:2026-01-31:'),
    c.KUNCI.rekapPratinjau('harian:2026-02-01:2026-02-28:'),
  );
  assert.notEqual(
    c.KUNCI.rekapPratinjau('harian:2026-01-01:2026-01-31:CB004'),
    c.KUNCI.rekapPratinjau('harian:2026-01-01:2026-01-31:'),
  );
  // Kunci pratinjau tidak boleh bertabrakan dengan kunci arsip.
  assert.notEqual(c.KUNCI.rekapPratinjau(''), c.KUNCI.rekapArsip);
});
tes('kunci label berbeda per pencarian dan saringan', () => {
  assert.notEqual(c.KUNCI.labelDaftar('meja', false), c.KUNCI.labelDaftar('kursi', false));
  assert.notEqual(c.KUNCI.labelDaftar('meja', false), c.KUNCI.labelDaftar('meja', true));
  assert.notEqual(c.KUNCI.labelDaftar('', false), c.KUNCI.labelDaftar('', true));
  // Pencarian yang hanya beda pemisah tidak boleh bertabrakan: "a:b" + ":0"
  // tidak sama dengan "a" + ":b:0".
  assert.notEqual(c.KUNCI.labelDaftar('a:b', false), c.KUNCI.labelDaftar('a', false));
});
tes('kunci laporan dan rekap arsip tidak kembar dengan yang lain', () => {
  const daftar = [
    c.KUNCI.laporanDaftar,
    c.KUNCI.rekapArsip,
    c.KUNCI.pengirimanDaftar,
    c.KUNCI.pickerDaftar,
    c.KUNCI.labelDaftar('', false),
  ];
  assert.equal(new Set(daftar).size, daftar.length);
});
tes('kunci detail tidak bertabrakan dengan kunci daftar', () => {
  assert.notEqual(c.KUNCI.pengirimanDetail('x'), c.KUNCI.pengirimanDaftar);
});
tes('kunci picker daftar berbeda dari pengiriman daftar', () => {
  // Dua aksi Worker dengan BENTUK data berbeda tidak boleh berbagi kunci:
  // getOrders memakai kunci HURUF BESAR, getPengiriman huruf kecil. Berbagi
  // kunci berarti satu halaman membaca bentuk milik halaman lain.
  assert.notEqual(c.KUNCI.pickerDaftar, c.KUNCI.pengirimanDaftar);
  assert.ok(c.KUNCI.pickerDaftar.length > 0);
  // Kunci ini juga tidak boleh bertabrakan dengan kunci tetap lain, termasuk
  // `picker` yang sudah ada sebelumnya.
  assert.notEqual(c.KUNCI.pickerDaftar, c.KUNCI.picker);
});
tes('kunci terima berbeda per token', () => {
  // Halaman /terima/:token tidak tahu orderId, dan token bisa kedaluwarsa lalu
  // dipulihkan: dua token berbeda untuk order yang sama tidak boleh berbagi
  // entri cache, karena yang satu sudah habis dipakai dan yang lain masih sah.
  assert.notEqual(c.KUNCI.terima('a'), c.KUNCI.terima('b'));
  assert.ok(c.KUNCI.terima('a').includes('a'));
  assert.notEqual(c.KUNCI.terima('x'), c.KUNCI.pengirimanDetail('x'));
});
tes('kunci terima tidak bertabrakan dengan kunci tetap mana pun', () => {
  const tetap = [
    c.KUNCI.pengirimanDaftar,
    c.KUNCI.dashboard,
    c.KUNCI.laporan,
    c.KUNCI.laporanDaftar,
    c.KUNCI.rekap,
    c.KUNCI.rekapArsip,
    c.KUNCI.labelDaftar('', false),
    c.KUNCI.picker,
    c.KUNCI.pickerDaftar,
  ];
  for (const k of tetap) {
    assert.notEqual(c.KUNCI.terima(k), k);
    assert.notEqual(c.KUNCI.terima(k), c.KUNCI.terima(''));
  }
  // Token kosong tetap menghasilkan kunci yang sah dan stabil; halaman
  // menanganinya sebagai permintaan tanpa token, bukan sebagai cache global.
  assert.equal(c.KUNCI.terima(''), 'terima:');
});

console.log('\nIDENTITAS SNAPSHOT');
tes('baca mengembalikan objek yang SAMA bila tidak ada perubahan', () => {
  // Ini kontrak useSyncExternalStore. Kalau baca() membuat objek baru setiap
  // panggilan, React berputar tanpa henti dan seluruh halaman membeku.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const a = c.baca('x');
  const b = c.baca('x');
  assert.equal(a, b, 'baca() tanpa perubahan harus mengembalikan objek yang sama');
});
tes('baca mengembalikan objek BARU setelah perubahan', () => {
  // Sebaliknya, objek yang sama setelah perubahan berarti layar tidak pernah
  // memperbarui diri.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const a = c.baca('x');
  c.tulis('x', [2]);
  assert.notEqual(a, c.baca('x'));
});
tes('catatGalat mengganti objek walau versi tidak naik', () => {
  // Galat harus sampai ke layar. Kalau objeknya sama, layar tidak tahu ada galat.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const a = c.baca('x');
  c.catatGalat('x', 'putus');
  const b = c.baca('x');
  assert.notEqual(a, b, 'objek harus berubah supaya galat terlihat');
  assert.equal(a.versi, b.versi, 'versi TIDAK boleh naik karena galat bukan perubahan data');
});
tes('tandaiSegar mengganti objek walau versi tidak naik', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const a = c.baca('x');
  c.tandaiSegar('x', true);
  const b = c.baca('x');
  assert.notEqual(a, b, 'objek harus berubah supaya penanda menyegarkan terlihat');
  assert.equal(a.versi, b.versi);
});

console.log('\nVERSI TIDAK NAIK KARENA GALAT/PENANDA');
tes('catatGalat tidak menaikkan versi', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const v = c.baca('x').versi;
  c.catatGalat('x', 'putus');
  assert.equal(c.baca('x').versi, v);
});
tes('tandaiSegar tidak menaikkan versi', () => {
  c.bersihkanSemua();
  c.tulis('x', [1]);
  const v = c.baca('x').versi;
  c.tandaiSegar('x', true);
  assert.equal(c.baca('x').versi, v);
});

console.log('\nPELANGGAN MELIHAT DATA BARU');
tes('pelanggan membaca data baru saat dipanggil', () => {
  // Kalau pemberitahuan dikirim SEBELUM data ditulis, layar akan merender
  // nilai lama dan terlihat "tidak berubah" sampai ada perubahan berikutnya.
  c.bersihkanSemua();
  let terlihat = null;
  const lepas = c.langgan('x', () => { terlihat = c.baca('x').data; });
  c.tulis('x', [7]);
  assert.deepEqual(terlihat, [7]);
  lepas();
});
tes('pelanggan yang melepas diri saat dipanggil tidak membuat yang lain terlewat', () => {
  // React melepas langganan di tengah pemberitahuan. Iterasi atas Set yang
  // sedang dimutasi bisa melewati pelanggan berikutnya.
  c.bersihkanSemua();
  const urutan = [];
  let lepasA = null;
  lepasA = c.langgan('x', () => { urutan.push('a'); lepasA(); });
  const lepasB = c.langgan('x', () => { urutan.push('b'); });
  c.tulis('x', [1]);
  assert.deepEqual(urutan, ['a', 'b'], 'pelanggan b harus tetap dipanggil');
  lepasB();
});
tes('pelanggan baru yang mendaftar saat dipanggil tidak ikut dipanggil pada putaran itu', () => {
  // Daftar pelanggan disalin SEBELUM pemberitahuan. Kalau Set diiterasi langsung,
  // pelanggan yang baru mendaftar di tengah putaran ikut terpanggil untuk
  // perubahan yang sudah lewat - dan bisa memicu putaran tak berujung.
  c.bersihkanSemua();
  let n = 0;
  let lepasBaru = null;
  const lepasA = c.langgan('x', () => {
    if (!lepasBaru) lepasBaru = c.langgan('x', () => { n++; });
  });
  c.tulis('x', [1]);
  assert.equal(n, 0, 'pelanggan baru tidak boleh dipanggil pada putaran yang sama');
  lepasA();
  if (lepasBaru) lepasBaru();
});

console.log('\nLUPAKAN DAN BERSIHKAN');
tes('lupakan mengembalikan versi ke nol', () => {
  // Kalau lupakan hanya mengosongkan data tanpa menghapus entri, versi terus
  // naik dan keadaan "belum pernah ditulis" tidak pernah tercapai lagi.
  c.bersihkanSemua();
  c.tulis('x', [1]);
  c.tulis('x', [2]);
  assert.equal(c.baca('x').versi, 2);
  c.lupakan('x');
  assert.equal(c.baca('x').versi, 0);
});
tes('bersihkanSemua melepas semua pelanggan', () => {
  // Reset antar kasus tes harus benar-benar bersih. Langganan yang tertinggal
  // akan ikut terpanggil di kasus berikutnya dan membuat tes lain gagal
  // karena alasan yang membingungkan.
  c.bersihkanSemua();
  let n = 0;
  c.langgan('x', () => { n++; });
  c.bersihkanSemua();
  c.tulis('x', [1]);
  assert.equal(n, 0, 'pelanggan lama tidak boleh dipanggil setelah bersihkanSemua');
});
tes('tulis dengan identitas data yang sama tetap menaikkan versi dan memberi kabar', () => {
  // Optimasi "kalau data sama, tidak perlu apa-apa" akan membuat penyegaran
  // yang hasilnya identik tidak pernah memberi tahu layar, sehingga penanda
  // "menyegarkan" tertinggal menyala.
  c.bersihkanSemua();
  const arr = [1];
  let n = 0;
  c.tulis('x', arr);
  const lepas = c.langgan('x', () => { n++; });
  c.tulis('x', arr);
  assert.equal(c.baca('x').versi, 2);
  assert.equal(n, 1);
  lepas();
});

console.log('\nKUNCI BEKU');
tes('KUNCI tidak bisa diubah', () => {
  // Kunci yang bisa diubah saat runtime membuat dua bagian aplikasi memakai
  // kunci berbeda untuk data yang sama, dan cache tidak pernah cocok.
  assert.throws(() => { 'use strict'; c.KUNCI.dashboard = 'lain'; }, TypeError);
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
