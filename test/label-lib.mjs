// test/label-lib.mjs
//
// Tes perilaku `src/lib/label.ts`. Halaman label mencetak label fisik: kesalahan
// di sini tidak menimbulkan error, hanya label yang tercetak dua kali atau tidak
// pernah tercetak. Hanya nilai kembalian fungsi yang bisa membedakannya.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const berkasModul = process.env.LABEL_MODUL || resolve(akar, 'src/lib/label.ts');
const m = await loadTsModule(berkasModul, 'label.mjs');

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

console.log('\nKEADAAN DAFTAR');

tes('belum ada data dan masih memuat -> skeleton', () => {
  assert.equal(m.keadaanLabel(true, '', 0), 'memuat');
});

tes('daftar sudah tampil -> siap, walau sedang mencari lagi', () => {
  // Skeleton di atas daftar yang sudah tampil menghapus centang yang sedang
  // disusun, dan centang itu yang mencegah label tercetak dua kali.
  assert.equal(m.keadaanLabel(true, '', 7), 'siap');
});

tes('galat tanpa data -> galat', () => {
  assert.equal(m.keadaanLabel(false, 'jaringan putus', 0), 'galat');
});

tes('galat DI ATAS data -> tetap siap', () => {
  assert.equal(m.keadaanLabel(false, 'jaringan putus', 3), 'siap');
});

tes('hasil pencarian kosong -> siap, bukan memuat selamanya', () => {
  assert.equal(m.keadaanLabel(false, '', 0), 'siap');
});

tes('galat berisi spasi saja tidak dianggap galat', () => {
  assert.equal(m.keadaanLabel(false, '   ', 0), 'siap');
});

tes('jumlah baris asing diperlakukan sebagai kosong', () => {
  assert.equal(m.keadaanLabel(true, '', -1), 'memuat');
  assert.equal(m.keadaanLabel(false, 'x', NaN), 'galat');
});

console.log('\nBARANG YANG BOLEH DIPILIH');

tes('barang tanpa perluDilengkapi boleh dipilih', () => {
  assert.deepEqual(
    m.bisaDipilih([{ kode: 'A' }, { kode: 'B', perluDilengkapi: false }]).map((b) => b.kode),
    ['A', 'B'],
  );
});

tes('barang yang perlu dilengkapi TIDAK dihitung siap', () => {
  // Menghitungnya membuat tombol "Pilih semua yang siap" menjanjikan jumlah
  // yang tidak bisa dipenuhi, dan label tanpa barcode ikut tercetak.
  assert.deepEqual(
    m.bisaDipilih([{ kode: 'A' }, { kode: 'B', perluDilengkapi: true }]).map((b) => b.kode),
    ['A'],
  );
});

tes('nilai perluDilengkapi yang asing TIDAK dianggap boleh dicetak', () => {
  // `!b.perluDilengkapi` membuat string 'false' lolos sebagai "boleh dicetak".
  assert.deepEqual(
    m.bisaDipilih([
      { kode: 'A', perluDilengkapi: 'false' },
      { kode: 'B', perluDilengkapi: 1 },
      { kode: 'C', perluDilengkapi: null },
    ]).map((b) => b.kode),
    ['C'],
  );
});

tes('daftar bukan array menghasilkan daftar kosong, bukan melempar', () => {
  assert.deepEqual(m.bisaDipilih(null), []);
  assert.deepEqual(m.bisaDipilih(undefined), []);
  assert.deepEqual(m.bisaDipilih('x'), []);
});

console.log('\nPILIHAN');

tes('mengklik kode yang belum dipilih menambahkannya', () => {
  const hasil = m.alihkanPilihan(new Set(), 'A');
  assert.ok(hasil.has('A'));
});

tes('mengklik kode yang sudah dipilih membuangnya', () => {
  const hasil = m.alihkanPilihan(new Set(['A', 'B']), 'A');
  assert.ok(!hasil.has('A'));
  assert.ok(hasil.has('B'));
});

tes('himpunan LAMA tidak diubah', () => {
  // React hanya menggambar ulang bila identitasnya berubah. Mengubah Set di
  // tempat membuat centang tidak bergerak walaupun isinya sudah berubah.
  const lama = new Set(['A']);
  const hasil = m.alihkanPilihan(lama, 'B');
  assert.notEqual(hasil, lama);
  assert.deepEqual([...lama], ['A']);
  assert.deepEqual([...hasil].sort(), ['A', 'B']);
});

tes('saringPilihan membuang kode yang tidak lagi tampil', () => {
  const hasil = m.saringPilihan(new Set(['A', 'B', 'C']), ['A', 'C']);
  assert.deepEqual([...hasil].sort(), ['A', 'C']);
});

tes('saringPilihan mengembalikan null bila tidak ada yang dibuang', () => {
  // Mengembalikan himpunan baru setiap kali menggambar ulang tanpa sebab:
  // fokus kotak pencarian hilang dan dialog tertutup.
  assert.equal(m.saringPilihan(new Set(['A']), ['A', 'B']), null);
  assert.equal(m.saringPilihan(new Set(), ['A']), null);
});

