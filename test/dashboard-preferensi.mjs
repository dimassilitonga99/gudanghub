// Tes aturan tab dashboard: urutan, tab wajib, dan tab pembuka.
//
// Kenapa diuji tanpa peramban: kalau aturan ini salah, tidak ada error - hanya
// tab yang hilang atau dashboard yang terbuka pada layar kosong. Kesalahan
// seperti itu tidak terlihat sampai ada yang bertanya "pekerjaan saya ke mana".
//
// Jalankan: node test/dashboard-preferensi.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const m = await loadTsModule(
  resolve(here, '../src/components/dashboard/preferensi.ts'),
  'dashboard-preferensi.mjs',
);

const { susunTab, tabPembukaValid, rapikanPreferensiKlien, TAB_DASHBOARD, TAB_PEMBUKA_BAWAAN } = m;

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

tes('enam tab dengan perlu-tindakan paling depan dan bertanda wajib', () => {
  assert.equal(TAB_DASHBOARD.length, 6, 'harus tepat enam tab');
  assert.equal(TAB_DASHBOARD[0].id, 'perlu-tindakan');
  assert.equal(TAB_DASHBOARD[0].wajib, true);
  for (const t of TAB_DASHBOARD.slice(1)) {
    assert.equal(Boolean(t.wajib), false, t.id + ' tidak boleh wajib');
  }
  const id = TAB_DASHBOARD.map((t) => t.id);
  for (const wajib of ['hari-ini', 'pengiriman', 'selisih', 'stok', 'performa']) {
    assert.ok(id.includes(wajib), 'tab wajib ada: ' + wajib);
  }
});

tes('tab perlu-tindakan SELALU muncul walau ada di tabTersembunyi', () => {
  const tampil = susunTab({ tabTersembunyi: ['perlu-tindakan', 'stok'] });
  const id = tampil.map((t) => t.id);
  assert.ok(id.includes('perlu-tindakan'), 'tab wajib tidak boleh hilang');
  assert.ok(!id.includes('stok'), 'tab lain tetap bisa disembunyikan');
});

tes('urutanTab dipakai bila lengkap', () => {
  const tampil = susunTab({
    urutanTab: ['performa', 'stok', 'selisih', 'pengiriman', 'hari-ini'],
  });
  assert.equal(tampil[0].id, 'performa');
  assert.equal(tampil[1].id, 'stok');
  assert.equal(tampil[2].id, 'selisih');
  assert.equal(tampil.length, TAB_DASHBOARD.length, 'semua tab tetap tampil');
});

tes('tab baru yang belum ada di preferensi ditambahkan di akhir', () => {
  const tampil = susunTab({ urutanTab: ['hari-ini'] });
  assert.equal(tampil[0].id, 'hari-ini');
  assert.equal(tampil.length, TAB_DASHBOARD.length);
  assert.ok(
    tampil.some((t) => t.id === 'performa'),
    'tab yang belum disebut tetap muncul',
  );
});

tes('nama tab tak dikenal diabaikan, bukan dirender sebagai tab kosong', () => {
  const tampil = susunTab({ urutanTab: ['tab-karangan', 'stok'] });
  assert.equal(tampil[0].id, 'stok');
  assert.ok(!tampil.some((t) => t.id === 'tab-karangan'));
  assert.equal(tampil.length, TAB_DASHBOARD.length);
});

tes('tab pembuka yang tersembunyi diganti ke tab pertama yang tampil', () => {
  const pembuka = tabPembukaValid({
    tabPembuka: 'stok',
    urutanTab: ['stok', 'hari-ini'],
    tabTersembunyi: ['stok'],
  });
  assert.notEqual(pembuka, 'stok', 'tab tersembunyi tidak boleh jadi pembuka');
  assert.equal(pembuka, 'hari-ini');
});

tes('tab pembuka yang tidak dikenal diganti ke tab pertama yang tampil', () => {
  const pembuka = tabPembukaValid({ tabPembuka: 'entah' });
  assert.equal(pembuka, TAB_DASHBOARD[0].id);
});

tes('preferensi kosong memberi tab pembuka hari-ini', () => {
  assert.equal(TAB_PEMBUKA_BAWAAN, 'hari-ini');
  assert.equal(tabPembukaValid({}), 'hari-ini');
  assert.equal(tabPembukaValid(null), 'hari-ini');
  assert.equal(tabPembukaValid(undefined), 'hari-ini');
});

tes('preferensi yang menyembunyikan SEMUA tab tetap menyisakan tab wajib', () => {
  const tampil = susunTab({
    tabTersembunyi: TAB_DASHBOARD.map((t) => t.id),
  });
  assert.equal(tampil.length, 1);
  assert.equal(tampil[0].id, 'perlu-tindakan');
});

tes('rapikanPreferensiKlien membuang tab wajib dari daftar tersembunyi', () => {
  const bersih = rapikanPreferensiKlien({
    tabPembuka: 'perlu-tindakan',
    urutanTab: ['stok', 'stok', 'karangan', 'hari-ini'],
    tabTersembunyi: ['perlu-tindakan', 'stok'],
  });
  assert.deepEqual(bersih.urutanTab, ['stok', 'hari-ini'], 'duplikat dan nama asing dibuang');
  assert.deepEqual(bersih.tabTersembunyi, ['stok'], 'tab wajib tidak boleh tersembunyi');
  assert.equal(bersih.tabPembuka, 'perlu-tindakan');
});

tes('rapikanPreferensiKlien mengganti pembuka yang tersembunyi', () => {
  const bersih = rapikanPreferensiKlien({
    tabPembuka: 'stok',
    urutanTab: ['stok', 'selisih'],
    tabTersembunyi: ['stok'],
  });
  assert.equal(bersih.tabPembuka, 'selisih');
});

console.log(lulus + ' tes dashboard-preferensi lulus');
if (process.exitCode) process.exit(process.exitCode);
