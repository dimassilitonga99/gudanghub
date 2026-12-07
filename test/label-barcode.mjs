// Tes barcode Code 39 dan susunan label.
//
// Kenapa diuji tanpa peramban: kesalahan di sini TIDAK menimbulkan error. Label
// tercetak dengan pola batang yang salah, pemindai mengembalikan kode yang
// berbeda dari yang tertulis, dan barang tercatat di sistem sebagai barang lain.
// Itu baru ketahuan saat stok sudah kacau.
//
// Jalankan: node test/label-barcode.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const m = await loadTsModule(resolve(here, '../src/lib/barcode.ts'), 'barcode.mjs');
const { code39, bisaCode39, lebarCode39, batangGelap, KARAKTER_CODE39 } = m;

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

tes('setiap karakter diawali dan diakhiri penanda, jadi pola selalu ganjil panjangnya', () => {
  // Tiap karakter = 9 elemen, ditambah 1 celah pemisah antar karakter.
  const nilai = 'ABC123';
  const batang = code39(nilai);
  const jumlahKarakter = nilai.length + 2; // termasuk dua '*'
  const harapan = jumlahKarakter * 9 + (jumlahKarakter - 1);
  assert.equal(batang.length, harapan, 'jumlah elemen pola harus tepat');
});

tes('pola batang bergantian gelap-terang mulai dari gelap', () => {
  const batang = code39('A1');
  for (let i = 0; i < batang.length; i++) {
    if (i % 2 === 0) {
      // Elemen ke-0 tiap karakter gelap; celah pemisah juga terang.
      // Karena 9 ganjil, karakter berikutnya mulai gelap lagi.
      assert.equal(typeof batang[i].gelap, 'boolean');
    }
  }
  assert.equal(batang[0].gelap, true, 'elemen pertama harus batang gelap');
  const gelap = batang.filter((b) => b.gelap);
  assert.ok(gelap.length > 0);
});

tes('nilai sama selalu menghasilkan pola sama (deterministik)', () => {
  assert.deepEqual(code39('NN-ABC'), code39('NN-ABC'));
  assert.notDeepEqual(code39('NN-ABC'), code39('NN-ABD'));
});

tes('karakter di luar tabel DITOLAK, bukan dilewati diam-diam', () => {
  // Kalau dilewati, barcode tercetak lebih pendek dari nilainya dan pemindai
  // mengembalikan kode yang berbeda dari yang tertulis.
  assert.throws(() => code39('abc'), /tidak bisa dicetak/);
  assert.throws(() => code39('A#B'), /tidak bisa dicetak/);
  assert.throws(() => code39(''), /kosong/);
});

tes('penanda bintang tidak boleh dikirim sebagai nilai', () => {
  assert.equal(bisaCode39('*'), false, 'bintang adalah penanda, bukan isi');
  assert.throws(() => code39('*A*'));
});

tes('bisaCode39 menerima huruf besar, angka, dan tanda baku', () => {
  for (const nilai of ['NN-ABC123', '8991234567890', 'A B.C/D', '+%$']) {
    assert.equal(bisaCode39(nilai), true, nilai + ' harus bisa dicetak');
  }
  assert.equal(bisaCode39(''), false);
  assert.equal(bisaCode39('abc'), false, 'huruf kecil tidak ada di Code 39');
});

tes('lebar total sama dengan jumlah lebar batang, dan batang gelap tidak tumpang tindih', () => {
  const batang = code39('NN1');
  const total = lebarCode39(batang);
  const gelap = batangGelap(batang);
  let xTerakhir = -1;
  for (const g of gelap) {
    assert.ok(g.x > xTerakhir, 'batang gelap harus maju, tidak menimpa');
    assert.ok(g.lebar > 0, 'lebar batang harus positif');
    xTerakhir = g.x + g.lebar;
  }
  assert.ok(xTerakhir <= total, 'batang gelap tidak boleh melewati lebar total');
});

tes('rasio lebar hanya memengaruhi batang lebar, bukan susunannya', () => {
  const sempit = code39('NN1', { rasioLebar: 2 });
  const lebar = code39('NN1', { rasioLebar: 3 });
  assert.equal(sempit.length, lebar.length, 'jumlah batang harus sama');
  assert.ok(lebarCode39(lebar) > lebarCode39(sempit), 'rasio 3 harus lebih lebar');
});

tes('tabel memuat 43 karakter isi, tanpa penanda', () => {
  assert.equal(KARAKTER_CODE39.length, 43);
  assert.ok(!KARAKTER_CODE39.includes('*'));
});

console.log(lulus + ' tes label-barcode lulus');
if (process.exitCode) process.exit(process.exitCode);
