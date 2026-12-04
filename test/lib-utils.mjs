// Tes logika murni untuk helper yang dipakai lintas halaman.
// Jalankan: node test/lib-utils.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const utils = await loadTsModule(resolve(here, '../src/lib/utils.ts'), 'utils.mjs');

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

console.log('\ncabangMilikSaya()');
tes('akun satu cabang', () => {
  assert.deepEqual(utils.cabangMilikSaya({ role: 'cabang', idCabang: 'CB002' }), ['CB002']);
});
tes('akun multi-cabang dipisah koma', () => {
  assert.deepEqual(
    utils.cabangMilikSaya({ role: 'picker', idCabang: 'CB002,CB003,CB004' }),
    ['CB002', 'CB003', 'CB004'],
  );
});
tes('spasi & duplikat dirapikan', () => {
  assert.deepEqual(
    utils.cabangMilikSaya({ role: 'picker', idCabang: ' cb002 , CB002, cb003 ' }),
    ['CB002', 'CB003'],
  );
});
tes('admin tidak dibatasi', () => {
  assert.deepEqual(utils.cabangMilikSaya({ role: 'admin', idCabang: 'CB001' }), []);
});
tes('sesi kosong aman', () => {
  assert.deepEqual(utils.cabangMilikSaya(null), []);
  assert.deepEqual(utils.cabangMilikSaya({ role: 'cabang', idCabang: null }), []);
});

console.log('\nbolehAksesCabang()');
tes('picker multi-cabang boleh akses ketiganya', () => {
  const s = { role: 'picker', idCabang: 'CB002,CB003,CB004' };
  assert.equal(utils.bolehAksesCabang('CB002', s), true);
  assert.equal(utils.bolehAksesCabang('cb004', s), true);
  assert.equal(utils.bolehAksesCabang('CB001', s), false);
});
tes('admin boleh semua', () => {
  assert.equal(utils.bolehAksesCabang('CB009', { role: 'admin', idCabang: null }), true);
});

console.log('\ndisplayKode() / isManualKode()');
tes('kode katalog tampil apa adanya', () => {
  assert.equal(utils.displayKode('AB123'), 'AB123');
  assert.equal(utils.isManualKode('AB123'), false);
});
tes('kode manual server tampil sebagai -', () => {
  assert.equal(utils.displayKode('MNL-20261203-101500-CB001-01'), '-');
  assert.equal(utils.isManualKode('MNL-20261203-101500-CB001-01'), true);
});
tes('penanda lama tetap dikenali', () => {
  assert.equal(utils.displayKode('-'), '-');
  assert.equal(utils.displayKode('_manual_1234_abcd'), '-');
  assert.equal(utils.displayKode(''), '-');
  assert.equal(utils.displayKode(null), '-');
});

console.log('\nwitaDayRange() / todayWita()');
tes('batas hari dihitung +08:00', () => {
  const r = utils.witaDayRange('2026-12-03');
  assert.equal(r.from.toISOString(), '2026-12-02T16:00:00.000Z');
  assert.equal(r.to.toISOString(), '2026-12-03T15:59:59.999Z');
});
tes('tanggal tidak valid ditolak', () => {
  assert.equal(utils.witaDayRange('03-12-2026'), null);
  assert.equal(utils.witaDayRange(''), null);
  assert.equal(utils.witaDayRange(null), null);
});
tes('todayWita memakai tanggal WITA, bukan UTC', () => {
  // 2026-12-03T17:30Z = 2026-12-04 01:30 WITA
  assert.equal(utils.todayWita(new Date('2026-12-03T17:30:00Z')), '2026-12-04');
  // 2026-12-03T15:30Z = 2026-12-03 23:30 WITA
  assert.equal(utils.todayWita(new Date('2026-12-03T15:30:00Z')), '2026-12-03');
});
tes('order pagi WITA tetap masuk filter Hari Ini', () => {
  const hariIni = utils.todayWita(new Date('2026-12-03T01:00:00Z')); // 09:00 WITA
  const r = utils.witaDayRange(hariIni);
  const orderPagi = new Date('2026-12-03T00:30:00+08:00'); // 00:30 WITA
  assert.ok(orderPagi >= r.from && orderPagi <= r.to);
});

console.log('\nclientOrderId()');
tes('format sah & unik', () => {
  const a = utils.clientOrderId();
  const b = utils.clientOrderId();
  assert.match(a, /^CO-[A-Z0-9]+-[A-Z0-9]{6}$/);
  assert.notEqual(a, b);
});

console.log('\n' + lulus + ' tes lulus' + (process.exitCode ? ' (ada yang gagal)' : ''));
