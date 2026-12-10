// Uji perilaku halaman Rekap di PERAMBAN SUNGGUHAN.
//
// `test/rekap-lib.mjs` menguji aturan murninya, tetapi tidak bisa melihat
// WIRING: pratinjau yang diganti skeleton setiap filter berubah, tombol Buat
// yang tidak memakai rentang yang terlihat, atau arsip yang hilang setelah
// membuat berkas. Semuanya mempertahankan teks dan lolos asersi berbasis berkas.
//
// Seluruh cacat yang dijaga di sini berbentuk "angka yang benar untuk waktu yang
// salah": tidak ada yang menimbulkan error, jadi hanya peramban yang bisa
// membedakannya.
//
// Jalankan: node test/rekap-peramban.mjs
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
const dirUji = join(akar, `.tmp-uji-rekap-${process.pid}`);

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
  // Kunci args mencatat SELURUH argumen: method rekap memakai argumen POSISIONAL
  // (jenis, dari, sampai, format, cabang), bukan satu objek. Mencatat a[0]
  // saja membuat tes membaca "harian" dan menyimpulkan rentang tidak terkirim.
  (window.__PANGGILAN__ ||= []).push({ action: aksi, args: a, payload: a[0] });
  return jawab(aksi, a[0]);
};
export const rekap = {
  susun: metode('getRekap'),
  arsipkan: metode('arsipkanRekap'),
  daftarArsip: metode('getArsipRekap'),
  unduh: metode('unduhRekap'),
};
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
  return { session: window.__SESI__ || null, isAdmin: true, login: async () => {}, logout: () => {} };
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
import Rekap from '@/pages/Rekap';
createRoot(document.getElementById('root')).render(React.createElement(Rekap));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji rekap</title></head>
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

const pratinjau = (ubahan = {}) => ({
  kolom: ['Tanggal', 'Cabang', 'Jumlah'],
  baris: [['2026-12-01', 'CB004', 3]],
  totalBaris: 1,
  dipotong: false,
  ...ubahan,
});

const arsip = (ubahan = {}) => ({
  id: 11,
  jenis: 'REKAP_HARIAN',
  format: 'XLSX',
  namaBerkas: 'rekap-harian-2026-12-01.xlsx',
  ukuran: 2048,
  dibuatPada: '2026-12-01T10:00:00Z',
  parameter: { dari: '2026-12-01', sampai: '2026-12-31', cabang: '' },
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
    ({ pratinjauNilai, arsipNilai, api, gagalPratinjauSetelah, tundaPratinjau }) => {
      // FUNGSI TIDAK BISA menyeberang batas Playwright: nilai yang dikirim ke
      // `addInitScript` diserialkan dan fungsi menjadi hilang tanpa galat.
      window.__API__ = {
        getArsipRekap: { status: 'ok', data: arsipNilai },
        ...(api || {}),
      };
      if (pratinjauNilai !== null) {
        window.__API__.getRekap = { status: 'ok', data: pratinjauNilai };
      }
      if (tundaPratinjau) {
        window.__API__.getRekap = () =>
          new Promise((r) => setTimeout(() => r({ status: 'ok', data: pratinjauNilai }), tundaPratinjau));
      }
      if (gagalPratinjauSetelah) {
        let n = 0;
        window.__API__.getRekap = () => {
          n++;
          return n <= gagalPratinjauSetelah
            ? { status: 'ok', data: pratinjauNilai }
            : { status: 'error', message: 'jaringan putus' };
        };
      }
    },
    {
      pratinjauNilai: opsi.pratinjau === undefined ? pratinjau() : opsi.pratinjau,
      arsipNilai: opsi.arsip === undefined ? [arsip()] : opsi.arsip,
      api: opsi.api,
      gagalPratinjauSetelah: opsi.gagalPratinjauSetelah || 0,
      tundaPratinjau: opsi.tundaPratinjau || 0,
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
  if (opsi.tunggu !== false) await halaman.waitForTimeout(opsi.jeda ?? 1100);
  halaman.__galat = galatHalaman;
  return halaman;
}

const panggilanApi = (halaman) => halaman.evaluate(() => window.__PANGGEL__ || window.__PANGGILAN__ || []);
const teksHalaman = (halaman) => halaman.locator('body').innerText();
const teksRingkasan = (halaman) =>
  halaman.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find((d) =>
      /baris \|/.test(d.textContent) && d.children.length === 0,
    );
    return el ? el.textContent.trim() : null;
  });

