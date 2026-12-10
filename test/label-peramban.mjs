// Uji perilaku halaman Label di PERAMBAN SUNGGUHAN.
//
// `test/label-lib.mjs` menguji aturan murninya, tetapi tidak bisa melihat
// WIRING: tombol "Muat ulang" yang tidak memanggil apa pun, daftar yang diganti
// skeleton saat mencari, atau centang yang hilang sendiri setelah penyegaran -
// semuanya mempertahankan teks dan lolos asersi berbasis berkas.
//
// Halaman ini mencetak label FISIK. Kesalahan wiring di sini tidak menimbulkan
// error; ia menghasilkan label yang tercetak dua kali atau tidak pernah
// tercetak, dan itu baru ketahuan saat stok dihitung.
//
// Jalankan: node test/label-peramban.mjs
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
// Nama folder memuat PID: dua proses uji yang berjalan bersamaan tidak boleh
// berbagi folder stub.
const dirUji = join(akar, `.tmp-uji-label-${process.pid}`);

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
// JSON.parse pada setiap respons; stub yang mengembalikan objek yang sama
// membuat identitas data tidak pernah berubah, sehingga efek yang bergantung
// pada identitas daftar (mis. penyaringan centang) tidak pernah berjalan dan
// mutan yang merusaknya LOLOS tanpa terlihat.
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
  return Promise.resolve({ status: 'ok', data: { baris: [], ringkasan: null } });
};
const metode = (aksi) => (...a) => {
  (window.__PANGGILAN__ ||= []).push({ action: aksi, payload: a[0] });
  return jawab(aksi, a[0]);
};
export const label = { daftar: metode('getLabel'), tandai: metode('tandaiLabel') };
export const orders = { getAll: metode('getOrders') };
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
  return { session: window.__SESI__ || null, isAdmin: false, login: async () => {}, logout: () => {} };
}
export function AuthProvider({ children }) { return children; }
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
import Label from '@/pages/Label';
createRoot(document.getElementById('root')).render(React.createElement(Label));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji label</title></head>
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
  // Tanpa ini: "React is not defined" - stub .jsx memakai JSX otomatis.
  esbuild: { jsx: 'automatic' },
  plugins: [
    {
      name: 'stub-gudanghub',
      enforce: 'pre',
      // Vite menanyakan id relatif (`@/lib/api`) DAN jalur absolut TANPA
      // ekstensi (`C:/.../src/lib/api`), karena alias `@` sudah melepasnya.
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

/** Satu baris label dengan bentuk yang sama seperti `getLabel`. */
const barisLabel = (ubahan = {}) => ({
  kode: 'K1',
  nama: 'Kursi Lipat',
  barcode: 'K1',
  sumber: 'PABRIK',
  stok: 12,
  satuan: 'unit',
  tercetak: false,
  perluDilengkapi: false,
  alasan: '',
  ...ubahan,
});

const ringkasan = (ubahan = {}) => ({
  total: 2,
  belumDicetak: 1,
  labelNN: 0,
  tanpaBarcode: 0,
  ...ubahan,
});

async function buka(opsi = {}) {
  // Konteks baru per tes: `localStorage` dipakai bersama oleh semua halaman
  // dalam satu konteks, sehingga cache data dan pilihan layout bocor antar tes.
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
    ({ daftar, api, gagalSetelah, gagalSejakAwal, tunda }) => {
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan dan fungsi menjadi hilang tanpa galat.
      window.__API__ = { ...(api || {}) };
      if (daftar !== null) {
        window.__API__.getLabel = { status: 'ok', data: daftar };
      }
      if (gagalSejakAwal) {
        // Muat PERTAMA gagal: tidak ada data sama sekali. Ini keadaan yang
        // paling butuh tombol coba-ulang, dan satu-satunya yang tidak pernah
        // diuji sebelum ini.
        window.__API__.getLabel = () => ({ status: 'error', message: 'server tidak terjangkau' });
      }
      if (tunda) {
        window.__API__.getLabel = () =>
          new Promise((r) => setTimeout(() => r({ status: 'ok', data: daftar }), tunda));
      }
      if (gagalSetelah) {
        let n = 0;
        window.__API__.getLabel = () => {
          n++;
          return n <= gagalSetelah
            ? { status: 'ok', data: daftar }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
    },
    {
      daftar: opsi.daftar === undefined
        ? { baris: [barisLabel(), barisLabel({ kode: 'K2', nama: 'Meja Lipat', barcode: 'K2' })], ringkasan: ringkasan() }
        : opsi.daftar,
      api: opsi.api,
      gagalSetelah: opsi.gagalSetelah || 0,
      gagalSejakAwal: opsi.gagalSejakAwal || false,
      tunda: opsi.tunda || 0,
    },
  );
  // `networkidle` TIDAK PERNAH tercapai: Vite memegang WebSocket HMR.
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  const penanda = opsi.penanda || 'h1';
  try {
    await halaman.waitForSelector(penanda, { timeout: 20000 });
  } catch {
    if (galatHalaman.length) throw new Error('halaman gagal dimuat: ' + galatHalaman.join('; '));
    throw new Error('halaman tidak pernah merender penanda ' + penanda);
  }
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 900);
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGILAN__ || []);
/** Kode barang yang benar-benar dirender di daftar (bukan di bagian cetak). */
const kodeTampil = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('span.font-mono')].map((s) => s.innerText.trim()),
  );
