// test/menu-lib.mjs
//
// Tes perilaku `src/lib/menu.ts`. Semua asersi menguji NILAI KEMBALIAN, bukan
// teks berkas: mutan yang mengubah arti tanpa mengubah teks harus gagal.
//
// Yang dijaga di sini bukan "menunya ada", melainkan tiga hal yang dulu tidak
// pernah diperiksa karena menu ditulis langsung di dalam JSX:
//   1. Setiap peran mendapat menu yang tidak kosong.
//   2. Kelompok tanpa item untuk peran itu TIDAK dirender.
//   3. Peran tak dikenal TIDAK mendapat menu lengkap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');

// Jalur bisa diganti lewat env supaya harness uji mutasi bisa menunjuk salinan
// modul yang sudah dimutasi. Mutan WAJIB ditulis sebagai `.ts`: esbuild memilih
// loader dari ekstensi.
const berkasModul = process.env.MENU_MODUL || resolve(akar, 'src/lib/menu.ts');
const m = await loadTsModule(berkasModul, 'menu.mjs');

let lulus = 0;
let gagal = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.log('  GAGAL  ' + nama + '\n        ' + (e && e.message));
  }
};

const PERAN = ['admin', 'cabang', 'picker', 'checker'];

tes('menu Katalog iPos tersedia hanya untuk admin dan cabang', () => {
  const punyaKatalog = (peran) => m.itemMenuUntukPeran(peran).some(item => item.to === '/katalog-ipos');
  assert.deepEqual(PERAN.filter(punyaKatalog), ['admin', 'cabang']);
});

// ---------------------------------------------------------------------------
// Kelengkapan per peran
// ---------------------------------------------------------------------------
tes('setiap peran mendapat menu yang TIDAK kosong', () => {
  for (const p of PERAN) {
    const item = m.itemMenuUntukPeran(p);
    assert.ok(item.length > 0, 'peran ' + p + ' tidak mendapat satu item pun');
  }
});

tes('peran yang tidak dikenal TIDAK mendapat menu lengkap', () => {
  // Nilai asing tidak boleh jatuh ke "melihat semuanya". Dulu `role` diambil
  // apa adanya lalu dicocokkan dengan daftar roles; peran asing kebetulan
  // menghasilkan daftar kosong. Perilaku itu yang dikunci di sini supaya
  // perbaikan berikutnya tidak diam-diam membukanya.
  for (const asing of ['', '   ', 'owner', 'ADMIN', 'admin ', null, undefined, 0, {}, []]) {
    assert.equal(
      m.itemMenuUntukPeran(asing).length,
      0,
      'peran asing ' + JSON.stringify(asing) + ' mendapat menu',
    );
  }
});

tes('peran dibandingkan PERSIS, bukan tanpa huruf besar', () => {
  // 'ADMIN' bukan 'admin'. Menerima huruf besar berarti peran yang salah ketik
  // di database tetap membuka menu admin.
  assert.equal(m.itemMenuUntukPeran('ADMIN').length, 0);
  assert.ok(m.itemMenuUntukPeran('admin').length > 0);
});

// ---------------------------------------------------------------------------
// Kelompok kosong tidak dirender
// ---------------------------------------------------------------------------
tes('kelompok tanpa item untuk peran itu TIDAK dikembalikan', () => {
  // Diuji dengan masukan SINTETIS: pada menu nyata, keempat peran kebetulan
  // punya item di ketiga kelompok, sehingga aturan ini tidak bisa dibuktikan
  // lewat data asli.
  const sintetis = [
    {
      id: 'punya',
      label: 'Punya',
      items: [{ to: '/a', label: 'A', ikon: 'box', roles: ['admin'] }],
    },
    {
      id: 'kosong-untuk-admin',
      label: 'Kosong',
      items: [{ to: '/b', label: 'B', ikon: 'box', roles: ['cabang'] }],
    },
  ];
  const hasil = m.saringKelompok(sintetis, 'admin');
  assert.deepEqual(hasil.map((k) => k.id), ['punya']);
  // Kendali positif: untuk peran yang memang punya item di kelompok kedua,
  // kelompok itu HARUS muncul.
  const hasilCabang = m.saringKelompok(sintetis, 'cabang');
  assert.deepEqual(hasilCabang.map((k) => k.id), ['kosong-untuk-admin']);
  // Kendali: peran asing tidak mendapat apa pun, termasuk dari masukan sintetis.
  assert.deepEqual(m.saringKelompok(sintetis, 'owner'), []);
});

