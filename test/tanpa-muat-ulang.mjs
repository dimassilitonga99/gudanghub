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

// Delapan halaman yang memang masih memakai pola lama saat penjaga ini ditulis.
// Daftar ini adalah BATAS ATAS: DAFTAR_KECUALIAN boleh menyusut, tidak boleh
// tumbuh. Mengubah konstanta ini adalah perubahan yang harus terlihat jelas di
// diff review - itulah tujuannya. Tanpa batas ini, halaman yang masih kotor
// bisa "dipindahkan" ke daftar lain alih-alih diperbaiki, dan penjaga menjadi
// hijau palsu.
const BATAS_ATAS_KECUALIAN = Object.freeze([
  'Label.tsx', 'Laporan.tsx', 'Pengiriman.tsx', 'PengirimanDetail.tsx',
  'Picker.tsx', 'Rekap.tsx', 'Terima.tsx', 'UserManagement.tsx',
]);

// Halaman yang polanya MEMANG BENAR dan tidak akan pernah diubah. Setiap entri
// wajib menyebut alasannya DAN pola mana yang dibenarkan alasannya. Kecualian
// berlaku per POLA, bukan per berkas: alasan Login.tsx hanya membenarkan loading
// tombol Masuk, jadi menambahkan window.location.reload() ke sana tetap harus
// ditangkap. Tanpa `boleh`, satu alasan kecil akan memberi izin pada semua pola
// sekaligus - dan itulah jalan termudah menuju hijau palsu.
//
// Catatan penting soal Login.tsx: `if (loading) return` di sana BUKAN penjaga
// muat ulang, melainkan penjaga klik-ganda pada tombol Masuk. Login tidak punya
// daftar data yang bisa dikosongkan, jadi pola itu tidak merugikan siapa pun.
// Karena itu tes ini TIDAK memeriksa `if (loading) return` - pemeriksaan itu
// akan menandai kode yang benar dan melatih orang mengabaikan tes ini.
const KECUALIAN_TETAP = {
  'Login.tsx': {
    boleh: ['loading'],
    alasan: 'Loading di sini adalah keadaan tombol Masuk, bukan pemuatan data. Tidak ada daftar yang dikosongkan.',
  },
  'Settings.tsx': {
    boleh: ['reload'],
    alasan: 'reload() dipanggil SETELAH seluruh cache lokal dihapus. Tanpa muat ulang, layar masih memakai data lama yang sudah tidak ada di penyimpanan.',
  },
};

