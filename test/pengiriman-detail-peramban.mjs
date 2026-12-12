// Uji WIRING halaman DETAIL pengiriman di PERAMBAN SUNGGUHAN.
//
// Kenapa berkas ini ada: cacat "revisi 2 tidak pernah bisa terbit" lolos ke
// produksi walaupun `ruteTerbitkan` dan `bolehSelesaikan` sudah diuji sebagai
// fungsi murni. Sebabnya, tes murni hanya membuktikan ATURANNYA benar; ia tidak
// bisa membuktikan bahwa halaman benar-benar MEMAKAI aturan itu. Halaman yang
// mengabaikan `ruteTerbitkan` lalu memanggil `terbitkan` untuk status PROBLEM
// akan lolos seluruh tes murni sambil tetap merusak data di produksi.
//
// Yang dibuktikan di sini, dengan komponen NYATA (bukan tiruan):
//
//   1. Order PROBLEM menampilkan tombol terbitkan dan tombol selesaikan.
//   2. Menekan terbitkan memanggil rute `terbitkanRevisi` - dan `terbitkan`
//      TIDAK PERNAH dipanggil. Ini kendali negatifnya: salah rute tidak
//      memunculkan galat apa pun, dokumennya hanya terbit di jalur yang salah.
//   3. Order PREPARED memakai rute `terbitkan` biasa, sehingga tes ini tidak
//      bisa lolos hanya karena semua status memakai rute yang sama.
//   4. Order ISSUED tidak menampilkan kedua tombol itu (kendali negatif).
//   5. Penolakan server saat menutup order DITAMPILKAN sebagai pesan galat dan
//      status TIDAK berpindah sendiri.
//   6. Tidak ada muat ulang halaman penuh sesudah aksi.
//
// Halaman dijalankan lewat Vite dev server dengan modul API/Auth/cabang-store/
// dialog/sonner DIGANTI stub, sehingga tidak ada permintaan jaringan sungguhan.
//
// Jalankan: node test/pengiriman-detail-peramban.mjs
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
const dirUji = join(akar, `.tmp-uji-detail-${process.pid}`);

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
const panggil = (action, muatan) => {
  (window.__PANGGILAN__ ||= []).push({ action, muatan });
};
const jawab = (nama) => {
  const peta = window.__API__ || {};
  const nilai = peta[nama];
  if (typeof nilai === 'function') return nilai();
  if (nilai !== undefined) return Promise.resolve(klona(nilai));
  return Promise.resolve({ status: 'ok', data: null });
};
export const pengiriman = {
  detail: (orderId) => {
    panggil('getPengirimanDetail', { orderId });
    return jawab('getPengirimanDetail');
  },
  terbitkan: (orderId, data) => {
    panggil('terbitkan', { orderId, data });
    return jawab('terbitkan');
  },
  terbitkanRevisi: (orderId, data) => {
    panggil('terbitkanRevisi', { orderId, data });
    return jawab('terbitkanRevisi');
  },
  batalDokumen: (orderId, alasan) => {
    panggil('batalDokumen', { orderId, alasan });
    return jawab('batalDokumen');
  },
  selesaikan: (orderId) => {
    panggil('selesaikan', { orderId });
    return jawab('selesaikan');
  },
  pulihkanQr: (orderId) => {
    panggil('pulihkanQr', { orderId });
    return jawab('pulihkanQr');
  },
  bukaKembali: (orderId, alasan) => {
    panggil('bukaKembali', { orderId, alasan });
    return jawab('bukaKembali');
  },
  putuskanBukaKembali: (orderId, id, setuju, isi) => {
    panggil('putuskanBukaKembali', { orderId, id, setuju, isi });
    return jawab('putuskanBukaKembali');
  },
};
export const callApi = (action, payload) => {
  panggil(action, payload);
  return jawab(action);
};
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
  const confirm = async () => (window.__DIALOG_KONFIRMASI__ ?? true);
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
import PengirimanDetail from '@/pages/PengirimanDetail';
createRoot(document.getElementById('root')).render(
  React.createElement(
    MemoryRouter,
    { initialEntries: ['/pengiriman/ORD-P'] },
    React.createElement(
      Routes,
      null,
      React.createElement(Route, {
        path: '/pengiriman/:orderId',
        element: React.createElement(PengirimanDetail),
      }),
      React.createElement(Route, {
        path: '/pengiriman',
        element: React.createElement('div', null, 'DAFTAR PENGIRIMAN'),
      }),
    ),
  ),
);
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji detail pengiriman</title></head>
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
const SESI_CABANG = { username: 'spv', nama: 'SPV Cabang', role: 'cabang', peran: 'cabang', cabangId: 'CB004' };