try {
  console.log('\nPERAMBAN REKAP: PRATINJAU');

  await tes('halaman benar-benar dirender di peramban', async () => {
    const h = await buka();
    const teks = await teksHalaman(h);
    if (!teks.includes('Rekap')) throw new Error('judul tidak tampil');
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    await h.close();
  });

  await tes('pratinjau dari server benar-benar tampil sebagai tabel', async () => {
    const h = await buka();
    const baris = await h.evaluate(() =>
      [...document.querySelectorAll('table tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ')),
    );
    if (!baris.some((b) => b.includes('CB004'))) {
      throw new Error('pratinjau tidak tampil: ' + JSON.stringify(baris));
    }
    await h.close();
  });

  await tes('ringkasan menyebut JUMLAH BARIS dan rentang yang terlihat', async () => {
    const h = await buka();
    const teks = await teksRingkasan(h);
    if (!teks || !teks.includes('1 baris')) throw new Error('ringkasan salah: ' + JSON.stringify(teks));
    if (!teks.includes('sampai')) throw new Error('rentang tidak disebut: ' + teks);
    await h.close();
  });

  await tes('skeleton pratinjau TAMPIL selama muat pertama', async () => {
    // Mutan yang membuang cabang `keadaanPratinjau === 'memuat'` membuat layar
    // diam tanpa penjelasan selama permintaan berjalan.
    const h = await buka({ tundaPratinjau: 1500, tunggu: false });
    await h.waitForSelector('h1', { timeout: 20000 });
    await h.waitForTimeout(500);
    const saatMemuat = await h.evaluate(
      () => document.querySelectorAll('[class*="animate-pulse"]').length,
    );
    if (saatMemuat === 0) throw new Error('skeleton tidak tampil saat memuat pertama');
    await h.close();
  });

  await tes('galat tanpa data menampilkan kartu galat, bukan layar kosong', async () => {
    // Keadaan ini sebelumnya tidak dirender sama sekali: pengguna melihat layar
    // kosong tanpa penjelasan dan tanpa jalan keluar.
    const h = await buka({
      pratinjau: null,
      api: { getRekap: { status: 'error', message: 'server mati' } },
    });
    const teks = await teksHalaman(h);
    if (!teks.includes('Pratinjau rekap gagal disusun')) {
      throw new Error('kartu galat tidak tampil: ' + teks.slice(0, 300));
    }
    if (!teks.includes('server mati')) throw new Error('pesan galat server tidak tampil');
    await h.close();
  });

  await tes('tombol Coba Lagi di kartu galat memanggil ulang server', async () => {
    const h = await buka({
      pratinjau: null,
      api: { getRekap: { status: 'error', message: 'server mati' } },
    });
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getRekap').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1200);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getRekap').length;
    if (sesudah <= sebelum) throw new Error(`klik tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('pratinjau TIDAK diganti skeleton saat penyegaran gagal', async () => {
    // Inti janji "tanpa muat ulang": angka yang sedang dibaca tidak boleh
    // dihilangkan karena satu permintaan gagal.
    const h = await buka({ gagalPratinjauSetelah: 1 });
    await h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.waitForTimeout(1600);
    const teks = await teksHalaman(h);
    if (!teks.includes('jaringan putus')) throw new Error('bilah galat tidak tampil');
    const baris = await h.evaluate(() =>
      [...document.querySelectorAll('table tbody tr')].map((tr) => tr.innerText),
    );
    if (!baris.some((b) => b.includes('CB004'))) throw new Error('pratinjau lama ikut hilang');
    // Tombol "Coba Lagi" di BILAH galat wajib benar-benar memanggil server.
    // Halaman ini punya dua tombol berteks sama (bilah dan kartu galat); mutan
    // pada bilah tidak tertangkap tes yang hanya mengklik kartu.
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getRekap').length;
    await h.getByRole('button', { name: /Coba Lagi/i }).first().click();
    await h.waitForTimeout(1400);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getRekap').length;
    if (sesudah <= sebelum) throw new Error(`Coba Lagi di bilah tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('pratinjau KOSONG menampilkan pesan kosong, bukan skeleton selamanya', async () => {
    const h = await buka({ pratinjau: { kolom: ['A'], baris: [], totalBaris: 0, dipotong: false } });
    const teks = await teksHalaman(h);
    if (!teks.includes('Tidak ada data pada rentang ini')) {
      throw new Error('pesan kosong tidak tampil: ' + teks.slice(0, 300));
    }
    await h.close();
  });

  console.log('\nPERAMBAN REKAP: FILTER');

  await tes('mengubah tanggal benar-benar memicu pratinjau untuk rentang BARU', async () => {
    // Mutan yang mengunci kunci cache (tidak memuat tanggal) membuat pratinjau
    // lama tetap tampil di bawah label tanggal baru - angka yang benar untuk
    // waktu yang salah.
    const h = await buka();
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getRekap');
    const isianDari = h.locator('input[type="date"]').first();
    await isianDari.fill('2026-11-01');
    await h.waitForTimeout(1600);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getRekap');
    if (sesudah.length <= sebelum.length) throw new Error('tanggal baru tidak memicu permintaan');
    // Argumen POSISIONAL: susun -> (jenis, dari, sampai, cabang).
    const [jenisDikirim, dariDikirim, sampaiDikirim] = sesudah[sesudah.length - 1].args;
    if (dariDikirim !== '2026-11-01') {
      throw new Error('permintaan memakai tanggal lama: ' + JSON.stringify({ jenisDikirim, dariDikirim, sampaiDikirim }));
    }
    if (!sampaiDikirim) throw new Error('tanggal sampai tidak terkirim');
    await h.close();
  });

  await tes('mengubah cabang ikut dikirim ke server', async () => {
    const h = await buka();
    await h.locator('select').first().selectOption({ index: 1 });
    await h.waitForTimeout(1600);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'getRekap');
    const [, , , cabangDikirim] = panggilan[panggilan.length - 1].args;
    if (!cabangDikirim) throw new Error('cabang tidak terkirim: ' + JSON.stringify(panggilan[panggilan.length - 1].args));
    await h.close();
  });

  await tes('rentang terbalik mematikan tombol Buat', async () => {
    // Mutan `rentangSalah` yang selalu false membuat admin bisa membuat berkas
    // untuk rentang yang tidak pernah dimaksudkan.
    const h = await buka();
    await h.locator('input[type="date"]').first().fill('2026-12-31');
    await h.waitForTimeout(500);
    await h.locator('input[type="date"]').nth(1).fill('2026-12-01');
    await h.waitForTimeout(600);
    const tombol = h.getByRole('button', { name: /Buat & unduh Excel/i }).first();
    if (await tombol.isEnabled()) throw new Error('tombol Buat masih aktif untuk rentang terbalik');
    const teks = await teksHalaman(h);
    if (!teks.includes('harus setelah tanggal')) throw new Error('peringatan rentang tidak tampil');
    await h.close();
  });

  console.log('\nPERAMBAN REKAP: BUAT DAN ARSIP');

  await tes('tombol Buat mengirim rentang dan format yang terlihat', async () => {
    const h = await buka({
      api: {
        arsipkanRekap: {
          status: 'ok',
          data: { id: 12, namaBerkas: 'baru.xlsx', ukuran: 10, jumlahBaris: 1 },
        },
        unduhRekap: {
          status: 'ok',
          data: { dataBase64: 'QUJD', tipe: 'application/vnd.ms-excel', nama: 'baru.xlsx' },
        },
      },
    });
    await h.getByRole('button', { name: /Buat & unduh Excel/i }).first().click();
    await h.waitForTimeout(1600);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'arsipkanRekap');
    if (panggilan.length === 0) throw new Error('tombol Buat tidak memanggil server');
    // arsipkan -> (jenis, dari, sampai, format, cabang)
    const args = panggilan[panggilan.length - 1].args;
    const [, dariDikirim, sampaiDikirim, formatDikirim] = args;
    if (formatDikirim !== 'XLSX') throw new Error('format salah: ' + JSON.stringify(args));
    if (!dariDikirim || !sampaiDikirim) throw new Error('rentang tidak terkirim: ' + JSON.stringify(args));
    await h.close();
  });

  await tes('sesudah membuat berkas, daftar arsip DISEGARKAN', async () => {
    const h = await buka({
      api: {
        arsipkanRekap: {
          status: 'ok',
          data: { id: 12, namaBerkas: 'baru.xlsx', ukuran: 10, jumlahBaris: 1 },
        },
        unduhRekap: {
          status: 'ok',
          data: { dataBase64: 'QUJD', tipe: 'application/vnd.ms-excel', nama: 'baru.xlsx' },
        },
      },
    });
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    await h.getByRole('button', { name: /Buat & unduh Excel/i }).first().click();
    await h.waitForTimeout(1800);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    if (sesudah <= sebelum) throw new Error('daftar arsip tidak disegarkan sesudah membuat berkas');
    await h.close();
  });

  await tes('tombol Buat PDF mengirim format PDF, bukan XLSX', async () => {
    // Tombol Excel dan PDF memakai satu fungsi; kalau formatnya dikunci ke
    // XLSX, admin menekan "Buat & unduh PDF" dan menerima berkas Excel - nama
    // berkasnya pun menyesatkan, dan baru ketahuan saat dibuka.
    const h = await buka({
      api: {
        arsipkanRekap: {
          status: 'ok',
          data: { id: 13, namaBerkas: 'baru.pdf', ukuran: 10, jumlahBaris: 1 },
        },
        unduhRekap: {
          status: 'ok',
          data: { dataBase64: 'QUJD', tipe: 'application/pdf', nama: 'baru.pdf' },
        },
      },
    });
    await h.getByRole('button', { name: /Buat & unduh PDF/i }).first().click();
    await h.waitForTimeout(1600);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'arsipkanRekap');
    if (panggilan.length === 0) throw new Error('tombol Buat PDF tidak memanggil server');
    const args = panggilan[panggilan.length - 1].args;
    if (args[3] !== 'PDF') throw new Error('format yang dikirim bukan PDF: ' + JSON.stringify(args));
    await h.close();
  });

  await tes('tombol Muat ulang arsip memanggil server', async () => {
    const h = await buka();
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    await h.getByRole('button', { name: /Muat ulang arsip/i }).first().click();
    await h.waitForTimeout(1400);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    if (sesudah <= sebelum) throw new Error('klik tidak memicu permintaan');
    await h.close();
  });

  await tes('unduh ulang arsip memakai id arsip yang diklik', async () => {
    // Mutan yang mengirim id tetap (atau tidak mengirim apa pun) mengunduh
    // berkas yang salah - dan isinya terlihat wajar karena bentuknya sama.
    const h = await buka({
      arsip: [arsip({ id: 11 }), arsip({ id: 77, namaBerkas: 'kedua.xlsx' })],
      api: {
        unduhRekap: {
          status: 'ok',
          data: { dataBase64: 'QUJD', tipe: 'application/vnd.ms-excel', nama: 'kedua.xlsx' },
        },
      },
    });
    // `exact: true` wajib: `/Unduh/i` juga mencocokkan "Buat & unduh Excel" dan
    // "Buat & unduh PDF", sehingga yang diklik tombol Buat dan tesnya membaca
    // permintaan yang salah.
    const tombol = h.getByRole('button', { name: 'Unduh', exact: true });
    const jumlah = await tombol.count();
    if (jumlah < 2) throw new Error('tombol unduh arsip tidak lengkap: ' + jumlah);
    await tombol.nth(1).click();
    await h.waitForTimeout(1200);
    const panggilan = (await panggilanApi(h)).filter((p) => p.action === 'unduhRekap');
    if (panggilan.length === 0) throw new Error('unduh tidak memanggil server');
    const idTerkirim = panggilan[panggilan.length - 1].args[0];
    if (String(idTerkirim) !== '77') throw new Error('id arsip yang dikirim salah: ' + JSON.stringify(idTerkirim));
    await h.close();
  });
  await tes('galat memuat arsip menampilkan sebab, BUKAN "Belum ada arsip"', async () => {
    // Cacat yang ditutup: `galat` dari resource arsip tidak dibaca sama sekali,
    // sehingga kegagalan tampil sebagai "Belum ada arsip". Di halaman rekap
    // pernyataan itu berbahaya: admin menyimpulkan rekap bulan lalu tidak pernah
    // dibuat, lalu membuatnya ulang sehingga arsip ganda menumpuk di server.
    const h = await buka({
      api: { getArsipRekap: { status: 'error', message: 'arsip tidak terbaca' } },
    });
    const teks = await teksHalaman(h);
    if (teks.includes('Belum ada arsip')) {
      throw new Error('kegagalan memuat arsip diklaim sebagai "Belum ada arsip"');
    }
    if (!teks.includes('arsip tidak terbaca')) {
      throw new Error('sebab galat arsip tidak tampil: ' + teks.slice(0, 300));
    }
    // Tombolnya harus benar-benar memicu permintaan baru.
    const sebelum = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    const tombol = h.getByRole('button', { name: /Coba Lagi/i });
    if ((await tombol.count()) === 0) throw new Error('tidak ada tombol Coba Lagi untuk galat arsip');
    await tombol.first().click();
    await h.waitForTimeout(1400);
    const sesudah = (await panggilanApi(h)).filter((p) => p.action === 'getArsipRekap').length;
    if (sesudah <= sebelum) throw new Error(`Coba Lagi arsip tidak memicu permintaan (${sebelum} -> ${sesudah})`);
    await h.close();
  });

  await tes('unduhan yang gagal di tengah memberi tahu pengguna, bukan diam', async () => {
    // Cacat yang ditutup: `try/finally` tanpa `catch`. Base64 terpotong membuat
    // `atob` melempar, tombol berhenti berputar, dan TIDAK ADA berkas, TIDAK ADA
    // pesan. Admin menekan lagi, gagal lagi, dan menyimpulkan fiturnya rusak.
    const h = await buka({
      api: {
        arsipkanRekap: {
          status: 'ok',
          data: { id: 21, namaBerkas: 'rusak.xlsx', ukuran: 10, jumlahBaris: 1 },
        },
        // Base64 yang tidak sah: `atob` MELEMPAR InvalidCharacterError.
        unduhRekap: {
          status: 'ok',
          data: { dataBase64: '%%%bukan-base64%%%', tipe: 'application/vnd.ms-excel', nama: 'rusak.xlsx' },
        },
      },
    });
    const galatHalaman = [];
    h.on?.('pageerror', (e) => galatHalaman.push(e.message));
    await h.getByRole('button', { name: /Buat & unduh Excel/i }).first().click();
    await h.waitForTimeout(1800);
    // Toast TIDAK dirender ke DOM oleh stub: ia dicatat di `window.__TOAST__`.
    // Membaca teks halaman akan selalu gagal walau pesannya benar-benar muncul.
    const toast = await h.evaluate(() => window.__TOAST__ || []);
    if (!toast.some((t) => /gagal disusun|gagal diunduh/i.test(t))) {
      throw new Error('unduhan gagal tanpa pesan apa pun; toast: ' + JSON.stringify(toast));
    }
    if (!toast.some((t) => t.startsWith('err:'))) {
      throw new Error('pesan unduhan gagal bukan galat: ' + JSON.stringify(toast));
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
