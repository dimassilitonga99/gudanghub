// Uji perilaku halaman Picker di PERAMBAN SUNGGUHAN.
//
// Kenapa ini ada: dua putaran review membuktikan bahwa tes yang hanya membaca
// berkas (substring) dan tes yang hanya merender ke HTML (SSR) TIDAK bisa
// menguji wiring. Yang tidak terlihat oleh keduanya:
//
//   - handler klik (onClick, onChange) tidak pernah dipanggil di SSR;
//   - efek React tidak berjalan di SSR, jadi penyegaran dan penyalinan nilai
//     server tidak pernah terjadi;
//   - state tidak pernah berubah, jadi cabang "sedang mengirim" tidak tercapai.
//
// Akibatnya mutan seperti `onClick={() => void 0}`, `savePickerData(
// pickerDataRef.current)`, atau `pickerNote: ''` lolos semua tes berbasis teks
// maupun SSR. Peramban menutup celah itu: klik benar-benar diklik, ketikan
// benar-benar diketik, dan yang diperiksa adalah hasilnya.
//
// Halaman dijalankan lewat Vite dev server dengan modul API DIGANTI stub
// (lihat STUB di bawah), sehingga tidak ada permintaan jaringan sungguhan.
//
// Jalankan: node test/picker-peramban.mjs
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
// Nama folder memuat PID: dua proses uji yang berjalan bersamaan (mis. harness
// mutasi dan uji manual) tidak boleh berbagi folder stub. Kalau berbagi, proses
// kedua menghapus folder saat proses pertama masih memakainya, dan seluruh tes
// gagal dengan galat yang menyesatkan ("waitForSelector timeout").
const dirUji = join(akar, `.tmp-uji-peramban-${process.pid}`);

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
      `export function useCabangMap() { return window.__CABANG__ || {}; }
export function cabangById(map, id) {
  const k = String(id ?? '').trim().toUpperCase();
  return k && map ? map[k] : undefined;
}
export function loadCabang() { return Promise.resolve(); }
`,
    ),
    '@/lib/dialog': stub(
      'dialog.js',
      `export function useDialog() {
  return {
    confirm: async (o) => {
      (window.__KONFIRMASI__ ||= []).push(o);
      return window.__JAWAB_KONFIRMASI__ !== false;
    },
    dialog: null,
    alert: async () => {},
    prompt: async () => null,
  };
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
  };

  writeFileSync(
    join(dirUji, 'masuk.jsx'),
    `import React from 'react';
import { createRoot } from 'react-dom/client';
import Picker from '@/pages/Picker';
import '@/index.css';
createRoot(document.getElementById('root')).render(React.createElement(Picker));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji picker</title></head>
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
  plugins: [
    {
      name: 'stub-gudanghub',
      enforce: 'pre',
      // Vite menanyakan id relatif (`@/context/AuthContext`) DAN jalur absolut
      // (`C:/.../src/context/AuthContext`). Jalur absolut itu datang TANPA
      // ekstensi, karena alias `@` sudah melepasnya sebelum plugin ini jalan.
      // Kalau salah satu bentuk lolos, modul asli yang dipakai dan halaman
      // melempar "useAuth harus dipakai di dalam AuthProvider".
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

const order = (ubahan = {}) => ({
  ORDER_ID: 'ORD-A',
  ID_CABANG: 'CB004',
  STATUS: 'PENDING',
  TANGGAL_ORDER: '2026-12-09T10:00:00Z',
  DETAIL: [
    { KODE_BARANG: 'K1', NAMA_BARANG: 'Kursi', QTY: 5 },
    { KODE_BARANG: 'K2', NAMA_BARANG: 'Meja', QTY: 2 },
  ],
  ...ubahan,
});

/**
 * Order yang salah satu barisnya sudah berisi `STOK_PICKER` dari server.
 *
 * `STOK_PICKER` ada PER BARANG, bukan per order. Dipakai khusus oleh tes
 * penyalinan nilai server: kalau ditambahkan ke fixture dasar, baris pertama
 * akan langsung terisi dan terkunci, sehingga tes progres dan tes pengisian
 * menguji keadaan yang berbeda dari yang dimaksud.
 */
const orderDenganStokServer = () =>
  order({
    DETAIL: [
      { KODE_BARANG: 'K1', NAMA_BARANG: 'Kursi', QTY: 5, STOK_PICKER: 5 },
      { KODE_BARANG: 'K2', NAMA_BARANG: 'Meja', QTY: 2 },
    ],
  });

const SESI = { username: 'rius', nama: 'Rius', role: 'picker', peran: 'picker', idCabang: 'CB004' };
const CABANG = { CB004: { nama: 'Cabang Empat', pic: 'Budi' }, CB999: { nama: 'Cabang Lain', pic: 'Siti' } };

/** Buka halaman dengan data tersuntik. */
async function buka(opsi = {}) {
  // Setiap tes memakai KONTEKS BARU. Tanpa ini semua halaman berbagi
  // `localStorage`, sehingga cache data (`KUNCI.pickerDaftar`) dan isian picker
  // dari tes sebelumnya bocor ke tes berikutnya - dan tes menjadi tidak dapat
  // diulang dengan hasil yang sama.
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
    ({ sesi, cabang, daftar, api, jawabKonfirmasi, tundaVerifikasi, gagalSetelah }) => {
      window.__SESI__ = sesi;
      window.__CABANG__ = cabang;
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan, dan fungsi menjadi hilang. Karena itu
      // perilaku khusus (mis. verifikasi yang lambat) dinyatakan sebagai DATA
      // di sini, lalu dirakit menjadi fungsi DI DALAM halaman.
      window.__API__ = { getOrders: { status: 'ok', data: daftar }, ...(api || {}) };
      if (gagalSetelah) {
        // Jawaban pertama sukses (supaya data lama tampil), panggilan berikutnya
        // gagal. Inilah keadaan nyata yang harus diuji: jaringan putus saat
        // penyegaran, BUKAN saat muat pertama.
        let n = 0;
        window.__API__.getOrders = () => {
          n++;
          return n <= gagalSetelah
            ? { status: 'ok', data: daftar }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
      if (tundaVerifikasi) {
        window.__API__.pickerVerify = () =>
          new Promise((r) => setTimeout(() => r({ status: 'ok', data: {} }), tundaVerifikasi));
      }
      window.__JAWAB_KONFIRMASI__ = jawabKonfirmasi !== false;
    },
    {
      sesi: opsi.sesi === undefined ? SESI : opsi.sesi,
      cabang: CABANG,
      daftar: opsi.daftar || [order()],
      api: opsi.api,
      jawabKonfirmasi: opsi.konfirmasi,
      tundaVerifikasi: opsi.tundaVerifikasi || 0,
      gagalSetelah: opsi.gagalSetelah || 0,
    },
  );
  // `networkidle` TIDAK PERNAH tercapai: Vite memegang WebSocket HMR.
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  await halaman.waitForSelector('h1', { timeout: 20000 });
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 700);
  halaman.__galat = galatHalaman;
  return halaman;
}

/** Isi semua input stok lalu blur, seperti picker sungguhan. */
async function isiSemuaStok(halaman, nilai = (i) => String(i + 1)) {
  const inputs = halaman.locator('input[type="number"]');
  const n = await inputs.count();
  for (let i = 0; i < n; i++) {
    await inputs.nth(i).fill(nilai(i));
    await inputs.nth(i).blur();
  }
  // React memperbarui state secara asinkron. Tanpa jeda ini, klik tombol bisa
  // terjadi SEBELUM nilai terakhir masuk ke state, sehingga gerbang laporan
  // masih melihat baris kosong dan menolak - tesnya lalu gagal karena alasan
  // yang salah (bukan karena cacat produk).
  await halaman.waitForTimeout(250);
  return n;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGILAN__ || []);
const daftarToast = (halaman) => halaman.evaluate(() => window.__TOAST__ || []);

/**
 * Angka pada kartu statistik, berurutan: Menunggu, Sudah Dicek, Disetujui, Total.
 *
 * Dibaca dari DOM sungguhan, bukan dari teks halaman: `halaman.content()` juga
 * memuat kode sumber modul yang disuntik Vite, sehingga angka apa pun bisa
 * "ditemukan" di sana tanpa pernah tampil di layar.
 */
const angkaStatistik = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('.text-2xl')]
      .map((el) => el.textContent.trim())
      .filter((t) => t !== 'Picker'),
  );

/** Nomor order yang benar-benar TAMPIL di daftar, dalam urutan layar. */
const orderTampil = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('.text-sm.font-bold')]
      .map((el) => el.textContent.trim())
      .filter((t) => /^ORD-/.test(t)),
  );

