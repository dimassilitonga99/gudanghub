import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { loadTsModule } from './helpers/load-ts.mjs';

test('AUTH_REQUIRED dari permintaan lama tidak menghapus sesi baru', async t => {
  const sesi = (username, token) => ({ username, token, loginAt: username, role: 'cabang' });
  let akun = sesi('a', 'token-a');
  let logout = 0;
  const intervalAsli = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (...args) => intervalAsli(...args).unref());
  const globals = ['sessionStorage', 'localStorage', 'window', 'fetch'];
  const properti = globals.map(kunci => [kunci, Object.getOwnPropertyDescriptor(globalThis, kunci)]);
  t.after(() => {
    for (const [kunci, descriptor] of properti) {
      if (descriptor) Object.defineProperty(globalThis, kunci, descriptor);
      else delete globalThis[kunci];
    }
  });
  globalThis.sessionStorage = {
    getItem: () => JSON.stringify(akun),
    removeItem: () => { akun = null; },
  };
  globalThis.localStorage = { getItem: () => null, removeItem: () => {} };
  globalThis.window = { location: { pathname: '/katalog-ipos' } };
  const jawaban = new Map();
  globalThis.fetch = (_url, options) => new Promise(resolve => {
    const { token } = JSON.parse(options.body.get('payload'));
    jawaban.set(token, resolve);
  });
  const { katalogIpos, setAuthRequiredHandler } = await loadTsModule(resolve('src/lib/api.ts'), 'katalog-api.mjs');
  setAuthRequiredHandler(() => { logout++; });
  const lama = katalogIpos.get({ jenis: 'toko', q: '', halaman: 1 });
  akun = sesi('b', 'token-b');
  const baru = katalogIpos.get({ jenis: 'toko', q: '', halaman: 1 });
  jawaban.get('token-b')(Response.json({ status: 'ok', data: { cabangId: 'CB004' } }));
  assert.equal((await baru).data.cabangId, 'CB004');
  jawaban.get('token-a')(Response.json({ status: 'error', code: 'AUTH_REQUIRED' }));
  await lama;
  assert.equal(logout, 0);
  assert.equal(akun?.username, 'b');
});