// Pola yang dilarang. Ketiganya adalah cara membuat layar mati selama data
// diambil ulang. `if (memuat) return` sengaja TIDAK diperiksa: bentuk yang benar
// (`memuat && !data`) dan bentuk yang salah sulit dibedakan lewat teks, dan
// pemeriksaan kasar akan menandai kode yang benar.
//
// Pola dibuat tahan variasi sintaks yang wajar: spasi di mana-mana, koma
// tambahan (`setMemuat(true,)`), spasi sebelum kurung (`setMemuat (true)`),
// optional chaining (`window.location?.reload()`), dan `location` polos.
// Bentuk kurung siku `location['reload']()` disamakan lebih dulu oleh
// rapikanKurungSiku di bawah.
const TERLARANG = [
  {
    id: 'reload',
    pola: /(?:window\s*(?:\?\.|\.)\s*)?location\s*(?:\?\.|\.)\s*reload\s*\(/,
    alasan: 'memuat ulang seluruh halaman',
  },
  {
    id: 'memuat',
    pola: /setMemuat\s*\(\s*true\s*,?\s*\)/,
    alasan: 'mematikan seluruh layar saat menyegarkan',
  },
  {
    id: 'loading',
    pola: /setLoading\s*\(\s*true\s*,?\s*\)/,
    alasan: 'mematikan seluruh layar saat menyegarkan',
  },
];

// `location['reload']()` dan `location["reload"]()` disamakan menjadi
// `location.reload()` SEBELUM isi string dibuang, supaya bentuk kurung siku
// tetap terdeteksi. Dijalankan pada teks mentah: bila pola ini kebetulan muncul
// di dalam komentar atau string, hasilnya tidak berpengaruh karena keduanya
// dibuang pada langkah berikutnya.
const rapikanKurungSiku = (teks) => teks.replace(/\[\s*(['"])reload\1\s*\]/g, '.reload');

// Membuang komentar DAN isi string literal, menyisakan kode saja.
//
// Kenapa perlu: komentar penjelas di repo ini justru sangat berharga - beberapa
// di antaranya menyebut `setLoading(true)` justru untuk menerangkan bahwa
// pola itu sudah dihapus. Tanpa penyaringan, tes akan memaksa orang menghapus
// penjelasan yang berguna, atau lebih buruk, melatih orang mengabaikan tes ini.
// Isi string juga dibuang supaya pesan seperti 'jangan panggil setLoading(true)'
// tidak memicu alarm palsu.
//
// Komentar `//`, `/* */`, dan `{/* */}` di JSX ikut terbuang. Karena komentar
// dan string dikenali dalam SATU lintasan, tanda kutip di dalam komentar dan
// tanda `//` di dalam string (mis. URL) tidak saling mengacaukan.
//
// Dua kehati-hatian penting supaya penyaringan ini tidak MALAH melumpuhkan
// penjaga (lebih buruk daripada alarm palsu):
//   1. Apostrof kontraksi di teks JSX (`user's`, `don't`) BUKAN pembuka string.
//      Tanpa ini, satu apostrof di teks JSX membuat sisa berkas dianggap isi
//      string, dan pelanggaran sungguhan setelahnya tidak lagi terlihat.
//   2. Kutip tunggal/ganda wajib ditutup di BARIS yang sama. String JS memang
//      tidak boleh melintasi baris, jadi kutip yang tidak berpasangan di satu
//      baris pasti bukan string - jangan sampai ia menelan kode berikutnya.
//      Template literal (backtick) tetap boleh melintasi baris.
const kodeSaja = (teks) => {
  const huruf = (x) => x !== undefined && /[A-Za-z0-9]/.test(x);
  let hasil = '';
  let i = 0;
  while (i < teks.length) {
    const c = teks[i];
    const d = teks[i + 1];
    if (c === '/' && d === '/') {
      while (i < teks.length && teks[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < teks.length && !(teks[i] === '*' && teks[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      // Kontraksi: huruf rapat di kedua sisi, tanpa spasi. Hanya untuk kutip
      // tunggal/ganda - backtick rapat setelah huruf justru tagged template.
      if (c !== '`' && huruf(teks[i - 1]) && huruf(d)) {
        hasil += c;
        i++;
        continue;
      }
      let j = i + 1;
      let tutup = -1;
      while (j < teks.length) {
        if (teks[j] === '\\') {
          j += 2;
          continue;
        }
        if (c !== '`' && teks[j] === '\n') break;
        if (teks[j] === c) {
          tutup = j;
          break;
        }
        j++;
      }
      if (tutup === -1) {
        hasil += c;
        i++;
        continue;
      }
      hasil += c + c;
      i = tutup + 1;
      continue;
    }
    hasil += c;
    i++;
  }
  return hasil;
};

const siapkan = (teks) => kodeSaja(rapikanKurungSiku(teks));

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

const berkas = readdirSync(DIR_PAGES).filter((f) => f.endsWith('.tsx'));
const semuaDikecualikan = [...DAFTAR_KECUALIAN, ...Object.keys(KECUALIAN_TETAP)];
const bolehUntuk = (nama) => KECUALIAN_TETAP[nama]?.boleh ?? [];

console.log('\nPENJAGA MUAT ULANG');

tes('setiap halaman yang masih dilanggar terdaftar di kecualian', () => {
  const pelanggar = [];
  for (const nama of berkas) {
    if (DAFTAR_KECUALIAN.includes(nama)) continue;
    const isi = siapkan(readFileSync(join(DIR_PAGES, nama), 'utf8'));
    const boleh = bolehUntuk(nama);
    for (const t of TERLARANG) {
      if (boleh.includes(t.id)) continue;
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
    const isi = siapkan(readFileSync(join(DIR_PAGES, nama), 'utf8'));
    const kotor = TERLARANG.some((t) => t.pola.test(isi));
    if (!kotor) masihKotor.push(nama);
  }
  assert.deepEqual(masihKotor, [], 'hapus dari DAFTAR_KECUALIAN karena sudah bersih: ' + masihKotor.join(', '));
});

tes('kecualian tetap benar-benar memakai pola yang dikecualikan', () => {
  // Kecualian yang basi lebih berbahaya daripada tidak ada kecualian: ia
  // memberi izin pada berkas yang isinya sudah berubah. Diperiksa PER POLA:
  // izin untuk `loading` tidak boleh bertahan setelah panggilan loading-nya
  // sendiri hilang.
  for (const [nama, { boleh, alasan }] of Object.entries(KECUALIAN_TETAP)) {
    const isi = siapkan(readFileSync(join(DIR_PAGES, nama), 'utf8'));
    for (const id of boleh) {
      const t = TERLARANG.find((x) => x.id === id);
      assert.ok(t, 'id pola tidak dikenal di kecualian ' + nama + ': ' + id);
      assert.ok(
        t.pola.test(isi),
        'kecualian basi, hapus izin ' + id + ' untuk ' + nama + ' - ' + alasan,
      );
    }
    assert.ok(boleh.length > 0, 'kecualian tanpa pola yang dibenarkan: ' + nama);
    assert.ok(alasan.length > 40, 'alasan kecualian terlalu pendek untuk ' + nama);
  }
});

tes('daftar kecualian sementara tidak boleh tumbuh melebihi batas atas', () => {
  // Tanpa batas ini, halaman yang masih kotor cukup "dipindahkan" ke daftar
  // kecualian supaya tes hijau, dan penjaganya berhenti menjaga halaman itu.
  // Halaman yang masih memakai pola lama harus DIPERBAIKI, bukan dipindahkan.
  const diLuarBatas = DAFTAR_KECUALIAN.filter((n) => !BATAS_ATAS_KECUALIAN.includes(n));
  assert.deepEqual(
    diLuarBatas,
    [],
    'halaman berikut tidak boleh masuk DAFTAR_KECUALIAN; halaman ini harus DIPERBAIKI, bukan dipindahkan: ' +
      diLuarBatas.join(', '),
  );
});

tes('halaman yang masih kotor tidak boleh dipindahkan ke kecualian tetap', () => {
  // Menambah nama ke KECUALIAN_TETAP juga mempersempit DAFTAR_KECUALIAN, jadi
  // batas atas di tes sebelumnya tidak menangkapnya. Tanpa tes ini, Label.tsx
  // yang masih memanggil setMemuat(true) bisa "diperbaiki" dengan cara
  // dipindahkan ke kecualian tetap, dan penjaga menjadi hijau palsu.
  //
  // Kalau suatu saat halaman ini benar-benar sudah diperbaiki tetapi masih butuh
  // pengecualian yang sah, hapus namanya dari BATAS_ATAS_KECUALIAN lebih dulu -
  // supaya perubahan itu terlihat jelas di diff review.
  const dipindahkan = Object.keys(KECUALIAN_TETAP).filter((n) => BATAS_ATAS_KECUALIAN.includes(n));
  assert.deepEqual(
    dipindahkan,
    [],
    'halaman berikut masih memakai pola lama dan harus DIPERBAIKI, bukan dipindahkan ke KECUALIAN_TETAP: ' +
      dipindahkan.join(', '),
  );
});

tes('setiap kecualian menunjuk berkas yang ada', () => {
  for (const nama of semuaDikecualikan) {
    assert.ok(berkas.includes(nama), 'berkas tidak ditemukan: ' + nama);
  }
});

if (gagal === 0) {
  console.log('\nSEMUA ' + lulus + ' TES LULUS');
} else {
  console.error('\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
  process.exitCode = 1;
}
