// Uji perilaku halaman Kelola User di PERAMBAN SUNGGUHAN.
//
// `test/pengguna-lib.mjs` menguji aturan murninya, tetapi tidak bisa melihat
// WIRING: tombol Simpan yang tidak memanggil server, daftar yang diganti
// "Memuat…" sesudah menyimpan, atau formulir yang tidak pernah terbuka.
//
// Halaman ini mengelola AKUN. Kesalahan wiring di sini tidak menimbulkan error;
// ia menyimpan user dengan cabang yang salah atau tidak menyimpan apa pun, dan
// baru ketahuan saat orang itu tidak bisa login.
//
// Jalankan: node test/pengguna-peramban.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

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
    console.error('         ' + (e && e.message ? e.message : String(e)));
    process.exitCode = 1;
  }
};

const akar = process.cwd();
const dirUji = join(akar, `.tmp-uji-pengguna-${process.pid}`);

function siapkanBerkas() {
  mkdirSync(dirUji, { recursive: true });
  const stub = (nama, isi) => {
    const berkas = join(dirUji, nama);
    writeFileSync(berkas, isi, 'utf8');
    return berkas;
  };

  const STUB = {
    '@/lib/api': stub(
      'api.js',
      `// Setiap jawaban DIKLONA. Server sungguhan mengembalikan objek baru hasil
// JSON.parse pada setiap respons; stub yang mengembalikan objek yang SAMA
// membuat identitas data tidak pernah berubah. Efek yang bergantung pada
// identitas daftar (penyaringan pilihan, penyaringan baris) lalu tidak pernah
// berjalan, dan mutan yang merusaknya LOLOS tanpa terlihat.
const klona = (v) => {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
};
const jawab = (nama, arg) => {
  const peta = window.__API__ || {};
  const nilai = peta[nama];
  if (typeof nilai === 'function') return nilai(arg);
  if (nilai !== undefined) return Promise.resolve(klona(nilai));
  return Promise.resolve({ status: 'ok', data: [] });
};
const metode = (aksi) => (...a) => {
  (window.__PANGGILAN__ ||= []).push({ action: aksi, args: a, payload: a[0] });
  return jawab(aksi, a[0]);
};
export const users = {
  getAll: metode('getUsers'),
  create: metode('createUser'),
  update: metode('updateUser'),
  remove: metode('deleteUser'),
  resetPassword: metode('resetPassword'),
};
export const cabang = {
  getAll: metode('getCabang'),
  create: metode('createCabang'),
  update: metode('updateCabang'),
  remove: metode('deleteCabang'),
};
export const callApi = (action, payload) => {
  (window.__PANGGILAN__ ||= []).push({ action, payload });
  return jawab(action, payload);
};
export const SETTINGS = { cacheDuration: 0 };
export const getApiBase = () => '';
export const setApiBase = () => {};
`,
    ),
    '@/context/AuthContext': stub(
      'auth.jsx',
      `export function useAuth() {
  return { session: window.__SESI__ || null, isAdmin: true, login: async () => {}, logout: () => {} };
}
export function AuthProvider({ children }) { return children; }
`,
    ),
    '@/lib/cabang-store': stub(
      'cabang-store.js',
      `export function reloadCabang() { (window.__RELOAD_CABANG__ ||= []).push(1); return Promise.resolve({}); }
export function useCabangMap() { return {}; }
export function cabangById() { return undefined; }
export function loadCabang() { return Promise.resolve({}); }
`,
    ),
    '@/lib/dialog': stub(
      'dialog.jsx',
      `import React from 'react';
export function useDialog() {
  // confirm SELALU setuju: tes ini menguji jalur sesudah konfirmasi, bukan
  // dialognya. Dialognya sendiri tidak dirender supaya tidak ada portal yang
  // menghalangi klik.
  return { confirm: async () => true, dialog: null };
}
export function DialogProvider({ children }) { return children; }
`,
    ),
    sonner: stub(
      'sonner.js',
      `export const toast = Object.assign(
  (m) => { (window.__TOAST__ ||= []).push(String(m)); },
  {
    success: (m) => { (window.__TOAST__ ||= []).push('ok:' + String(m)); },
    error: (m) => { (window.__TOAST__ ||= []).push('err:' + String(m)); },
    warning: () => {}, info: () => {}, loading: () => 'id', dismiss: () => {},
    message: () => {},
  },
);
export const Toaster = () => null;
`,
    ),
  };

  writeFileSync(
    join(dirUji, 'masuk.jsx'),
    `import React from 'react';
import { createRoot } from 'react-dom/client';
import UserManagement from '@/pages/UserManagement';
createRoot(document.getElementById('root')).render(React.createElement(UserManagement));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji pengguna</title></head>
<body><div id="root"></div><script type="module" src="/masuk.jsx"></script></body></html>`,
    'utf8',
  );

  return STUB;
}

