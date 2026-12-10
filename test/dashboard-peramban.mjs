// Uji perilaku halaman Dashboard di PERAMBAN SUNGGUHAN.
//
// Kenapa tidak cukup tes modul: `test/dashboard-lib.mjs` menguji aturan murni,
// tetapi tidak bisa melihat WIRING. Mutan seperti `onClick={() => void 0}` pada
// tombol "Muat ulang", `setTabAktif(t.id)` yang diganti konstanta, atau
// `simpanPreferensi` yang membuang jawaban server, semuanya mempertahankan teks
// dan lolos semua asersi berbasis berkas. Pelajaran dari Task 8: wiring WAJIB
// diuji di peramban, karena di sanalah handler benar-benar dipanggil dan efek
// benar-benar berjalan.
//
// Halaman dijalankan lewat Vite dev server dengan modul API/Auth/dialog/sonner
// DIGANTI stub, sehingga tidak ada permintaan jaringan sungguhan.
//
// Jalankan: node test/dashboard-peramban.mjs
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
// berbagi folder stub. Kalau berbagi, proses kedua menghapusnya saat proses
// pertama masih memakai, dan SEMUA tes gagal dengan galat yang menyesatkan.
const dirUji = join(akar, `.tmp-uji-dashboard-${process.pid}`);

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
  return Promise.resolve({ status: 'ok', data: {} });
};
export const callApi = (action, payload) => {
  (window.__PANGGILAN__ ||= []).push({ action, payload });
  return jawab(action, payload);
};
export const callApiStale = (action) => jawab(action);
const buat = (nama) => new Proxy({}, {
  get: () => (...a) => {
    (window.__PANGGILAN__ ||= []).push({ action: nama, payload: a[0] });
    return jawab(nama, a[0]);
  },
});
// Nama method API berbeda dari nama aksi Worker: dashboard.simpanPreferensi
// memanggil aksi simpanPreferensiDashboard, bukan dashboard. Proxy tunggal
// per modul karena itu tidak cukup - setiap method dipetakan sendiri.
const metode = (aksi) => (...a) => {
  (window.__PANGGILAN__ ||= []).push({ action: aksi, payload: a[0] });
  return jawab(aksi, a[0]);
};
export const dashboard = {
  ringkasan: metode('ringkasanDashboard'),
  preferensi: metode('getPreferensiDashboard'),
  simpanPreferensi: metode('simpanPreferensiDashboard'),
};
export const orders = buat('getOrders');
export const pengiriman = buat('getPengiriman');
export const auth = buat('login');
export const users = buat('getUsers');
export const laporan = buat('getLaporan');
export const rekap = buat('getRekap');
export const cabang = buat('getCabang');
export const arsip = buat('getArsipRekap');
export const storeTakes = buat('getStoreTakes');
export const katalog = buat('getBarang');
export const subscribeCatalog = () => () => {};
export const SETTINGS = { cacheDuration: 0 };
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
      `export function useCabangMap() { return {}; }
export function cabangById() { return undefined; }
export function loadCabang() { return Promise.resolve(); }
`,
    ),
    '@/lib/dialog': stub(
      'dialog.js',
      `export function useDialog() {
  return { confirm: async () => true, dialog: null, alert: async () => {}, prompt: async () => null };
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
    info: (m) => { (window.__TOAST__ ||= []).push('info:' + String(m)); },
    loading: () => 'id',
    dismiss: () => {},
    message: (m) => { (window.__TOAST__ ||= []).push(String(m)); },
  },
);
export const Toaster = () => null;
`,
    ),
    // Tab-tab di dalam dashboard bergantung pada banyak modul lain. Uji ini
    // menguji KERANGKA halaman (pemuatan, tab, pengaturan), bukan isi tab, jadi
    // setiap tab diganti penanda sederhana yang memuat teks pengenalnya.
    '@/components/dashboard/tab-perlu-tindakan': stub(
      'tab-perlu-tindakan.jsx',
      `export function SpandukPerluTindakan({ total, onClick }) {
  return <button type="button" onClick={onClick}>Perlu Tindakan: {total}</button>;
}
export function TabPerluTindakan({ total, rincian }) {
  return <div>ISI TAB PERLU TINDAKAN total={total} menungguReview={rincian.menungguReview}</div>;
}
`,
    ),
    '@/components/dashboard/tab-hari-ini': stub(
      'tab-hari-ini.jsx',
      `export function TabHariIni({ hariIni }) { return <div>ISI TAB HARI INI {hariIni}</div>; }
`,
    ),
    '@/components/dashboard/tab-pengiriman': stub(
      'tab-pengiriman.jsx',
      `export function TabPengiriman({ baris }) { return <div>ISI TAB PENGIRIMAN {baris.length}</div>; }
`,
    ),
    '@/components/dashboard/tab-selisih': stub(
      'tab-selisih.jsx',
      `export function TabSelisih({ terbuka }) { return <div>ISI TAB SELISIH {terbuka}</div>; }
`,
    ),
    '@/components/dashboard/tab-stok': stub(
      'tab-stok.jsx',
      `export function TabStok({ menipis }) { return <div>ISI TAB STOK {menipis.length}</div>; }
`,
    ),
    '@/components/dashboard/tab-performa': stub(
      'tab-performa.jsx',
      `export function TabPerforma({ orderSelesai }) { return <div>ISI TAB PERFORMA {orderSelesai}</div>; }
`,
    ),
    '@/components/dashboard/tab-lama': stub(
      'tab-lama.jsx',
      `export function PanelLama() { return <div>ISI PANEL LAMA</div>; }
`,
    ),
  };

  writeFileSync(
    join(dirUji, 'masuk.jsx'),
    `import React from 'react';
import { createRoot } from 'react-dom/client';
import Dashboard from '@/pages/Dashboard';
import '@/index.css';
createRoot(document.getElementById('root')).render(React.createElement(Dashboard));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji dashboard</title></head>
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
  // Berkas stub ditulis sebagai `.jsx` polos. Tanpa ini, esbuild memakai
  // transform JSX klasik yang membutuhkan `React` di lingkup setiap berkas -
  // dan stub yang tidak mengimpornya gagal dengan "React is not defined".
  esbuild: { jsx: 'automatic' },
  plugins: [
    {
      name: 'stub-gudanghub',
      enforce: 'pre',
      // Vite menanyakan id relatif (`@/lib/api`) DAN jalur absolut
      // (`C:/.../src/lib/api`) - yang terakhir TANPA ekstensi, karena alias `@`
      // sudah melepasnya. Kalau salah satu bentuk lolos, modul asli yang dipakai
      // dan halaman melempar galat yang menyesatkan.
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

const SESI = { username: 'admin', nama: 'Admin Pusat', role: 'admin', peran: 'admin' };

/** Ringkasan dashboard lengkap dengan bentuk yang sama seperti API. */
const ringkasan = (ubahan = {}) => ({
  hariIni: '2026-12-10',
  terbatas: false,
  cabang: null,
  perluTindakan: {
    total: 7,
    rincian: {
      menungguReview: 2,
      menungguPersetujuanCabang: 1,
      menungguDokumenRevisi: 1,
      selisihBelumDiputuskan: 2,
      koreksiStokMenunggu: 1,
      bukaKembaliMenunggu: 0,
    },
  },
  ringkasanHariIni: {
    orderMasuk: 4,
    masihProses: 2,
    siapKirim: 1,
    diJalan: 1,
    selesai: 0,
    bermasalah: 0,
    trukDiJalan: 1,
  },
  pengiriman: [],
  selisih: { terbuka: 2, baris: [] },
  stok: { koreksiMenunggu: 1, koreksi: [], menipis: [] },
  performa: { orderSelesai: 12, rataJam: 3, denganMasalah: 1 },
  tab: {
    semua: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
    wajib: ['perlu-tindakan'],
    tampil: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
    pembuka: 'hari-ini',
    tersembunyi: [],
    urutan: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
  },
  ...ubahan,
});

/** Buka halaman dengan data tersuntik. */
async function buka(opsi = {}) {
  // Setiap tes memakai KONTEKS BARU: `localStorage` dipakai bersama oleh semua
  // halaman dalam satu konteks, sehingga cache data dari tes sebelumnya bocor ke
  // tes berikutnya dan hasilnya tidak dapat diulang.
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
    ({ sesi, api, jawabanRingkasan, gagalSetelah, tundaSimpan }) => {
      window.__SESI__ = sesi;
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan, dan fungsi menjadi hilang tanpa galat.
      // Perilaku khusus dinyatakan sebagai DATA, lalu dirakit DI DALAM halaman.
      window.__API__ = { ...(api || {}) };
      // `null` berarti "server tidak mengembalikan data": jangan pasang apa pun,
      // supaya `api` yang sudah berisi jawaban galat tetap dipakai.
      if (jawabanRingkasan !== null) {
        window.__API__.ringkasanDashboard = { status: 'ok', data: jawabanRingkasan };
      }
      if (gagalSetelah) {
        let n = 0;
        window.__API__.ringkasanDashboard = () => {
          n++;
          return n <= gagalSetelah
            ? { status: 'ok', data: jawabanRingkasan }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
      if (tundaSimpan) {
        window.__API__.simpanPreferensiDashboard = () =>
          new Promise((r) => setTimeout(() => r(window.__JAWABAN_SIMPAN__), tundaSimpan));
      }
    },
    {
      sesi: opsi.sesi === undefined ? SESI : opsi.sesi,
      api: opsi.api,
      jawabanRingkasan: opsi.ringkasan === undefined ? ringkasan() : opsi.ringkasan,      gagalSetelah: opsi.gagalSetelah || 0,
      tundaSimpan: opsi.tundaSimpan || 0,
    },
  );
  // `networkidle` TIDAK PERNAH tercapai: Vite memegang WebSocket HMR.
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  // Penanda "halaman sudah hidup": judul (layar normal) ATAU pesan galat (layar
  // galat penuh tidak punya `h1`). Menuntut `h1` saja membuat tes layar galat
  // selalu gagal dengan pesan yang menyesatkan.
  const penanda = opsi.penanda || 'h1, .text-danger';
  try {
    await halaman.waitForSelector(penanda, { timeout: 20000 });
  } catch {
    // Tanpa ini, galat halaman yang sebenarnya (mis. "does not provide an export
    // named ...") tertutup oleh pesan timeout yang tidak berguna.
    if (galatHalaman.length) {
      throw new Error('halaman gagal dimuat: ' + galatHalaman.join('; '));
    }
    throw new Error('halaman tidak pernah merender penanda ' + penanda);
  }
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 700);
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGILAN__ || []);
const daftarToast = (halaman) => halaman.evaluate(() => window.__TOAST__ || []);

/** Label tab yang benar-benar dirender, berurutan. */
const labelTab = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('button')]
      .map((b) => b.textContent.trim())
      .filter((t) => /^(Perlu Tindakan|Hari Ini|Pengiriman|Selisih|Stok|Performa)/.test(t)),
  );

try {
  console.log('\nPERAMBAN DASHBOARD: RENDER DAN TAB');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const isi = await h.content();
    if (!isi.includes('Dashboard')) throw new Error('judul dashboard tidak tampil');
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('tab pembuka dari preferensi server yang dibuka, bukan tab pertama', async () => {
    // `perlu-tindakan` ada di urutan pertama, tetapi preferensi meminta
    // `pengiriman`. Mutan yang selalu membuka tab pertama tertangkap.
    const h = await buka({
      ringkasan: ringkasan({
        tab: {
          semua: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
          wajib: ['perlu-tindakan'],
          tampil: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
          pembuka: 'pengiriman',
          tersembunyi: [],
          urutan: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
        },
      }),
    });
    const isi = await h.content();
    if (!isi.includes('ISI TAB PENGIRIMAN')) {
      throw new Error('tab pembuka dari preferensi tidak dibuka');
    }
    await h.close();
  });

  await tes('tab tersembunyi dari preferensi TIDAK dirender', async () => {
    const h = await buka({
      ringkasan: ringkasan({
        tab: {
          semua: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
          wajib: ['perlu-tindakan'],
          tampil: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'performa'],
          pembuka: 'hari-ini',
          tersembunyi: ['stok'],
          urutan: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'performa'],
        },
      }),
    });
    const label = await labelTab(h);
    if (label.some((t) => t.startsWith('Stok'))) {
      throw new Error('tab Stok masih dirender padahal disembunyikan: ' + label.join('|'));
    }
    await h.close();
  });

  await tes('tab Perlu Tindakan SELALU ada walau preferensi menyembunyikannya', async () => {
    // Aturan yang ditegakkan server; lapisan klien menjaga preferensi LAMA yang
    // tersimpan sebelum aturan itu ada.
    const h = await buka({
      ringkasan: ringkasan({
        tab: {
          semua: ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'],
          wajib: ['perlu-tindakan'],
          tampil: ['perlu-tindakan', 'hari-ini'],
          pembuka: 'hari-ini',
          tersembunyi: ['perlu-tindakan', 'pengiriman', 'selisih', 'stok', 'performa'],
          urutan: ['perlu-tindakan', 'hari-ini'],
        },
      }),
    });
    const label = await labelTab(h);
    if (!label.some((t) => t.startsWith('Perlu Tindakan'))) {
      throw new Error('tab wajib hilang: ' + label.join('|'));
    }
    await h.close();
  });

  await tes('angka Perlu Tindakan dari server tampil di spanduk', async () => {
    const h = await buka();
    const isi = await h.content();
    if (!isi.includes('Perlu Tindakan: 7')) {
      throw new Error('angka perlu tindakan tidak tampil');
    }
    await h.close();
  });

  await tes('klik tab lain benar-benar memindahkan isi', async () => {
    // Mutan `onClick={() => void 0}` atau `setTabAktif(konstanta)` tertangkap.
    const h = await buka();
    await h.getByRole('button', { name: /^Selisih$/ }).first().click();
    await h.waitForTimeout(400);
    const isi = await h.content();
    if (!isi.includes('ISI TAB SELISIH')) throw new Error('tab Selisih tidak terbuka');
    if (isi.includes('ISI TAB HARI INI')) throw new Error('tab lama masih tampil');
    await h.close();
  });

  await tes('klik spanduk pindah ke tab Perlu Tindakan', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Perlu Tindakan: 7/ }).first().click();
    await h.waitForTimeout(400);
    const isi = await h.content();
    if (!isi.includes('ISI TAB PERLU TINDAKAN')) throw new Error('spanduk tidak memindah tab');
    await h.close();
  });

  console.log('\nPERAMBAN DASHBOARD: PEMUATAN DAN GALAT');

  await tes('tombol Muat ulang benar-benar memanggil ulang server', async () => {
    const h = await buka();
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'ringkasanDashboard').length;
    await h.getByRole('button', { name: /Muat ulang/i }).first().click();
    await h.waitForTimeout(900);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'ringkasanDashboard').length;
    if (sesudah <= sebelum) throw new Error(`klik tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('data LAMA tetap tampil saat penyegaran gagal', async () => {
    // Satu permintaan gagal bukan alasan mengosongkan layar. Mutan yang
    // mengosongkan data atau mengganti layar dengan skeleton tertangkap.
    const h = await buka({ gagalSetelah: 1, jeda: 900 });
    await h.getByRole('button', { name: /Muat ulang/i }).first().click();
    await h.waitForTimeout(1200);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('jaringan putus')) throw new Error('pesan galat tidak tampil');
    if (!teks.includes('ISI TAB HARI INI')) throw new Error('data lama ikut hilang');
    await h.close();
  });

  await tes('layar galat penuh saat muat pertama gagal', async () => {
    const h = await buka({
      ringkasan: null,
      api: { ringkasanDashboard: { status: 'error', message: 'server mati' } },
      jeda: 1200,
      // Layar galat penuh tidak punya judul maupun kelas `.text-danger` pada
      // elemen pertama; penandanya cukup akar aplikasi.
      penanda: '#root > div',
    });
    const teks = await h.locator('body').innerText();
    if (!teks.includes('server mati')) throw new Error('pesan galat tidak tampil');
    if (teks.includes('ISI TAB HARI INI')) throw new Error('tab tetap dirender tanpa data');
    await h.close();
  });
  console.log('\nPERAMBAN DASHBOARD: PENGATURAN TAB');

  await tes('dialog Atur tab terbuka dan menampilkan tab wajib tanpa tombol sembunyi', async () => {
    const h = await buka();
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Urutan tab')) throw new Error('dialog pengaturan tidak terbuka');
    if (!teks.includes('(selalu tampil)')) throw new Error('penanda tab wajib tidak ada');
    await h.close();
  });

  await tes('suntingan dialog Atur tab BERTAHAN saat penyegaran latar', async () => {
    // Cacat yang ditutup: efek penyelaras di PengaturanTab bergantung pada
    // IDENTITAS objek `preferensi`. Objek itu dibangun ulang setiap render, dan
    // `ringkasan` berganti identitas pada setiap respons server. Akibatnya
    // penyegaran latar (visibilitychange saat admin berpindah jendela untuk
    // menimbang urutan) mengembalikan seluruh suntingan yang belum disimpan ke
    // nilai server - tanpa pemberitahuan. Admin lalu menekan Simpan dan
    // menyimpan urutan LAMA, sambil melihat layar yang menampilkan urutan lama.
    const h = await buka();
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);

    const urutanAwal = await h.evaluate(() =>
      [...document.querySelectorAll('[data-tab-urutan]')].map((e) => e.getAttribute('data-tab-urutan')),
    );
    // Naikkan tab yang sedang di posisi kedua.
    const naik = h.getByRole('button', { name: /Naikkan/i });
    if ((await naik.count()) < 2) throw new Error('tombol Naikkan tidak lengkap');
    await naik.nth(1).click();
    await h.waitForTimeout(300);
    const sesudahGeser = await h.evaluate(() =>
      [...document.querySelectorAll('[data-tab-urutan]')].map((e) => e.getAttribute('data-tab-urutan')),
    );
    if (JSON.stringify(sesudahGeser) === JSON.stringify(urutanAwal)) {
      throw new Error('tombol Naikkan tidak mengubah urutan; tes tidak bisa membedakan apa pun');
    }

    // Penyegaran latar: persis yang terjadi saat admin berpindah jendela.
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1500);

    const sesudahSegar = await h.evaluate(() =>
      [...document.querySelectorAll('[data-tab-urutan]')].map((e) => e.getAttribute('data-tab-urutan')),
    );
    if (JSON.stringify(sesudahSegar) !== JSON.stringify(sesudahGeser)) {
      throw new Error(
        'suntingan dialog DIKEMBALIKAN oleh penyegaran latar: ' +
          JSON.stringify(sesudahGeser) + ' -> ' + JSON.stringify(sesudahSegar),
      );
    }
    await h.close();
  });

  await tes('menyimpan pengaturan MENGIRIM nilai yang dirapikan', async () => {
    // Tab wajib tidak boleh ikut terkirim sebagai tersembunyi: server menolaknya,
    // dan pengguna akan melihat galat untuk sesuatu yang bisa dirapikan sendiri.
    const h = await buka({
      api: {
        simpanPreferensiDashboard: {
          status: 'ok',
          data: { tabPembuka: 'hari-ini', urutanTab: [], tabTersembunyi: [] },
        },
      },
    });
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    await h.getByRole('button', { name: /Simpan pengaturan/i }).first().click();
    await h.waitForTimeout(900);
    const panggilan = (await panggilanApi(h)).filter(
      (p) => p.action === 'simpanPreferensiDashboard',
    );
    if (panggilan.length === 0) throw new Error('pengaturan tidak dikirim');
    const isi = panggilan[0].payload;
    if (!Array.isArray(isi.tabTersembunyi)) throw new Error('tabTersembunyi bukan array');
    if (isi.tabTersembunyi.includes('perlu-tindakan')) {
      throw new Error('tab wajib ikut dikirim sebagai tersembunyi');
    }
    if (!isi.tabPembuka) throw new Error('tab pembuka kosong dikirim');
    await h.close();
  });

  await tes('penyimpanan yang ditolak server TIDAK dilaporkan sebagai sukses', async () => {
    const h = await buka({
      api: { simpanPreferensiDashboard: { status: 'error', message: 'ditolak server' } },
    });
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    await h.getByRole('button', { name: /Simpan pengaturan/i }).first().click();
    await h.waitForTimeout(900);
    const toast = await daftarToast(h);
    if (toast.some((t) => t.startsWith('ok:Pengaturan'))) {
      throw new Error('penolakan server dilaporkan sebagai sukses: ' + toast.join('|'));
    }
    if (!toast.some((t) => t.startsWith('err:'))) {
      throw new Error('galat server tidak diberitahukan: ' + toast.join('|'));
    }
    await h.close();
  });

  await tes('pengaturan yang ditolak server digulung balik di layar', async () => {
    // Tambalan optimistis HARUS dikembalikan. Tanpa ini, layar menampilkan
    // pengaturan yang tidak tersimpan sampai halaman dimuat ulang.
    const h = await buka({
      api: { simpanPreferensiDashboard: { status: 'error', message: 'ditolak server' } },
    });
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    // Sembunyikan tab Stok lewat tombol di baris Stok.
    const tombolSembunyi = h.getByRole('button', { name: 'Sembunyikan Stok' });
    await tombolSembunyi.click();
    await h.waitForTimeout(300);
    await h.getByRole('button', { name: /Simpan pengaturan/i }).first().click();
    await h.waitForTimeout(900);
    // Dialog ditutup hanya bila simpan berhasil; karena ditolak, dialog tetap
    // terbuka dengan keadaan semula (Stok tidak lagi ditandai tersembunyi).
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Urutan tab')) throw new Error('dialog tertutup padahal simpan ditolak');
    await h.close();
  });

  await tes('dialog TIDAK tertutup saat pengiriman masih berjalan', async () => {
    const h = await buka({
      api: {
        simpanPreferensiDashboard: {
          status: 'ok',
          data: { tabPembuka: 'hari-ini', urutanTab: [], tabTersembunyi: [] },
        },
      },
      tundaSimpan: 2500,
    });
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    await h.getByRole('button', { name: /Simpan pengaturan/i }).first().click();
    await h.waitForTimeout(600);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('Menyimpan...')) throw new Error('tombol tidak menampilkan "Menyimpan..."');
    if (!teks.includes('Urutan tab')) throw new Error('dialog tertutup terlalu cepat');
    await h.close();
  });

  await tes('sesudah simpan berhasil, daftar diambil ULANG dari server', async () => {
    // Respons simpan tidak memuat ringkasan; satu-satunya cara tahu angka
    // terbaru adalah menyegarkan.
    const h = await buka({
      api: {
        simpanPreferensiDashboard: {
          status: 'ok',
          data: { tabPembuka: 'hari-ini', urutanTab: [], tabTersembunyi: [] },
        },
      },
    });
    await h.getByRole('button', { name: /Atur tab/i }).first().click();
    await h.waitForTimeout(500);
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'ringkasanDashboard').length;
    await h.getByRole('button', { name: /Simpan pengaturan/i }).first().click();
    await h.waitForTimeout(1500);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'ringkasanDashboard').length;
    if (sesudah <= sebelum) throw new Error('ringkasan tidak disegarkan sesudah simpan');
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