/** Teks progres satu kartu, mis. "2/2 diisi (100%)". */
const teksProgres = (halaman) =>
  halaman.evaluate(() =>
    [...document.querySelectorAll('div')]
      .map((el) => el.textContent.trim())
      .filter((t) => /^\d+\/\d+ diisi \(\d+%\)$/.test(t)),
  );

try {
  console.log('\nPERAMBAN: RENDER DAN BATAS KEAMANAN');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const isi = await h.content();
    if (!isi.includes('ORD-A')) throw new Error('nomor order tidak tampil');
    if (!isi.includes('Kursi')) throw new Error('nama barang tidak tampil');
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('BATAS KEAMANAN: order cabang lain tidak dirender', async () => {
    const h = await buka({ daftar: [order({ ORDER_ID: 'ORD-LAIN', ID_CABANG: 'CB999' })] });
    const isi = await h.content();
    if (isi.includes('ORD-LAIN')) throw new Error('order cabang lain bocor');
    await h.close();
  });

  await tes('BATAS KEAMANAN: picker tanpa cabang tidak melihat order apa pun', async () => {
    const h = await buka({ sesi: { ...SESI, idCabang: '' } });
    const isi = await h.content();
    if (isi.includes('ORD-A')) throw new Error('picker tanpa cabang melihat order');
    await h.close();
  });

  console.log('\nPERAMBAN: KETIKAN DAN PENYIMPANAN ISIAN');

  await tes('nilai yang diketik benar-benar dipakai dan tersimpan', async () => {
    const h = await buka();
    const input = h.locator('input[type="number"]').first();
    await input.fill('7');
    await input.blur();
    const nilai = await input.inputValue();
    if (nilai !== '7') throw new Error('nilai input tidak tersimpan: ' + nilai);
    const simpanan = await h.evaluate(() => localStorage.getItem('gudanghub_picker_data'));
    if (!simpanan || !simpanan.includes('"7"')) throw new Error('isian tidak ditulis ke localStorage');
    await h.close();
  });

  await tes('mengetik TIDAK mengunci baris sebelum blur', async () => {
    // Mutan yang memakai `setItemValue` di onChange mengunci setiap ketikan,
    // sehingga picker tidak bisa memperbaiki salah ketik.
    const h = await buka();
    await h.locator('input[type="number"]').first().fill('7');
    const terkunci = await h.evaluate(() => {
      const raw = localStorage.getItem('gudanghub_picker_data');
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data['ORD-A_0'] ? data['ORD-A_0'].locked : null;
    });
    if (terkunci === true) throw new Error('baris langsung terkunci saat mengetik');
    await h.close();
  });

  await tes('nilai kosong TIDAK berubah menjadi 0', async () => {
    const h = await buka();
    const input = h.locator('input[type="number"]').first();
    await input.fill('');
    await input.blur();
    const nilai = await input.inputValue();
    if (nilai === '0') throw new Error('nilai kosong berubah jadi 0');
    await h.close();
  });

  await tes('riwayat edit tercatat saat nilai diketik', async () => {
    const h = await buka();
    const input = h.locator('input[type="number"]').first();
    await input.fill('7');
    await input.blur();
    await h.waitForTimeout(300);
    const riwayat = await h.evaluate(() => {
      const raw = localStorage.getItem('gudanghub_picker_data');
      const d = raw ? JSON.parse(raw) : {};
      return d['ORD-A_0'] ? d['ORD-A_0'].history.length : 0;
    });
    if (riwayat < 1) throw new Error('riwayat edit tidak tercatat');
    await h.close();
  });

  console.log('\nPERAMBAN: TOMBOL DAN AKSI');

  await tes('tombol Muat Ulang benar-benar memanggil ulang daftar', async () => {
    // Mutan `onClick={() => void 0}` tertangkap: jumlah panggilan bertambah.
    const h = await buka();
    const sebelum = (await panggilanApi(h)).length;
    await h.getByRole('button', { name: /Muat Ulang/i }).first().click();
    await h.waitForTimeout(900);
    const sesudah = (await panggilanApi(h)).length;
    if (sesudah <= sebelum) throw new Error(`klik tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('tombol filter status benar-benar menyaring', async () => {
    // Mutan `onClick={() => setFilter('ALL')}` tertangkap.
    const h = await buka({
      daftar: [
        order({ ORDER_ID: 'ORD-A', STATUS: 'PENDING' }),
        order({ ORDER_ID: 'ORD-B', STATUS: 'APPROVED' }),
      ],
    });
    const sebelum = await h.content();
    if (!sebelum.includes('ORD-A') || !sebelum.includes('ORD-B')) {
      throw new Error('kedua order harus tampil sebelum disaring');
    }
    await h.getByRole('button', { name: /^Disetujui$/i }).first().click();
    await h.waitForTimeout(500);
    const isi = await h.content();
    if (isi.includes('ORD-A')) throw new Error('filter tidak menyaring order Menunggu');
    if (!isi.includes('ORD-B')) throw new Error('filter menyaring terlalu banyak');
    await h.close();
  });

  await tes('laporan parsial DITOLAK dan tidak dikirim ke server', async () => {
    // Mutan yang menghapus `return` di gerbang laporan mengirim laporan kosong.
    const h = await buka({ konfirmasi: true });
    await h.getByRole('button', { name: /Kirim Laporan Stok/i }).first().click();
    await h.waitForTimeout(900);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'pickerVerify');
    if (panggilan.length > 0) throw new Error('laporan parsial tetap dikirim');
    const toast = await daftarToast(h);
    if (!toast.some((t) => t.startsWith('warn:'))) throw new Error('picker tidak diberi peringatan');
    await h.close();
  });

  await tes('laporan lengkap dikirim dengan isi yang DIKETIK, bukan kosong', async () => {
    // Mutan yang mengosongkan `stokData`, `pickerNote`, `pickerNama`, atau
    // `pickerUsername` tertangkap di sini: yang diperiksa isi permintaan nyata.
    const h = await buka({ konfirmasi: true });
    await isiSemuaStok(h);
    await h.locator('textarea').first().fill('catatan uji');
    await h.getByRole('button', { name: /Kirim Laporan Stok/i }).first().click();
    await h.waitForTimeout(1400);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'pickerVerify');
    if (panggilan.length === 0) throw new Error('laporan lengkap tidak dikirim');
    const isi = panggilan[0].payload;
    if (!isi.stokData || isi.stokData.length === 0) throw new Error('stokData kosong');
    if (!isi.stokData[0].stokPicker) throw new Error('nilai stok kosong');
    if (isi.pickerNote !== 'catatan uji') throw new Error('catatan tidak terkirim: ' + isi.pickerNote);
    if (isi.pickerNama !== 'Rius') throw new Error('nama picker salah: ' + isi.pickerNama);
    if (isi.pickerUsername !== 'rius') throw new Error('username picker salah: ' + isi.pickerUsername);
    await h.close();
  });

  await tes('galat server TIDAK dilaporkan sebagai sukses', async () => {
    // Mutan yang membalik status hasil aksi tertangkap. Yang diperiksa adalah
    // pesan sukses LAPORAN, bukan sembarang `ok:` - halaman ini juga memakai
    // toast sukses untuk "Item dikunci." saat picker mengisi nilai.
    const h = await buka({
      konfirmasi: true,
      api: { pickerVerify: { status: 'error', message: 'ditolak server' } },
    });
    await isiSemuaStok(h);
    await h.getByRole('button', { name: /Kirim Laporan Stok/i }).first().click();
    await h.waitForTimeout(1400);
    const toast = await daftarToast(h);
    const suksesLaporan = toast.filter(
      (t) => t.includes('terkirim') || t.includes('diperbarui'),
    );
    if (suksesLaporan.length > 0) {
      throw new Error('penolakan server dilaporkan sebagai sukses: ' + suksesLaporan.join('|'));
    }
    if (!toast.some((t) => t.startsWith('err:'))) {
      throw new Error('galat server tidak diberitahukan: ' + toast.join('|'));
    }
    await h.close();
  });

  await tes('panel catatan TETAP TAMPIL saat laporan sedang dikirim', async () => {
    // Cacat nyata dari review putaran pertama: panel unmount saat diklik.
    const h = await buka({ konfirmasi: true, tundaVerifikasi: 3000 });
    await isiSemuaStok(h);
    await h.getByRole('button', { name: /Kirim Laporan Stok/i }).first().click();
    await h.waitForTimeout(700);
    const masihAda = await h.locator('text=Catatan Picker').count();
    if (masihAda === 0) throw new Error('panel catatan hilang saat pengiriman berjalan');
    const tombolTampil = await h.locator('button:has-text("Mengirim")').count();
    if (tombolTampil === 0) throw new Error('tombol tidak menampilkan "Mengirim..."');
    await h.close();
  });

  await tes('penyegaran sesudah laporan berhasil dijalankan', async () => {
    // Respons pickerVerify tidak memuat status; satu-satunya cara tahu status
    // sebenarnya adalah mengambil ulang daftar.
    const h = await buka({ konfirmasi: true });
    await isiSemuaStok(h);
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    await h.getByRole('button', { name: /Kirim Laporan Stok/i }).first().click();
    await h.waitForTimeout(1500);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getOrders').length;
    if (sesudah <= sebelum) throw new Error('daftar tidak disegarkan sesudah laporan sukses');
    await h.close();
  });

  console.log('\nPERAMBAN: TAMPILAN');

  await tes('angka statistik menampilkan "-" saat galat tanpa data', async () => {
    const h = await buka({
      daftar: [],
      api: { getOrders: { status: 'error', message: 'putus' } },
      jeda: 1200,
    });
    const angka = await angkaStatistik(h);
    if (angka.length !== 4) throw new Error('kartu statistik tidak berjumlah 4: ' + angka.join('|'));
    if (!angka.every((a) => a === '-')) {
      throw new Error('kartu statistik tidak menampilkan "-": ' + angka.join('|'));
    }
    await h.close();
  });

  await tes('angka statistik MENGHITUNG data yang tampil, bukan nol', async () => {
    // Mutan `hitungStatistik([])` tertangkap: dengan tiga order berstatus
    // berbeda, keempat kartu harus berisi angka sebenarnya.
    const h = await buka({
      daftar: [
        order({ ORDER_ID: 'ORD-A', STATUS: 'PENDING' }),
        order({ ORDER_ID: 'ORD-B', STATUS: 'STOCK_CHECK' }),
        order({ ORDER_ID: 'ORD-C', STATUS: 'APPROVED' }),
      ],
    });
    const angka = await angkaStatistik(h);
    // Menunggu=1, Sudah Dicek=1, Disetujui=1, Total=3
    if (angka.join(',') !== '1,1,1,3') {
      throw new Error('statistik tidak mencerminkan daftar: ' + angka.join(','));
    }
    await h.close();
  });

  await tes('progres terisi bertambah setelah picker mengisi', async () => {
    // Mutan `progressPct = 0` atau argumen persenTerisi ditukar tertangkap.
    const h = await buka();
    await isiSemuaStok(h);
    await h.waitForTimeout(500);
    const progres = await teksProgres(h);
    if (!progres.includes('2/2 diisi (100%)')) {
      throw new Error('progres tidak bertambah setelah diisi: ' + progres.join('|'));
    }
    await h.close();
  });

  await tes('progres 0 persen saat belum ada yang diisi', async () => {
    // Pasangan tes di atas: tanpa ini, mutan yang SELALU menampilkan 100%
    // (atau yang menukar argumen sehingga hasilnya 100% karena 2/2) lolos.
    const h = await buka();
    const progres = await teksProgres(h);
    if (!progres.includes('0/2 diisi (0%)')) {
      throw new Error('progres awal tidak 0: ' + progres.join('|'));
    }
    await h.close();
  });

  await tes('progres 50 persen saat SATU dari dua barang diisi', async () => {
    // Ini satu-satunya keadaan yang membedakan `persenTerisi(terisi, total)`
    // dari `persenTerisi(total, terisi)`: saat terisi == total keduanya
    // menghasilkan 100, dan saat terisi == 0 keduanya menghasilkan 0.
    const h = await buka();
    const input = h.locator('input[type="number"]').first();
    await input.fill('3');
    await input.blur();
    await h.waitForTimeout(500);
    const progres = await teksProgres(h);
    if (!progres.includes('1/2 diisi (50%)')) {
      throw new Error('progres sebagian salah: ' + progres.join('|'));
    }
    await h.close();
  });

  await tes('nama cabang ditampilkan di KARTU order, bukan hanya kodenya', async () => {
    // Mutan `{order.ID_CABANG}` tanpa `branch.nama` tertangkap.
    //
    // PENTING: asersi harus DIPERSEMPIT ke kartu order. Nama cabang juga muncul
    // di pilihan filter toko ("CB004 - Cabang Empat (1 order)"), sehingga
    // memeriksa seluruh halaman akan lolos walau kartunya hanya menampilkan kode.
    const h = await buka();
    const teksKartu = await h.evaluate(() => {
      const judul = [...document.querySelectorAll('.text-sm.font-bold')].find(
        (el) => el.textContent.trim() === 'ORD-A',
      );
      if (!judul) return null;
      // Naik ke kartu (div berkelas rounded-xl border) lalu ambil teksnya.
      let node = judul;
      while (node && !(node.className || '').includes('rounded-xl')) node = node.parentElement;
      return node ? node.innerText : judul.parentElement.innerText;
    });
    if (teksKartu === null) throw new Error('kartu order tidak ditemukan');
    if (!teksKartu.includes('Cabang Empat')) {
      throw new Error('nama cabang tidak tampil DI KARTU: ' + teksKartu.slice(0, 200));
    }
    await h.close();
  });

  await tes('urutan daftar: yang terbaru di atas', async () => {
    // Mutan `.reverse()` tertangkap. Tanggal sengaja jauh di masa lalu dan
    // memakai filter "Semua" agar tidak tersaring rentang tanggal bawaan.
    const h = await buka({
      daftar: [
        order({ ORDER_ID: 'ORD-LAMA', TANGGAL_ORDER: '2026-01-05T10:00:00Z' }),
        order({ ORDER_ID: 'ORD-BARU', TANGGAL_ORDER: '2026-02-05T10:00:00Z' }),
      ],
    });
    await h.getByRole('button', { name: /^Semua$/i }).first().click();
    await h.waitForTimeout(400);
    const urutan = await orderTampil(h);
    if (urutan.join(',') !== 'ORD-BARU,ORD-LAMA') {
      throw new Error('urutan salah: ' + urutan.join(','));
    }
    await h.close();
  });

  await tes('SEMUA order dirender, bukan hanya yang pertama', async () => {
    const h = await buka({
      daftar: [
        order({ ORDER_ID: 'ORD-A' }),
        order({ ORDER_ID: 'ORD-B' }),
        order({ ORDER_ID: 'ORD-C' }),
      ],
    });
    const urutan = await orderTampil(h);
    if (urutan.length !== 3) throw new Error('hanya ' + urutan.length + ' order dirender');
    await h.close();
  });

  await tes('catatan picker yang diketik tetap tampil di kotak catatan', async () => {
    // Mutan `value={''}` tertangkap: kotak catatan jadi tidak bisa dipakai.
    const h = await buka();
    const catatan = h.locator('textarea').first();
    await catatan.fill('tolong dicek');
    await catatan.blur();
    await h.waitForTimeout(300);
    const nilai = await catatan.inputValue();
    if (nilai !== 'tolong dicek') throw new Error('catatan tidak tersimpan di kotak: ' + nilai);
    await h.close();
  });

  await tes('nilai kosong TIDAK menjadi 0 di penyimpanan', async () => {
    // Mutan `e.target.value || '0'` tertangkap. Berbeda dari tes ketikan:
    // yang diperiksa di sini isi localStorage, bukan nilai input.
    //
    // Input diisi dulu, BARU dikosongkan. `fill('')` pada input yang sudah
    // kosong tidak memicu `onChange` sama sekali, sehingga jalur `ubahNilai`
    // tidak pernah dijalankan dan tesnya lolos secara palsu.
    const h = await buka();
    const input = h.locator('input[type="number"]').first();
    await input.fill('5');
    await h.waitForTimeout(250);
    await input.fill('');
    await h.waitForTimeout(400);
    const nilai = await h.evaluate(() => {
      const raw = localStorage.getItem('gudanghub_picker_data');
      const d = raw ? JSON.parse(raw) : {};
      return d['ORD-A_0'] ? d['ORD-A_0'].value : null;
    });
    if (nilai === '0') throw new Error('nilai kosong disimpan sebagai 0');
    if (nilai !== '') throw new Error('nilai kosong seharusnya tersimpan sebagai string kosong, bukan ' + nilai);
    await h.close();
  });

  await tes('status kosong TIDAK ditebak menjadi Menunggu', async () => {
    const h = await buka({ daftar: [order({ STATUS: '' })] });
    const isi = await h.content();
    if (!isi.includes('Status tidak dikenal')) {
      throw new Error('status kosong tidak ditampilkan apa adanya');
    }
    await h.close();
  });

  console.log('\nPERAMBAN: PENYALINAN NILAI SERVER DAN GALAT');

  await tes('nilai stok dari server disalin ke isian lokal', async () => {
    // Mutan `savePickerData(pickerDataRef.current)` tertangkap: rencana sinkron
    // dihitung tetapi hasilnya dibuang, sehingga angka dari gudang tidak pernah
    // sampai ke isian picker dan laporan terkirim kosong.
    const h = await buka({ daftar: [orderDenganStokServer()] });
    const simpanan = await h.evaluate(() => {
      const raw = localStorage.getItem('gudanghub_picker_data');
      return raw ? JSON.parse(raw) : {};
    });
    const entri = simpanan['ORD-A_0'];
    if (!entri) throw new Error('nilai server tidak disalin ke isian lokal');
    if (entri.value !== '5') throw new Error('nilai tersalin salah: ' + entri.value);
    if (entri.locked !== true) throw new Error('baris hasil salin tidak terkunci');
    await h.close();
  });

  await tes('bilah galat tampil saat penyegaran gagal DI ATAS data lama', async () => {
    // Mutan yang menyembunyikan bilah galat tertangkap. Data tetap tampil:
    // satu permintaan gagal bukan alasan membuang laporan yang belum dikirim.
    const h = await buka({ gagalSetelah: 1, jeda: 900 });
    await h.getByRole('button', { name: /Muat Ulang/i }).first().click();
    await h.waitForTimeout(1200);
    const teks = await h.locator('body').innerText();
    if (!teks.includes('jaringan putus')) {
      throw new Error('pesan galat tidak tampil di atas data');
    }
    if (!teks.includes('ORD-A')) {
      throw new Error('data lama ikut hilang saat penyegaran gagal');
    }
    await h.close();
  });

  await tes('daftar diambil TANPA cache', async () => {
    // Mutan `{ cache: true }` tertangkap: halaman picker menampilkan order
    // basi dari cache setelah admin mengubahnya.
    const h = await buka();
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'getOrders');
    if (panggilan.length === 0) throw new Error('daftar tidak pernah diambil');
    const pakaiCache = panggilan.filter((p) => p.payload && p.payload.cache !== false);
    if (pakaiCache.length > 0) {
      throw new Error('pengambilan daftar memakai cache: ' + JSON.stringify(pakaiCache[0].payload));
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