tes('kelompok tanpa item juga tidak muncul di menu NYATA', () => {
  for (const p of PERAN) {
    for (const k of m.menuUntukPeran(p)) {
      assert.ok(k.items.length > 0, 'kelompok ' + k.id + ' kosong untuk peran ' + p);
    }
  }
});

tes('picker tidak melihat kelompok Data dan Akun sebagai kelompok kosong', () => {
  // picker hanya punya Profil dan Pengaturan di kelompok itu - jadi kelompoknya
  // HARUS ada, tapi isinya hanya dua item itu.
  const k = m.menuUntukPeran('picker').find((x) => x.id === 'data-akun');
  assert.ok(k, 'kelompok data-akun hilang untuk picker');
  assert.deepEqual(
    k.items.map((i) => i.label),
    ['Profil', 'Pengaturan'],
  );
});

tes('cabang tidak melihat kelompok yang tidak punya item untuknya', () => {
  const ids = m.menuUntukPeran('cabang').map((k) => k.id);
  // cabang: Order, Pengiriman, Laporan (alur-kerja), Notifikasi (pemantauan),
  // Profil+Pengaturan (data-akun). Tidak ada kelompok kosong.
  assert.deepEqual(ids, ['alur-kerja', 'pemantauan', 'data-akun']);
  const semua = m.itemMenuUntukPeran('cabang').map((i) => i.label);
  assert.ok(!semua.includes('Dashboard'), 'cabang tidak boleh melihat Dashboard');
  assert.ok(!semua.includes('Kelola User'), 'cabang tidak boleh melihat Kelola User');
  assert.ok(!semua.includes('Item Management'), 'cabang tidak boleh melihat Item Management');
});

// ---------------------------------------------------------------------------
// Urutan = alur kerja
// ---------------------------------------------------------------------------
tes('urutan kelompok mengikuti alur kerja, bukan abjad', () => {
  const ids = m.KELOMPOK_MENU.map((k) => k.id);
  assert.deepEqual(ids, ['alur-kerja', 'pemantauan', 'data-akun']);
});

tes('di dalam Alur Kerja, Order datang sebelum Rekap', () => {
  const item = m.KELOMPOK_MENU[0].items.map((i) => i.label);
  assert.ok(item.indexOf('Order') < item.indexOf('Pengiriman'));
  assert.ok(item.indexOf('Pengiriman') < item.indexOf('Laporan'));
  assert.ok(item.indexOf('Laporan') < item.indexOf('Rekap'));
});

// ---------------------------------------------------------------------------
// Integritas daftar
// ---------------------------------------------------------------------------
tes('tidak ada rute ganda di seluruh menu', () => {
  const semua = m.KELOMPOK_MENU.flatMap((k) => k.items.map((i) => i.to));
  assert.equal(new Set(semua).size, semua.length, 'ada rute ganda: ' + semua.join(', '));
});

tes('tidak ada id kelompok ganda', () => {
  const ids = m.KELOMPOK_MENU.map((k) => k.id);
  assert.equal(new Set(ids).size, ids.length);
});

