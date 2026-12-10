// test/rekap-lib.mjs
//
// Tes perilaku `src/lib/rekap.ts`. Seluruh cacat yang dijaga di sini berbentuk
// "angka yang benar untuk waktu yang salah" - tidak ada yang menimbulkan error,
// jadi hanya nilai kembalian yang bisa membedakannya.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const berkasModul = process.env.REKAP_MODUL || resolve(akar, 'src/lib/rekap.ts');
const m = await loadTsModule(berkasModul, 'rekap.mjs');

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

console.log('\nKUNCI PRATINJAU');

tes('kunci berbeda untuk setiap parameter filter', () => {
  const dasar = m.kunciPratinjau('harian', '2026-01-01', '2026-01-31', '');
  assert.notEqual(dasar, m.kunciPratinjau('bulanan', '2026-01-01', '2026-01-31', ''));
  assert.notEqual(dasar, m.kunciPratinjau('harian', '2026-02-01', '2026-01-31', ''));
  assert.notEqual(dasar, m.kunciPratinjau('harian', '2026-01-01', '2026-02-28', ''));
  assert.notEqual(dasar, m.kunciPratinjau('harian', '2026-01-01', '2026-01-31', 'CB004'));
});

tes('kunci yang sama untuk filter yang sama', () => {
  // Kunci harus STABIL, kalau tidak setiap render memicu permintaan baru.
  assert.equal(
    m.kunciPratinjau('harian', '2026-01-01', '2026-01-31', 'CB004'),
    m.kunciPratinjau('harian', '2026-01-01', '2026-01-31', 'CB004'),
  );
});

tes('pemisah nilai tidak bisa dipalsukan oleh isi nilai', () => {
  // Tanpa pemisah, ('a','bc') dan ('ab','c') menghasilkan kunci yang sama.
  assert.notEqual(
    m.kunciPratinjau('a', 'bc', 'x', ''),
    m.kunciPratinjau('ab', 'c', 'x', ''),
  );
});

tes('cabang kosong dan null menghasilkan kunci yang sama', () => {
  assert.equal(
    m.kunciPratinjau('harian', 'a', 'b', ''),
    m.kunciPratinjau('harian', 'a', 'b', null),
  );
  assert.equal(
    m.kunciPratinjau('harian', 'a', 'b', ''),
    m.kunciPratinjau('harian', 'a', 'b', undefined),
  );
});

tes('spasi di tepi tidak membuat kunci berbeda', () => {
  assert.equal(
    m.kunciPratinjau('harian', ' 2026-01-01 ', '2026-01-31', ''),
    m.kunciPratinjau('harian', '2026-01-01', '2026-01-31', ''),
  );
});

console.log('\nRENTANG TANGGAL');

tes('rentang terisi dan urut -> tidak salah', () => {
  assert.equal(m.rentangSalah('2026-01-01', '2026-01-31'), false);
});

tes('tanggal sama -> tidak salah (satu hari sah)', () => {
  assert.equal(m.rentangSalah('2026-01-15', '2026-01-15'), false);
});

tes('dari melewati sampai -> salah', () => {
  assert.equal(m.rentangSalah('2026-02-01', '2026-01-31'), true);
});

tes('tanggal kosong -> salah (tombol Buat harus mati)', () => {
  assert.equal(m.rentangSalah('', '2026-01-31'), true);
  assert.equal(m.rentangSalah('2026-01-01', ''), true);
  assert.equal(m.rentangSalah('', ''), true);
  assert.equal(m.rentangSalah('   ', '2026-01-31'), true);
});

tes('nilai bukan string tidak melempar', () => {
  assert.equal(m.rentangSalah(null, undefined), true);
  // Nilai asing TIDAK boleh lolos sebagai tanggal sah: arah salahnya
  // MENGAKTIFKAN tombol Buat dan mengirim rentang yang tidak dimaksudkan.
  assert.equal(m.rentangSalah(0, 0), true);
  assert.equal(m.rentangSalah(20260101, 20260131), true);
});