const STUB = siapkanBerkas();

const server = await createServer({
  root: dirUji,
  configFile: false,
  logLevel: 'silent',
  esbuild: { jsx: 'automatic' },
  plugins: [
    {
      name: 'stub-gudanghub',
      enforce: 'pre',
      resolveId(id) {
        if (STUB[id]) return STUB[id];
        const normal = id.replace(/\\/g, '/');
        for (const [kunci, berkas] of Object.entries(STUB)) {
          if (!kunci.startsWith('@/')) continue;
          const sisa = kunci.slice(2);
          if (
            normal.endsWith('/' + sisa) ||
            normal.endsWith('/' + sisa + '.tsx') ||
            normal.endsWith('/' + sisa + '.ts')
          ) {
            return berkas;
          }
        }
        return null;
      },
    },
  ],
  resolve: { alias: { '@': join(akar, 'src') } },
  server: { port: 0, strictPort: false, host: '127.0.0.1' },
});

await server.listen();
const alamat = server.resolvedUrls.local[0];
const peramban = await chromium.launch({ headless: true });

const pengguna = (ubahan = {}) => ({
  id: 1,
  username: 'budi',
  nama: 'Budi Santoso',
  role: 'cabang',
  idCabang: 'CB004',
  cabangAkses: [],
  active: true,
  ...ubahan,
});

const cabang = (ubahan = {}) => ({
  id: 'CB004',
  nama: 'Cabang Empat',
  pic: 'Budi',
  telepon: '0812',
  alamat: 'Jl. Empat',
  ...ubahan,
});