/**
 * Bentuk `getPengirimanDetail` yang SAMA dengan produksi.
 *
 * Dua hal di sini meniru kenyataan dan gampang salah kalau dikarang:
 *
 *  - `pengiriman.dokumen` TIDAK ada. Di produksi dokumen selalu berada di
 *    `revisi[]`, dan `pengiriman.dokumen` selalu null. Fixture yang menaruh
 *    dokumen di `pengiriman` akan membuat halaman tampak benar padahal di
 *    produksi tidak menemukan apa pun.
 *  - `gembok` dihitung server, jadi fixture mengisinya apa adanya.
 */
const detail = (ubahan = {}) => ({
  item: [
    {
      id: 11,
      kodeBarang: 'BK-1',
      nama: 'Kursi Lipat',
      qty: 4,
      satuan: 'PCS',
      harga: 100000,
      subtotal: 400000,
      originalQty: null,
      reason: '',
      catatan: '',
    },
  ],
  laporan: [],
  pengiriman: {
    id: 1,
    truk: 'Colt Diesel',
    plat: 'DD 1 XY',
    supir: 'Budi',
    jumlahKoli: 3,
    checker: 'checker1',
    penerima: 'Ani',
    catatan: '',
  },
  revisi: [
    {
      id: 7,
      revisiKe: 1,
      nomorSj: 'SJ-20261211-CB004-R1',
      nomorFaktur: 'FK-20261211-CB004-R1',
      status: 'BATAL',
      alasanBatal: 'Barang kurang satu unit',
      dibatalkanOleh: 'admin',
      dibatalkanAt: '2026-12-12T02:00:00Z',
      diterbitkanOleh: 'admin',
      createdAt: '2026-12-11T02:00:00Z',
      pemeriksaan: [],
      jumlahTemuan: 0,
    },
  ],
  cekChecker: [],
  cekPenerima: [],
  koreksiStok: [],
  bukaKembali: [],
  qr: null,
  foto: [],
  ttd: [],
  timeline: [],
  ...ubahan,
  // `order` dan `gembok` DIGABUNG, bukan diganti.
  //
  // `...ubahan` di atas menyalin kunci apa adanya, jadi `{ order: { status } }`
  // akan MENGHAPUS `id`, `nomor`, dan `tanggal` - lalu halaman jatuh saat
  // memformat tanggal, dan kegagalannya muncul sebagai "tidak pernah merender
  // h1", bukan sebagai fixture yang salah. Fixture yang bentuknya tidak
  // menyerupai data produksi adalah cacat, bukan kemudahan.
  order: {
    id: 'ORD-P',
    nomor: 'NO-P',
    cabangId: 'CB004',
    tanggal: '2026-12-08T03:00:00Z',
    catatan: '',
    status: 'PROBLEM',
    diprosesOleh: 'admin',
    ...(ubahan.order || {}),
  },
  gembok: {
    berikutnya: ['COMPLETED'],
    syaratKurang: [
      'Dokumen aktif masih dokumen LAMA dari sebelum order dibuka kembali. Terbitkan revisi baru sebagai penggantinya sebelum menutup order.',
    ],
    ...(ubahan.gembok || {}),
  },
});

/**
 * Bungkus fixture sebagai jawaban API yang SAH.
 *
 * `useResource` hanya menganggap sukses bila `status === 'ok'`, dan datanya
 * dibaca dari `data`. Menyerahkan objek detail langsung membuat halaman jatuh
 * ke cabang galat - dan galat itu tidak menampilkan `h1`, sehingga setiap tes
 * di berkas ini akan gagal dengan pesan "tidak pernah merender h1" tanpa
 * menjelaskan sebabnya.
 */