tes('bentuk tanggal yang tidak sah ditolak', () => {
  // `<input type="date">` selalu menghasilkan YYYY-MM-DD, tetapi nilai bisa
  // datang dari tempat lain (URL, penyimpanan, autofill). Bentuk lain lolos
  // perbandingan teks dan menghasilkan rekap untuk rentang yang salah.
  assert.equal(m.rentangSalah('2026-1-5', '2026-01-31'), true);
  assert.equal(m.rentangSalah('2026-01-01', '2026-1-31'), true);
  assert.equal(m.rentangSalah('01-01-2026', '31-01-2026'), true);
  assert.equal(m.rentangSalah('kemarin', 'besok'), true);
  assert.equal(m.rentangSalah('2026-01-01T00:00:00Z', '2026-01-31'), true);
});

console.log('\nKEADAAN PRATINJAU');

tes('data sudah ada -> siap, walau masih menyegarkan', () => {
  // Skeleton di atas pratinjau yang sudah tampil = pengguna kehilangan angka
  // yang sedang ia baca.
  assert.equal(m.keadaanPratinjau(true, '', true), 'siap');
});

tes('galat DI ATAS data -> tetap siap', () => {
  assert.equal(m.keadaanPratinjau(false, 'jaringan putus', true), 'siap');
});

tes('galat tanpa data -> galat', () => {
  assert.equal(m.keadaanPratinjau(false, 'jaringan putus', false), 'galat');
});

tes('belum ada data dan masih memuat -> memuat', () => {
  assert.equal(m.keadaanPratinjau(true, '', false), 'memuat');
});

tes('belum ada data, tidak memuat, tanpa galat -> tetap memuat', () => {
  // Keadaan ini hanya mungkin bila filter baru saja diubah dan permintaan belum
  // dimulai. Menampilkan pratinjau LAMA di sini berarti angka periode
  // sebelumnya di bawah label periode baru.
  assert.equal(m.keadaanPratinjau(false, '', false), 'memuat');
});

tes('galat berisi spasi saja tidak dianggap galat', () => {
  assert.equal(m.keadaanPratinjau(false, '   ', false), 'memuat');
});

tes('adaData hanya `true` yang dianggap ada', () => {
  // `Boolean('false')` bernilai true; arah salahnya menyembunyikan galat.
  assert.equal(m.keadaanPratinjau(false, 'rusak', 'false'), 'galat');
});

console.log('\nRINGKASAN PRATINJAU');

tes('jumlah baris dibaca dari totalBaris, bukan dari baris yang ditampilkan', () => {
  // Pratinjau bisa DIPOTONG. Memakai baris.length membuat admin mengira
  // berkasnya berisi sepuluh baris padahal seribu.
  const teks = m.ringkasanPratinjau(
    { totalBaris: 1000, baris: [1, 2, 3], dipotong: true },
    false,
    '2026-01-01',
    '2026-01-31',
    '',
  );
  assert.ok(teks.startsWith('1000 baris'), 'teks salah: ' + teks);
  assert.ok(teks.includes('3 baris pertama'), 'jumlah yang ditampilkan hilang: ' + teks);
});

tes('tanpa potongan tidak menyebut "baris pertama"', () => {
  const teks = m.ringkasanPratinjau({ totalBaris: 5, baris: [1, 2, 3, 4, 5] }, false, 'a', 'b', '');
  assert.ok(teks.startsWith('5 baris'), 'teks salah: ' + teks);
  assert.ok(!teks.includes('pertama'), 'menyebut potongan padahal tidak dipotong: ' + teks);
});

tes('rentang dan cabang selalu disebut', () => {
  const teks = m.ringkasanPratinjau({ totalBaris: 1, baris: [[]] }, false, '2026-01-01', '2026-01-31', 'CB004');
  assert.ok(teks.includes('2026-01-01 sampai 2026-01-31'), teks);
  assert.ok(teks.includes('CB004'), teks);
  const semua = m.ringkasanPratinjau(null, false, 'a', 'b', '');
  assert.ok(semua.includes('semua cabang'), semua);
});

