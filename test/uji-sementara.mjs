// test/uji-sementara.mjs
//
// Kenapa diuji: tes peramban menulis berkas stub ke direktori sementara di
// dalam repo (`.tmp-uji-<nama>-<pid>`). Direktori itu di-gitignore, jadi tidak
// ada yang menegur saat satu tes lupa menghapusnya - dan repo menumpuk ratusan
// direktori berisi berkas stub tanpa ada yang menyadarinya. Saat cacat ini
// ditemukan, sudah ada 97 direktori tertinggal dari satu berkas uji saja.
//
// Yang dijaga BUKAN "hitung direktori sekarang" (itu hanya menangkap akibat yang
// sudah terjadi). Yang dijaga adalah ATURANNYA: setiap berkas uji yang MEMBUAT
// direktori sementara wajib juga MENGHAPUSNYA. Dengan begitu cacatnya tertangkap
// saat ditulis, bukan setelah setahun.
//
// Daftar berkas DITURUNKAN dari isi folder `test/`, bukan ditulis tangan:
// daftar tulis tangan akan melewatkan berkas baru, dan berkas baru itulah yang
// paling mungkin lupa membersihkan.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const dirTes = join(akar, 'test');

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

const berkasUji = readdirSync(dirTes)
  .filter((n) => n.endsWith('.mjs'))
  .sort()
  .map((n) => ({ nama: n, isi: readFileSync(join(dirTes, n), 'utf8') }));

// Pola "membuat direktori sementara" dan "menghapusnya". Keduanya dicari di
// berkas yang SAMA, supaya berkas yang membuat tanpa menghapus tertangkap.
const MEMBUAT = /mkdirSync\(\s*dirUji/;
const MENGHAPUS = /rmSync\(\s*dirUji/;

// Alat manual tinggal di `test/alat/` dan TIDAK ikut `npm test`.
//
// Pemisahnya FOLDER, bukan daftar nama: alat manual menembak produksi (login
// sungguhan, kirim email sungguhan), jadi menjalankannya di setiap `npm test`
// akan mengubah data nyata. Daftar nama tulis tangan akan melewatkan alat baru
// - dan alat baru itulah yang paling berbahaya. Penjaga di bawah memastikan
// folder itu tidak dipakai sebagai tempat menyembunyikan TES yang seharusnya
// berjalan.
const dirAlat = join(dirTes, 'alat');
const alatManual = existsSync(dirAlat)
  ? readdirSync(dirAlat)
      .filter((n) => n.endsWith('.mjs'))
      .sort()
  : [];

const pembuat = berkasUji.filter((b) => MEMBUAT.test(b.isi));

tes('ada berkas uji yang memang membuat direktori sementara (kendali positif)', () => {
  // Tanpa asersi ini, koleksi kosong membuat seluruh perulangan di bawah tidak
  // berjalan dan tesnya hijau tanpa memeriksa apa pun.
  assert.ok(
    pembuat.length >= 6,
    'hanya ' + pembuat.length + ' berkas membuat direktori sementara; ' +
      'pola pendeteksinya mungkin sudah tidak cocok dengan kode',
  );
});

tes('setiap berkas yang membuat direktori sementara juga menghapusnya', () => {
  const lupa = pembuat.filter((b) => !MENGHAPUS.test(b.isi)).map((b) => b.nama);
  assert.deepEqual(
    lupa,
    [],
    'berkas ini membuat direktori sementara tanpa menghapusnya: ' + lupa.join(', '),
  );
});

tes('pola pendeteksi benar-benar membedakan pembuat dan bukan-pembuat', () => {
  // Kendali NEGATIF: kalau pola `MEMBUAT` terlalu longgar, semua berkas akan
  // dianggap pembuat dan tes di atas menjadi asersi tentang seluruh folder -
  // bukan tentang aturan yang dimaksud.
  const bukanPembuat = berkasUji.filter((b) => !MEMBUAT.test(b.isi)).map((b) => b.nama);
  assert.ok(bukanPembuat.length > 0, 'tidak ada berkas uji tanpa direktori sementara');
  assert.ok(
    bukanPembuat.includes('ikon-teks.mjs'),
    'berkas yang jelas tidak membuat direktori sementara ikut terdeteksi',
  );
});

tes('tidak ada direktori sementara yang tertinggal di akar repo', () => {
  // Ini menangkap AKIBAT, bukan aturan - tetapi tanpa ini, kebocoran lama bisa
  // tetap bersembunyi di mesin pengembang tanpa pernah terlihat.
  const tersisa = readdirSync(akar).filter(
    (n) => n.startsWith('.tmp-uji-') && statSync(join(akar, n)).isDirectory(),
  );
  assert.deepEqual(tersisa, [], 'direktori sementara tertinggal: ' + tersisa.join(', '));
});

tes('setiap berkas uji terdaftar di package.json', () => {
  // Berkas uji yang tidak terdaftar TIDAK PERNAH BERJALAN, dan tidak ada yang
  // menegur: `npm test` hijau karena tesnya memang tidak dipanggil. Ini cara
  // paling sunyi untuk kehilangan seluruh penjagaan. Cacat ini nyata: lima tes
  // statis sempat tidak terdaftar, dan salah satunya (`ascii-sidebar-background`)
  // sudah SALAH sasaran sejak Fase A memindahkan daftar menu ke `lib/menu.ts` -
  // tidak ada yang tahu karena tesnya tidak pernah dijalankan.
  const pkg = JSON.parse(readFileSync(join(akar, 'package.json'), 'utf8'));
  const skrip = String(pkg.scripts?.test || '');
  const tidakTerdaftar = berkasUji
    .map((b) => b.nama)
    .filter((n) => !skrip.includes('test/' + n));
  assert.deepEqual(
    tidakTerdaftar,
    [],
    'berkas uji tidak terdaftar di `npm test`: ' + tidakTerdaftar.join(', '),
  );
});

tes('folder alat manual TIDAK dipakai menyembunyikan tes yang seharusnya jalan', () => {
  // Kalau `test/alat/` dipakai untuk menyingkirkan tes yang gagal, `npm test`
  // akan hijau selamanya. Alat manual dikenali dari sifatnya: ia menembak
  // produksi. Berkas di folder itu yang TIDAK menyentuh URL produksi adalah
  // tersangka - kemungkinan ia tes yang disingkirkan.
  assert.ok(alatManual.length > 0, 'folder test/alat kosong - pengecualian ini tidak menjaga apa pun');
  const bukanAlat = alatManual.filter((n) => {
    const isi = readFileSync(join(dirAlat, n), 'utf8');
    return !/gudanghub\.pages\.dev|workers\.dev|vercel\.app/.test(isi);
  });
  assert.deepEqual(
    bukanAlat,
    [],
    'berkas di test/alat yang tidak menembak produksi (mungkin tes yang disingkirkan): ' +
      bukanAlat.join(', '),
  );
});

tes('tidak ada berkas uji di test/alat yang terdaftar di npm test', () => {
  const pkg = JSON.parse(readFileSync(join(akar, 'package.json'), 'utf8'));
  const skrip = String(pkg.scripts?.test || '');
  const terdaftar = alatManual.filter((n) => skrip.includes('test/alat/' + n));
  assert.deepEqual(
    terdaftar,
    [],
    'alat manual ikut dijalankan `npm test` (akan mengubah data produksi): ' + terdaftar.join(', '),
  );
});

console.log('');
if (process.exitCode) console.log('SELESAI: ' + lulus + ' lulus, ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
