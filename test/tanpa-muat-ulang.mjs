// test/tanpa-muat-ulang.mjs
//
// Kenapa diuji: pola "matikan layar -> ambil ulang semua -> nyalakan lagi"
// tidak pernah menimbulkan error. Ia hanya membuat pengguna kehilangan isian,
// posisi gulir, dan tab aktif - persis seperti menekan F5. Tidak ada tes lain
// yang bisa menangkapnya karena hasil akhirnya benar.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const DIR_PAGES = join(akar, 'src/pages');

// Halaman yang MASIH memakai pola lama. Daftar ini hanya boleh MENYUSUT, dan
// pada akhir fase ini harus kosong. Isinya diverifikasi terhadap kode, bukan
// dugaan: delapan berkas inilah yang benar-benar memanggil
// setMemuat(true)/setLoading(true) atau window.location.reload().
const DAFTAR_KECUALIAN = [
  'Label.tsx',
  'Laporan.tsx',
  'Pengiriman.tsx',
  'PengirimanDetail.tsx',
  'Picker.tsx',
  'Rekap.tsx',
  'Terima.tsx',
  'UserManagement.tsx',
];

// Halaman yang polanya MEMANG BENAR dan tidak akan pernah diubah. Setiap entri
// wajib menyebut alasannya. Alasan ini bukan formalitas: tanpa alasan, orang
// berikutnya akan menambah nama ke sini untuk membuat tes hijau.
//
// Catatan penting soal Login.tsx: `if (loading) return` di sana BUKAN penjaga
// muat ulang, melainkan penjaga klik-ganda pada tombol Masuk. Login tidak punya
// daftar data yang bisa dikosongkan, jadi pola itu tidak merugikan siapa pun.
// Karena itu tes ini TIDAK memeriksa `if (loading) return` - pemeriksaan itu
// akan menandai kode yang benar dan melatih orang mengabaikan tes ini.
const KECUALIAN_TETAP = {
  'Login.tsx': 'Loading di sini adalah keadaan tombol Masuk, bukan pemuatan data. Tidak ada daftar yang dikosongkan.',
  'Settings.tsx': 'reload() dipanggil SETELAH seluruh cache lokal dihapus. Tanpa muat ulang, layar masih memakai data lama yang sudah tidak ada di penyimpanan.',
};

// Pola yang dilarang. Keduanya adalah cara membuat layar mati selama data
// diambil ulang. `if (memuat) return` sengaja TIDAK diperiksa: bentuk yang benar
// (`memuat && !data`) dan bentuk yang salah sulit dibedakan lewat teks, dan
// pemeriksaan kasar akan menandai kode yang benar.
const TERLARANG = [
  { pola: /window\.location\.reload\s*\(/, alasan: 'memuat ulang seluruh halaman' },
  { pola: /setMemuat\(\s*true\s*\)/, alasan: 'mematikan seluruh layar saat menyegarkan' },
  { pola: /setLoading\(\s*true\s*\)/, alasan: 'mematikan seluruh layar saat menyegarkan' },
];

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

const berkas = readdirSync(DIR_PAGES).filter((f) => f.endsWith('.tsx'));
const semuaDikecualikan = [...DAFTAR_KECUALIAN, ...Object.keys(KECUALIAN_TETAP)];

console.log('\nPENJAGA MUAT ULANG');

tes('setiap halaman yang masih dilanggar terdaftar di kecualian', () => {
  const pelanggar = [];
  for (const nama of berkas) {
    if (semuaDikecualikan.includes(nama)) continue;
    const isi = readFileSync(join(DIR_PAGES, nama), 'utf8');
    for (const t of TERLARANG) {
      if (t.pola.test(isi)) pelanggar.push(nama + ': ' + t.alasan);
    }
  }
  assert.deepEqual(pelanggar, [], 'halaman berikut memakai pola muat ulang:\n  ' + pelanggar.join('\n  '));
});

tes('daftar kecualian sementara tidak memuat berkas yang sudah bersih', () => {
  // Kalau sebuah halaman sudah diperbaiki tetapi namanya masih ada di daftar
  // kecualian, penjaga ini tidak lagi menjaga halaman itu. Regresi lolos
  // diam-diam, dan tes tetap hijau.
  const masihKotor = [];
  for (const nama of DAFTAR_KECUALIAN) {
    const isi = readFileSync(join(DIR_PAGES, nama), 'utf8');
    const kotor = TERLARANG.some((t) => t.pola.test(isi));
    if (!kotor) masihKotor.push(nama);
  }
  assert.deepEqual(masihKotor, [], 'hapus dari DAFTAR_KECUALIAN karena sudah bersih: ' + masihKotor.join(', '));
});

tes('kecualian tetap benar-benar memakai pola yang dikecualikan', () => {
  // Kecualian yang basi lebih berbahaya daripada tidak ada kecualian: ia
  // memberi izin pada berkas yang isinya sudah berubah.
  for (const [nama, alasan] of Object.entries(KECUALIAN_TETAP)) {
    const isi = readFileSync(join(DIR_PAGES, nama), 'utf8');
    assert.ok(
      TERLARANG.some((t) => t.pola.test(isi)),
      'kecualian basi, hapus: ' + nama + ' - ' + alasan,
    );
    assert.ok(alasan.length > 40, 'alasan kecualian terlalu pendek untuk ' + nama);
  }
});

tes('setiap kecualian menunjuk berkas yang ada', () => {
  for (const nama of semuaDikecualikan) {
    assert.ok(berkas.includes(nama), 'berkas tidak ditemukan: ' + nama);
  }
});

console.log('\nSEMUA ' + lulus + ' TES LULUS');
