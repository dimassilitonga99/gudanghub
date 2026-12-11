// Uji perilaku halaman Laporan di PERAMBAN SUNGGUHAN.
//
// `test/laporan-lib.mjs` menguji aturan murninya, tetapi tidak bisa melihat
// WIRING: tombol "Coba Lagi" yang tidak memanggil apa pun, tabel yang diganti
// skeleton saat menyegarkan, atau header yang menampilkan "0 order" padahal data
// belum tiba - semuanya mempertahankan teks dan lolos asersi berbasis berkas.
//
// Halaman dijalankan lewat Vite dev server dengan modul API/Auth/cabang-store
// DIGANTI stub, sehingga tidak ada permintaan jaringan sungguhan.
//
// Jalankan: node test/laporan-peramban.mjs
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
const dirUji = join(akar, `.tmp-uji-laporan-${process.pid}`);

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
  (window.__PANGGILAN__ ||= []).push({ action: aksi, payload: a[0] });
  return jawab(aksi, a[0]);
};
export const orders = { getAll: metode('getOrders') };
export const callApi = (action, payload) => {
  (window.__PANGGILAN__ ||= []).push({ action, payload });
  return jawab(action, payload);
};
export const callApiStale = (action) => jawab(action);
export const SETTINGS = { cacheDuration: 0 };
export const getApiBase = () => '';
export const setApiBase = () => {};
`,
    ),
    '@/context/AuthContext': stub(
      'auth.jsx',
      `export function useAuth() {
  return {
    session: window.__SESI__ || null,
    isAdmin: (window.__SESI__ || {}).role === 'admin',
    login: async () => {},
    logout: () => {},
  };
}
export function AuthProvider({ children }) { return children; }
`,
    ),
    '@/lib/cabang-store': stub(
      'cabang.js',
      `const PETA = { CB004: { nama: 'Cabang Empat', pic: 'Budi' }, CB001: { nama: 'Cabang Satu', pic: 'Ani' } };
export function useCabangMap() { return PETA; }
export function cabangById(map, id) { return (map || PETA)[String(id || '')] ; }
export function loadCabang() { return Promise.resolve(PETA); }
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
import Laporan from '@/pages/Laporan';
createRoot(document.getElementById('root')).render(React.createElement(Laporan));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji laporan</title></head>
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

const SESI_ADMIN = { username: 'admin', nama: 'Admin Pusat', role: 'admin', peran: 'admin' };

/**
 * Satu order dengan bentuk yang sama seperti `getOrders`.
 *
 * `TANGGAL_ORDER` sengaja memakai bentuk `DD-MM-YYYY HH:mm:ss`, BUKAN ISO:
 * itulah yang benar-benar dikembalikan `getOrders` (`orders.tanggal` dibaca
 * apa adanya dari database). Fixture ISO pernah menyembunyikan cacat nyata -
 * `kunciTanggal()` tidak mengenali bentuk ini, sehingga tombol Naik/Turun di
 * halaman Laporan tidak berefek di produksi sementara tesnya hijau.
 */
const order = (ubahan = {}) => ({
  ORDER_ID: 'ORD-A',
  ID_CABANG: 'CB004',
  STATUS: 'SHIPPED',
  TANGGAL_ORDER: '09-12-2026 10:00:00',
  DETAIL: [
    { KODE_BARANG: 'K1', NAMA_BARANG: 'Kursi', QTY: 2, HARGA_SATUAN: 100000, ITEM_STATUS: 'APPROVED' },
  ],
  ...ubahan,
});

async function buka(opsi = {}) {
  // Konteks baru per tes: `localStorage` dipakai bersama oleh semua halaman
  // dalam satu konteks, sehingga cache data bocor antar tes.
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
    ({ sesi, daftar, api, gagalSetelah, tunda }) => {
      window.__SESI__ = sesi;
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan dan fungsi menjadi hilang tanpa galat.
      // Perilaku khusus dinyatakan sebagai DATA lalu dirakit DI DALAM halaman.
      window.__API__ = { ...(api || {}) };
      if (daftar !== null) {
        window.__API__.getOrders = { status: 'ok', data: daftar };
      }
      if (tunda) {
        window.__API__.getOrders = () =>
          new Promise((r) => setTimeout(() => r({ status: 'ok', data: daftar }), tunda));
      }
      if (gagalSetelah) {
        let n = 0;
        window.__API__.getOrders = () => {
          n++;
          return n <= gagalSetelah
            ? { status: 'ok', data: daftar }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
    },
    {
      sesi: opsi.sesi === undefined ? SESI_ADMIN : opsi.sesi,
      daftar: opsi.daftar === undefined ? [order()] : opsi.daftar,
      api: opsi.api,
      gagalSetelah: opsi.gagalSetelah || 0,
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
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 700);
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGILAN__ || []);
const barisTabel = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('table tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ')),
  );