test('tab dan pencarian terikat ke sesi; gagal menyegarkan mempertahankan stok yang sama', { timeout: 90_000 }, async () => {
  const akar = process.cwd();
  const modulUji = {
    '/katalog-uji.js': `import {createElement, useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import KatalogIpos from '@/pages/KatalogIpos';
      import Order from '@/pages/Order';
      import { Auth } from '/katalog-auth.js';
      function App() {
        const [session, setSession] = useState({username:'akun-a',idCabang:'CB001',role:'cabang',loginAt:'a'});
        const [order, setOrder] = useState(false);
        window.gantiAkun = () => setSession({username:'akun-b',idCabang:'CB004',role:'cabang',loginAt:'b'});
        window.bukaOrder = () => setOrder(true);
        return createElement(Auth.Provider, {value:{session}}, order
          ? createElement(Order, {key:session.username})
          : createElement(KatalogIpos));
      }
      createRoot(document.getElementById('root')).render(createElement(App));`,
    '/katalog-auth.js': `import {createContext, useContext} from 'react';
      export const Auth = createContext(null);
      export const useAuth = () => useContext(Auth);`,
    '/katalog-api.js': `const ok = async () => ({ status:'ok', data:[] });
    export const katalog = { getAll: ok };
    export const cart = { get: ok, sync: ok };
    export const scan = {};
    export const storeTakes = {};
    export const callApi = ok;
    export const subscribeCatalog = () => () => {};
    export const orders = { getAll: ok, submit: async (data) => {
      const permintaan = (window.kiriman ||= []);
      permintaan.push(data);
      return permintaan.length === 1
        ? {status:'error', code:'HPP_BERUBAH', message:'HPP toko telah berubah.', hppTerbaru:[{ kode:'A1', harga:150 }]}
        : {status:'ok', orderId:'UJI-ORDER'};
    }};
    export const katalogIpos = {get: (params) => {
      (window.permintaan ||= []).push(params);
      return new Promise(resolve => { window.jawab = resolve; });
    }};`,
    '/katalog-cabang.js': 'const cabang = {}; export const useCabangMap = () => cabang; export const cabangById = () => undefined;',
  };
  const stub = {
    '@/lib/api': '/katalog-api.js',
    '@/context/AuthContext': '/katalog-auth.js',
    '@/lib/cabang-store': '/katalog-cabang.js',
  };
  const { outputFiles: [bundle] } = await build({
    entryPoints: ['/katalog-uji.js'],
    bundle: true, write: false, platform: 'browser', jsx: 'automatic',
    alias: { '@': resolve(akar, 'src') },
    plugins: [{
      name: 'uji-katalog',
      setup(plugin) {
        plugin.onResolve({ filter: /.*/ }, args => {
          const path = stub[args.path] ?? args.path;
          if (Object.hasOwn(modulUji, path)) return { path, namespace: 'uji-katalog' };
        });
        plugin.onLoad({ filter: /.*/, namespace: 'uji-katalog' }, args => ({
          contents: modulUji[args.path], resolveDir: akar,
        }));
      },
    }],
  });
  const server = createServer((req, res) => {
    if (req.url === '/katalog-uji.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(bundle.contents);
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end('<main id="root"></main><script src="/katalog-uji.js" defer></script>');
    }
  });
  let browser;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
    const halaman = await browser.newPage();
    halaman.on('pageerror', error => console.error(error.message));
    await halaman.goto(`http://127.0.0.1:${server.address().port}/`);
    halaman.setDefaultTimeout(15_000);
    const tunggu = (n) => halaman.waitForFunction(n => window.permintaan?.length === n, n);
    const jawab = (data) => halaman.evaluate(data => window.jawab(data), data);
    const sukses = (nama, cabangId, stok, adaLagi = false) => ({ status: 'ok', data: {
      nama, cabangId, tersinkronAt: new Date().toISOString(), basi: false, adaLagi,
      items: [{ kode: 'A1', nama, kategori: 'Dapur', satuan: 'PCS', stok, harga: 1000, harga2: null }],
    } });
    await tunggu(1);
    await jawab(sukses('Barang toko A', 'CB001', 0));
    const barisA = halaman.getByRole('row', { name: /Barang toko A/ });
    await barisA.getByRole('cell', { name: '0', exact: true }).waitFor();
    await halaman.getByRole('searchbox').fill('Kursi');
    await tunggu(2);
    await jawab(sukses('Barang toko A', 'CB001', 0, true));
    await halaman.getByRole('button', { name: 'Berikutnya' }).click();
    await tunggu(3);
    await halaman.getByRole('button', { name: 'Central Perabot', exact: true }).click();
    await tunggu(4);
    assert.deepEqual(await halaman.evaluate(() => window.permintaan.slice(0, 4)), [
      { jenis: 'toko', q: '', halaman: 1 },
      { jenis: 'toko', q: 'Kursi', halaman: 1 },
      { jenis: 'toko', q: 'Kursi', halaman: 2 },
      { jenis: 'cp', q: 'Kursi', halaman: 1 },
    ]);
    const cp = sukses('Barang CP', null, null);
    cp.data.tersinkronAt = new Date(Date.now() - 177_000).toISOString();
    await jawab(cp);
    const barisCP = halaman.getByRole('row', { name: /Barang CP/ });
    await barisCP.getByRole('cell', { name: 'Belum diketahui', exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Segarkan' }).click();
    await tunggu(5);
    await jawab({ status: 'error', message: 'Jaringan putus' });
    await halaman.getByRole('alert').getByText('Jaringan putus').waitFor();
    assert.equal(await barisCP.count(), 1);
    await halaman.getByText(/Sinkronisasi iPos tertunda/).waitFor();
    await halaman.evaluate(() => window.gantiAkun());
    await tunggu(6);
    assert.equal(await barisCP.count(), 0);
    await jawab({ status: 'ok', data: {
      nama: 'Kefamenanu', cabangId: 'CB004', tersinkronAt: null, basi: false, adaLagi: false, items: [],
    } });
    await halaman.getByText('iPos toko belum terhubung atau belum berhasil sinkron.', { exact: true }).waitFor();

    await halaman.evaluate(() => window.bukaOrder());
    await tunggu(7);
    const tokoOrder = sukses('Stok toko', 'CB004', 3);
    tokoOrder.data.items[0].hpp = 137.12501;
    await jawab(tokoOrder);
    await halaman.getByRole('cell', { name: 'Rp 137,12501', exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Tambah Stok toko' }).click();
    await halaman.getByRole('tab', { name: 'Central Perabot' }).click();
    await tunggu(8);
    const cpOrder = sukses('CP Baru', null, 50);
    cpOrder.data.tokoTersinkronAt = cpOrder.data.tersinkronAt;
    Object.assign(cpOrder.data.items[0], { kode: 'C1', harga: null, statusToko: 'belum_ada', stokToko: 0 });
    await jawab(cpOrder);
    await halaman.getByRole('cell', { name: '–', exact: true }).waitFor();
    await halaman.getByRole('cell', { name: 'Belum ada di katalog toko' }).waitFor();
    await halaman.getByRole('button', { name: 'Tambah CP Baru' }).click();
    assert.ok(await halaman.evaluate(() => window.permintaan.slice(-2).every(p => p.order === true)));
    await halaman.getByRole('button', { name: /Lihat Keranjang/ }).click();
    const cpKartu = halaman.getByRole('article').filter({ hasText: 'CP Baru' });
    assert.equal(await cpKartu.getByPlaceholder('Toko', { exact: true }).inputValue(), '0');
    assert.equal(await cpKartu.getByPlaceholder('Gudang', { exact: true }).inputValue(), '');
    await halaman.getByRole('button', { name: 'Isi Stok Otomatis' }).click();
    const tokoKartu = halaman.getByRole('article').filter({ hasText: 'Stok tokoA1' });
    assert.equal(await tokoKartu.getByPlaceholder('Toko', { exact: true }).inputValue(), '3');
    await cpKartu.getByPlaceholder('Toko', { exact: true }).fill('');
    await halaman.getByRole('button', { name: 'Kirim Order ke Gudang' }).click();
    await halaman.getByText('Total item berharga: Rp 137,12501', { exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Kirim ke Gudang', exact: true }).click();
    await halaman.getByText('Total item berharga: Rp 150', { exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Kirim ke Gudang', exact: true }).click();
    await halaman.waitForFunction(() => window.kiriman?.length === 2);
    const [pertama, kedua] = await halaman.evaluate(() => window.kiriman);
    assert.equal(pertama.clientOrderId, kedua.clientOrderId);
    assert.deepEqual(kedua.items.map(i => [i.sumberKatalog, i.kode, i.harga, i.stokToko, i.stokGudang]), [
      ['toko', 'A1', 150, 3, 0], ['cp', 'C1', null, '', ''],
    ]);
  } finally {
    await browser?.close();
    server.close();
  }
});