const jawabanDetail = (ubahan = {}) => ({ status: 'ok', data: detail(ubahan) });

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
    ({ sesi, api }) => {
      window.__SESI__ = sesi;
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan dan fungsi menjadi hilang TANPA galat.
      // Kegagalan dinyatakan sebagai DATA lalu dirakit DI DALAM halaman.
      window.__API__ = {};
      for (const [kunci, nilai] of Object.entries(api || {})) {
        if (nilai && typeof nilai === 'object' && nilai.gagal) {
          const pesan = String(nilai.gagal);
          window.__API__[kunci] = () => Promise.reject(new Error(pesan));
        } else {
          window.__API__[kunci] = nilai;
        }
      }
    },
    { sesi: opsi.sesi === undefined ? SESI_ADMIN : opsi.sesi, api: opsi.api || {} },
  );

  // `networkidle` TIDAK PERNAH tercapai: Vite memegang WebSocket HMR.
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  try {
    await halaman.waitForSelector('h1', { timeout: 20000 });
  } catch {
    if (galatHalaman.length) throw new Error('halaman gagal dimuat: ' + galatHalaman.join('; '));
    throw new Error('halaman tidak pernah merender h1');
  }
  await halaman.waitForTimeout(opsi.jeda ?? 500);
  // Penanda "halaman ini belum pernah dimuat ulang". Aksi yang memicu muat ulang
  // penuh akan menghapusnya, sehingga tes bisa membuktikan tidak ada F5.
  await halaman.evaluate(() => {
    window.__BELUM_MUAT_ULANG__ = true;
  });
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilan = (h) => h.evaluate(() => window.__PANGGILAN__ || []);
const namaAksi = async (h) => (await panggilan(h)).map((p) => p.action);
const badan = (h) => h.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
const adaTombol = async (h, nama) => (await h.getByRole('button', { name: nama }).count()) > 0;

/** Buka panel form truk pada status yang menawarkan penerbitan. */
async function bukaFormTerbit(h) {
  const tombol = h.getByRole('button', { name: /^Terbitkan Dokumen/ }).first();
  if ((await tombol.count()) === 0) throw new Error('tombol terbitkan tidak ada');
  await tombol.click();
  await h.waitForSelector('input[placeholder="Nama truk"]', { timeout: 10000 });
}

