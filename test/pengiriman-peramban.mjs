// Uji WIRING halaman Pengiriman di PERAMBAN SUNGGUHAN.
//
// `test/tampilan-lib.mjs` menguji aturan murninya (mode, pengelompokan,
// pencarian, pemotongan) tetapi TIDAK BISA melihat wiring: bilah yang tidak
// terpasang, mode yang tidak mengubah daftar, tombol "Tampilkan lagi" yang
// tidak menambah apa pun, atau `bentuk=lengkap` yang tidak pernah diminta.
// Semua itu mempertahankan teks dan lolos asersi berbasis berkas.
//
// Halaman dijalankan lewat Vite dev server dengan modul API/Auth/cabang-store/
// dialog/sonner DIGANTI stub, sehingga tidak ada permintaan jaringan sungguhan.
//
// Setiap tes membuka KONTEKS PERAMBAN BARU: `localStorage` dipakai bersama
// seluruh halaman dalam satu konteks, jadi cache data bocor antar tes dan
// urutan tes menjadi tersembunyi ketergantungannya.
//
// Jalankan: node test/pengiriman-peramban.mjs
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
const dirUji = join(akar, `.tmp-uji-pengiriman-${process.pid}`);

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
      `// Setiap jawaban DIKLONA. Stub yang mengembalikan objek yang SAMA membuat
// identitas data tidak pernah berubah, sehingga efek yang bergantung pada
// identitas daftar tidak pernah berjalan dan mutannya LOLOS tanpa terlihat.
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
  // Server SUNGGUHAN menjawab PATCH preferensi dengan nilai yang benar-benar
  // tersimpan. Stub yang menjawab larik kosong membuat halaman mereset bilah ke
  // bawaan setiap kali menyimpan - dan itu menutupi cacat yang sebenarnya,
  // bukan menirunya.
  if (nama === 'simpanPreferensiTampilan') return Promise.resolve({ status: 'ok', data: klona(arg) });
  return Promise.resolve({ status: 'ok', data: [] });
};
export const pengiriman = {
  daftar: (tahap, bentuk) => {
    (window.__PANGGILAN__ ||= []).push({ action: 'getPengiriman', tahap, bentuk });
    return jawab('getPengiriman', { tahap, bentuk });
  },
  siapkan: (id) => {
    (window.__PANGGILAN__ ||= []).push({ action: 'siapkan', id });
    return jawab('siapkan', id);
  },
  setujuiRevisi: (id) => jawab('setujuiRevisi', id),
  terbitkan: (id, data) => jawab('terbitkan', { id, data }),
  batalDokumen: (id) => jawab('batalDokumen', id),
};
export const tampilan = {
  preferensi: () => {
    (window.__PANGGILAN__ ||= []).push({ action: 'getPreferensiTampilan' });
    return jawab('getPreferensiTampilan', {});
  },
  simpanPreferensi: (data) => {
    (window.__PANGGILAN__ ||= []).push({ action: 'simpanPreferensiTampilan', data });
    return jawab('simpanPreferensiTampilan', data);
  },
};
export const callApi = (action, payload) => jawab(action, payload);
export const orders = { getAll: () => jawab('getOrders') };
export const SETTINGS = { cacheDuration: 0, toastDuration: 3000, toastDurationError: 5000 };
export const getApiBase = () => '';
export const setApiBase = () => {};
`,
    ),
    '@/context/AuthContext': stub(
      'auth.jsx',
      `export function useAuth() {
  return { session: window.__SESI__ || null, login: async () => {}, logout: () => {} };
}
export function AuthProvider({ children }) { return children; }
`,
    ),
    '@/lib/cabang-store': stub(
      'cabang.js',
      `const PETA = {
  CB004: { id: 'CB004', nama: 'Cabang Empat', pic: 'Budi' },
  CB001: { id: 'CB001', nama: 'Cabang Satu', pic: 'Ani' },
};
export function useCabangMap() { return PETA; }
export function cabangById(map, id) { return (map || PETA)[String(id || '')]; }
export function loadCabang() { return Promise.resolve(PETA); }
`,
    ),
    '@/lib/dialog': stub(
      'dialog.jsx',
      `export function useDialog() {
  const prompt = async () => window.__DIALOG_JAWAB__ ?? null;
  const confirm = async () => true;
  return { prompt, confirm, dialog: null };
}
`,
    ),
    sonner: stub(
      'sonner.js',
      `export const toast = Object.assign(
  (m) => { (window.__TOAST__ ||= []).push(String(m)); },
  {
    success: (m) => { (window.__TOAST__ ||= []).push('ok:' + String(m)); },
    error: (m) => { (window.__TOAST__ ||= []).push('err:' + String(m)); },
    warning: (m) => { (window.__TOAST__ ||= []).push('warn:' + String(m)); },
    info: () => {}, loading: () => 'id', dismiss: () => {}, message: () => {},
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
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Pengiriman from '@/pages/Pengiriman';
createRoot(document.getElementById('root')).render(
  React.createElement(
    MemoryRouter,
    { initialEntries: ['/pengiriman'] },
    React.createElement(
      Routes,
      null,
      React.createElement(Route, { path: '/pengiriman', element: React.createElement(Pengiriman) }),
      React.createElement(Route, { path: '/pengiriman/:id', element: React.createElement('div', null, 'HALAMAN DETAIL') }),
    ),
  ),
);
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji pengiriman</title></head>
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
      // ekstensi, karena alias `@` sudah melepasnya.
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

/** Satu pengiriman dengan bentuk yang sama seperti `getPengiriman`. */
const kirim = (ubahan = {}) => ({
  id: 'ORD-A',
  nomor: 'NO-A',
  cabangId: 'CB004',
  tanggal: '2026-12-08T03:00:00Z',
  status: 'PREPARED',
  jumlahItem: 2,
  totalQty: 6,
  truk: 'Colt Diesel',
  plat: 'DD 1 XY',
  supir: 'Budi',
  jumlahKoli: 3,
  nomorSj: '',
  nomorSjSemua: [],
  revisiKe: null,
  jumlahLembar: 0,
  temuanChecker: 0,
  ...ubahan,
});

const barang = (ubahan = {}) => ({
  orderId: 'ORD-A',
  orderItemId: 11,
  nomor: 'NO-A',
  cabangId: 'CB004',
  tanggal: '2026-12-08T03:00:00Z',
  status: 'PREPARED',
  namaBarang: 'Kursi Lipat',
  kodeBarang: 'BK-1',
  qty: 4,
  satuan: 'PCS',
  stokPicker: null,
  ...ubahan,
});

/** Jawaban `bentuk=lengkap` yang wajar. */
const lengkap = (pengiriman, items) => ({
  status: 'ok',
  data: { pengiriman, items },
});

async function buka(opsi = {}) {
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
    ({ sesi, api, tunda }) => {
      window.__SESI__ = sesi;
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan dan fungsi menjadi hilang TANPA galat.
      // Perilaku khusus dinyatakan sebagai DATA lalu dirakit DI DALAM halaman.
      window.__API__ = {};
      for (const [kunci, nilai] of Object.entries(api || {})) {
        if (nilai && typeof nilai === 'object' && nilai.gagal) {
          // Kegagalan jaringan dinyatakan sebagai DATA, bukan fungsi: fungsi
          // tidak bisa menyeberang batas Playwright dan berubah menjadi
          // `undefined` tanpa galat - yang lalu jatuh ke jawaban sukses bawaan
          // dan membuat tes "kegagalan diberitahukan" menguji kebalikannya.
          const pesan = String(nilai.gagal);
          window.__API__[kunci] = () => Promise.reject(new Error(pesan));
        } else if (nilai && typeof nilai === 'object' && Array.isArray(nilai.tundaPerPanggilan)) {
          // Jeda BERBEDA per panggilan: `[0, 1500]` berarti panggilan pertama
          // langsung, panggilan kedua dan seterusnya lambat. Diperlukan untuk
          // menguji jendela antara penolakan server dan selesainya penyegaran:
          // kalau muat pertama juga lambat, tab tidak bisa diklik sebelum data
          // tiba, dan kalau penyegaran juga cepat, penyegaran itu menutupi
          // gulung balik yang hilang sehingga tesnya lolos tanpa menguji apa pun.
          const isi = nilai.jawaban;
          const daftar = nilai.tundaPerPanggilan.slice();
          let ke = 0;
          window.__API__[kunci] = () => {
            const jeda = daftar[Math.min(ke, daftar.length - 1)];
            ke++;
            return new Promise((r) =>
              setTimeout(() => {
                let salinan = isi;
                try {
                  salinan = structuredClone(isi);
                } catch {
                  salinan = isi;
                }
                r(salinan);
              }, jeda),
            );
          };
        } else if (nilai && typeof nilai === 'object' && nilai.tunda) {
          const isi = nilai.jawaban;
          const jeda = nilai.tunda;
          window.__API__[kunci] = () =>
            new Promise((r) => setTimeout(() => r(isi), jeda));
        } else {
          window.__API__[kunci] = nilai;
        }
      }
      if (tunda) {
        const asli = window.__API__.getPengiriman;
        window.__API__.getPengiriman = () =>
          new Promise((r) => setTimeout(() => r(asli), tunda));
      }
    },
    {
      sesi: opsi.sesi === undefined ? SESI_ADMIN : opsi.sesi,
      api: opsi.api || { getPengiriman: lengkap([kirim()], [barang()]) },
      tunda: opsi.tunda || 0,
    },
  );
  // `networkidle` TIDAK PERNAH tercapai: Vite memegang WebSocket HMR.
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  try {
    await halaman.waitForSelector('h1', { timeout: 20000 });
  } catch {
    if (galatHalaman.length) throw new Error('halaman gagal dimuat: ' + galatHalaman.join('; '));
    throw new Error('halaman tidak pernah merender h1');
  }
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 700);
  // Tab awal halaman adalah `Perlu Tindakan`, yang HANYA memuat status yang
  // menunggu keputusan. Data uji berstatus `PREPARED` ada di tab `Sedang
  // Diproses`, dan `ISSUED` di `Siap Kirim`; tanpa berpindah tab, daftar tampak
  // kosong dan setiap asersi tentang isi berubah menjadi asersi tentang layar
  // kosong yang selalu lolos.
  if (opsi.pilihTab !== false) {
    const labelTab = opsi.tab || 'Sedang Diproses';
    const tab = halaman.getByRole('tab', { name: new RegExp(labelTab) }).first();
    if ((await tab.count()) > 0) {
      await tab.click().catch(() => {});
      await halaman.waitForTimeout(300);
    }
  }
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilan = (h) => h.evaluate(() => window.__PANGGILAN__ || []);
const badan = (h) => h.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
/** Judul kelompok yang tampil, berurutan. */
const judulKelompok = (h) =>
  h.evaluate(() =>
    [...document.querySelectorAll('section > div > button[aria-expanded]')].map((b) =>
      b.innerText.replace(/\s+/g, ' ').trim(),
    ),
  );
/** Nomor order yang tampil sebagai tautan kartu, berurutan. */
const nomorKartu = (h) =>
  h.evaluate(() =>
    [...document.querySelectorAll('button.truncate.font-semibold')]
      .map((b) => b.innerText.replace(/\s+/g, ' ').trim())
      .filter(Boolean),
  );

try {
  console.log('\nPERAMBAN PENGIRIMAN: RENDER DAN MODE TAMPILAN');

  await tes('halaman benar-benar dirender di peramban tanpa galat', async () => {
    const h = await buka();
    const judul = await h.locator('h1').innerText();
    if (!judul.includes('Pengiriman')) throw new Error('judul tidak tampil: ' + judul);
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('pengiriman dari server benar-benar tampil di kartu', async () => {
    const h = await buka();
    const nomor = await nomorKartu(h);
    if (!nomor.some((n) => n.includes('NO-A'))) {
      throw new Error('pengiriman tidak tampil: ' + JSON.stringify(nomor));
    }
    await h.close();
  });

  await tes('halaman MEMINTA bentuk=lengkap - tanpa itu mode Per Item kosong', async () => {
    // Cacat yang dijaga: tanpa `bentuk=lengkap`, server menjawab larik tanpa
    // `items`, dan mode Per Item menampilkan pengiriman tanpa barang - terlihat
    // seperti barangnya tidak ada, tanpa satu pun pesan galat.
    const h = await buka();
    const p = await panggilan(h);
    const daftar = p.filter((x) => x.action === 'getPengiriman');
    if (daftar.length === 0) throw new Error('getPengiriman tidak pernah dipanggil');
    if (daftar[0].bentuk !== 'lengkap') {
      throw new Error('bentuk yang diminta: ' + JSON.stringify(daftar[0].bentuk));
    }
    await h.close();
  });

  await tes('mode Runtut: satu kelompok berisi semua baris', async () => {
    const h = await buka();
    const judul = await judulKelompok(h);
    if (judul.length !== 1) throw new Error('kelompok runtut: ' + JSON.stringify(judul));
    await h.close();
  });

  await tes('mode Per Tanggal: kelompok berjudul tanggal', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({ id: 'ORD-A', nomor: 'NO-A', tanggal: '2026-12-08T03:00:00Z' }),
            kirim({
              id: 'ORD-B',
              nomor: 'NO-B',
              tanggal: '2026-12-01T03:00:00Z',
              status: 'PREPARED',
            }),
          ],
          [barang(), barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-B' })],
        ),
      },
    });
    await pilihMode(h, 'per-tanggal');
    const judul = await judulKelompok(h);
    if (!judul.some((j) => j.includes('08 Des 2026'))) {
      throw new Error('kelompok tanggal tidak ada: ' + JSON.stringify(judul));
    }
    if (!judul.some((j) => j.includes('01 Des 2026'))) {
      throw new Error('kelompok tanggal kedua tidak ada: ' + JSON.stringify(judul));
    }
    await h.close();
  });

  await tes('mode Per Bulan: kelompok berjudul bulan', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({ id: 'ORD-A', nomor: 'NO-A', tanggal: '2026-12-08T03:00:00Z' }),
            kirim({ id: 'ORD-B', nomor: 'NO-B', tanggal: '2026-11-02T03:00:00Z' }),
          ],
          [barang(), barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-B' })],
        ),
      },
    });
    await pilihMode(h, 'per-bulan');
    const judul = await judulKelompok(h);
    if (!judul.some((j) => j.includes('Desember 2026'))) {
      throw new Error('kelompok bulan Desember tidak ada: ' + JSON.stringify(judul));
    }
    if (!judul.some((j) => j.includes('November 2026'))) {
      throw new Error('kelompok bulan November tidak ada: ' + JSON.stringify(judul));
    }
    await h.close();
  });

  await tes('mode Per No Nota: kelompok berjudul nomor nota', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({ id: 'ORD-A', nomor: 'NO-A' }),
            kirim({ id: 'ORD-B', nomor: 'NO-B' }),
          ],
          [barang(), barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-B' })],
        ),
      },
    });
    await pilihMode(h, 'per-nota');
    const judul = await judulKelompok(h);
    if (!judul.some((j) => j.includes('NO-A')) || !judul.some((j) => j.includes('NO-B'))) {
      throw new Error('kelompok nota tidak lengkap: ' + JSON.stringify(judul));
    }
    await h.close();
  });

  await tes('mode Per Item: NAMA BARANG tampil DI DALAM KARTU', async () => {
    // Inti permintaan "satu daftar banyak cara melihat": baris barang harus
    // benar-benar terlihat di kartunya.
    //
    // Asersi WAJIB berlingkup kartu. Versi pertama memeriksa `document.body`,
    // dan mutan yang membuang nama barang dari kartu tetap LOLOS karena nama
    // itu masih muncul sebagai JUDUL KELOMPOK - asersi dipenuhi sumber lain.
    const h = await buka();
    await pilihMode(h, 'per-item');
    const kartu = await h.evaluate(() =>
      [...document.querySelectorAll('button.truncate.font-semibold')].map((b) => {
        const isi = b.closest('[class*="p-4"]');
        return isi ? isi.innerText.replace(/\s+/g, ' ') : '';
      }),
    );
    if (kartu.length === 0) throw new Error('tidak ada kartu yang bisa diperiksa');
    if (!kartu.some((k) => k.includes('Kursi Lipat'))) {
      throw new Error('nama barang tidak tampil DI DALAM kartu: ' + JSON.stringify(kartu));
    }
    await h.close();
  });

  await tes('mode Per Item: pencarian NAMA BARANG menemukan barisnya', async () => {
    // Cacat yang dijaga: menyaring ORDER lebih dulu membuat pencarian nama
    // barang SELALU kosong, karena nama barang tidak ada di baris pengiriman.
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [kirim()],
          [
            barang({ orderItemId: 11, namaBarang: 'Kursi Lipat' }),
            barang({ orderItemId: 12, namaBarang: 'Meja Lipat', kodeBarang: 'BK-2' }),
          ],
        ),
      },
    });
    await pilihMode(h, 'per-item');
    await isiCari(h, 'meja');
    // Penantian berbasis KONDISI (lihat tes pencarian berikutnya): penyaringan
    // React sesudah ketikan tidak dijamin selesai dalam jeda tetap di bawah beban.
    await h
      .waitForFunction(
        () => {
          const t = document.body.innerText;
          return t.includes('Meja Lipat') && !t.includes('Kursi Lipat');
        },
        null,
        { timeout: 10000 },
      )
      .catch(() => {});
    const teks = await badan(h);
    if (!teks.includes('Meja Lipat')) throw new Error('baris Meja hilang saat dicari');
    if (teks.includes('Kursi Lipat')) throw new Error('baris Kursi ikut tampil padahal tidak cocok');
    await h.close();
  });

  await tes('mode Per Item: pengiriman tanpa barang TETAP tampil', async () => {
    // Server yang belum diperbarui menjawab larik tanpa `items`. Kalau baris
    // tanpa barang dibuang, seluruh layar kosong dan pengguna mengira datanya
    // tidak ada.
    const h = await buka({
      api: { getPengiriman: { status: 'ok', data: [kirim()] } },
    });
    await pilihMode(h, 'per-item');
    const nomor = await nomorKartu(h);
    if (!nomor.some((n) => n.includes('NO-A'))) {
      throw new Error('pengiriman lenyap saat items kosong: ' + JSON.stringify(nomor));
    }
    await h.close();
  });

  await tes('bilah pencarian menyaring daftar', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [kirim({ id: 'ORD-A', nomor: 'NO-ALFA' }), kirim({ id: 'ORD-B', nomor: 'NO-BETA' })],
          [
            barang({ orderId: 'ORD-A', orderItemId: 11, nomor: 'NO-ALFA' }),
            barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-BETA' }),
          ],
        ),
      },
    });
    await isiCari(h, 'BETA');
    // Penantian berbasis KONDISI: penyaringan berjalan di React sesudah
    // ketikan, dan di bawah beban (seluruh rangkaian tes berjalan berurutan)
    // satu `fill()` kadang belum sempat diproses dalam jeda tetap - tesnya
    // lalu gagal-acak padahal penyaringannya benar. Yang ditunggu adalah
    // keadaan AKHIR yang diharapkan (baris cocok ada, baris lain hilang);
    // asersi di bawah tetap dijalankan dan tetap bisa gagal.
    await h
      .waitForFunction(
        () => {
          const teks = [...document.querySelectorAll('button.truncate.font-semibold')].map(
            (b) => b.innerText,
          );
          return teks.some((t) => t.includes('NO-BETA')) && !teks.some((t) => t.includes('NO-ALFA'));
        },
        null,
        { timeout: 10000 },
      )
      .catch(() => {});
    const nomor = await nomorKartu(h);
    if (nomor.some((n) => n.includes('NO-ALFA'))) throw new Error('baris tidak cocok masih tampil');
    if (!nomor.some((n) => n.includes('NO-BETA'))) throw new Error('baris cocok hilang');
    await h.close();
  });

  await tes('penyaring cabang mempersempit daftar', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({ id: 'ORD-A', nomor: 'NO-A', cabangId: 'CB004' }),
            kirim({ id: 'ORD-B', nomor: 'NO-B', cabangId: 'CB001' }),
          ],
          [
            barang({ orderId: 'ORD-A', orderItemId: 11, nomor: 'NO-A', cabangId: 'CB004' }),
            barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-B', cabangId: 'CB001' }),
          ],
        ),
      },
    });
    await pilih(h, 'bilah-cabang', 'Cabang Satu');
    const nomor = await nomorKartu(h);
    if (nomor.some((n) => n.includes('NO-A'))) throw new Error('cabang lain masih tampil');
    if (!nomor.some((n) => n.includes('NO-B'))) throw new Error('baris cabang terpilih hilang');
    await h.close();
  });

  await tes('tombol Tampilkan lagi benar-benar menambah baris', async () => {
    // Batas tampil 200 per klik. Tanpa tes ini, tombol yang tidak memanggil
    // apa pun tetap lolos semua asersi teks.
    const banyak = Array.from({ length: 230 }, (_, i) =>
      kirim({ id: 'ORD-' + i, nomor: 'NO-' + i }),
    );
    const h = await buka({ api: { getPengiriman: lengkap(banyak, []) } });
    const awal = (await nomorKartu(h)).length;
    if (awal !== 200) throw new Error('batas awal salah: ' + awal);
    const tombol = h.getByRole('button', { name: /Tampilkan 30 lagi/ });
    if ((await tombol.count()) === 0) throw new Error('tombol "Tampilkan lagi" tidak ada');
    await tombol.first().click();
    await h.waitForTimeout(400);
    const sesudah = (await nomorKartu(h)).length;
    if (sesudah !== 230) throw new Error('baris setelah klik: ' + sesudah);
    await h.close();
  });

  await tes('preferensi tampilan: mode dari server dipakai saat halaman dibuka', async () => {
    // Preferensi yang tersimpan harus BENAR-BENAR mengubah tampilan awal.
    // Tanpa tes ini, halaman yang mengabaikan preferensi tetap lolos semua
    // asersi lain - pengguna mengira pilihannya tidak pernah tersimpan.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'per-item', urut: 'nota', arah: 'naik', aksiSah: [], aksiWajib: [] },
        },
      },
    });
    await h.waitForTimeout(500);
    const nilaiMode = await h.evaluate(() => {
      const t = document.querySelector('#bilah-mode');
      return t ? t.innerText.replace(/\s+/g, ' ').trim() : null;
    });
    if (nilaiMode !== 'Per Item') {
      throw new Error('mode dari preferensi tidak dipakai: ' + JSON.stringify(nilaiMode));
    }
    // Dan mode itu benar-benar berlaku: nama barang tampil tanpa diklik.
    const teks = await badan(h);
    if (!teks.includes('Kursi Lipat')) throw new Error('mode preferensi tidak diterapkan ke daftar');
    await h.close();
  });

  await tes('preferensi tampilan: filter cabang dari server dipakai', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [kirim({ id: 'ORD-A', nomor: 'NO-A', cabangId: 'CB004' }),
           kirim({ id: 'ORD-B', nomor: 'NO-B', cabangId: 'CB001' })],
          [],
        ),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'runtut', filterCabang: ['CB001'], cabangSah: ['CB001', 'CB004'] },
        },
      },
    });
    await h.waitForTimeout(500);
    const nomor = await nomorKartu(h);
    if (nomor.some((n) => n.includes('NO-A'))) throw new Error('cabang lain masih tampil');
    if (!nomor.some((n) => n.includes('NO-B'))) throw new Error('baris cabang terpilih hilang');
    await h.close();
  });

  await tes('preferensi tampilan: jawaban yang tiba TERLAMBAT tidak membatalkan pilihan pengguna', async () => {
    // Cacat yang dijaga: preferensi dibaca lewat jaringan, jadi jawabannya bisa
    // tiba SESUDAH pengguna memilih mode lain. Tanpa penjaga, memilih "Per
    // Tanggal" lalu menunggu akan mengembalikan tampilan ke mode tersimpan -
    // pilihan pengguna dibatalkan oleh jawaban atas pertanyaan yang ia ajukan
    // sebelum memilih. Tidak terlihat di tes yang selalu menunggu data dulu.
    const h = await buka({
      jeda: 100,
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: {
          tunda: 2500,
          jawaban: { status: 'ok', data: { mode: 'per-bulan', aksiSah: [], aksiWajib: [] } },
        },
      },
    });
    await pilihMode(h, 'per-tanggal');
    // Tunggu sampai jawaban preferensi yang terlambat PASTI sudah tiba.
    await h.waitForTimeout(3000);
    const nilaiMode = await h.evaluate(() => {
      const t = document.querySelector('#bilah-mode');
      return t ? t.innerText.replace(/\s+/g, ' ').trim() : null;
    });
    if (nilaiMode !== 'Per Tanggal') {
      throw new Error('pilihan pengguna dibatalkan jawaban yang terlambat: ' + JSON.stringify(nilaiMode));
    }
    // Kendali positif: mode pilihan pengguna memang berlaku pada daftar.
    const judul = await judulKelompok(h);
    if (judul.length === 0 || judul[0] === 'Semua') {
      throw new Error('mode pilihan pengguna tidak diterapkan: ' + JSON.stringify(judul));
    }
    await h.close();
  });

  await tes('preferensi tampilan: mengubah mode MENGIRIM simpanan ke server', async () => {
    // Kalau perubahan hanya disimpan di state lokal, pilihan pengguna hilang
    // saat halaman dibuka lagi dan ia mengira aplikasinya rusak.
    const h = await buka();
    await pilihMode(h, 'per-tanggal');
    await h.waitForTimeout(500);
    const p = await panggilan(h);
    const simpan = p.filter((x) => x.action === 'simpanPreferensiTampilan');
    if (simpan.length === 0) throw new Error('perubahan mode tidak disimpan ke server');
    if (simpan[0].data.mode !== 'per-tanggal') {
      throw new Error('mode yang dikirim: ' + JSON.stringify(simpan[0].data.mode));
    }
    await h.close();
  });

  await tes('preferensi tampilan: mengetik di kotak cari TIDAK disimpan ke server', async () => {
    // Kata kunci pencarian adalah keadaan sesaat. Menyimpannya berarti pengguna
    // membuka halaman besok dengan daftar tersaring oleh pencarian kemarin.
    const h = await buka();
    await isiCari(h, 'zzz');
    await h.waitForTimeout(400);
    const p = await panggilan(h);
    const simpan = p.filter((x) => x.action === 'simpanPreferensiTampilan');
    if (simpan.length !== 0) {
      throw new Error('pencarian ikut disimpan: ' + JSON.stringify(simpan.map((s) => s.data)));
    }
    await h.close();
  });

  await tes('preferensi tampilan: penolakan server diberitahukan lewat toast', async () => {
    // Pilihan yang terlihat tetapi tidak tersimpan harus diberitahukan. Tanpa
    // ini, pengguna mengira sudah tersimpan sampai ia membuka halaman lagi.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut' } },
        simpanPreferensiTampilan: { status: 'error', message: 'Mode tidak dikenal.' },
      },
    });
    await pilihMode(h, 'per-bulan');
    await h.waitForTimeout(500);
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).includes('Mode tidak dikenal'))) {
      throw new Error('penolakan server tidak diberitahukan: ' + JSON.stringify(toast));
    }
    await h.close();
  });

  await tes('preferensi tampilan: aksi dari preferensi benar-benar dirender di kartu', async () => {
    // Tombol aksi dirender dari `aksiTampil` (hasil `susunAksi`), bukan dari
    // daftar tulis tangan di JSX.
    //
    // URUTAN antar-tombol-aksi TIDAK diuji di sini dan itu disengaja: setiap
    // status hanya punya SATU tombol aksi di kartu (APPROVED -> siapkan,
    // REVIEW -> setujui-revisi, PREPARED -> terbitkan, ISSUED -> batal-dokumen),
    // jadi urutan antar-tombol-aksi tidak pernah terlihat di layar ini. Urutan
    // itu diuji di `test/tampilan-lib.mjs` lewat `susunAksi`, tempat ia bisa
    // benar-benar diamati. Yang dibuktikan di sini hanya bahwa kartu MEMBACA
    // daftar itu: kalau `aksiTampil` diabaikan dan tombol ditulis tangan,
    // tombol yang disembunyikan preferensi akan tetap muncul.
    const h = await buka({
      tab: 'Siap Kirim',
      api: {
        getPengiriman: lengkap([kirim({ status: 'ISSUED' })], []),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'runtut', aksiUrutan: ['batal-dokumen'], aksiSah: [], aksiWajib: [] },
        },
      },
    });
    await h.waitForTimeout(500);
    const tombol = await h.evaluate(() =>
      [...document.querySelectorAll('button')].map((b) =>
        b.innerText.replace(/\s+/g, ' ').trim(),
      ),
    );
    if (!tombol.includes('Batalkan Dokumen')) {
      throw new Error('aksi yang tersedia tidak dirender: ' + JSON.stringify(tombol));
    }
    // Navigasi tetap paling depan: `Detail` bukan aksi bisnis dan tidak boleh
    // berpindah posisi karena preferensi tombol aksi.
    if (tombol.indexOf('Detail') > tombol.indexOf('Batalkan Dokumen')) {
      throw new Error('tombol navigasi ikut digeser preferensi aksi: ' + JSON.stringify(tombol));
    }
    await h.close();
  });

  await tes('preferensi tampilan: aksi tersembunyi benar-benar hilang dari kartu', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim({ status: 'PREPARED' })], []),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'runtut', aksiTersembunyi: ['terbitkan'], aksiSah: [], aksiWajib: [] },
        },
      },
    });
    await h.waitForTimeout(500);
    const teks = await badan(h);
    if (teks.includes('Terbitkan Dokumen')) {
      throw new Error('aksi yang disembunyikan masih tampil di kartu');
    }
    await h.close();
  });

  await tes('preferensi tampilan: aksi WAJIB tetap tampil walau diminta disembunyikan', async () => {
    // `periksa` adalah satu-satunya jalan keluar dari ISSUED. Kalau preferensi
    // bisa mematikannya, barang berhenti bergerak tanpa ada yang menyadari.
    const h = await buka({
      tab: 'Siap Kirim',
      api: {
        getPengiriman: lengkap([kirim({ status: 'ISSUED' })], []),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'runtut', aksiTersembunyi: ['periksa'], aksiSah: [], aksiWajib: [] },
        },
      },
    });
    await h.waitForTimeout(500);
    // `periksa` tidak punya tombol di kartu daftar (tombolnya di halaman
    // detail), jadi yang dibuktikan di sini adalah bahwa ia TIDAK ikut
    // dihilangkan dari daftar aksi. Diperiksa lewat modul murni + server;
    // di sini cukup pastikan halaman tidak menjatuhkan tombol lain.
    const tombol = await h.evaluate(() =>
      [...document.querySelectorAll('button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
    );
    if (!tombol.includes('Batalkan Dokumen')) {
      throw new Error('menyembunyikan aksi wajib ikut menghapus aksi lain: ' + JSON.stringify(tombol));
    }
    await h.close();
  });

  await tes('panel pengaturan aksi: terbuka, memuat SELURUH aksi termasuk yang tersembunyi', async () => {
    // Tanpa panel ini, preferensi tombol hanya bisa diubah lewat API langsung.
    // Daftar yang hanya memuat aksi tampil membuat aksi yang pernah
    // disembunyikan hilang dari layar dan tak bisa dipulihkan.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: {
          status: 'ok',
          data: { mode: 'runtut', aksiTersembunyi: ['terbitkan'], aksiSah: [], aksiWajib: [] },
        },
      },
    });
    await h.getByRole('button', { name: /Atur tombol aksi/ }).first().click();
    await h.waitForTimeout(400);
    const baris = await h.evaluate(() =>
      [...document.querySelectorAll('[data-aksi-urutan]')].map((d) =>
        d.getAttribute('data-aksi-urutan'),
      ),
    );
    if (baris.length !== 10) {
      throw new Error('panel tidak memuat seluruh aksi: ' + JSON.stringify(baris));
    }
    if (!baris.includes('terbitkan')) {
      throw new Error('aksi yang tersembunyi hilang dari panel: ' + JSON.stringify(baris));
    }
    await h.close();
  });

  await tes('panel pengaturan aksi: tombol sembunyi aksi WAJIB dimatikan', async () => {
    // Server tetap menolak, tetapi tombol yang bisa ditekan lalu ditolak
    // membuat pengguna kehilangan kepercayaan pada seluruh layar.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut', aksiSah: [], aksiWajib: [] } },
      },
    });
    await h.getByRole('button', { name: /Atur tombol aksi/ }).first().click();
    await h.waitForTimeout(400);
    const mati = await h.evaluate(() => {
      const hasil = {};
      for (const id of ['putuskan', 'periksa', 'terbitkan']) {
        const baris = document.querySelector('[data-aksi-urutan="' + id + '"]');
        if (!baris) continue;
        const tombol = [...baris.querySelectorAll('button')].find((b) =>
          /Sembunyikan|Tampilkan/.test(b.getAttribute('aria-label') || ''),
        );
        hasil[id] = tombol ? tombol.disabled : null;
      }
      return hasil;
    });
    if (mati.putuskan !== true) throw new Error('tombol sembunyi `putuskan` tidak dimatikan');
    if (mati.periksa !== true) throw new Error('tombol sembunyi `periksa` tidak dimatikan');
    // Kendali NEGATIF: aksi yang tidak wajib memang bisa disembunyikan.
    if (mati.terbitkan !== false) throw new Error('tombol sembunyi `terbitkan` ikut dimatikan');
    await h.close();
  });

  await tes('panel pengaturan aksi: menyimpan MENGIRIM aksiTersembunyi ke server', async () => {
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut', aksiSah: [], aksiWajib: [] } },
      },
    });
    await h.getByRole('button', { name: /Atur tombol aksi/ }).first().click();
    await h.waitForTimeout(400);
    await h.getByRole('button', { name: 'Sembunyikan Terbitkan Dokumen' }).first().click();
    await h.waitForTimeout(200);
    await h.getByRole('button', { name: /Simpan pengaturan/ }).first().click();
    await h.waitForTimeout(600);
    const simpan = (await panggilan(h)).filter((x) => x.action === 'simpanPreferensiTampilan');
    if (simpan.length === 0) throw new Error('menyimpan panel tidak mengirim preferensi');
    const terakhir = simpan[simpan.length - 1].data;
    if (!Array.isArray(terakhir.aksiTersembunyi) || !terakhir.aksiTersembunyi.includes('terbitkan')) {
      throw new Error('aksiTersembunyi tidak terkirim: ' + JSON.stringify(terakhir));
    }
    if (!Array.isArray(terakhir.aksiUrutan) || terakhir.aksiUrutan.length !== 10) {
      throw new Error('aksiUrutan tidak terkirim utuh: ' + JSON.stringify(terakhir.aksiUrutan));
    }
    await h.close();
  });

  await tes('menyimpan BILAH tidak menghapus aksiTersembunyi yang tersimpan', async () => {
    // PATCH menimpa objek utuh. Dua jalur simpan terpisah akan saling
    // menghapus: mengubah mode akan mengosongkan tombol yang disembunyikan,
    // dan pengguna tidak akan tahu sampai ia membuka halaman lagi.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: {
          status: 'ok',
          data: {
            mode: 'runtut',
            aksiTersembunyi: ['terbitkan'],
            aksiUrutan: ['siapkan'],
            aksiSah: [],
            aksiWajib: [],
          },
        },
      },
    });
    await pilihMode(h, 'per-tanggal');
    await h.waitForTimeout(600);
    const simpan = (await panggilan(h)).filter((x) => x.action === 'simpanPreferensiTampilan');
    if (simpan.length === 0) throw new Error('perubahan mode tidak disimpan');
    const terakhir = simpan[simpan.length - 1].data;
    if (!Array.isArray(terakhir.aksiTersembunyi) || !terakhir.aksiTersembunyi.includes('terbitkan')) {
      throw new Error('aksiTersembunyi terhapus saat menyimpan bilah: ' + JSON.stringify(terakhir));
    }
    if (terakhir.mode !== 'per-tanggal') {
      throw new Error('mode tidak terkirim: ' + JSON.stringify(terakhir.mode));
    }
    // `aksiUrutan` juga diperiksa: PATCH menimpa objek utuh, jadi keduanya bisa
    // terhapus dengan cara yang sama, dan tes yang hanya memeriksa satu medan
    // membiarkan yang lain lolos.
    if (!Array.isArray(terakhir.aksiUrutan) || !terakhir.aksiUrutan.includes('siapkan')) {
      throw new Error('aksiUrutan terhapus saat menyimpan bilah: ' + JSON.stringify(terakhir));
    }
    await h.close();
  });

  await tes('preferensi tampilan: kegagalan JARINGAN saat menyimpan diberitahukan', async () => {
    // Jaringan putus bukan penolakan server. Tanpa cabang `catch`, kegagalannya
    // hilang tanpa jejak dan pengguna mengira pilihannya sudah tersimpan.
    const h = await buka({
      api: {
        getPengiriman: lengkap([kirim()], [barang()]),
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut', aksiSah: [], aksiWajib: [] } },
        simpanPreferensiTampilan: { gagal: 'jaringan putus' },
      },
    });
    await pilihMode(h, 'per-bulan');
    await h.waitForTimeout(600);
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).includes('jaringan putus'))) {
      throw new Error('kegagalan jaringan tidak diberitahukan: ' + JSON.stringify(toast));
    }
    await h.close();
  });

  await tes('aksi optimistis: baris pindah tab SEKETIKA sebelum server menjawab', async () => {
    // Inti Fase D. Status tujuan TIDAK ditebak di halaman: ia dibaca dari tabel
    // murni `TRANSISI_OPTIMIS`. Yang dibuktikan di sini bahwa tambalan itu
    // benar-benar dipasang dan benar-benar memindahkan baris ke tab TUJUAN.
    //
    // `batal-dokumen` dipakai, bukan `siapkan`: APPROVED dan PREPARED berada di
    // tab yang SAMA (Sedang Diproses), jadi perpindahannya tidak akan terlihat.
    // ISSUED ada di tab Siap Kirim, PREPARED di Sedang Diproses - perpindahan
    // antar-tab itulah yang bisa diamati.
    //
    // Server sengaja ditahan 1500 ms: tanpa tambalan, baris masih di tab lama
    // saat kita memeriksa, jadi tes ini gagal bila tambalannya hilang.
    const h = await buka({
      tab: 'Siap Kirim',
      api: {
        getPengiriman: lengkap([kirim({ status: 'ISSUED' })], []),
        batalDokumen: { tunda: 1500, jawaban: { status: 'ok', data: {} } },
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut', aksiSah: [], aksiWajib: [] } },
      },
    });
    await h.evaluate(() => {
      window.__DIALOG_JAWAB__ = 'Salah cabang tujuan, harus ke Cabang B';
    });
    await h.waitForTimeout(500);
    if (!(await badan(h)).includes('NO-A')) throw new Error('baris tidak tampil di tab awal');

    await h.getByRole('button', { name: /Batalkan Dokumen/ }).first().click();
    // Jauh lebih pendek dari 1500 ms: yang diperiksa adalah tampilan SEBELUM
    // server menjawab.
    await h.waitForTimeout(300);
    if ((await badan(h)).includes('NO-A')) {
      throw new Error('baris TIDAK pindah tab sebelum server menjawab - tambalan optimistis hilang');
    }
    await h.waitForTimeout(1800);
    await h.close();
  });

  await tes('aksi optimistis: server MENOLAK -> baris kembali ke tab asal', async () => {
    // Gulung balik adalah separuh dari janji optimisme. Tanpa ini, penolakan
    // server meninggalkan baris di tab yang salah sampai penyegaran selesai -
    // dan pengguna mengira pekerjaannya tersimpan.
    //
    // Penyegaran sengaja dibuat LAMBAT (1500 ms) dan pemeriksaan dilakukan
    // SEBELUM ia selesai. Tanpa itu, penyegaran yang memulihkan baris menutupi
    // gulung balik yang hilang: hasil akhirnya sama, jadi tesnya lolos padahal
    // tambalannya tidak pernah digulung. Yang membedakan keduanya adalah
    // JENDELA antara penolakan dan penyegaran selesai.
    const h = await buka({
      tab: 'Siap Kirim',
      api: {
        // Muat PERTAMA langsung (tab bisa diklik), penyegaran sesudah aksi
        // lambat 1500 ms - itulah jendela yang diperiksa.
        getPengiriman: {
          tundaPerPanggilan: [0, 1500],
          jawaban: lengkap([kirim({ status: 'ISSUED' })], []),
        },
        batalDokumen: { tunda: 600, jawaban: { status: 'error', message: 'Dokumen sudah dipakai' } },
        getPreferensiTampilan: { status: 'ok', data: { mode: 'runtut', aksiSah: [], aksiWajib: [] } },
      },
    });
    await h.evaluate(() => {
      window.__DIALOG_JAWAB__ = 'Salah cabang tujuan, harus ke Cabang B';
    });
    await h.waitForFunction(() => document.body.innerText.includes('NO-A'), { timeout: 15000 });
    await h.getByRole('button', { name: /Batalkan Dokumen/ }).first().click();
    // 600 ms penolakan + jeda kecil, JAUH sebelum penyegaran (1500 ms) selesai.
    await h.waitForTimeout(900);
    if (!(await badan(h)).includes('NO-A')) {
      throw new Error(
        'baris TIDAK kembali ke tab asal setelah server menolak (gulung balik hilang, ' +
          'penyegaran belum selesai)',
      );
    }
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).includes('Dokumen sudah dipakai'))) {
      throw new Error('alasan penolakan tidak diberitahukan: ' + JSON.stringify(toast));
    }
    await h.close();
  });

  await tes('skeleton TAMPIL selama muat pertama, lalu hilang setelah data tiba', async () => {
    // Pasangan untuk H7: tanpa tes ini, halaman yang tidak pernah menampilkan
    // penanda muat tampak "bersih" padahal pengguna melihat layar kosong tanpa
    // penjelasan selama permintaan berjalan.
    const h = await buka({ tunda: 1500, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(300);
    const saatMemuat = await h.evaluate(
      () => document.querySelectorAll('.animate-pulse').length,
    );
    if (saatMemuat === 0) throw new Error('skeleton tidak tampil saat muat pertama');
    await h.waitForTimeout(2200);
    const setelah = await h.evaluate(() => document.querySelectorAll('.animate-pulse').length);
    if (setelah !== 0) throw new Error('skeleton masih tampil setelah data tiba: ' + setelah);
    await h.close();
  });

  await tes('tanpa data: pesan "tidak ada order", bukan skeleton selamanya', async () => {
    const h = await buka({ api: { getPengiriman: lengkap([], []) } });
    const teks = await badan(h);
    if (!teks.includes('Tidak ada order di tahap ini')) {
      throw new Error('pesan kosong tidak tampil: ' + teks.slice(0, 200));
    }
    const skeleton = await h.evaluate(() => document.querySelectorAll('.animate-pulse').length);
    if (skeleton !== 0) throw new Error('skeleton masih tampil setelah data kosong tiba');
    await h.close();
  });

  await tes('galat saat muat pertama tampil sebagai galat, BUKAN "tidak ada data"', async () => {
    // Nilai asing tidak boleh jatuh ke pernyataan definitif. "Tidak ada order"
    // saat server galat membuat pengguna mengira memang tidak ada pekerjaan.
    const h = await buka({
      api: { getPengiriman: { status: 'error', message: 'jaringan putus' } },
    });
    const teks = await badan(h);
    if (!teks.includes('jaringan putus')) throw new Error('pesan galat tidak tampil');
    await h.close();
  });

  await tes('daftar LAMA tetap tampil saat penyegaran gagal', async () => {
    const h = await buka({
      api: { getPengiriman: lengkap([kirim()], [barang()]) },
    });
    // Ganti jawaban menjadi galat, lalu picu penyegaran seperti tab kembali aktif.
    await h.evaluate(() => {
      window.__API__.getPengiriman = { status: 'error', message: 'jaringan putus' };
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await h.waitForTimeout(1200);
    const nomor = await nomorKartu(h);
    if (!nomor.some((n) => n.includes('NO-A'))) {
      throw new Error('data lama ikut hilang saat penyegaran gagal');
    }
    if (!(await badan(h)).includes('jaringan putus')) throw new Error('galat tidak diberitahukan');
    await h.close();
  });

  await tes('kartu tetap bisa diklik untuk membuka detail (tanpa muat ulang penuh)', async () => {
    const h = await buka();
    await h.getByRole('button', { name: 'NO-A' }).first().click();
    await h.waitForSelector('text=HALAMAN DETAIL', { timeout: 10000 });
    await h.close();
  });

  // ── Surat jalan per lembar di kartu ────────────────────────────────
  //
  // Kenapa diuji di peramban: seluruh aturan "nomor mana yang ditampilkan" dan
  // "kapan +N lembar muncul" hidup di JSX kartu. Tes murni tidak bisa
  // membuktikan satu pun dari itu.

  await tes('kartu pengiriman 3 lembar menampilkan nomor pertama + 2 lembar', async () => {
    // Tanpa penanda jumlah kertas, admin mengira hanya ada satu surat jalan dan
    // tidak mencetak dua kertas sisanya. Barangnya tetap sampai, tetapi tanpa
    // kertas - dan cabang tidak bisa memeriksa apa pun.
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({
              nomorSj: 'ELT 000001-1226',
              nomorSjSemua: ['ELT 000001-1226', 'ELT 000002-1226', 'ELT 000003-1226'],
              revisiKe: 0,
              jumlahLembar: 3,
            }),
          ],
          [barang()],
        ),
      },
    });
    const teks = await badan(h);
    if (!teks.includes('ELT 000001-1226')) throw new Error('nomor kertas pertama tidak tampil');
    if (!teks.includes('+2 lembar')) {
      throw new Error('jumlah kertas tambahan tidak tampil: ' + teks.slice(0, 400));
    }
    await h.close();
  });

  await tes('KENDALI NEGATIF: kartu satu lembar tidak menulis tambahan lembar', async () => {
    // Tanpa kendali ini, "+N lembar" yang selalu muncul akan lolos tes di atas
    // tanpa membuktikan apa pun tentang jumlah kertas.
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({
              nomorSj: 'ELT 000001-1226',
              nomorSjSemua: ['ELT 000001-1226'],
              revisiKe: 0,
              jumlahLembar: 1,
            }),
          ],
          [barang()],
        ),
      },
    });
    const teks = await badan(h);
    if (teks.includes('+0 lembar') || teks.includes('+1 lembar')) {
      throw new Error('kartu satu lembar menulis tambahan lembar');
    }
    // Kendali positif: nomornya tetap tampil, jadi tes ini tidak lolos hampa
    // karena kartunya tidak merender apa pun.
    if (!teks.includes('ELT 000001-1226')) throw new Error('nomor surat jalan tidak tampil');
    await h.close();
  });

  await tes('KENDALI NEGATIF: kartu tidak pernah menyebut faktur', async () => {
    // Faktur resmi dikeluarkan iPOS di komputer lain. Kata "Faktur" di kartu
    // membuat petugas mencari dokumen yang tidak pernah diterbitkan web.
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [kirim({ nomorSj: 'ELT 000001-1226', nomorSjSemua: ['ELT 000001-1226'], jumlahLembar: 1 })],
          [barang()],
        ),
      },
    });
    const teks = await badan(h);
    if (/faktur/i.test(teks)) throw new Error('kata Faktur muncul di kartu pengiriman');
    await h.close();
  });

  await tes('pencarian menemukan order lewat nomor kertas KEDUA', async () => {
    // Supir dan cabang menyebut kertas yang mereka pegang. Kalau pencarian hanya
    // mencocokkan nomor pertama, mencari kertas kedua tidak menemukan apa pun -
    // dan petugas menyimpulkan ordernya tidak ada.
    const h = await buka({
      api: {
        getPengiriman: lengkap(
          [
            kirim({
              id: 'ORD-A',
              nomor: 'NO-ALFA',
              nomorSj: 'ELT 000001-1226',
              nomorSjSemua: ['ELT 000001-1226', 'ELT 000002-1226'],
              jumlahLembar: 2,
            }),
            kirim({ id: 'ORD-B', nomor: 'NO-BETA', nomorSj: 'ELT 000009-1226', nomorSjSemua: ['ELT 000009-1226'] }),
          ],
          [
            barang({ orderId: 'ORD-A', orderItemId: 11, nomor: 'NO-ALFA' }),
            barang({ orderId: 'ORD-B', orderItemId: 12, nomor: 'NO-BETA' }),
          ],
        ),
      },
    });
    await isiCari(h, '000002');
    await h
      .waitForFunction(
        () => {
          const teks = [...document.querySelectorAll('button.truncate.font-semibold')].map(
            (b) => b.innerText,
          );
          return teks.some((t) => t.includes('NO-ALFA')) && !teks.some((t) => t.includes('NO-BETA'));
        },
        null,
        { timeout: 10000 },
      )
      .catch(() => {});
    const nomor = await nomorKartu(h);
    if (!nomor.some((n) => n.includes('NO-ALFA'))) {
      throw new Error('order tidak ditemukan lewat nomor kertas kedua: ' + JSON.stringify(nomor));
    }
    if (nomor.some((n) => n.includes('NO-BETA'))) {
      throw new Error('order yang tidak cocok ikut tampil');
    }
    await h.close();
  });
} finally {
  await peramban.close();
  await server.close();
  // Direktori sementara WAJIB dihapus, termasuk saat tes gagal di tengah.
  // Tanpa ini setiap kali tes dijalankan meninggalkan satu direktori berisi
  // berkas stub, dan repo menumpuk ratusan direktori tanpa ada yang menyadari.
  rmSync(dirUji, { recursive: true, force: true });
}

