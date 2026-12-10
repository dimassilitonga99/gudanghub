// test/tanpa-muat-ulang.mjs
//
// Kenapa diuji: pola "matikan layar -> ambil ulang semua -> nyalakan lagi"
// tidak pernah menimbulkan error. Ia hanya membuat pengguna kehilangan isian,
// posisi gulir, dan tab aktif - persis seperti menekan F5. Tidak ada tes lain
// yang bisa menangkapnya karena hasil akhirnya benar.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const DIR_PAGES = join(akar, 'src/pages');
// Komponen dan modul ikut dipindai, bukan hanya halaman.
//
// Dulu penjaga ini hanya membaca `src/pages`, sehingga
// `src/components/store-take.tsx` - komponen yang dipasang di dalam halaman
// Order - bisa menyalakan skeleton setiap kali menyimpan barang TANPA
// ketahuan. Cacatnya sama persis dengan yang dijaga di sini; tempatnya saja
// yang berbeda. Memindai seluruh `src` menutup celah itu.
const DIR_SRC = join(akar, 'src');

/**
 * Kecualian per BERKAS dan per POLA untuk komponen/modul di luar halaman.
 *
 * Dua entri di bawah ini sah dan tidak akan berubah:
 * - `ErrorBoundary.tsx`: `reload()` adalah jalan keluar terakhir setelah React
 *   menyerah merender. Tidak ada layar yang bisa diselamatkan lagi.
 * - `pwa.ts`: `reload()` dijalankan saat service worker BARU mengambil alih.
 *   Tanpa itu, halaman tetap memakai aset lama yang sudah tidak ada.
 */
const KECUALIAN_KOMPONEN = {
  'components/ErrorBoundary.tsx': {
    boleh: ['reload'],
    alasan: 'Jalan keluar terakhir setelah React menyerah merender. Tidak ada layar yang bisa diselamatkan.',
  },
  'lib/pwa.ts': {
    boleh: ['reload'],
    alasan: 'Dipanggil saat service worker baru mengambil alih; tanpa itu halaman memakai aset lama yang sudah tidak ada.',
  },
};

// TIDAK ADA LAGI DAFTAR KECUALIAN SEMENTARA.
//
// Daftar itu dulu berisi halaman yang masih memakai pola lama. Selama daftar itu
// ada, penjaga ini tidak menjaga halaman-halaman tersebut: regresi di sana lolos
// diam-diam. Fase ini menutup semuanya, dan mekanismenya dihapus - bukan sekadar
// dikosongkan - supaya tidak ada lagi tempat menaruh nama berkas agar tes hijau.
// Halaman yang masih memakai pola lama sekarang GAGAL, tanpa jalan pintas.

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

// Tombol yang penangan kliknya MATI.
//
// Kenapa diperiksa terpisah: ini bukan pola "muat ulang" - layarnya justru tidak
// bereaksi sama sekali. Tetapi akibatnya bagi pengguna sama: ia menekan tombol,
// tidak terjadi apa pun, lalu menekan F5 sendiri. Cacat ini nyata dan pernah
// lolos ke commit: tombol "Muat ulang" di halaman Label sempat berbunyi
// `onClick={() => void 0}` dan seluruh tes hijau, karena tes peramban yang
// seharusnya menangkapnya baru ditulis setelah commit itu dibuat.
//
// Yang diperiksa HANYA bentuk mati yang tidak ambigu. `onClick={undefined}`
// tidak diperiksa karena bisa muncul sah saat tombol memang nonaktif; `void 0`
// di dalam arrow function tidak punya arti lain selain "tidak melakukan apa pun".
const PENANGAN_MATI = {
  pola: /on[A-Z][A-Za-z]*\s*=\s*\{\s*\(\s*\)\s*=>\s*(?:void\s+0|undefined|null|\{\s*\})\s*\}/,
  alasan: 'tombol dengan penangan klik yang tidak melakukan apa pun',
};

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
const bolehUntuk = (nama) => KECUALIAN_TETAP[nama]?.boleh ?? [];

/**
 * Semua berkas di `src/` yang memakai pola terlarang, beserta nama relatifnya.
 *
 * Hanya berkas halaman yang memakai nama polos (mis. `Picker.tsx`) supaya
 * `KECUALIAN_TETAP` tetap bisa dibaca; berkas lain memakai jalur relatif
 * terhadap `src/` (mis. `components/store-take.tsx`).
 */
const cariPelanggar = () => {
  const pelanggar = [];
  const telusuri = (dir, awalan) => {
    for (const entri of readdirSync(dir, { withFileTypes: true })) {
      const jalur = join(dir, entri.name);
      const relatif = awalan ? awalan + '/' + entri.name : entri.name;
      if (entri.isDirectory()) {
        telusuri(jalur, relatif);
        continue;
      }
      if (!/\.(tsx|ts)$/.test(entri.name)) continue;
      const halaman = awalan === 'pages' && entri.name.endsWith('.tsx');
      const nama = halaman ? entri.name : relatif;
      const kecualian = halaman ? KECUALIAN_TETAP[nama] : KECUALIAN_KOMPONEN[relatif];
      const boleh = kecualian?.boleh ?? [];
      const isi = siapkan(readFileSync(jalur, 'utf8'));
      for (const t of TERLARANG) {
        if (boleh.includes(t.id)) continue;
        if (t.pola.test(isi)) pelanggar.push(nama + ': ' + t.alasan);
      }
      if (PENANGAN_MATI.pola.test(isi)) pelanggar.push(nama + ': ' + PENANGAN_MATI.alasan);
    }
  };
  telusuri(DIR_SRC, '');
  return pelanggar;
};