try {
  console.log('\nPERAMBAN DETAIL PENGIRIMAN: JALAN KELUAR DARI STATUS BERMASALAH');

  await tes('halaman detail benar-benar dirender tanpa galat', async () => {
    const h = await buka({ api: { getPengirimanDetail: jawabanDetail() } });
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    const teks = await badan(h);
    if (!teks.includes('NO-P')) throw new Error('nomor order tidak tampil: ' + teks.slice(0, 200));
    if (!teks.includes('Bermasalah')) throw new Error('status tidak tampil sebagai Bermasalah');
    await h.close();
  });

  await tes('order PROBLEM menampilkan tombol terbitkan DAN tombol selesaikan', async () => {
    // Dua-duanya wajib ada. Tanpa tombol terbitkan, revisi 2 mustahil terbit;
    // tanpa tombol selesaikan, order yang sudah diperbaiki tidak bisa ditutup
    // lagi dan tertahan selamanya di layar.
    const h = await buka({ api: { getPengirimanDetail: jawabanDetail() } });
    if (!(await adaTombol(h, 'Terbitkan Dokumen Revisi Pengganti'))) {
      throw new Error('tombol terbitkan revisi pengganti TIDAK ada pada status PROBLEM');
    }
    if (!(await adaTombol(h, 'Selesaikan Pengiriman'))) {
      throw new Error('tombol selesaikan TIDAK ada pada status PROBLEM');
    }
    await h.close();
  });

  await tes('membuka form terbit TIDAK memanggil API apa pun', async () => {
    // Kendali: kalau membuka panel saja sudah mengirim permintaan, asersi
    // "rute yang dipanggil benar" di tes berikutnya tidak bisa dipercaya.
    const h = await buka({ api: { getPengirimanDetail: jawabanDetail() } });
    const sebelum = await namaAksi(h);
    await bukaFormTerbit(h);
    const sesudah = await namaAksi(h);
    if (sesudah.length !== sebelum.length) {
      throw new Error('membuka form memanggil API: ' + JSON.stringify(sesudah.slice(sebelum.length)));
    }
    await h.close();
  });

  await tes('INTI: PROBLEM memanggil terbitkanRevisi, dan terbitkan TIDAK PERNAH dipanggil', async () => {
    // Inilah cacat yang lolos ke produksi. Salah rute TIDAK memunculkan galat
    // apa pun: `terbitkan` pada order PROBLEM akan memindahkan status ke ISSUED
    // dan memaksa seluruh rantai diulang untuk barang yang sudah ada di cabang.
    const h = await buka({
      api: {
        getPengirimanDetail: jawabanDetail(),
        terbitkanRevisi: {
          status: 'ok',
          data: null,
          dokumen: { revisiKe: 2, nomorSj: 'SJ-20261212-CB004-R2' },
        },
      },
    });
    await bukaFormTerbit(h);
    await h.getByRole('button', { name: 'Terbitkan', exact: true }).click();
    await h
      .waitForFunction(() => (window.__PANGGILAN__ || []).some((p) => p.action === 'terbitkanRevisi'), null, {
        timeout: 15000,
      })
      .catch(() => {});
    const aksi = await namaAksi(h);
    if (!aksi.includes('terbitkanRevisi')) {
      throw new Error('rute terbitkanRevisi TIDAK dipanggil; yang dipanggil: ' + JSON.stringify(aksi));
    }
    if (aksi.includes('terbitkan')) {
      throw new Error('rute `terbitkan` IKUT dipanggil untuk status PROBLEM: ' + JSON.stringify(aksi));
    }
    // Nomor surat jalan revisi baru HANYA diketahui server, jadi layar wajib
    // memuat ulang detailnya. Tanpa ini admin melihat toast sukses tetapi nomor
    // dokumennya tetap yang lama - dan ia bisa mencetak kertas yang sudah batal.
    const muatDetail = aksi.filter((a) => a === 'getPengirimanDetail').length;
    if (muatDetail < 2) {
      throw new Error(
        'detail TIDAK disegarkan sesudah terbit (' + muatDetail + ' muat): ' + JSON.stringify(aksi),
      );
    }
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => String(t).startsWith('ok:'))) {
      throw new Error('tidak ada pesan sukses: ' + JSON.stringify(toast));
    }
    await h.close();
  });

  await tes('KENDALI NEGATIF: order PREPARED memakai rute terbitkan biasa', async () => {
    // Tanpa tes ini, "PROBLEM memanggil terbitkanRevisi" bisa lolos hanya karena
    // SEMUA status memanggil rute yang sama.
    const h = await buka({
      api: {
        getPengirimanDetail: jawabanDetail({
          order: { status: 'PREPARED' },
          gembok: { berikutnya: ['ISSUED'], syaratKurang: [] },
        }),
        terbitkan: { status: 'ok', data: null, dokumen: { revisiKe: 1 } },
      },
    });
    if (!(await adaTombol(h, 'Terbitkan Dokumen'))) {
      throw new Error('tombol "Terbitkan Dokumen" tidak ada pada status PREPARED');
    }
    await bukaFormTerbit(h);
    await h.getByRole('button', { name: 'Terbitkan', exact: true }).click();
    await h
      .waitForFunction(() => (window.__PANGGILAN__ || []).some((p) => p.action === 'terbitkan'), null, {
        timeout: 15000,
      })
      .catch(() => {});
    const aksi = await namaAksi(h);
    if (!aksi.includes('terbitkan')) {
      throw new Error('rute `terbitkan` TIDAK dipanggil untuk PREPARED: ' + JSON.stringify(aksi));
    }
    if (aksi.includes('terbitkanRevisi')) {
      throw new Error('rute `terbitkanRevisi` dipanggil untuk PREPARED: ' + JSON.stringify(aksi));
    }
    await h.close();
  });

  await tes('KENDALI NEGATIF: order ISSUED tidak menampilkan kedua tombol itu', async () => {
    const h = await buka({
      api: {
        getPengirimanDetail: jawabanDetail({
          order: { status: 'ISSUED' },
          gembok: { berikutnya: ['CHECKED'], syaratKurang: [] },
          qr: { token: 'tok', expiresAt: '2026-12-15T00:00:00Z', cabangTujuan: 'CB004' },
        }),
      },
    });
    if (await adaTombol(h, 'Terbitkan Dokumen Revisi Pengganti')) {
      throw new Error('tombol terbitkan revisi muncul pada status ISSUED');
    }
    if (await adaTombol(h, 'Selesaikan Pengiriman')) {
      throw new Error('tombol selesaikan muncul pada status ISSUED');
    }
    await h.close();
  });

  await tes('KENDALI NEGATIF: cabang TIDAK boleh menerbitkan dokumen', async () => {
    const h = await buka({
      sesi: SESI_CABANG,
      api: { getPengirimanDetail: jawabanDetail() },
    });
    if (await adaTombol(h, 'Terbitkan Dokumen Revisi Pengganti')) {
      throw new Error('cabang melihat tombol terbitkan - hanya admin yang boleh');
    }
    if (await adaTombol(h, 'Selesaikan Pengiriman')) {
      throw new Error('cabang melihat tombol selesaikan - hanya admin yang boleh');
    }
    await h.close();
  });

  await tes('penolakan server saat menutup order DITAMPILKAN, status TIDAK berpindah sendiri', async () => {
    // Gembok server menolak penutupan sebelum revisi baru terbit. Layar harus
    // mengatakan itu, dan TIDAK boleh menampilkan order seolah sudah selesai.
    const h = await buka({
      api: {
        getPengirimanDetail: jawabanDetail(),
        selesaikan: {
          gagal:
            'Dokumen aktif masih dokumen LAMA dari sebelum order dibuka kembali. Terbitkan revisi baru sebagai penggantinya sebelum menutup order.',
        },
      },
    });
    await h.getByRole('button', { name: 'Selesaikan Pengiriman' }).click();
    await h
      .waitForFunction(() => (window.__TOAST__ || []).some((t) => String(t).startsWith('err:')), null, {
        timeout: 15000,
      })
      .catch(() => {});
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    const pesan = toast.find((t) => String(t).startsWith('err:'));
    if (!pesan) throw new Error('penolakan server TIDAK diberitahukan: ' + JSON.stringify(toast));
    if (!String(pesan).includes('revisi baru')) {
      throw new Error('pesan galat tidak menyebut sebabnya: ' + pesan);
    }
    const teks = await badan(h);
    if (!teks.includes('Bermasalah')) {
      throw new Error('status berpindah padahal server menolak: ' + teks.slice(0, 300));
    }
    if (teks.includes('Selesai') && !teks.includes('Bermasalah')) {
      throw new Error('order tampak selesai padahal penutupan ditolak');
    }
    await h.close();
  });

  await tes('aksi TIDAK memicu muat ulang halaman penuh', async () => {
    const h = await buka({
      api: {
        getPengirimanDetail: jawabanDetail(),
        selesaikan: { status: 'ok', data: null },
      },
    });
    await h.getByRole('button', { name: 'Selesaikan Pengiriman' }).click();
    await h
      .waitForFunction(() => (window.__TOAST__ || []).some((t) => String(t).startsWith('ok:')), null, {
        timeout: 15000,
      })
      .catch(() => {});
    const masih = await h.evaluate(() => window.__BELUM_MUAT_ULANG__ === true);
    if (!masih) throw new Error('halaman dimuat ulang penuh sesudah aksi');
    await h.close();
  });
} finally {
  await peramban.close().catch(() => {});
  await server.close().catch(() => {});
  rmSync(dirUji, { recursive: true, force: true });
}

console.log(
  gagal === 0
    ? `\nSEMUA ${lulus} TES PERAMBAN DETAIL PENGIRIMAN LULUS`
    : `\nSELESAI: ${lulus} lulus, ${gagal} GAGAL`,
);
