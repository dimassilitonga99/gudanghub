// Tes komponen animasi baris di peramban SUNGGUHAN.
//
// Kenapa di peramban: `motion` menyentuh DOM, `matchMedia`, dan requestAnimationFrame.
// Tes Node tidak bisa membuktikan bahwa baris benar-benar beranimasi atau bahwa
// `prefers-reduced-motion` benar-benar dihormati - ia hanya bisa membaca teks
// sumber, dan teks sumber yang benar tidak menjamin perilaku yang benar.
//
// Yang dibuktikan:
//   1. Baris benar-benar dirender (komponen tidak menjatuhkan halaman).
//   2. Kunci baris dipakai, BUKAN indeks: menyisipkan baris di atas tidak
//      membuat baris lain dianggap "baru".
//   3. `prefers-reduced-motion: reduce` benar-benar mematikan animasi.
//
// Jalankan: node test/transisi-peramban.mjs
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const dirUji = join(akar, `.tmp-uji-transisi-${process.pid}`);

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
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

function siapkanBerkas() {
  mkdirSync(dirUji, { recursive: true });
  writeFileSync(
    join(dirUji, 'masuk.jsx'),
    `import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DaftarKelompok } from '@/components/tampilan/kelompok';

// Data uji: kunci baris mengikuti ID, bukan posisi. Menyisipkan baris di atas
// TIDAK boleh membuat baris lain dianggap baru.
const AWAL = [
  { id: 'B', nama: 'Baris B' },
  { id: 'C', nama: 'Baris C' },
];

function Uji() {
  const [baris, setBaris] = useState(AWAL);
  const kelompok = [{ kunci: 'satu', judul: 'Kelompok Satu', baris }];
  return React.createElement(
    'div',
    null,
    React.createElement('h1', null, 'UJI TRANSISI'),
    React.createElement(
      'button',
      { onClick: () => setBaris([{ id: 'A', nama: 'Baris A' }, ...baris]) },
      'Sisipkan A di atas',
    ),
    React.createElement(
      'button',
      { onClick: () => setBaris(baris.filter((b) => b.id !== 'C')) },
      'Hapus C',
    ),
    React.createElement(DaftarKelompok, {
      kelompok,
      kunciBaris: (b) => b.id,
      renderBaris: (b) =>
        React.createElement('div', { 'data-baris': b.id }, b.nama),
    }),
  );
}

createRoot(document.getElementById('root')).render(React.createElement(Uji));
`,
    'utf8',
  );
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>uji transisi</title></head>
<body><div id="root"></div><script type="module" src="/masuk.jsx"></script></body></html>`,
    'utf8',
  );
}

const STUB = siapkanBerkas();

const server = await createServer({
  configFile: false,
  root: dirUji,
  plugins: [
    {
      name: 'stub-transisi',
      enforce: 'pre',
      resolveId(sumber) {
        if (sumber === '@/components/tampilan/kelompok') {
          return join(akar, 'src/components/tampilan/kelompok.tsx');
        }
        if (sumber === '@/components/ui/transisi') {
          return join(akar, 'src/components/ui/transisi.tsx');
        }
        if (sumber === '@/components/ui/icon') {
          return join(dirUji, 'ikon.jsx');
        }
        if (sumber === '@/lib/utils') {
          return join(dirUji, 'utils.js');
        }
        if (sumber === '@/lib/tampilan') {
          return join(dirUji, 'tampilan.js');
        }
        if (sumber.startsWith('@/')) {
          const sisa = sumber.slice(2);
          for (const ext of ['.tsx', '.ts']) {
            const berkas = join(akar, 'src', sisa + ext);
            try {
              if (require('node:fs').statSync(berkas).isFile()) return berkas;
            } catch {
              // lanjut
            }
          }
        }
        return null;
      },
    },
  ],
  resolve: { alias: { '@': join(akar, 'src') } },
  server: { port: 0, strictPort: false, host: '127.0.0.1' },
});

writeFileSync(
  join(dirUji, 'ikon.jsx'),
  `export function Icon() { return null; }`,
  'utf8',
);
writeFileSync(
  join(dirUji, 'utils.js'),
  `export function cn(...a) { return a.filter(Boolean).join(' '); }`,
  'utf8',
);
writeFileSync(join(dirUji, 'tampilan.js'), `export {};\n`, 'utf8');

await server.listen();
const alamat = server.resolvedUrls.local[0];
const peramban = await chromium.launch({ headless: true });

async function buka(opsi = {}) {
  const konteks = await peramban.newContext({
    reducedMotion: opsi.reducedMotion || 'no-preference',
  });
  const halaman = await konteks.newPage();
  const tutupHalaman = halaman.close.bind(halaman);
  halaman.close = async () => {
    await tutupHalaman().catch(() => {});
    await konteks.close().catch(() => {});
  };
  const galat = [];
  halaman.on('pageerror', (e) => galat.push(e.message));
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  await halaman.waitForSelector('h1', { timeout: 20000 });
  await halaman.waitForTimeout(400);
  halaman.__galat = galat;
  return halaman;
}

const idBaris = (h) =>
  h.evaluate(() =>
    [...document.querySelectorAll('[data-baris]')].map((d) => d.getAttribute('data-baris')),
  );

try {
  console.log('\nPERAMBAN TRANSISI: ANIMASI BARIS');

  await tes('baris dirender tanpa galat halaman', async () => {
    const h = await buka();
    if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
    const id = await idBaris(h);
    if (id.join(',') !== 'B,C') throw new Error('baris tidak tampil: ' + JSON.stringify(id));
    await h.close();
  });

  await tes('menyisipkan baris di atas TIDAK menghapus baris lain', async () => {
    const h = await buka();
    await h.getByRole('button', { name: 'Sisipkan A di atas' }).click();
    await h.waitForTimeout(600);
    const id = await idBaris(h);
    if (id.join(',') !== 'A,B,C') throw new Error('susunan salah: ' + JSON.stringify(id));
    await h.close();
  });

  await tes('menghapus baris menghilangkan HANYA baris itu', async () => {
    const h = await buka();
    await h.getByRole('button', { name: 'Hapus C' }).click();
    await h.waitForTimeout(600);
    const id = await idBaris(h);
    if (id.join(',') !== 'B') throw new Error('susunan salah: ' + JSON.stringify(id));
    await h.close();
  });

  await tes('kunci baris dipakai, BUKAN indeks: baris lama tidak beranimasi ulang', async () => {
    // Inti pemakaian kunci. Kalau `kunciBaris` diabaikan dan komponen memakai
    // indeks, menyisipkan A di atas membuat React menganggap posisi 0 berubah
    // dari B menjadi A: B di-*unmount* lalu di-*mount* ulang. Akibat yang
    // terlihat: baris B berkedip padahal isinya tidak berubah, dan isian yang
    // sedang diketik di dalamnya HILANG.
    //
    // Dibuktikan lewat DOM: simpul elemen B harus SIMPUL YANG SAMA sebelum dan
    // sesudah penyisipan.
    const h = await buka();
    await h.evaluate(() => {
      window.__SIMPUL_B__ = document.querySelector('[data-baris="B"]');
    });
    await h.getByRole('button', { name: 'Sisipkan A di atas' }).click();
    await h.waitForTimeout(600);
    const sama = await h.evaluate(() => {
      const sekarang = document.querySelector('[data-baris="B"]');
      return Boolean(sekarang) && sekarang === window.__SIMPUL_B__;
    });
    if (!sama) {
      throw new Error(
        'simpul baris B dibuat ulang saat A disisipkan di atasnya - kunci baris tidak dipakai',
      );
    }
    await h.close();
  });

  await tes('prefers-reduced-motion: reduce mematikan animasi', async () => {
    // Animasi yang tidak bisa dimatikan adalah cacat aksesibilitas: bagi
    // sebagian orang gerak masuk/keluar memicu mual dan pusing.
    //
    // Yang diukur ANIMASI NYATA, bukan sekadar fungsinya. Tanpa pembanding,
    // asersi "baris masih tampil" akan lolos walau `useReducedMotion` diabaikan
    // sepenuhnya - dan tesnya menjadi asersi kosong.
    //
    // Caranya: amati apakah `transform` pembungkus baris A (elemen yang baru
    // masuk) PERNAH bukan `none` sesudah ia disisipkan. Dengan animasi, `motion`
    // menggeser `translateY` dari 6px ke 0 sehingga nilainya bukan `none`
    // berkali-kali; tanpa animasi, tidak pernah sekalipun.
    //
    // Menghitung BERAPA KALI nilainya berubah tidak dipakai: jumlah itu
    // bergantung pada berapa kali `requestAnimationFrame` kebagian giliran, dan
    // di bawah beban ia bisa turun menjadi satu - tesnya lalu gagal-acak
    // menuduh pengukurannya salah padahal animasinya berjalan. "Pernah bukan
    // `none`" adalah fakta yang tidak bergantung pada kecepatan mesin.
    //
    // Yang diamati adalah PEMBUNGKUS baris A (elemen yang baru masuk), bukan
    // baris B. Baris B memang TIDAK beranimasi - `initial={false}` membuat baris
    // yang sudah ada tidak ikut beranimasi saat halaman dibuka - jadi mengamati
    // B akan mengukur nol bahkan pada mode normal.
    const hitungGerak = async (reducedMotion) => {
      const h = await buka({ reducedMotion });
      await h.evaluate(() => {
        window.__PERNAH_BERGERAK__ = false;
        window.__AMATI__ = true;
        const catat = () => {
          const el = document.querySelector('[data-baris="A"]');
          if (!el || !el.parentElement) return;
          const t = getComputedStyle(el.parentElement).transform;
          if (t && t !== 'none') window.__PERNAH_BERGERAK__ = true;
        };
        // Dua sumber pengamatan: rAF (untuk nilai di antara) DAN MutationObserver
        // (untuk perubahan atribut `style`). Tanpa yang kedua, animasi yang
        // seluruhnya terjadi di antara dua rAF akan terlewat di mesin yang
        // sedang sibuk.
        const amati = () => {
          catat();
          if (window.__AMATI__) requestAnimationFrame(amati);
        };
        requestAnimationFrame(amati);
        const pengamat = new MutationObserver(catat);
        pengamat.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style'],
        });
        window.__PENGAMAT__ = pengamat;
      });
      await h.getByRole('button', { name: 'Sisipkan A di atas' }).click();
      if (reducedMotion === 'no-preference') {
        // Menunggu KONDISI, bukan jeda tetap: "animasi sudah terlihat bergerak".
        await h
          .waitForFunction(() => window.__PERNAH_BERGERAK__ === true, null, { timeout: 5000 })
          .catch(() => {});
      } else {
        await h
          .waitForFunction(() => Boolean(document.querySelector('[data-baris="A"]')), null, {
            timeout: 5000,
          })
          .catch(() => {});
        // Mode tanpa animasi tidak punya kondisi untuk ditunggu; menunggu lebih
        // lama hanya MEMPERKUAT pemeriksaan nol-perubahan.
        await h.waitForTimeout(500);
      }
      const bergerak = await h.evaluate(() => {
        window.__AMATI__ = false;
        if (window.__PENGAMAT__) window.__PENGAMAT__.disconnect();
        return window.__PERNAH_BERGERAK__;
      });
      await h.close();
      return bergerak;
    };

    const denganAnimasi = await hitungGerak('no-preference');
    const tanpaAnimasi = await hitungGerak('reduce');
    // Kendali positif: dengan animasi, `transform` HARUS pernah bukan `none`.
    // Kalau tidak, pengukuran ini tidak mengukur apa pun dan perbandingannya
    // hampa.
    if (denganAnimasi !== true) {
      throw new Error(
        'tidak ada animasi terukur pada mode normal - pengukuran tidak sah',
      );
    }
    if (tanpaAnimasi !== false) {
      throw new Error(
        'reduced-motion masih beranimasi: transform pernah bukan none (mode normal: ' +
          denganAnimasi +
          ')',
      );
    }
  });
} finally {
  await peramban.close().catch(() => {});
  await server.close().catch(() => {});
  rmSync(dirUji, { recursive: true, force: true });
}

console.log(
  gagal === 0 ? `\nSEMUA ${lulus} TES PERAMBAN TRANSISI LULUS` : `\nSELESAI: ${lulus} lulus, ${gagal} GAGAL`,
);
