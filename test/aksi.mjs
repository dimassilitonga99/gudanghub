// test/aksi.mjs
//
// Urutan langkah di sini adalah SELURUH nilainya. Kalau `tambal` dijalankan
// setelah await, pengguna tidak melihat perubahan seketika. Kalau `gulungBalik`
// dijalankan saat sukses, tampilan kembali ke keadaan lama padahal server sudah
// menyimpan. Keduanya tidak menimbulkan error - hanya tampilan yang berbohong.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const a = await loadTsModule(resolve(here, '../src/lib/aksi.ts'), 'aksi.mjs');

let lulus = 0;
let gagal = 0;
const tes = async (nama, fn) => {
  try {
    await fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.error('  GAGAL  ' + nama);
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

const jejak = () => {
  const isi = [];
  return {
    isi,
    efek: {
      proses: (k, aktif) => isi.push('proses:' + k + ':' + aktif),
      galat: (m) => isi.push('galat:' + m),
      sukses: (m) => isi.push('sukses:' + m),
    },
  };
};

console.log('\nURUTAN LANGKAH');

await tes('tambal dijalankan SEBELUM aksi ditunggu', async () => {
  const { isi, efek } = jejak();
  const janji = a.jalankanAksi(
    'k',
    async () => {
      isi.push('aksi');
      return { status: 'ok' };
    },
    { tambal: () => isi.push('tambal') },
    efek,
  );
  // Pada titik ini aksi belum selesai, tetapi tambal sudah harus berjalan.
  assert.ok(isi.includes('tambal'), 'tambal harus sudah berjalan sebelum await selesai');
  await janji;
  assert.deepEqual(isi, ['proses:k:true', 'tambal', 'aksi', 'proses:k:false']);
});

await tes('sukses tidak memanggil gulungBalik dan menampilkan pesan sukses', async () => {
  const { isi, efek } = jejak();
  await a.jalankanAksi(
    'k',
    async () => ({ status: 'ok' }),
    {
      tambal: () => isi.push('tambal'),
      gulungBalik: () => isi.push('gulung'),
      sukses: 'Tersimpan.',
    },
    efek,
  );
  assert.ok(!isi.includes('gulung'));
  assert.ok(isi.includes('sukses:Tersimpan.'));
});

await tes('ditolak memanggil gulungBalik dan TIDAK menampilkan sukses', async () => {
  const { isi, efek } = jejak();
  const r = await a.jalankanAksi(
    'k',
    async () => ({ status: 'error', message: 'Sudah diproses orang lain.' }),
    {
      tambal: () => isi.push('tambal'),
      gulungBalik: () => isi.push('gulung'),
      sukses: 'Tersimpan.',
    },
    efek,
  );
  assert.equal(r, null);
  assert.ok(isi.includes('gulung'));
  assert.ok(!isi.some((x) => x.startsWith('sukses:')));
  assert.ok(isi.includes('galat:Sudah diproses orang lain.'));
});

await tes('galat tanpa message memakai pesan bawaan, bukan undefined', async () => {
  const { isi, efek } = jejak();
  await a.jalankanAksi('k', async () => ({ status: 'error' }), {}, efek);
  assert.ok(isi.some((x) => x.startsWith('galat:') && !x.includes('undefined')));
});

await tes('aksi yang MELEMPAR diperlakukan seperti ditolak', async () => {
  // Jaringan putus membuat fetch melempar, bukan mengembalikan status error.
  // Tanpa penanganan ini, proses tidak pernah dimatikan dan tombol berputar
  // selamanya.
  const { isi, efek } = jejak();
  const r = await a.jalankanAksi(
    'k',
    async () => {
      throw new Error('jaringan putus');
    },
    { gulungBalik: () => isi.push('gulung') },
    efek,
  );
  assert.equal(r, null);
  assert.ok(isi.includes('gulung'));
  assert.ok(isi.includes('proses:k:false'), 'proses harus dimatikan walau aksi melempar');
  assert.ok(isi.some((x) => x.startsWith('galat:')));
});

await tes('proses dimatikan walau tambal melempar', async () => {
  const { isi, efek } = jejak();
  await a.jalankanAksi(
    'k',
    async () => ({ status: 'ok' }),
    { tambal: () => { throw new Error('tambal rusak'); } },
    efek,
  );
  assert.ok(isi.includes('proses:k:false'));
});

await tes('aksi yang berjalan bersamaan pada kunci BERBEDA tidak saling mematikan', async () => {
  const { isi, efek } = jejak();
  await Promise.all([
    a.jalankanAksi('a', async () => ({ status: 'ok' }), {}, efek),
    a.jalankanAksi('b', async () => ({ status: 'ok' }), {}, efek),
  ]);
  assert.ok(isi.includes('proses:a:false'));
  assert.ok(isi.includes('proses:b:false'));
});

await tes('klik kedua pada kunci yang sama saat masih berjalan DITOLAK', async () => {
  // Tanpa penjaga ini, klik ganda mengirim dua transisi. Yang pertama berhasil,
  // yang kedua ditolak 409, lalu tampilan bergulung balik padahal aksinya
  // sudah tersimpan. Pengguna melihat "gagal" untuk pekerjaan yang berhasil.
  let jumlahPanggilan = 0;
  let selesai;
  const tahan = new Promise((r) => { selesai = r; });
  const { efek } = jejak();

  const pertama = a.jalankanAksi(
    'k',
    async () => {
      jumlahPanggilan++;
      await tahan;
      return { status: 'ok' };
    },
    {},
    efek,
  );

  const kedua = await a.jalankanAksi(
    'k',
    async () => {
      jumlahPanggilan++;
      return { status: 'ok' };
    },
    {},
    efek,
  );

  assert.equal(kedua, null, 'klik kedua harus mengembalikan null');
  assert.equal(jumlahPanggilan, 1, 'aksi kedua tidak boleh dikirim ke server');

  selesai();
  await pertama;
  assert.equal(jumlahPanggilan, 1);
});

await tes('klik kedua tidak memanggil efek.proses sama sekali', async () => {
  // Kalau klik kedua memanggil proses(k, true), tombol akan berputar lagi
  // padahal aksi kedua tidak pernah dijalankan - lalu proses(k, false) dari
  // aksi pertama mematikannya di tengah jalan, dan tombol terlihat selesai
  // sebelum pekerjaan pertama benar-benar usai.
  let selesai;
  const tahan = new Promise((r) => { selesai = r; });
  const { isi, efek } = jejak();
  const pertama = a.jalankanAksi('k', async () => { await tahan; return { status: 'ok' }; }, {}, efek);
  await a.jalankanAksi('k', async () => ({ status: 'ok' }), {}, efek);
  const jumlahProses = isi.filter((x) => x.startsWith('proses:')).length;
  assert.equal(jumlahProses, 1, 'hanya aksi pertama yang boleh menyalakan proses');
  selesai();
  await pertama;
});

await tes('setelah aksi selesai, kunci yang sama bisa dipakai lagi', async () => {
  // Penjaga klik-ganda tidak boleh menjadi kunci permanen: kalau tidak dilepas,
  // tombol yang sama tidak akan pernah bisa ditekan lagi seumur halaman.
  const { efek } = jejak();
  await a.jalankanAksi('k', async () => ({ status: 'ok' }), {}, efek);
  const r = await a.jalankanAksi('k', async () => ({ status: 'ok' }), {}, efek);
  assert.notEqual(r, null, 'aksi kedua setelah selesai harus berjalan');
});

await tes('kunci yang ditolak juga dilepas', async () => {
  // Jalur galat paling mudah lupa melepas kunci, dan tombolnya mati selamanya.
  const { efek } = jejak();
  await a.jalankanAksi('k', async () => ({ status: 'error', message: 'x' }), {}, efek);
  const r = await a.jalankanAksi('k', async () => ({ status: 'ok' }), {}, efek);
  assert.notEqual(r, null);
});

await tes('kunci yang melempar juga dilepas', async () => {
  const { efek } = jejak();
  await a.jalankanAksi('k', async () => { throw new Error('x'); }, {}, efek);
  const r = await a.jalankanAksi('k', async () => ({ status: 'ok' }), {}, efek);
  assert.notEqual(r, null);
});

await tes('gulungBalik yang melempar tidak mencegah pesan galat', async () => {
  // Gulung balik menyentuh state komponen. Kalau ia melempar, pengguna tetap
  // harus tahu aksinya gagal - kalau tidak, layar diam tanpa penjelasan.
  const { isi, efek } = jejak();
  const r = await a.jalankanAksi(
    'k',
    async () => ({ status: 'error', message: 'ditolak server' }),
    { gulungBalik: () => { throw new Error('gulung rusak'); } },
    efek,
  );
  assert.equal(r, null);
  assert.ok(isi.includes('galat:ditolak server'));
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
