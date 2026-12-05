// Tes kontrak nama field antara klien web dan API.
//
// Kenapa diuji: nama field yang tidak cocok TIDAK menimbulkan error TypeScript.
// Yang terjadi adalah server menolak dengan pesan yang membingungkan ("Daftar
// keputusan kosong") padahal layar sudah terisi penuh. Bug ini pernah terjadi
// pada `review`: klien mengirim `baris`, API membaca `keputusan`.
//
// Tes ini membaca teks kedua sisi, jadi ia akan gagal kalau salah satu sisi
// mengganti nama field tanpa sisi lain ikut berubah.
//
// Jalankan: node test/kontrak-api.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const apiTs = readFileSync(resolve(akar, 'src/lib/api.ts'), 'utf8');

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

// Ambil badan satu metode dari objek `pengiriman` di api.ts.
const badanMetode = (nama) => {
  const mulai = apiTs.indexOf('  ' + nama + '(');
  if (mulai === -1) return '';
  // Berhenti di metode berikutnya (indentasi 2 spasi diikuti nama lalu '(').
  const sisa = apiTs.slice(mulai + 1);
  const berikut = sisa.search(/\n  [a-zA-Z]+\(/);
  return berikut === -1 ? sisa : sisa.slice(0, berikut);
};

console.log('\nnama field yang dikirim ke API');

tes('review mengirim `keputusan`, bukan `baris`', () => {
  const badan = badanMetode('review');
  assert.ok(badan, 'metode review tidak ditemukan di api.ts');
  assert.match(badan, /callApi\('reviewPengiriman',\s*\{[^}]*keputusan/, 'harus mengirim field keputusan');
  assert.doesNotMatch(badan, /callApi\('reviewPengiriman',\s*\{[^}]*\bbaris\b/, 'tidak boleh mengirim baris');
});

tes('laporan stok mengirim `baris`', () => {
  const badan = badanMetode('simpanLaporan');
  assert.ok(badan, 'metode simpanLaporan tidak ditemukan');
  assert.match(badan, /callApi\('laporanPicker',\s*\{[^}]*baris/, 'harus mengirim field baris');
});

tes('cek checker mengirim `baris`', () => {
  const badan = badanMetode('cekChecker');
  assert.ok(badan, 'metode cekChecker tidak ditemukan');
  assert.match(badan, /callApi\('cekChecker',\s*\{[^}]*baris/, 'harus mengirim field baris');
});

tes('terbitkan mengirim data truk lengkap', () => {
  const badan = badanMetode('terbitkan');
  assert.ok(badan, 'metode terbitkan tidak ditemukan');
  for (const f of ['truk', 'plat', 'supir', 'jumlahKoli']) {
    assert.match(badan, new RegExp('\\b' + f + '\\b'), 'terbitkan harus mengirim ' + f);
  }
});

tes('batal dokumen mengirim `alasan`', () => {
  const badan = badanMetode('batalDokumen');
  assert.ok(badan, 'metode batalDokumen tidak ditemukan');
  assert.match(badan, /callApi\('batalDokumen',\s*\{[^}]*alasan/);
});

tes('buka gembok mengirim `ke` dan `alasan`', () => {
  const badan = badanMetode('bukaGembok');
  assert.ok(badan, 'metode bukaGembok tidak ditemukan');
  assert.match(badan, /\bke\b/, 'harus mengirim status tujuan');
  assert.match(badan, /\balasan\b/, 'harus mengirim alasan');
});

tes('setiap tindakan pengubah status membersihkan cache daftar', () => {
  // Tanpa ini, layar menampilkan order di tab lama setelah dipindahkan, dan
  // petugas menekan tombol yang sudah tidak berlaku (409 yang membingungkan).
  for (const nama of [
    'mulaiStok',
    'simpanLaporan',
    'review',
    'setujuiRevisi',
    'siapkan',
    'cekChecker',
    'terbitkan',
    'batalDokumen',
    'bukaGembok',
  ]) {
    const badan = badanMetode(nama);
    assert.ok(badan, 'metode ' + nama + ' tidak ditemukan');
    assert.match(badan, /bersihkanCachePengiriman\(\)/, nama + ' harus membersihkan cache');
  }
});

// Kontrak sisi API hanya bisa diperiksa kalau repo API ada di mesin ini.
// Dicari di beberapa lokasi lazim supaya tes ini tetap berjalan tanpa
// konfigurasi tambahan, tetapi kalau tidak ditemukan sama sekali hasilnya
// DIPERINGATKAN KERAS - bukan dilewati diam-diam. Tes kontrak yang diam-diam
// tidak memeriksa apa pun lebih berbahaya daripada tidak ada tes.
const KANDIDAT_API = [
  resolve(akar, '../gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../Documents/gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../../Documents/gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../../gudanghub-api/src/routes/pengiriman.js'),
];
const adaApi = KANDIDAT_API.find((p) => existsSync(p)) || null;

if (adaApi) {
  console.log('\nsisi API (repo gudanghub-api ditemukan)');
  const apiJs = readFileSync(adaApi, 'utf8');

  tes('API review membaca `body.keputusan`', () => {
    assert.match(apiJs, /validasiKeputusan\(\s*body\.keputusan/);
  });
  tes('API laporan-picker membaca `body.baris`', () => {
    assert.match(apiJs, /validasiLaporan\(body\.baris/);
  });
  tes('API cek-checker membaca `body.baris`', () => {
    assert.match(apiJs, /validasiCek\(body\.baris/);
  });
  tes('API terbitkan membaca truk, plat, supir, jumlahKoli', () => {
    for (const f of ['truk', 'plat', 'supir']) {
      assert.match(apiJs, new RegExp('body\\.' + f), 'API harus membaca body.' + f);
    }
    assert.match(apiJs, /body\.jumlahKoli/);
  });
  tes('API batal-dokumen dan buka-gembok membaca `body.alasan`', () => {
    assert.match(apiJs, /validasiBatalDokumen\(body\.alasan\)/);
    assert.match(apiJs, /validasiBukaGembok\(body\.alasan\)/);
  });
} else {
  console.log('\nsisi API TIDAK DIPERIKSA: repo gudanghub-api tidak ditemukan.');
  console.log('Dicari di:');
  for (const p of KANDIDAT_API) console.log('  ' + p);
  console.log('Kontrak nama field hanya diuji dari sisi web.');
}

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