/** Teks pada kartu "Total order" di header laporan. */
const teksHeaderTotal = (halaman) =>
  halaman.evaluate(() => {
    const label = [...document.querySelectorAll('div')].find(
      (d) => d.textContent.trim() === 'Total order',
    );
    return label && label.nextElementSibling ? label.nextElementSibling.innerText.trim() : null;
  });

try {
  console.log('\nPERAMBAN LAPORAN: RENDER DAN ANGKA');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const judul = await h.locator('h1').innerText();
    if (!judul.includes('Laporan Order')) throw new Error('judul tidak tampil: ' + judul);
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('order dari server benar-benar tampil sebagai baris tabel', async () => {
    const h = await buka();
    const baris = await barisTabel(h);
    if (!baris.some((b) => b.includes('ORD-A'))) {
      throw new Error('order tidak tampil di tabel: ' + JSON.stringify(baris));
    }
    await h.close();
  });

  await tes('header menampilkan JUMLAH ORDER, bukan penanda memuat', async () => {
    // Mutan `headerSudahSiap` yang selalu false membuat header menampilkan
    // "memuat…" selamanya, dan angka laporan tidak pernah terlihat.
    const h = await buka();
    const teks = await teksHeaderTotal(h);
    if (teks !== '1 order') throw new Error('header salah: ' + JSON.stringify(teks));
    await h.close();
  });

  await tes('header menampilkan "memuat…" SELAMA data belum tiba', async () => {
    // Pasangan tes di atas: tanpa ini, mutan yang selalu menampilkan angka (0)
    // lolos. Angka 0 saat data belum siap adalah angka menyesatkan.
    const h = await buka({ tunda: 1500, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(300);
    const teks = await teksHeaderTotal(h);
    if (teks !== 'memuat…') throw new Error('header tidak menampilkan memuat: ' + JSON.stringify(teks));
    await h.close();
  });

  await tes('skeleton TAMPIL selama muat pertama, lalu hilang setelah data tiba', async () => {
    // Mutan yang membuang cabang `keadaan === 'memuat'` membuat halaman tampak
    // kosong tanpa penjelasan selama permintaan berjalan.
    const h = await buka({ tunda: 1500, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(300);
    const saatMemuat = await h.evaluate(
      () => document.querySelectorAll('.animate-pulse').length,
    );
    if (saatMemuat === 0) throw new Error('skeleton tidak tampil saat memuat pertama');
    await h.waitForTimeout(2000);
    const setelah = await h.evaluate(() => document.querySelectorAll('.animate-pulse').length);
    if (setelah !== 0) throw new Error('skeleton masih tampil setelah data tiba: ' + setelah);
    await h.close();
  });

  await tes('tabel TIDAK diganti skeleton saat penyegaran gagal', async () => {
    // Inti janji "tanpa muat ulang": penyegaran di atas data yang sudah tampil
    // tidak boleh mengosongkan layar. Mutan yang memakai `memuat` (bukan
    // `memuat && kosong`) atau yang mengosongkan data akan gagal di sini.
    const h = await buka({ gagalSetelah: 1 });
    // Picu penyegaran seperti tab kembali terlihat.
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1200);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('jaringan putus')) throw new Error('pesan galat tidak tampil');
    const baris = await barisTabel(h);
    if (!baris.some((b) => b.includes('ORD-A'))) {
      throw new Error('data lama ikut hilang saat penyegaran gagal');
    }
    await h.close();
  });

  await tes('tombol Coba Lagi DI BILAH GALAT juga memanggil ulang server', async () => {
    // Bilah galat dan layar galat punya tombol dengan teks yang sama. Tanpa tes
    // ini, hanya tombol di layar galat yang teruji, dan tombol di bilah bisa
    // mati tanpa ketahuan - justru tombol yang paling sering dipakai, karena
    // muncul saat data sudah tampil.
    const h = await buka({ gagalSetelah: 1 });
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1200);
    if (!(await h.locator('body').innerText()).includes('jaringan putus')) {
      throw new Error('bilah galat tidak tampil');
    }
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    if (sesudah <= sebelum) throw new Error(`klik bilah tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('layar galat penuh saat muat pertama gagal, TANPA tabel', async () => {
    const h = await buka({
      daftar: null,
      api: { getOrders: { status: 'error', message: 'server mati' } },
      jeda: 1200,
    });
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Gagal memuat laporan')) throw new Error('layar galat tidak tampil');
    if (teks.includes('Detail Order')) throw new Error('tabel tetap dirender tanpa data');
    await h.close();
  });

  await tes('tombol Coba Lagi benar-benar memanggil ulang server', async () => {
    // Mutan `onClick={() => void 0}` tertangkap.
    const h = await buka({
      daftar: null,
      api: { getOrders: { status: 'error', message: 'server mati' } },
      jeda: 1200,
    });
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    if (sesudah <= sebelum) throw new Error(`klik tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('daftar KOSONG menampilkan pesan kosong, bukan skeleton selamanya', async () => {
    // Mutan `keadaanLaporan` yang mengembalikan 'memuat' untuk daftar kosong
    // membuat halaman berputar selamanya padahal server sudah menjawab.
    const h = await buka({ daftar: [] });
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Tidak ada data yang cocok')) {
      throw new Error('pesan kosong tidak tampil: ' + teks.slice(0, 300));
    }
    await h.close();
  });

  await tes('filter status benar-benar menyaring baris yang tampil', async () => {
    // Mutan yang membuang `filterStatus` dari `filtered` tertangkap.
    const h = await buka({
      daftar: [order(), order({ ORDER_ID: 'ORD-B', STATUS: 'PENDING' })],
    });
    await h.evaluate(() => {
      // Pilih status PENDING lewat tombol pada elemen select Radix.
      const pemicu = [...document.querySelectorAll('button')].find((b) =>
        b.textContent.includes('Semua status'),
      );
      if (pemicu) pemicu.click();
    });
    await h.waitForTimeout(400);
    await h.getByRole('option', { name: 'Baru Masuk' }).first().click();
    await h.waitForTimeout(600);
    const baris = await barisTabel(h);
    if (baris.some((b) => b.includes('ORD-A'))) {
      throw new Error('order berstatus SHIPPED masih tampil: ' + JSON.stringify(baris));
    }
    if (!baris.some((b) => b.includes('ORD-B'))) {
      throw new Error('order PENDING tidak tampil: ' + JSON.stringify(baris));
    }
    await h.close();
  });

  await tes('bilah bersama: pencarian benar-benar menyaring baris tabel', async () => {
    // WIRING, bukan logika: `saringOrder()` sudah diuji di Node. Yang belum
    // terbukti adalah apakah kotak pencarian benar-benar tersambung ke daftar.
    // Tanpa tes ini, kotak yang nilainya tersimpan tetapi tidak pernah dipakai
    // akan lolos semua asersi berbasis berkas.
    const h = await buka({
      daftar: [
        order(),
        order({
          ORDER_ID: 'ORD-B',
          DETAIL: [{ KODE_BARANG: 'M1', NAMA_BARANG: 'Meja Kerja', QTY: 1, ITEM_STATUS: 'APPROVED' }],
        }),
      ],
    });
    const semua = await barisTabel(h);
    if (!semua.some((b) => b.includes('ORD-A')) || !semua.some((b) => b.includes('ORD-B'))) {
      throw new Error('kedua order harus tampil sebelum mencari: ' + JSON.stringify(semua));
    }
    await h.getByPlaceholder(/Cari order/i).fill('meja');
    await h.waitForTimeout(500);
    const sesudah = await barisTabel(h);
    if (sesudah.some((b) => b.includes('ORD-A'))) {
      throw new Error('order tanpa barang "meja" masih tampil: ' + JSON.stringify(sesudah));
    }
    if (!sesudah.some((b) => b.includes('ORD-B'))) {
      throw new Error('order dengan barang "meja" tidak tampil: ' + JSON.stringify(sesudah));
    }
    // Dikosongkan lagi: SEMUA baris harus kembali. Tanpa ini, mutan yang
    // mengembalikan daftar kosong untuk kata kunci kosong akan lolos.
    await h.getByPlaceholder(/Cari order/i).fill('');
    await h.waitForTimeout(500);
    const kembali = await barisTabel(h);
    if (kembali.length !== semua.length) {
      throw new Error('mengosongkan pencarian tidak memulihkan daftar: ' + JSON.stringify(kembali));
    }
    await h.close();
  });

  await tes('bilah bersama: arah urutan benar-benar membalik urutan tabel', async () => {
    // `urutkan()` sudah diuji di Node; yang diuji di sini WIRING-nya: apakah
    // tombol arah benar-benar mengubah urutan yang terlihat. Tanpa tes ini,
    // tombol yang hanya mengganti label "Naik/Turun" tanpa menyentuh daftar
    // akan lolos semua asersi berbasis berkas.
    const h = await buka({
      daftar: [
        order({ ORDER_ID: 'ORD-LAMA', TANGGAL_ORDER: '01-12-2026 10:00:00' }),
        order({ ORDER_ID: 'ORD-BARU', TANGGAL_ORDER: '09-12-2026 10:00:00' }),
      ],
    });
    const urutanId = () =>
      h.evaluate(() =>
        [...document.querySelectorAll('table tbody tr')]
          .map((tr) => (tr.innerText.match(/ORD-[A-Z]+/) || [''])[0])
          .filter(Boolean),
      );
    // Bawaan: tanggal menurun - yang terbaru di atas.
    const bawaan = await urutanId();
    if (bawaan[0] !== 'ORD-BARU') {
      throw new Error('bawaan harus tanggal menurun, dapat: ' + JSON.stringify(bawaan));
    }
    await h.getByRole('button', { name: /Urutan menurun/i }).click();
    await h.waitForTimeout(500);
    const dibalik = await urutanId();
    if (dibalik[0] !== 'ORD-LAMA') {
      throw new Error('menekan arah tidak membalik urutan: ' + JSON.stringify(dibalik));
    }
    await h.close();
  });

  await tes('bilah bersama: urutkan No Nota memakai ORDER_ID yang TERLIHAT di tabel', async () => {
    // `orders.nomor` hanya nomor urut harian per cabang ("01", "02", "03") dan
    // berulang di tiap cabang - bukan pengenal. Kolom yang ditampilkan tabel
    // adalah Order ID. Mengurutkan berdasarkan NOMOR_ORDER membuat dua baris
    // "01" bertukar tempat tanpa alasan yang tampak bagi pengguna, dan tidak
    // ada tes berbasis berkas yang bisa menangkapnya.
    const h = await buka({
      daftar: [
        // NOMOR_ORDER sengaja BERLAWANAN dengan ORDER_ID: kalau kode mengurutkan
        // berdasarkan nomor, hasilnya justru terbalik dari yang diharapkan.
        order({ ORDER_ID: 'ORD-BBB', NOMOR_ORDER: '01', TANGGAL_ORDER: '01-12-2026 10:00:00' }),
        order({ ORDER_ID: 'ORD-AAA', NOMOR_ORDER: '09', TANGGAL_ORDER: '01-12-2026 10:00:00' }),
      ],
    });
    await h.getByRole('combobox', { name: 'Urutkan' }).click();
    await h.waitForTimeout(400);
    await h.getByRole('option', { name: 'No Nota' }).first().click();
    await h.waitForTimeout(500);
    const urutanId = () =>
      h.evaluate(() =>
        [...document.querySelectorAll('table tbody tr')]
          .map((tr) => (tr.innerText.match(/ORD-[A-Z]+/) || [''])[0])
          .filter(Boolean),
      );
    // Bawaan arah = turun, jadi ORDER_ID terbesar lebih dulu.
    const turun = await urutanId();
    if (turun[0] !== 'ORD-BBB') {
      throw new Error(
        'urut No Nota harus memakai ORDER_ID (turun: ORD-BBB lebih dulu), dapat: ' +
          JSON.stringify(turun),
      );
    }
    await h.getByRole('button', { name: /Urutan menurun/i }).click();
    await h.waitForTimeout(500);
    const naik = await urutanId();
    if (naik[0] !== 'ORD-AAA') {
      throw new Error('urut No Nota menaik harus ORD-AAA lebih dulu, dapat: ' + JSON.stringify(naik));
    }
    await h.close();
  });

  await tes('bilah bersama: filter cabang menyaring dan TIDAK ada kontrol cabang kedua', async () => {
    // Dua kontrol cabang untuk satu daftar bisa menampilkan dua nilai berbeda.
    // Yang diperiksa: hanya ada SATU kontrol cabang, dan ia benar-benar bekerja.
    const h = await buka({
      daftar: [order(), order({ ORDER_ID: 'ORD-B', ID_CABANG: 'CB001' })],
    });
    const jumlahKontrol = await h.evaluate(() => {
      const label = [...document.querySelectorAll('label')].filter(
        (l) => l.textContent.trim() === 'Cabang',
      );
      return label.length;
    });
    if (jumlahKontrol !== 1) {
      throw new Error('kontrol cabang harus TEPAT satu, ditemukan ' + jumlahKontrol);
    }
    await h.getByRole('combobox', { name: 'Cabang' }).click();
    await h.waitForTimeout(400);
    await h.getByRole('option', { name: 'Cabang Satu' }).first().click();
    await h.waitForTimeout(600);
    const baris = await barisTabel(h);
    if (baris.some((b) => b.includes('ORD-A'))) {
      throw new Error('order cabang lain masih tampil: ' + JSON.stringify(baris));
    }
    if (!baris.some((b) => b.includes('ORD-B'))) {
      throw new Error('order cabang terpilih tidak tampil: ' + JSON.stringify(baris));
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
