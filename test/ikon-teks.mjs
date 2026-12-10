// Pemeriksa ikon dan teks untuk halaman baru fase 1.
//
// Kenapa diuji: nama ikon yang salah TIDAK menimbulkan error apa pun - ia hanya
// tampil sebagai kotak kosong. Begitu juga emoji dan karakter rusak (mojibake):
// tidak ada yang gagal, tetapi tampilannya rusak dan sulit dilacak sumbernya.
//
// Jalankan: node test/ikon-teks.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, relative } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');

// SELURUH `src/` diperiksa, bukan daftar berkas yang ditulis tangan.
//
// Kenapa: daftar seperti ini hanya menjaga berkas yang sudah dikenal. Setiap
// halaman baru - dan setiap berkas yang ditambahkan ke daftar itu lupa
// didaftarkan - lolos tanpa satu pun tes merah. Itu persis cacat yang sama
// dengan "daftar kecualian" yang sudah dihapus di penjaga muat ulang: sebuah
// tempat menaruh nama berkas agar tes hijau, hanya saja kebalikannya.
//
// Berkas yang diperiksa diturunkan dari isi folder, jadi tidak ada yang perlu
// diingat saat menambah halaman.
const kumpulkan = (dir) => {
  const hasil = [];
  for (const entri of readdirSync(dir, { withFileTypes: true })) {
    const jalur = join(dir, entri.name);
    if (entri.isDirectory()) {
      hasil.push(...kumpulkan(jalur));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entri.name)) continue;
    hasil.push(relative(akar, jalur).replace(/\\/g, '/'));
  }
  return hasil.sort();
};

const BERKAS = kumpulkan(join(akar, 'src'));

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

const font = readFileSync(
  resolve(akar, 'node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css'),
  'utf8',
);

console.log('\nikon');
for (const b of BERKAS) {
  tes('semua ikon di ' + b + ' ada di font', () => {
    const isi = readFileSync(resolve(akar, b), 'utf8');
    const nama = [...isi.matchAll(/<Icon name="([a-z0-9-]+)"/g)].map((m) => m[1]);
    for (const n of new Set(nama)) {
      assert.ok(font.includes('.fi-sr-' + n + ':before'), 'ikon tidak ada di font: ' + n);
    }
  });
}

tes('daftar berkas DITURUNKAN dari folder, bukan ditulis tangan', () => {
  // Penjaga terhadap "penjaga yang menyempit": kalau seseorang mengganti
  // `kumpulkan()` dengan daftar tulisan tangan lagi, halaman berikutnya lolos
  // tanpa satu pun tes merah. Diperiksa lewat jumlah: `src/` jauh lebih banyak
  // daripada daftar lama (22 berkas), dan setiap halaman wajib ada di dalamnya.
  assert.ok(BERKAS.length > 40, 'berkas yang diperiksa hanya ' + BERKAS.length + ' - daftar menyempit');
  for (const wajib of [
    'src/pages/Dashboard.tsx',
    'src/pages/Label.tsx',
    'src/pages/Rekap.tsx',
    'src/pages/UserManagement.tsx',
    'src/pages/Laporan.tsx',
    'src/pages/Picker.tsx',
    'src/pages/Terima.tsx',
    'src/components/store-take.tsx',
    'src/components/dashboard/tab-lama.tsx',
  ]) {
    assert.ok(BERKAS.includes(wajib), 'berkas wajib tidak diperiksa: ' + wajib);
  }
});

tes('nama ikon di IKON_STATUS ada di font', () => {  const isi = readFileSync(resolve(akar, 'src/lib/pengiriman.ts'), 'utf8');
  const blok = isi.slice(isi.indexOf('IKON_STATUS'), isi.indexOf('export type KunciTab'));
  const nama = [...blok.matchAll(/:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.ok(nama.length >= 15, 'IKON_STATUS harus memuat 15 nama ikon, terbaca ' + nama.length);
  for (const n of new Set(nama)) {
    assert.ok(font.includes('.fi-sr-' + n + ':before'), 'ikon tidak ada di font: ' + n);
  }
});

tes('nama ikon di IKON_TAB (TAB_DASHBOARD) ada di font', () => {
  // Ikon tab dulu ada di peta `IKON_TAB` terpisah di Dashboard.tsx dan tidak
  // diperiksa tes mana pun: nama yang salah hanya tampil sebagai kotak kosong.
  // Sekarang ikon tinggal di TAB_DASHBOARD, dan diperiksa di sini.
  const isi = readFileSync(resolve(akar, 'src/components/dashboard/preferensi.ts'), 'utf8');
  const blok = isi.slice(isi.indexOf('TAB_DASHBOARD'), isi.indexOf('export type IdTab'));
  const nama = [...blok.matchAll(/ikon:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.ok(nama.length >= 6, 'TAB_DASHBOARD harus memuat 6 ikon, terbaca ' + nama.length);
  for (const n of new Set(nama)) {
    assert.ok(font.includes('.fi-sr-' + n + ':before'), 'ikon tab tidak ada di font: ' + n);
  }
});

console.log('\nteks');
// Rentang emoji yang lazim. Aplikasi ini tidak boleh memakai emoji sama sekali,
// karena emoji tampil berbeda di tiap perangkat dan tidak terbaca pembaca layar.
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F000}-\u{1F02F}]/u;

for (const b of BERKAS) {
  tes('tidak ada emoji di ' + b, () => {
    const isi = readFileSync(resolve(akar, b), 'utf8');
    const m = isi.match(EMOJI);
    assert.equal(m, null, 'emoji ditemukan: ' + (m && m[0]));
  });
}

for (const b of BERKAS) {
  tes('tidak ada teks rusak (mojibake) di ' + b, () => {
    const isi = readFileSync(resolve(akar, b), 'utf8');
    // Penanda khas UTF-8 yang dibaca sebagai Latin-1: Ã, Â, â€.
    assert.doesNotMatch(isi, /Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€/, 'teks rusak di ' + b);
  });
}

tes('label UI memakai bahasa Indonesia, bukan istilah kolom', () => {
  const isi = readFileSync(resolve(akar, 'src/lib/pengiriman.ts'), 'utf8');
  assert.match(isi, /REVISI_DOKUMEN: 'Perlu Revisi Dokumen'/);
  assert.match(isi, /RECEIVED_ISSUE: 'Diterima dengan Selisih'/);
});

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