const jumlahCentangAktif = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('button[role="checkbox"]')].filter(
      (b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('data-state') === 'checked',
    ).length,
  );

try {
  console.log('\nPERAMBAN LABEL: RENDER');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Label')) throw new Error('judul tidak tampil');
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('barang dari server benar-benar tampil di daftar', async () => {
    const h = await buka();
    const kode = await kodeTampil(h);
    if (!kode.includes('K1') || !kode.includes('K2')) {
      throw new Error('barang tidak tampil: ' + JSON.stringify(kode));
    }
    await h.close();
  });

  await tes('kartu ringkasan tampil saat bentuknya lengkap', async () => {
    const h = await buka();
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Total barang')) throw new Error('kartu ringkasan tidak tampil');
    await h.close();
  });

  await tes('kartu ringkasan TIDAK tampil saat bentuknya tidak lengkap', async () => {
    // Mutan `ringkasan ? (...)` tertangkap: bentuk terpotong membuat layar
    // menampilkan "undefined" sebagai angka.
    const h = await buka({ daftar: { baris: [barisLabel()], ringkasan: { total: 5 } } });
    const teks = await h.locator('body').innerText();
    if (teks.includes('Total barang')) throw new Error('kartu ringkasan tetap tampil');
    if (teks.includes('undefined')) throw new Error('layar menampilkan undefined');
    await h.close();
  });

  await tes('skeleton TAMPIL selama muat pertama, lalu hilang setelah data tiba', async () => {
    // Mutan yang membuang cabang `keadaan === 'memuat'` membuat layar diam tanpa
    // penjelasan selama permintaan berjalan.
    const h = await buka({ tunda: 1500, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(400);
    const saatMemuat = await h.evaluate(() => document.querySelectorAll('[class*="animate-pulse"]').length);
    if (saatMemuat === 0) throw new Error('skeleton tidak tampil saat memuat pertama');
    await h.waitForTimeout(2200);
    const setelah = await h.evaluate(() => document.querySelectorAll('[class*="animate-pulse"]').length);
    if (setelah !== 0) throw new Error('skeleton masih tampil setelah data tiba: ' + setelah);
    await h.close();
  });

  await tes('daftar TIDAK diganti skeleton saat penyegaran gagal', async () => {
    // Inti janji "tanpa muat ulang": penyegaran di atas daftar yang sudah tampil
    // tidak boleh mengosongkan layar, karena centang yang sedang disusun hilang.
    const h = await buka({ gagalSetelah: 1 });
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1400);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('jaringan putus')) throw new Error('pesan galat tidak tampil');
    const kode = await kodeTampil(h);
    if (!kode.includes('K1')) throw new Error('daftar lama ikut hilang: ' + JSON.stringify(kode));
    await h.close();
  });

  await tes('tombol Muat ulang benar-benar memanggil server', async () => {
    // Mutan `onClick={() => void 0}` tertangkap.
    const h = await buka();
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    await h.getByRole('button', { name: /Muat ulang/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    if (sesudah <= sebelum) throw new Error(`klik tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  console.log('\nPERAMBAN LABEL: PILIHAN');

  await tes('mengklik kotak centang menambahkannya ke pilihan', async () => {
    const h = await buka();
    const sebelum = await jumlahCentangAktif(h);
    await h.getByRole('checkbox', { name: /Pilih label K1/i }).first().click();
    await h.waitForTimeout(300);
    const sesudah = await jumlahCentangAktif(h);
    if (sesudah !== sebelum + 1) throw new Error(`centang tidak bertambah (${sebelum} -> ${sesudah})`);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Cetak 1 label')) throw new Error('tombol cetak tidak menghitung pilihan');
    await h.close();
  });

  await tes('mengklik dua kali membatalkan centang', async () => {
    const h = await buka();
    const kotak = h.getByRole('checkbox', { name: /Pilih label K1/i }).first();
    await kotak.click();
    await h.waitForTimeout(250);
    await kotak.click();
    await h.waitForTimeout(250);
    if ((await jumlahCentangAktif(h)) !== 0) throw new Error('centang tidak bisa dibatalkan');
    await h.close();
  });

  await tes('Pilih semua yang siap memilih SEMUA barang siap, bukan sebagian', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Pilih semua yang siap/i }).first().click();
    await h.waitForTimeout(300);
    if ((await jumlahCentangAktif(h)) !== 2) throw new Error('tidak semua barang siap terpilih');
    await h.close();
  });

  await tes('barang yang perlu dilengkapi TIDAK ikut terpilih', async () => {
    // Menghitungnya membuat tombol menjanjikan jumlah yang tidak bisa dipenuhi,
    // dan label tanpa barcode ikut tercetak.
    const h = await buka({
      daftar: {
        baris: [barisLabel(), barisLabel({ kode: 'K9', perluDilengkapi: true, alasan: 'kode tidak ada' })],
        ringkasan: ringkasan(),
      },
    });
    await h.getByRole('button', { name: /Pilih semua yang siap/i }).first().click();
    await h.waitForTimeout(300);
    if ((await jumlahCentangAktif(h)) !== 1) throw new Error('barang yang belum siap ikut terpilih');
    const teks = await h.locator('body').innerText();
    if (!teks.includes('dari 1 label siap dicetak')) {
      throw new Error('hitungan siap dicetak salah: ' + teks.slice(0, 400));
    }
    await h.close();
  });

  await tes('centang BERTAHAN saat penyegaran biasa (tanpa ganti pencarian)', async () => {
    // Versi lama mereset pilihan setiap `muat()` selesai - termasuk saat
    // penyegaran otomatis. Pengguna harus memilih ulang tanpa tahu sebabnya.
    const h = await buka();
    await h.getByRole('checkbox', { name: /Pilih label K1/i }).first().click();
    await h.waitForTimeout(300);
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1400);
    if ((await jumlahCentangAktif(h)) !== 1) {
      throw new Error('centang hilang setelah penyegaran biasa');
    }
    await h.close();
  });

  await tes('centang DIBUANG saat pencarian berganti', async () => {
    // Kode yang tidak lagi tampil tidak boleh ikut tercetak hanya karena pernah
    // dicentang.
    const h = await buka({
      api: {},
      daftar: { baris: [barisLabel()], ringkasan: ringkasan() },
    });
    await h.getByRole('checkbox', { name: /Pilih label K1/i }).first().click();
    await h.waitForTimeout(300);
    if ((await jumlahCentangAktif(h)) !== 1) throw new Error('centang tidak terpasang');
    await h.locator('input[placeholder*="Cari kode"]').fill('meja');
    await h.waitForTimeout(1400);
    if ((await jumlahCentangAktif(h)) !== 0) throw new Error('centang lama masih terpasang');
    await h.close();
  });

  await tes('tombol Tandai mengirim HANYA kode yang dicentang', async () => {
    // Kalau yang dikirim seluruh daftar, semua label ditandai tercetak padahal
    // baru satu yang dicetak - dan label yang belum tercetak tidak akan pernah
    // muncul lagi di saringan "belum dicetak".
    const h = await buka();
    await h.getByRole('checkbox', { name: /Pilih label K2/i }).first().click();
    await h.waitForTimeout(300);
    await h.getByRole('button', { name: /Tandai sudah dicetak/i }).first().click();
    await h.waitForTimeout(1200);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'tandaiLabel');
    if (panggilan.length === 0) throw new Error('tandai tidak memanggil server');
    const dikirim = panggilan[panggilan.length - 1].payload;
    if (JSON.stringify(dikirim) !== JSON.stringify(['K2'])) {
      throw new Error('kode yang dikirim salah: ' + JSON.stringify(dikirim));
    }
    await h.close();
  });

  await tes('sesudah menandai, daftar DISEGARKAN dan pilihan dikosongkan', async () => {
    const h = await buka();
    await h.getByRole('checkbox', { name: /Pilih label K1/i }).first().click();
    await h.waitForTimeout(300);
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    await h.getByRole('button', { name: /Tandai sudah dicetak/i }).first().click();
    await h.waitForTimeout(1500);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    if (sesudah <= sebelum) throw new Error('daftar tidak disegarkan sesudah menandai');
    if ((await jumlahCentangAktif(h)) !== 0) throw new Error('pilihan tidak dikosongkan');
    await h.close();
  });

  await tes('galat tanpa data menampilkan sebab DAN tombol Coba Lagi, bukan "tidak ada barang"', async () => {
    // Cacat yang ditutup: syarat tombol coba-ulang adalah `keadaan === 'siap'`,
    // padahal `keadaanLabel` mengembalikan 'galat' justru saat TANPA data.
    // Akibatnya pada muat pertama yang gagal, pengguna melihat bilah merah tanpa
    // satu pun tombol - di halaman yang mencetak label fisik. Lebih buruk, badan
    // daftar jatuh ke cabang "kosong" dan menyuruhnya mengubah pencarian,
    // padahal pencariannya benar dan servernya yang tidak terjangkau.
    const h = await buka({ gagalSejakAwal: true });
    const teks = await h.locator('body').innerText();
    if (!teks.includes('server tidak terjangkau')) {
      throw new Error('pesan galat tidak tampil: ' + teks.slice(0, 300));
    }
    if (teks.includes('Tidak ada barang yang cocok')) {
      throw new Error('halaman mengklaim "tidak ada barang" padahal muatnya GAGAL');
    }
    const tombol = h.getByRole('button', { name: /Coba Lagi/i });
    if ((await tombol.count()) === 0) {
      throw new Error('tidak ada tombol Coba Lagi pada galat tanpa data');
    }
    // Dan tombol itu benar-benar bekerja: satu klik harus memicu permintaan baru.
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    await tombol.first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getLabel').length;
    if (sesudah <= sebelum) throw new Error(`Coba Lagi tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('daftar kosong menampilkan pesan kosong, bukan skeleton selamanya', async () => {
    // Mutan `keadaanLabel` yang mengembalikan 'memuat' untuk daftar kosong
    // membuat halaman berputar selamanya padahal server sudah menjawab.
    const h = await buka({ daftar: { baris: [], ringkasan: ringkasan() } });
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Tidak ada barang yang cocok')) {
      throw new Error('pesan kosong tidak tampil: ' + teks.slice(0, 300));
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