tes('belum ada pratinjau DAN sedang memuat -> menyebut sedang disusun', () => {
  const teks = m.ringkasanPratinjau(null, true, 'a', 'b', '');
  assert.ok(teks.startsWith('Menyusun pratinjau'), teks);
});

tes('belum ada pratinjau dan tidak memuat -> menyebut belum ada', () => {
  // "0 baris" untuk keadaan ini adalah angka yang salah: pratinjau memang belum
  // pernah disusun, bukan kosong.
  const teks = m.ringkasanPratinjau(null, false, 'a', 'b', '');
  assert.ok(teks.startsWith('Belum ada pratinjau'), teks);
});

tes('totalBaris yang bukan angka tidak menjadi NaN di layar', () => {
  const teks = m.ringkasanPratinjau({ totalBaris: 'x', baris: [] }, false, 'a', 'b', '');
  assert.ok(!teks.includes('NaN'), 'NaN tampil di layar: ' + teks);
  assert.ok(teks.startsWith('0 baris'), teks);
});

console.log('\nNAMA BERKAS UNDUHAN');

tes('nama dari server menang', () => {
  assert.equal(
    m.namaBerkasUnduhan({ jenis: 'REKAP_HARIAN', format: 'XLSX', parameter: {} }, 'rekap-asli.xlsx'),
    'rekap-asli.xlsx',
  );
});

tes('nama kosong dari server TIDAK menang', () => {
  // Mengunduh berkas tanpa nama membuat peramban menamainya "download" dan
  // admin tidak bisa membedakan dua rekap di folder Unduhan.
  const nama = m.namaBerkasUnduhan(
    { jenis: 'REKAP_HARIAN', format: 'XLSX', parameter: { dari: '2026-01-01', sampai: '2026-01-31' } },
    '   ',
  );
  assert.ok(nama.length > 0, 'nama kosong');
  assert.ok(nama.includes('harian'), nama);
  assert.ok(nama.includes('2026-01-01'), nama);
  assert.ok(nama.endsWith('.xlsx'), nama);
});

tes('nama susunan memakai parameter arsip', () => {
  const nama = m.namaBerkasUnduhan(
    { jenis: 'REKAP_AUDIT', format: 'PDF', parameter: { dari: '2026-03-01', sampai: '2026-03-31' } },
    null,
  );
  assert.equal(nama, 'rekap-audit-2026-03-01-2026-03-31.pdf');
});

tes('parameter kosong tidak melempar', () => {
  const nama = m.namaBerkasUnduhan({ jenis: 'REKAP_BULANAN', format: 'XLSX', parameter: null }, undefined);
  assert.ok(nama.startsWith('rekap-bulanan-'), nama);
});

console.log('\nPEMAKAIAN DI HALAMAN');

tes('Rekap.tsx memakai aturan bersama, bukan menyalin logikanya', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Rekap.tsx'), 'utf8');
  for (const pola of [
    'const kunciPratinjauSekarang = kunciPratinjau(jenis, dari, sampai, cabang);',
    'const salahRentang = rentangSalah(dari, sampai);',
    'const keadaanPratinjauSekarang = keadaanPratinjau(memuat, galat, pratinjau !== null);',
    'namaBerkasUnduhan(a, isi.nama)',
    '{ringkasanPratinjau(pratinjau, memuat, dari, sampai, cabang)}',
  ]) {
    assert.ok(halaman.includes(pola), 'pola wajib ada: ' + pola);
  }
});

tes('Rekap.tsx tidak lagi memegang state pemuatan sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Rekap.tsx'), 'utf8');
  for (const terlarang of [
    'setMemuat(',
    'setMemuatArsip(',
    'setPratinjau(',
    'setGalat(',
    'setArsip(',
    'const muatArsip',
    'const muatPratinjau',
  ]) {
    assert.ok(!halaman.includes(terlarang), 'tidak boleh ada: ' + terlarang);
  }
});

