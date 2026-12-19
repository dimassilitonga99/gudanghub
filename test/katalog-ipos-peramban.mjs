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
    export const katalog = { getAll: async () => ({ status: 'ok', data: [
      { KODE_BARANG: 'A1', NAMA_BARANG: 'Stok toko', SATUAN: 'PCS' },
      { KODE_BARANG: 'C1', NAMA_BARANG: 'Nama lain', SATUAN: 'PCS' },
    ] }), getGambar: async () => ({
      status: 'ok', data: { gambar: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="12" height="12"%3E%3Crect width="12" height="12"/%3E%3C/svg%3E' },
    }) };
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
      nama, cabangId, tersinkronAt: new Date().toISOString(), basi: false, adaLagi, kategori: ['Dapur'], jumlah: 1,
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
    const kartuToko = halaman.getByRole('article').filter({ hasText: 'Stok toko' });
    await kartuToko.getByText('Rp 137,12501', { exact: true }).waitFor();
    await kartuToko.locator('img[src^="data:image/"]').waitFor();
    await halaman.getByRole('button', { name: 'Dapur', exact: true }).click();
    await tunggu(8);
    await jawab(tokoOrder);
    await halaman.getByRole('button', { name: 'Nama', exact: true }).click();
    await tunggu(9);
    await jawab(tokoOrder);
    assert.deepEqual(await halaman.evaluate(() => window.permintaan.slice(7, 9).map(p => [p.kategori, p.urut])), [
      ['Dapur', undefined], ['Dapur', 'nama'],
    ]);
    await kartuToko.getByRole('button', { name: 'Tambah qty' }).click();
    await kartuToko.getByRole('combobox').selectOption('DUS');
    await kartuToko.getByRole('button', { name: 'Tambah Stok toko' }).click();
    await halaman.getByRole('tab', { name: 'Central Perabot' }).click();
    await tunggu(10);
    const cpOrder = sukses('CP Baru', null, 50);
    cpOrder.data.tokoTersinkronAt = cpOrder.data.tersinkronAt;
    Object.assign(cpOrder.data.items[0], { kode: 'C1', harga: null, statusToko: 'belum_ada', stokToko: 0 });
    cpOrder.data.items.push({ ...cpOrder.data.items[0], kode: 'A1', nama: 'Stok toko', statusToko: 'ada', stokToko: 3 });
    cpOrder.data.jumlah = 2;
    await jawab(cpOrder);
    const kartuCP = halaman.getByRole('article').filter({ hasText: 'CP Baru' });
    await kartuCP.getByText('–', { exact: true }).waitFor();
    await kartuCP.getByText('Belum ada di katalog toko', { exact: true }).waitFor();
    assert.equal(await kartuCP.locator('img').count(), 0);
    await halaman.getByText('Sudah ada di katalog toko', { exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Tambah Stok toko', exact: true }).click();
    await kartuCP.getByRole('button', { name: 'Tambah CP Baru' }).click();
    assert.ok(await halaman.evaluate(() => window.permintaan.slice(-2).every(p => p.order === true)));
    await halaman.getByRole('button', { name: /Lihat Keranjang/ }).click();
    const keranjang = halaman.getByRole('region', { name: 'Keranjang order' });
    const cpKartu = keranjang.getByRole('article').filter({ hasText: 'CP Baru' });
    assert.equal(await cpKartu.getByPlaceholder('Toko', { exact: true }).inputValue(), '0');
    assert.equal(await cpKartu.getByPlaceholder('Gudang', { exact: true }).inputValue(), '');
    await halaman.getByRole('button', { name: 'Isi Stok Otomatis' }).click();
    assert.equal(await cpKartu.getByPlaceholder('Toko', { exact: true }).inputValue(), '0');
    await cpKartu.getByRole('combobox').selectOption('SET');
    const tokoKartu = keranjang.getByRole('article').filter({ has: halaman.getByText('Stok toko', { exact: true }) });
    assert.equal(await tokoKartu.getByPlaceholder('Toko', { exact: true }).inputValue(), '3');
    await cpKartu.getByPlaceholder('Toko', { exact: true }).fill('');
    await halaman.getByRole('button', { name: 'Kirim Order ke Gudang' }).click();
    await halaman.getByText('Total item berharga: Rp 274,25002', { exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Kirim ke Gudang', exact: true }).click();
    await halaman.getByText('Total item berharga: Rp 300', { exact: true }).waitFor();
    await halaman.getByRole('button', { name: 'Kirim ke Gudang', exact: true }).click();
    await halaman.waitForFunction(() => window.kiriman?.length === 2);
    const [pertama, kedua] = await halaman.evaluate(() => window.kiriman);
    assert.equal(pertama.clientOrderId, kedua.clientOrderId);
    assert.deepEqual(kedua.items.map(i => [i.sumberKatalog, i.kode, i.qty, i.satuanPilihan, i.harga, i.stokToko, i.stokGudang]), [
      ['toko', 'A1', 2, 'DUS', 150, 3, 0], ['cp', 'C1', 1, 'SET', null, '', ''],
    ]);
  } finally {
    await browser?.close();
    server.close();
  }
});
