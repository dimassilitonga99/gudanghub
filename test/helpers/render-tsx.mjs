// Merender komponen halaman React ke HTML di Node, tanpa peramban.
//
// Kenapa ini ada: tes halaman yang hanya membaca berkas lalu `includes(...)`
// TIDAK menguji perilaku apa pun. Di review Task 8 terbukti `test/picker.mjs`
// tetap hijau meski badan `Picker.tsx` diganti teks yang bukan TSX sah. Asersi
// substring juga meloloskan mutan yang mempertahankan teks tetapi membuang
// hasilnya (`void f(...); return x;`).
//
// Harness ini mem-bundle komponen dengan esbuild (sudah ada lewat Vite) dan
// merendernya dengan `react-dom/server`. Modul yang butuh peramban atau
// jaringan DIGANTI stub lewat plugin `onResolve`, sehingga render tidak
// menyentuh fetch, localStorage asli, atau provider React.
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Folder kerja HARUS di dalam proyek: bundle yang dihasilkan memakai impor
// `react` apa adanya (external), dan impor itu baru bisa menemukan
// `node_modules/react` bila berkasnya berada di bawah akar proyek. Kalau
// diletakkan di folder temp OS, impor gagal - atau lebih buruk, React ikut
// di-bundle sehingga ada DUA salinan React dan setiap hook melempar
// "Invalid hook call".
const akarProyek = resolve(process.cwd());
const dir = mkdtempSync(join(akarProyek, '.tmp-render-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

/**
 * Modul yang diganti stub, beserta nama ekspornya.
 *
 * Stub dibuat sebagai berkas .mjs di folder sementara supaya tidak ada berkas
 * uji tambahan di src/. Setiap stub membaca `globalThis.__STUB__` sehingga tes
 * bisa mengatur jawabannya per render.
 */
const STUB = {
  'sonner': `export const toast = Object.assign(
    (m) => { (globalThis.__TOAST__ ||= []).push(String(m)); },
    {
      success: (m) => { (globalThis.__TOAST__ ||= []).push('ok:' + String(m)); },
      error: (m) => { (globalThis.__TOAST__ ||= []).push('err:' + String(m)); },
      warning: (m) => { (globalThis.__TOAST__ ||= []).push('warn:' + String(m)); },
      info: (m) => { (globalThis.__TOAST__ ||= []).push('info:' + String(m)); },
      loading: () => 'id',
      dismiss: () => {},
      message: (m) => { (globalThis.__TOAST__ ||= []).push(String(m)); },
    },
  );
  export const Toaster = () => null;`,
  '@/context/AuthContext': `export function useAuth() {
    return { session: globalThis.__STUB__?.session ?? null, login: async () => {}, logout: () => {} };
  }
  export function AuthProvider({ children }) { return children; }`,
  '@/lib/cabang-store': `export function useCabangMap() {
    return globalThis.__STUB__?.cabangMap ?? {};
  }
  export function cabangById(map, id) {
    const k = String(id ?? '').trim().toUpperCase();
    return k && map ? map[k] : undefined;
  }
  export function loadCabang() { return Promise.resolve(); }`,
  '@/lib/dialog': `export function useDialog() {
    return {
      confirm: async () => globalThis.__STUB__?.konfirmasi !== false,
      dialog: null,
      alert: async () => {},
      prompt: async () => null,
    };
  }`,
  // Cache data DIGANTI penyimpanan dalam memori. Alasannya bukan kemalasan:
  // `renderToStaticMarkup` tidak menjalankan efek, jadi tanpa semaian awal
  // setiap render hanya melihat keadaan "belum ada data" dan tes tidak bisa
  // memeriksa tampilan daftar sama sekali. Implementasi cache sendiri sudah
  // diuji `test/data-cache.mjs`; yang diuji di sini adalah halamannya.
  '@/lib/data-cache': `const toko = (globalThis.__CACHE__ ||= new Map());
  export const KUNCI = new Proxy({}, { get: (_, p) => String(p) });
  export function baca(kunci) {
    if (!toko.has(kunci)) toko.set(kunci, { data: undefined, galat: '', menyegarkan: false, versi: 0 });
    return toko.get(kunci);
  }
  export function tulis(kunci, data) {
    const e = baca(kunci);
    const baru = { ...e, data, versi: e.versi + 1 };
    toko.set(kunci, baru);
    return baru;
  }
  export function catatGalat(kunci, galat) {
    const e = baca(kunci);
    toko.set(kunci, { ...e, galat: String(galat || '') });
  }
  export function tandaiSegar(kunci, v) {
    const e = baca(kunci);
    toko.set(kunci, { ...e, menyegarkan: Boolean(v) });
  }
  export function tambal(kunci, fn) {
    const e = baca(kunci);
    const d = fn(e.data);
    if (d === undefined) return;
    toko.set(kunci, { ...e, data: d });
  }
  export function lupakan(kunci) { toko.delete(kunci); }
  export function langgan() { return () => {}; }
  export function bersihkanSemua() { toko.clear(); }`,
  '@/lib/api': `const hasil = (nama) => {
    const jawab = globalThis.__STUB__?.api?.[nama];
    if (typeof jawab === 'function') return jawab();
    if (jawab !== undefined) return Promise.resolve(jawab);
    return Promise.resolve({ status: 'ok', data: [] });
  };
  export const callApi = (action, payload) => hasil(action);
  export const callApiStale = (action) => hasil(action);
  const buat = (nama) => new Proxy({}, { get: () => () => hasil(nama) });
  export const orders = buat('getOrders');
  export const pengiriman = buat('getPengiriman');
  export const auth = buat('login');
  export const users = buat('getUsers');
  export const dashboard = buat('getDashboard');
  export const laporan = buat('getLaporan');
  export const rekap = buat('getRekap');
  export const cabang = buat('getCabang');
  export const arsip = buat('getArsipRekap');
  export const SETTINGS = { cacheDuration: 0 };
  export const getApiBase = () => '';
  export const setApiBase = () => {};`,
};

/** Cari stub yang cocok untuk satu jalur impor. */
function stubUntuk(jalur) {
  if (STUB[jalur]) return jalur;
  // Modul dalam (mis. `@/lib/toast` mengimpor `sonner`) tetap memakai stub
  // paketnya; hanya jalur yang terdaftar yang diganti.
  return null;
}

let nomorStub = 0;
const berkasStub = new Map();

function tulisStub(jalur) {
  if (berkasStub.has(jalur)) return berkasStub.get(jalur);
  const berkas = join(dir, `stub-${nomorStub++}.mjs`);
  writeFileSync(berkas, STUB[jalur], 'utf8');
  berkasStub.set(jalur, berkas);
  return berkas;
}

/**
 * Render satu komponen ke HTML statis.
 *
 * `komponen` adalah jalur absolut ke berkas .tsx. `stub` mengatur jawaban
 * modul yang diganti. Mengembalikan `{ html, toast }`.
 *
 * Efek React TIDAK berjalan di `renderToStaticMarkup`. Yang diuji di sini
 * adalah keputusan yang diambil SAAT RENDER: apa yang tampil, atribut apa yang
 * terpasang, dan nilai apa yang dicetak. Keputusan di dalam efek tetap diuji
 * sebagai fungsi murni di modulnya masing-masing.
 */
export async function renderKomponen(berkasTsx, { stub = {}, props = {} } = {}) {
  const keluar = join(dir, `komponen-${nomorStub++}.mjs`);
  await build({
    entryPoints: [berkasTsx],
    outfile: keluar,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    logLevel: 'silent',
    // React TIDAK ikut di-bundle: `react-dom/server` yang dipakai tes harus
    // memakai instance React yang SAMA dengan komponen, kalau tidak setiap
    // hook melempar "Invalid hook call".
    external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    define: {
      'process.env.NODE_ENV': '"test"',
      'import.meta.env.MODE': '"test"',
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
    },
    plugins: [
      {
        name: 'stub-peramban',
        setup(bangun) {
          bangun.onResolve({ filter: /.*/ }, (arg) => {
            const cocok = stubUntuk(arg.path);
            if (cocok) return { path: tulisStub(cocok) };
            return null;
          });
        },
      },
    ],
  });

  globalThis.__STUB__ = stub;
  globalThis.__TOAST__ = [];
  globalThis.__CACHE__ = new Map();
  // Semai cache SEBELUM render: `renderToStaticMarkup` tidak menjalankan efek,
  // jadi data harus sudah ada agar halaman merender daftar, bukan skeleton.
  for (const [kunci, nilai] of Object.entries(stub.cache || {})) {
    globalThis.__CACHE__.set(kunci, {
      data: nilai.data,
      galat: nilai.galat || '',
      menyegarkan: false,
      versi: 0,
    });
  }

  const modul = await import(pathToFileURL(keluar).href);
  const Komponen = modul.default;
  if (typeof Komponen !== 'function') {
    throw new Error('berkas tidak mengekspor komponen default');
  }

  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const html = renderToStaticMarkup(React.createElement(Komponen, props));
  return { html, toast: globalThis.__TOAST__ };
}

/** Stub localStorage minimal untuk modul yang membacanya saat render. */
export function pasangLocalStorage(awal = {}) {
  const isi = new Map(Object.entries(awal));
  globalThis.localStorage = {
    getItem: (k) => (isi.has(String(k)) ? isi.get(String(k)) : null),
    setItem: (k, v) => void isi.set(String(k), String(v)),
    removeItem: (k) => void isi.delete(String(k)),
    clear: () => void isi.clear(),
    key: (i) => Array.from(isi.keys())[i] ?? null,
    get length() {
      return isi.size;
    },
  };
  return isi;
}

/** Stub minimal `window`/`document` untuk modul yang menyentuhnya saat render. */
export function pasangDomDangkal() {
  if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
      localStorage: globalThis.localStorage,
      addEventListener: () => {},
      removeEventListener: () => {},
      matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
      location: { href: 'http://localhost/', origin: 'http://localhost' },
      navigator: { userAgent: 'node' },
    };
  }
  if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
      documentElement: { style: {}, classList: { add: () => {}, remove: () => {} } },
      body: { appendChild: () => {}, removeChild: () => {} },
      createElement: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {} }),
      querySelector: () => null,
      querySelectorAll: () => [],
      cookie: '',
    };
  }
}

export { resolve as resolveJalur };