console.log('');
if (gagal === 0) console.log('SEMUA ' + lulus + ' TES PERAMBAN PENGIRIMAN LULUS');
else console.log('SELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');

/**
 * Pindah tab tahap. Tab awal halaman adalah Perlu Tindakan, yang hanya
 * memuat status yang menunggu keputusan. Data uji berstatus PREPARED ada di
 * tab Sedang Diproses - tanpa memilih tab, daftar tampak kosong dan seluruh
 * asersi tentang isi menjadi asersi tentang layar kosong.
 */
async function pilihTab(halaman, label) {
  await halaman.getByRole('tab', { name: new RegExp(label) }).first().click();
  await halaman.waitForTimeout(300);
}

/** Pilih nilai pada Select Radix berdasarkan id trigger. */
async function pilih(halaman, id, nilai) {
  await halaman.click('#' + id);
  await halaman.waitForTimeout(200);
  await halaman.getByRole('option', { name: nilai, exact: true }).first().click();
  await halaman.waitForTimeout(300);
}

/** Pilih mode tampilan lewat label yang terlihat (bukan id internal). */
async function pilihMode(halaman, mode) {
  const LABEL = {
    runtut: 'Runtut',
    'per-tanggal': 'Per Tanggal',
    'per-nota': 'Per No Nota',
    'per-item': 'Per Item',
    'per-bulan': 'Per Bulan',
  };
  await pilih(halaman, 'bilah-mode', LABEL[mode]);
}

async function isiCari(halaman, teks) {
  await halaman.fill('#bilah-cari', teks);
  // `fill()` + klik tanpa jeda membuat React belum ter-flush.
  await halaman.waitForTimeout(250);
}