tes('setiap item punya label, ikon, dan minimal satu peran', () => {
  for (const k of m.KELOMPOK_MENU) {
    assert.ok(k.label.trim().length > 0, 'kelompok ' + k.id + ' tanpa label');
    for (const i of k.items) {
      assert.ok(i.label.trim().length > 0, 'item ' + i.to + ' tanpa label');
      assert.ok(i.ikon.trim().length > 0, 'item ' + i.to + ' tanpa ikon');
      assert.ok(i.roles.length > 0, 'item ' + i.to + ' tanpa peran');
    }
  }
});

tes('setiap peran yang disebut di roles adalah peran yang sah', () => {
  const sah = new Set(PERAN);
  for (const k of m.KELOMPOK_MENU) {
    for (const i of k.items) {
      for (const r of i.roles) {
        assert.ok(sah.has(r), 'item ' + i.to + ' menyebut peran asing: ' + r);
      }
    }
  }
});

tes('seluruh 12 rute lama tetap ada (tidak ada menu yang hilang)', () => {
  // Menu lama di AppShell.tsx berisi 12 item. Pengelompokan tidak boleh
  // diam-diam membuang salah satunya: menu yang hilang berarti halaman yang
  // tidak bisa dicapai lagi.
  const semua = m.KELOMPOK_MENU.flatMap((k) => k.items.map((i) => i.to));
  const wajib = [
    '/dashboard',
    '/item-management',
    '/users',
    '/order',
    '/pengiriman',
    '/label',
    '/rekap',
    '/picker',
    '/laporan',
    '/notifikasi',
    '/profil',
    '/settings',
  ];
  for (const r of wajib) {
    assert.ok(semua.includes(r), 'rute hilang dari menu: ' + r);
  }
});

tes('setiap rute menu benar-benar ada di ROUTES (bukan alamat karangan)', () => {
  // Menu yang menunjuk rute tidak dikenal hanya menghasilkan halaman kosong.
  // Rute diambil dari config.ts, jadi yang diperiksa di sini adalah bahwa
  // nilainya sama dengan daftar rute aplikasi - bukan bahwa teksnya cocok.
  const config = readFileSync(resolve(akar, 'src/lib/config.ts'), 'utf8');
  const blok = config.slice(config.indexOf('export const ROUTES'), config.indexOf('} as const;'));
  const ruteSah = new Set([...blok.matchAll(/:\s*'([^']+)'/g)].map((x) => x[1]));
  for (const k of m.KELOMPOK_MENU) {
    for (const i of k.items) {
      assert.ok(ruteSah.has(i.to), 'rute menu tidak ada di ROUTES: ' + i.to);
    }
  }
});

tes('nama ikon menu ada di font ikon', () => {
  // Font yang sama dengan yang dipakai test/ikon-teks.mjs. Memakai berkas lain
  // berarti tes ini memeriksa font yang tidak pernah dimuat aplikasi.
  const font = readFileSync(
    resolve(akar, 'node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css'),
    'utf8',
  );
  const nama = m.KELOMPOK_MENU.flatMap((k) => k.items.map((i) => i.ikon));
  assert.ok(nama.length >= 12, 'menu harus memuat 12 ikon, terbaca ' + nama.length);
  for (const n of new Set(nama)) {
    assert.ok(font.includes('.fi-sr-' + n + ':before'), 'ikon tidak ada di font: ' + n);
  }
});

// ---------------------------------------------------------------------------
// Kendali: halaman benar-benar memakai modul ini
// ---------------------------------------------------------------------------
tes('AppShell.tsx merender KELOMPOK_MENU, bukan daftar datar sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/components/layout/AppShell.tsx'), 'utf8');
  assert.ok(halaman.includes('menuUntukPeran'), 'AppShell tidak memakai menuUntukPeran');
  // Kendali negatif: daftar datar lama harus benar-benar hilang. Kalau
  // NAV_ITEMS masih ada, menunya kembali menjadi dua sumber kebenaran.
  assert.ok(!halaman.includes('NAV_ITEMS'), 'NAV_ITEMS masih ada di AppShell');
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
if (gagal > 0) process.exitCode = 1;