tes('Rekap.tsx memakai dua resource dengan kunci berbeda', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Rekap.tsx'), 'utf8');
  assert.ok(halaman.includes('KUNCI.rekapArsip'));
  assert.ok(halaman.includes('kunciPratinjauSekarang, ambilPratinjau'));
  // Arsip dan pratinjau harus punya penyegar sendiri: satu penyegar bersama
  // berarti menyimpan berkas ikut menyegarkan pratinjau dan mengganti angka
  // yang sedang dibaca.
  assert.ok(halaman.includes('segarkanArsip(true)'));
  assert.ok(halaman.includes('segarkanPratinjau(true)'));
});

// ---------------------------------------------------------------------------
// keadaanArsip: blok arsip tidak boleh mengklaim "kosong" sebelum server
// menjawab. `awal: []` membuat `memuat` sudah false sejak render pertama, jadi
// satu-satunya penanda "masih ada permintaan berjalan" adalah `menyegarkan`.
// ---------------------------------------------------------------------------
tes('keadaanArsip: daftar berisi menang atas segalanya', () => {
  assert.equal(m.keadaanArsip(false, '', 3, false), 'siap');
  // Penyegaran tidak boleh menyembunyikan daftar yang sudah tampil.
  assert.equal(m.keadaanArsip(false, '', 3, true), 'siap');
  // Galat di atas data yang sudah ada bukan alasan mengosongkan layar.
  assert.equal(m.keadaanArsip(false, 'jaringan putus', 3, false), 'siap');
});

tes('keadaanArsip: daftar kosong yang masih disegarkan BUKAN kosong', () => {
  // Inilah cacatnya: `awal: []` + `menyegarkan` diabaikan = "Belum ada arsip"
  // tampil sebelum server menjawab.
  assert.equal(m.keadaanArsip(false, '', 0, true), 'memuat');
  assert.equal(m.keadaanArsip(true, '', 0, false), 'memuat');
});

tes('keadaanArsip: galat tanpa data adalah galat, bukan kosong', () => {
  assert.equal(m.keadaanArsip(false, 'gagal 500', 0, false), 'galat');
  // Pesan berisi spasi saja bukan galat.
  assert.equal(m.keadaanArsip(false, '   ', 0, false), 'kosong');
});

tes('keadaanArsip: kosong hanya setelah permintaan selesai tanpa galat', () => {
  assert.equal(m.keadaanArsip(false, '', 0, false), 'kosong');
});

tes('keadaanArsip: jumlah bukan angka diperlakukan sebagai kosong', () => {
  // Nilai asing TIDAK boleh jatuh ke "siap": itu akan menampilkan daftar kosong
  // seolah-olah sudah termuat. Nilai asing juga TIDAK boleh jatuh ke "kosong":
  // itu pernyataan definitif tentang data yang tidak bisa dihitung.
  for (const asing of [Number.NaN, Infinity, -Infinity, undefined, null, '5', {}, []]) {
    assert.notEqual(m.keadaanArsip(false, '', asing, false), 'siap');
    assert.notEqual(m.keadaanArsip(false, '', asing, false), 'kosong');
    assert.equal(m.keadaanArsip(false, '', asing, false), 'memuat');
  }
});

tes('Rekap.tsx memakai keadaanArsip, bukan syarat sendiri di JSX', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Rekap.tsx'), 'utf8');
  assert.ok(halaman.includes('keadaanArsip(memuatArsip, galatArsip, arsip.length, menyegarkanArsip)'));
  assert.ok(halaman.includes("keadaanArsipTampil === 'kosong'"));
  // Kendali negatif: cabang kosong tidak boleh lagi diputuskan dari panjang
  // daftar saja - itu yang membuat kedipan "Belum ada arsip" mungkin terjadi.
  assert.ok(!halaman.includes(') : arsip.length === 0 ? ('));
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