console.log('\nPENJAGA MUAT ULANG');

tes('TIDAK ADA berkas di src/ yang memakai pola muat ulang', () => {
  // Penjaga utama. Tanpa daftar kecualian sementara, SETIAP berkas di src/
  // diperiksa - jadi tidak ada tempat menaruh nama berkas agar tes hijau.
  // Memindai seluruh src/ (bukan hanya src/pages) menutup celah komponen yang
  // dipasang di dalam halaman.
  const pelanggar = cariPelanggar();
  assert.deepEqual(pelanggar, [], 'berkas berikut memakai pola muat ulang:\n  ' + pelanggar.join('\n  '));
});

tes('mekanisme daftar kecualian sementara SUDAH DIHAPUS dari berkas ini', () => {
  // Penjaga terhadap "penjaga yang dilumpuhkan": mengembalikan daftar kecualian
  // adalah cara termudah membuat tes ini hijau lagi tanpa memperbaiki halaman.
  // Konstanta itu tidak boleh ada sama sekali, dalam bentuk apa pun.
  //
  // Nama konstanta DIRAKIT, bukan ditulis utuh: kalau ditulis utuh, teks pesan
  // galat di bawah ikut memuatnya dan tes ini menuduh dirinya sendiri.
  const isiTes = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  for (const terlarang of [['DAFTAR', 'KECUALIAN'].join('_'), ['BATAS_ATAS', 'KECUALIAN'].join('_')]) {
    assert.ok(
      !isiTes.includes(terlarang),
      'konstanta ' + terlarang + ' tidak boleh dikembalikan; halaman yang memakai pola lama harus DIPERBAIKI',
    );
  }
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

tes('setiap kecualian menunjuk berkas yang ada', () => {
  for (const nama of Object.keys(KECUALIAN_TETAP)) {
    assert.ok(berkas.includes(nama), 'berkas tidak ditemukan: ' + nama);
  }
  for (const relatif of Object.keys(KECUALIAN_KOMPONEN)) {
    assert.ok(existsSync(join(DIR_SRC, relatif)), 'berkas komponen tidak ditemukan: ' + relatif);
  }
});

tes('penjaga penangan mati benar-benar menangkap dan tidak menuduh kode sah', () => {
  // Kendali positif DAN negatif. Tanpa kendali positif, regex yang salah tulis
  // akan tampak "bersih" selamanya; tanpa kendali negatif, ia akan menandai
  // tombol yang sah dan orang akan melumpuhkannya.
  const mati = [
    '<Button onClick={() => void 0}>Muat ulang</Button>',
    '<Button onClick={() => undefined}>Muat ulang</Button>',
    '<Button onClick={() => null}>Muat ulang</Button>',
    '<Button onClick={() => {}}>Muat ulang</Button>',
    '<Button onClick={() => { }}>Muat ulang</Button>',
  ];
  for (const contoh of mati) {
    assert.ok(PENANGAN_MATI.pola.test(siapkan(contoh)), 'penangan mati TIDAK tertangkap: ' + contoh);
  }
  const sah = [
    '<Button onClick={() => void segarkan(true)}>Muat ulang</Button>',
    '<Button onClick={simpan}>Simpan</Button>',
    '<Button onClick={() => setBuka(false)}>Tutup</Button>',
    '<Button onClick={() => api.muat()}>Muat</Button>',
  ];
  for (const contoh of sah) {
    assert.ok(!PENANGAN_MATI.pola.test(siapkan(contoh)), 'kode sah malah dituduh: ' + contoh);
  }
  // `disabled` TIDAK meloloskan penangan mati: tombol yang dinonaktifkan tetap
  // cacat bila nanti diaktifkan tanpa memperbaiki penangannya.
  assert.ok(
    PENANGAN_MATI.pola.test(siapkan('<Button onClick={() => void 0} disabled>Simpan</Button>')),
    'penangan mati pada tombol disabled lolos',
  );
});

tes('kecualian komponen benar-benar memakai pola yang dikecualikan', () => {
  // Kecualian yang basi memberi izin pada berkas yang isinya sudah berubah -
  // lebih berbahaya daripada tidak ada kecualian sama sekali.
  for (const [relatif, { boleh, alasan }] of Object.entries(KECUALIAN_KOMPONEN)) {
    const isi = siapkan(readFileSync(join(DIR_SRC, relatif), 'utf8'));
    for (const id of boleh) {
      const t = TERLARANG.find((x) => x.id === id);
      assert.ok(t, 'id pola tidak dikenal di kecualian ' + relatif + ': ' + id);
      assert.ok(t.pola.test(isi), 'kecualian basi, hapus izin ' + id + ' untuk ' + relatif);
    }
    assert.ok(boleh.length > 0, 'kecualian tanpa pola yang dibenarkan: ' + relatif);
    assert.ok(alasan.length > 40, 'alasan kecualian terlalu pendek untuk ' + relatif);
  }
});

tes('penjaga benar-benar memindai komponen, bukan hanya halaman', () => {
  // Penjaga terhadap "penjaga yang menyempit": kalau pemindaian dikembalikan ke
  // src/pages saja, cacat di komponen lolos lagi tanpa satu pun tes merah.
  const isiTes = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  assert.ok(
    isiTes.includes('telusuri(DIR_SRC') && isiTes.includes("join(akar, 'src')"),
    'penjaga wajib memindai seluruh src/, bukan hanya src/pages',
  );
});

if (gagal === 0) {
  console.log('\nSEMUA ' + lulus + ' TES LULUS');
} else {
  console.error('\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
  process.exitCode = 1;
}