tes('saringPilihan membuang semua bila daftar kosong', () => {
  const hasil = m.saringPilihan(new Set(['A']), []);
  assert.deepEqual([...hasil], []);
});

tes('saringPilihan tidak melempar untuk daftar asing', () => {
  assert.deepEqual([...m.saringPilihan(new Set(['A']), null)], []);
  assert.deepEqual([...m.saringPilihan(new Set(['A']), undefined)], []);
});

console.log('\nRINGKASAN');

tes('ringkasan lengkap ditampilkan', () => {
  assert.equal(
    m.ringkasanLabelTampil({ total: 10, belumDicetak: 3, labelNN: 2, tanpaBarcode: 1 }),
    true,
  );
});

tes('ringkasan dengan satu angka hilang TIDAK ditampilkan', () => {
  // Menampilkan `undefined` sebagai angka lebih buruk daripada tidak
  // menampilkan kartu sama sekali.
  assert.equal(m.ringkasanLabelTampil({ total: 10, belumDicetak: 3, labelNN: 2 }), false);
  assert.equal(m.ringkasanLabelTampil({ total: 10, belumDicetak: '3', labelNN: 2, tanpaBarcode: 1 }), false);
});

tes('ringkasan dengan angka berbentuk STRING TIDAK ditampilkan', () => {
  // Setiap field diperiksa satu per satu, dan pemeriksaannya harus
  // `typeof === 'number'` - bukan "tidak undefined". Server bisa mengirim
  // `"10"` (string) dan layar akan menjumlahkannya sebagai teks: `"10" + 1`
  // menjadi `"101"`.
  assert.equal(
    m.ringkasanLabelTampil({ total: '10', belumDicetak: 3, labelNN: 2, tanpaBarcode: 1 }),
    false,
  );
  assert.equal(
    m.ringkasanLabelTampil({ total: 10, belumDicetak: 3, labelNN: '2', tanpaBarcode: 1 }),
    false,
  );
  assert.equal(
    m.ringkasanLabelTampil({ total: 10, belumDicetak: 3, labelNN: 2, tanpaBarcode: '1' }),
    false,
  );
  assert.equal(
    m.ringkasanLabelTampil({ total: 10, belumDicetak: 3, labelNN: 2, tanpaBarcode: null }),
    false,
  );
});

tes('ringkasan bukan objek TIDAK ditampilkan', () => {
  assert.equal(m.ringkasanLabelTampil(null), false);
  assert.equal(m.ringkasanLabelTampil(undefined), false);
  assert.equal(m.ringkasanLabelTampil('x'), false);
  assert.equal(m.ringkasanLabelTampil(0), false);
});

console.log('\nKUNCI PENCARIAN');

tes('kunci berbeda per pencarian', () => {
  assert.notEqual(m.kunciLabel('meja', false), m.kunciLabel('kursi', false));
});

tes('kunci berbeda per saringan belum dicetak', () => {
  assert.notEqual(m.kunciLabel('meja', false), m.kunciLabel('meja', true));
});

tes('spasi di tepi tidak membuat kunci berbeda', () => {
  assert.equal(m.kunciLabel(' meja ', false), m.kunciLabel('meja', false));
});

tes('saringan hanya `true` yang dianggap aktif', () => {
  // `Boolean('false')` bernilai true; arah salahnya menampilkan daftar yang
  // salah tanpa penjelasan.
  assert.equal(m.kunciLabel('', 'false'), m.kunciLabel('', false));
});

tes('pencarian kosong tetap menghasilkan kunci yang sah', () => {
  assert.ok(m.kunciLabel('', false).length > 0);
  assert.notEqual(m.kunciLabel('', false), m.kunciLabel('', true));
});

console.log('\nPEMAKAIAN DI HALAMAN');

tes('Label.tsx memakai aturan bersama, bukan menyalin logikanya', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Label.tsx'), 'utf8');
  for (const pola of [
    'const kunciLabelSekarang = KUNCI.labelDaftar(q.trim(), hanyaBelum);',
    'const bisaDipilihSekarang = useMemo(() => bisaDipilih(baris), [baris]);',
    'setDipilih((prev) => alihkanPilihan(prev, kode));',
    'const keadaan = keadaanLabel(memuat, galat, baris.length);',
    '{ringkasanLabelTampil(ringkasan) ? (',
  ]) {
    assert.ok(halaman.includes(pola), 'pola wajib ada: ' + pola);
  }
});

tes('Label.tsx tidak lagi memegang state pemuatan sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Label.tsx'), 'utf8');
  for (const terlarang of ['setMemuat(', 'const muat = ', 'setBaris(', 'setRingkasan(', 'setGalat(']) {
    assert.ok(!halaman.includes(terlarang), 'tidak boleh ada: ' + terlarang);
  }
});

tes('Label.tsx memakai useResource dan menyegarkan diam-diam sesudah menandai', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Label.tsx'), 'utf8');
  assert.ok(halaman.includes('= useResource<{ baris: BarisLabel[]; ringkasan: RingkasanLabel }>('));
  assert.ok(halaman.includes('await segarkan(true)'));
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