async function buka(opsi = {}) {
  // Konteks baru per tes: localStorage dipakai bersama semua halaman dalam satu
  // konteks, sehingga cache data bocor antar tes.
  const konteks = await peramban.newContext();
  const halaman = await konteks.newPage();
  const tutupHalaman = halaman.close.bind(halaman);
  halaman.close = async () => {
    await tutupHalaman().catch(() => {});
    await konteks.close().catch(() => {});
  };
  const galatHalaman = [];
  halaman.on('pageerror', (e) => galatHalaman.push(e.message));
  await halaman.addInitScript(
    ({ daftarUser, daftarCabang, api, gagalUserSetelah, tundaUser, tundaAksi }) => {
      // FUNGSI TIDAK BISA menyeberang batas Playwright.
      window.__API__ = {
        getUsers: { status: 'ok', data: daftarUser },
        getCabang: { status: 'ok', data: daftarCabang },
        createUser: { status: 'ok', message: 'User disimpan.' },
        updateUser: { status: 'ok', message: 'User disimpan.' },
        deleteUser: { status: 'ok', message: 'User dihapus.' },
        resetPassword: { status: 'ok', password: 'sandi-baru' },
        createCabang: { status: 'ok', message: 'Cabang disimpan.' },
        updateCabang: { status: 'ok', message: 'Cabang disimpan.' },
        deleteCabang: { status: 'ok', message: 'Cabang dihapus.' },
        ...(api || {}),
      };
      // Tundanya dinyatakan sebagai DATA lalu dirakit di sini. Mengirim FUNGSI
      // lewat `api` tidak berhasil: addInitScript menyerialkan argumennya dan
      // fungsi hilang tanpa galat - tes lalu melihat tombol yang seharusnya
      // masih sibuk sudah selesai.
      if (tundaAksi) {
        for (const nama of ['createUser', 'updateUser', 'deleteUser', 'resetPassword', 'createCabang', 'updateCabang', 'deleteCabang']) {
          const jawaban = window.__API__[nama];
          window.__API__[nama] = () =>
            new Promise((r) => setTimeout(() => r(jawaban), tundaAksi));
        }
      }
      if (tundaUser) {
        window.__API__.getUsers = () =>
          new Promise((r) => setTimeout(() => r({ status: 'ok', data: daftarUser }), tundaUser));
      }
      if (gagalUserSetelah) {
        let n = 0;
        window.__API__.getUsers = () => {
          n++;
          return n <= gagalUserSetelah
            ? { status: 'ok', data: daftarUser }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
    },
    {
      daftarUser: opsi.daftarUser === undefined ? [pengguna()] : opsi.daftarUser,
      daftarCabang: opsi.daftarCabang === undefined ? [cabang()] : opsi.daftarCabang,
      api: opsi.api,
      gagalUserSetelah: opsi.gagalUserSetelah || 0,
      tundaUser: opsi.tundaUser || 0,
      tundaAksi: opsi.tundaAksi || 0,
    },
  );
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  const penanda = opsi.penanda || 'h1';
  try {
    await halaman.waitForSelector(penanda, { timeout: 20000 });
  } catch {
    if (galatHalaman.length) throw new Error('halaman gagal dimuat: ' + galatHalaman.join('; '));
    throw new Error('halaman tidak pernah merender penanda ' + penanda);
  }
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 800);
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGILAN__ || []);
const teksHalaman = (halaman) => halaman.locator('body').innerText();

try {
  console.log('\nPERAMBAN KELOLA USER: RENDER');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const teks = await teksHalaman(h);
    if (!teks.includes('Kelola User')) throw new Error('judul tidak tampil');
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('user dan cabang dari server benar-benar tampil', async () => {
    const h = await buka();
    const teks = await teksHalaman(h);
    if (!teks.includes('Budi Santoso')) throw new Error('user tidak tampil');
    if (!teks.includes('Cabang Empat')) throw new Error('cabang tidak tampil');
    await h.close();
  });

  await tes('penanda muat TAMPIL selama muat pertama, lalu hilang', async () => {
    const h = await buka({ tundaUser: 1200, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(300);
    const saatMemuat = await teksHalaman(h);
    if (!saatMemuat.includes('Memuat…')) throw new Error('penanda muat tidak tampil saat memuat pertama');
    await h.waitForTimeout(1800);
    if ((await teksHalaman(h)).includes('Memuat…')) throw new Error('penanda muat masih tampil setelah data tiba');
    await h.close();
  });

  await tes('daftar TIDAK diganti penanda muat saat penyegaran gagal', async () => {
    // Inti janji "tanpa muat ulang": penyegaran di atas daftar yang sudah tampil
    // tidak boleh mengosongkan layar.
    const h = await buka({ gagalUserSetelah: 1 });
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1400);
    const teks = await teksHalaman(h);
    if (!teks.includes('jaringan putus')) throw new Error('bilah galat tidak tampil');
    if (!teks.includes('Budi Santoso')) throw new Error('daftar lama ikut hilang');
    await h.close();
  });

  await tes('galat tanpa data menampilkan kartu galat dengan Coba Lagi', async () => {
    const h = await buka({
      daftarUser: null,
      api: { getUsers: { status: 'error', message: 'server mati' } },
    });
    const teks = await teksHalaman(h);
    if (!teks.includes('Gagal memuat daftar user')) throw new Error('kartu galat tidak tampil: ' + teks.slice(0, 300));
    if (!teks.includes('server mati')) throw new Error('pesan galat server tidak tampil');
    // Tombol "Coba Lagi" di KARTU galat wajib benar-benar memanggil server.
    // Halaman ini punya DUA tombol berteks sama (kartu galat dan bilah galat);
    // hanya yang pertama pernah teruji, dan yang paling sering dipakai justru
    // yang kedua.
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    if (sesudah <= sebelum) throw new Error(`Coba Lagi di kartu tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('Coba Lagi di BILAH galat (data sudah ada) memanggil ulang server', async () => {
    // Bilah galat hanya muncul saat daftar SUDAH tampil lalu penyegaran gagal.
    // Tombolnya terpisah dari tombol di kartu galat, jadi mutan pada salah
    // satunya tidak tertangkap oleh tes yang lain.
    const h = await buka({ gagalUserSetelah: 1 });
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1400);
    if (!(await teksHalaman(h)).includes('jaringan putus')) throw new Error('bilah galat tidak tampil');
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    if (sesudah <= sebelum) throw new Error(`Coba Lagi di bilah tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('daftar kosong menampilkan "Belum ada user", bukan memuat selamanya', async () => {
    const h = await buka({ daftarUser: [] });
    const teks = await teksHalaman(h);
    if (!teks.includes('Belum ada user')) throw new Error('pesan kosong tidak tampil: ' + teks.slice(0, 300));
    await h.close();
  });

  console.log('\nPERAMBAN KELOLA USER: FORMULIR USER');

  await tes('tombol Tambah User membuka formulir', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Tambah User/i }).first().click();
    await h.waitForTimeout(400);
    const teks = await teksHalaman(h);
    if (!teks.includes('Username')) throw new Error('formulir tidak terbuka');
    await h.close();
  });

  await tes('menyimpan user mengirim payload yang benar dan menyegarkan daftar', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Tambah User/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByLabel('Username', { exact: true }).fill('sinta');
    await h.getByLabel('Nama', { exact: true }).fill('Sinta Dewi');
    // Peran bawaan formulir adalah `cabang`, yang mewajibkan pilihan cabang -
    // validasi akan menolak lebih dulu dan server tidak pernah dipanggil. Pilih
    // peran yang tidak terikat cabang supaya tes ini menguji jalur simpan.
    await h.getByRole('combobox').first().click();
    await h.waitForTimeout(300);
    await h.getByRole('option', { name: /Admin/i }).first().click();
    await h.waitForTimeout(300);
    await h.waitForTimeout(200);
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(1400);

    const dibuat = (await panggilanApi(h)).filter((p) => p.action === 'createUser');
    if (dibuat.length === 0) throw new Error('tombol Simpan tidak memanggil server');
    const payload = dibuat[dibuat.length - 1].payload;
    if (payload.username !== 'sinta') throw new Error('username salah: ' + JSON.stringify(payload));
    if (payload.nama !== 'Sinta Dewi') throw new Error('nama salah: ' + JSON.stringify(payload));
    if ('id' in payload) throw new Error('user baru tidak boleh membawa id: ' + JSON.stringify(payload));

    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    if (sesudah <= sebelum) throw new Error('daftar tidak disegarkan sesudah menyimpan');
    await h.close();
  });

  await tes('tombol Simpan MATI selama penyimpanan berjalan', async () => {
    // Tanpa penjaga ini, klik ganda mengirim dua permintaan dan server membuat
    // user/cabang dua kali - atau menampilkan galat duplikat yang membingungkan.
    const h = await buka({ tundaAksi: 1200 });
    await h.getByRole('button', { name: /Tambah User/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByLabel('Username', { exact: true }).fill('sinta');
    await h.getByLabel('Nama', { exact: true }).fill('Sinta Dewi');
    await h.getByRole('combobox').first().click();
    await h.waitForTimeout(300);
    await h.getByRole('option', { name: /Admin/i }).first().click();
    await h.waitForTimeout(300);

    const simpan = h.getByRole('button', { name: /^Simpan$/ }).first();
    await simpan.click();
    // Label tombol BERUBAH menjadi "Menyimpan..." selama proses. Locator yang
    // mencari "Simpan" karena itu tidak menemukan apa pun - dan `isEnabled()`
    // gagal karena timeout, bukan karena tombolnya aktif. Periksa tombol yang
    // MEMANG ada saat itu.
    //
    // Penantiannya berbasis KONDISI, bukan jeda tetap: di bawah beban (seluruh
    // rangkaian tes berjalan berurutan di satu mesin) klik kadang belum sempat
    // diproses React dalam 350 ms, dan tes menjadi gagal-acak tanpa ada perilaku
    // yang salah. Menambah jeda hanya memindahkan batasnya; menunggu labelnya
    // benar-benar muncul menghapus penyebabnya.
    const sedangSimpan = h.getByRole('button', { name: /^Menyimpan/ }).first();
    await sedangSimpan
      .waitFor({ state: 'visible', timeout: 5000 })
      .catch(() => {});
    if ((await sedangSimpan.count()) === 0) throw new Error('tombol tidak menandai proses menyimpan');
    if (await sedangSimpan.isEnabled()) throw new Error('tombol Simpan masih aktif selama menyimpan');
    await h.waitForTimeout(1600);
    await h.close();
  });

  await tes('formulir user TIDAK tersimpan bila username kosong', async () => {
    // Mutan yang membuang `alasanUserTidakSah` tertangkap.
    const h = await buka();
    await h.getByRole('button', { name: /Tambah User/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(800);
    const dibuat = (await panggilanApi(h)).filter((p) => p.action === 'createUser');
    if (dibuat.length > 0) throw new Error('user kosong tetap dikirim ke server');
    // Pesan galat muncul lewat toast, bukan di badan halaman. Membaca teks
    // halaman di sini akan selalu gagal walau perilakunya benar.
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).includes('Username dan nama wajib diisi'))) {
      throw new Error('pesan galat tidak muncul: ' + JSON.stringify(toast));
    }
    await h.close();
  });

  await tes('mengubah user mengirim id yang benar', async () => {
    // Mutan yang membuang `id` dari kiriman membuat server membuat user BARU
    // alih-alih mengubah yang lama.
    const h = await buka();
    await h.getByRole('button', { name: /Edit/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(1200);
    const diubah = (await panggilanApi(h)).filter((p) => p.action === 'updateUser');
    if (diubah.length === 0) throw new Error('tombol Simpan tidak memanggil update');
    if (String(diubah[diubah.length - 1].payload.id) !== '1') {
      throw new Error('id tidak terkirim: ' + JSON.stringify(diubah[diubah.length - 1].payload));
    }
    await h.close();
  });

  await tes('reset password menampilkan sandi baru dan menyegarkan daftar', async () => {
    const h = await buka();
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    await h.getByRole('button', { name: /Reset/i }).first().click();
    await h.waitForTimeout(1400);
    const teks = await teksHalaman(h);
    if (!teks.includes('sandi-baru')) throw new Error('sandi baru tidak ditampilkan');
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getUsers').length;
    if (sesudah <= sebelum) throw new Error('daftar tidak disegarkan sesudah reset');
    await h.close();
  });

  await tes('hapus user memanggil server dengan id yang benar', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Hapus user/i }).first().click();
    await h.waitForTimeout(1200);
    const dihapus = (await panggilanApi(h)).filter((p) => p.action === 'deleteUser');
    if (dihapus.length === 0) throw new Error('hapus tidak memanggil server');
    if (String(dihapus[dihapus.length - 1].args[0]) !== '1') {
      throw new Error('id yang dihapus salah: ' + JSON.stringify(dihapus[dihapus.length - 1].args));
    }
    await h.close();
  });

  console.log('\nPERAMBAN KELOLA USER: FORMULIR CABANG');

  await tes('kode cabang yang sudah ada TIDAK dikirim sebagai create', async () => {
    // Mutan yang membuang `cabangSudahAda` tertangkap: kode yang sudah ada
    // dikirim ke create dan server menolaknya (atau membuat duplikat).
    const h = await buka();
    await h.getByRole('button', { name: /Edit Cabang|Tambah Cabang/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(1200);
    const dibuat = (await panggilanApi(h)).filter((p) => p.action === 'createCabang');
    if (dibuat.length > 0) throw new Error('cabang yang sudah ada dikirim sebagai create');
    await h.close();
  });

  await tes('menyimpan cabang menyegarkan daftar bersama di semua halaman', async () => {
    const h = await buka({ daftarCabang: [] });
    await h.getByRole('button', { name: /Tambah Cabang/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByLabel('Kode cabang').fill('CB009');
    await h.getByLabel('Nama cabang').fill('Cabang Sembilan');
    await h.waitForTimeout(200);
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(1400);
    const dibuat = (await panggilanApi(h)).filter((p) => p.action === 'createCabang');
    if (dibuat.length === 0) throw new Error('cabang tidak dikirim ke server');
    const reload = await h.evaluate(() => (window.__RELOAD_CABANG__ || []).length);
    if (reload === 0) throw new Error('daftar cabang bersama tidak disegarkan');
    await h.close();
  });

  await tes('formulir cabang TIDAK tersimpan bila kode kosong', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Tambah Cabang/i }).first().click();
    await h.waitForTimeout(400);
    await h.getByRole('button', { name: /^Simpan$/ }).first().click();
    await h.waitForTimeout(800);
    const dibuat = (await panggilanApi(h)).filter((p) => p.action === 'createCabang');
    if (dibuat.length > 0) throw new Error('cabang kosong tetap dikirim');
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).includes('Kode dan nama cabang wajib diisi'))) {
      throw new Error('pesan galat tidak muncul: ' + JSON.stringify(toast));
    }
    await h.close();
  });
} finally {
  await peramban.close().catch(() => {});
  await server.close().catch(() => {});
  rmSync(dirUji, { recursive: true, force: true });
}

console.log(
  gagal === 0 ? `\nSEMUA ${lulus} TES PERAMBAN LULUS` : `\nSELESAI: ${lulus} lulus, ${gagal} GAGAL`,
);
