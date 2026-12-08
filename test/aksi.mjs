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

console.log('\nDAYA TANGKAP MUTAN');

await tes('tambal melempar tidak menghalangi aksi dikirim ke server', async () => {
  // Kegagalan tambal hanya berarti tampilan tidak sempat berubah lebih dulu.
  // Aksinya tetap harus sampai ke server - kalau tidak, pengguna melihat
  // "tidak terjadi apa-apa" padahal pekerjaannya tidak pernah dikirim.
  let serverDipanggil = 0;
  const { efek } = jejak();
  const r = await a.jalankanAksi(
    'k',
    async () => { serverDipanggil++; return { status: 'ok' }; },
    { tambal: () => { throw new Error('tambal rusak'); } },
    efek,
  );
  assert.equal(serverDipanggil, 1, 'aksi harus tetap dikirim walau tambal melempar');
  assert.notEqual(r, null);
  assert.equal(r.status, 'ok');
});

await tes('aksi selesai tidak membuka kunci aksi lain yang masih berjalan', async () => {
  // Kalau pembersihan memakai clear() alih-alih delete(kunci), satu aksi yang
  // selesai membuka SEMUA kunci. Penjaga klik-ganda runtuh di seluruh halaman
  // sekaligus, dan klik ganda mengirim transisi duplikat yang ditolak 409.
  let selesaiA;
  const tahanA = new Promise((r) => { selesaiA = r; });
  let selesaiB;
  const tahanB = new Promise((r) => { selesaiB = r; });
  let aksiB = 0;
  const { efek } = jejak();

  const janjiA = a.jalankanAksi('a', async () => { await tahanA; return { status: 'ok' }; }, {}, efek);
  const janjiB = a.jalankanAksi('b', async () => { aksiB++; await tahanB; return { status: 'ok' }; }, {}, efek);

  // Selesaikan A saja. Kunci B harus tetap tertutup.
  selesaiA();
  await janjiA;

  const keduaB = await a.jalankanAksi('b', async () => { aksiB++; return { status: 'ok' }; }, {}, efek);
  assert.equal(keduaB, null, 'kunci b harus tetap tertutup walau aksi a sudah selesai');
  assert.equal(aksiB, 1, 'aksi b kedua tidak boleh dikirim');

  selesaiB();
  await janjiB;
});

await tes('status selain ok diperlakukan sebagai gagal', async () => {
  // Server bisa mengembalikan status lain (mis. 'warning'). Menganggapnya
  // sukses berarti gulungBalik dilewati dan pesan sukses muncul untuk
  // pekerjaan yang tidak tersimpan.
  const { isi, efek } = jejak();
  const r = await a.jalankanAksi(
    'k',
    async () => ({ status: 'warning', message: 'sebagian gagal' }),
    { gulungBalik: () => isi.push('gulung'), sukses: 'Tersimpan.' },
    efek,
  );
  assert.equal(r, null);
  assert.ok(isi.includes('gulung'));
  assert.ok(!isi.some((x) => x.startsWith('sukses:')));
});

await tes('gulungBalik dipanggil sebelum pesan galat ditampilkan', async () => {
  // Urutan ini menentukan apa yang dilihat pengguna: notifikasi galat harus
  // menempel pada baris yang sudah dikembalikan ke keadaan benar, bukan pada
  // baris yang masih menampilkan perubahan optimistis.
  const { isi, efek } = jejak();
  await a.jalankanAksi(
    'k',
    async () => ({ status: 'error', message: 'ditolak' }),
    { gulungBalik: () => isi.push('gulung') },
    efek,
  );
  const iGulung = isi.indexOf('gulung');
  const iGalat = isi.findIndex((x) => x.startsWith('galat:'));
  assert.ok(iGulung >= 0 && iGalat >= 0);
  assert.ok(iGulung < iGalat, 'gulungBalik harus lebih dulu dari galat');
});

await tes('pesan galat dari lemparan dipakai apa adanya', async () => {
  // Pesan seperti "jaringan putus" atau "Server lambat (timeout)" adalah satu-
  // satunya petunjuk bagi pengguna. Menggantinya dengan pesan bawaan membuat
  // masalah yang berbeda-beda terlihat sama.
  const { isi, efek } = jejak();
  await a.jalankanAksi('k', async () => { throw new Error('Server lambat (timeout)'); }, {}, efek);
  assert.ok(isi.includes('galat:Server lambat (timeout)'), 'pesan asli harus dipakai: ' + JSON.stringify(isi));
});

await tes('kunci didaftarkan sebelum proses dinyalakan', async () => {
  // Kalau proses(true) dipanggil sebelum kunci didaftarkan, dan callback proses
  // memicu render yang menekan tombol lagi, klik kedua bisa menembus penjaga.
  let selesai;
  const tahan = new Promise((r) => { selesai = r; });
  let aksi = 0;
  let kedua = 'belum';
  const efek = {
    proses: (k, aktif) => {
      if (aktif && k === 'k') {
        // Tiru re-entri: coba jalankan aksi yang sama dari dalam callback.
        a.jalankanAksi('k', async () => { aksi++; return { status: 'ok' }; }, {}, {
          proses: () => {}, galat: () => {}, sukses: () => {},
        }).then((r) => { kedua = r; });
      }
    },
    galat: () => {},
    sukses: () => {},
  };
  const janji = a.jalankanAksi('k', async () => { aksi++; await tahan; return { status: 'ok' }; }, {}, efek);
  await Promise.resolve();
  assert.equal(kedua, null, 're-entri saat proses dinyalakan harus ditolak');
  selesai();
  await janji;
  assert.equal(aksi, 1);
});

await tes('lemparan berupa objek dengan message tetap dipakai', async () => {
  const { isi, efek } = jejak();
  await a.jalankanAksi('k', async () => { throw { message: 'objek galat' }; }, {}, efek);
  assert.ok(isi.includes('galat:objek galat'), 'message dari objek harus dipakai: ' + JSON.stringify(isi));
});

await tes('pesan sukses hanya spasi tidak ditampilkan', async () => {
  const { isi, efek } = jejak();
  await a.jalankanAksi('k', async () => ({ status: 'ok' }), { sukses: '   ' }, efek);
  assert.ok(!isi.some((x) => x.startsWith('sukses:')), 'sukses kosong tidak boleh ditampilkan');
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
