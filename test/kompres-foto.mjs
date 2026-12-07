// Tes logika kompresi foto.
//
// Yang diuji hanya lapisan MURNI (perhitungan ukuran dan dimensi), tanpa
// peramban. Itu bukan kekurangan: bagian yang paling sering salah adalah
// aritmetikanya - berkas dianggap muat padahal tidak, atau gambar dikecilkan
// sampai tak terbaca. Canvas-nya sendiri disediakan peramban dan tidak masuk
// akal ditiru di sini.
//
// Jalankan: node test/kompres-foto.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const m = await loadTsModule(resolve(here, '../src/lib/kompres-foto.ts'), 'kompres-foto.mjs');

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('        ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
};

// ── ukuranDataUrl ────────────────────────────────────────────────────────
// Salah hitung di sini berarti berkas lolos pemeriksaan lalu ditolak Worker
// dengan pesan yang tidak bisa ditindaklanjuti petugas.

tes('ukuran base64 tanpa padding dihitung tepat', () => {
  // "AAAA" = 3 byte
  assert.equal(m.ukuranDataUrl('data:image/jpeg;base64,AAAA'), 3);
});

tes('ukuran base64 dengan satu padding dihitung tepat', () => {
  // "AAA=" = 2 byte
  assert.equal(m.ukuranDataUrl('data:image/jpeg;base64,AAA='), 2);
});

tes('ukuran base64 dengan dua padding dihitung tepat', () => {
  // "AA==" = 1 byte
  assert.equal(m.ukuranDataUrl('data:image/jpeg;base64,AA=='), 1);
});

tes('dataUrl kosong atau rusak menghasilkan 0, bukan NaN', () => {
  assert.equal(m.ukuranDataUrl(''), 0);
  assert.equal(m.ukuranDataUrl('bukan-data-url'), 0);
  assert.equal(m.ukuranDataUrl('data:image/jpeg;base64,'), 0);
  assert.equal(m.ukuranDataUrl(null), 0);
});

tes('ukuran sebanding dengan panjang base64', () => {
  // 4000 karakter base64 tanpa padding = 3000 byte
  const besar = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  assert.equal(m.ukuranDataUrl(besar), 3000);
});

// ── hitungDimensi ────────────────────────────────────────────────────────

tes('gambar yang sudah kecil TIDAK diperbesar', () => {
  const d = m.hitungDimensi(800, 600, 1600);
  assert.equal(d.lebar, 800);
  assert.equal(d.tinggi, 600);
});

tes('gambar besar diperkecil dengan rasio aspek tetap', () => {
  const d = m.hitungDimensi(4000, 3000, 1600);
  assert.equal(d.lebar, 1600);
  assert.equal(d.tinggi, 1200);
});

tes('potret (tinggi > lebar) juga diskalakan pada sisi terpanjang', () => {
  const d = m.hitungDimensi(1200, 4000, 1600);
  assert.equal(d.tinggi, 1600);
  assert.equal(d.lebar, 480);
});

tes('dimensi tidak pernah 0 walau rasio sangat ekstrem', () => {
  const d = m.hitungDimensi(10000, 5, 1600);
  assert.ok(d.lebar >= 1, 'lebar minimal 1');
  assert.ok(d.tinggi >= 1, 'tinggi minimal 1');
});

tes('dimensi tak diketahui tidak menghasilkan NaN', () => {
  const d = m.hitungDimensi(0, 0, 1600);
  assert.equal(d.lebar, 0);
  assert.equal(d.tinggi, 0);
});

// ── rencanaKompresi ──────────────────────────────────────────────────────

tes('rencana menurunkan kualitas bertahap, bukan satu tebakan', () => {
  const r = m.rencanaKompresi({ lebar: 4000, tinggi: 3000 });
  assert.ok(r.percobaan.length >= 3, 'harus ada beberapa percobaan');
  const kualitas = r.percobaan.map((p) => p.kualitas);
  for (let i = 1; i < kualitas.length; i++) {
    assert.ok(
      kualitas[i] <= kualitas[i - 1],
      'kualitas harus menurun atau sama, bukan naik lagi: ' + kualitas.join(', '),
    );
  }
});

tes('kualitas terendah tidak turun di bawah 0.5 (foto harus tetap terbaca)', () => {
  const r = m.rencanaKompresi({ lebar: 4000, tinggi: 3000 });
  const terendah = Math.min(...r.percobaan.map((p) => p.kualitas));
  assert.ok(terendah >= 0.5, 'kualitas terendah ' + terendah + ' terlalu rendah');
});

tes('sisi maksimal tidak melebihi gambar asli', () => {
  const r = m.rencanaKompresi({ lebar: 640, tinggi: 480 });
  assert.equal(r.sisiMaks, 640, 'gambar kecil tidak boleh dinaikkan sisinya');
});

tes('gambar raksasa dibatasi sisi maksimal', () => {
  const r = m.rencanaKompresi({ lebar: 8000, tinggi: 6000 });
  assert.equal(r.sisiMaks, m.SISI_MAKS);
});

tes('ukuran tak diketahui tetap menghasilkan rencana yang bisa dijalankan', () => {
  const r = m.rencanaKompresi({});
  assert.ok(r.percobaan.length > 0, 'harus tetap ada percobaan');
  assert.ok(r.sisiMaks > 0, 'sisi maksimal harus angka positif');
  assert.ok(Number.isFinite(r.batasByte) && r.batasByte > 0);
});

// ── cukupKecil ───────────────────────────────────────────────────────────

tes('cukupKecil memakai batas yang diberikan, bukan batas bawaan', () => {
  const dataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(400); // 300 byte
  assert.equal(m.cukupKecil(dataUrl, 1000), true);
  assert.equal(m.cukupKecil(dataUrl, 100), false);
});

tes('sasaran internal lebih kecil dari batas keras Worker', () => {
  // Kalau sasaran menyamai batas, base64 (yang membengkak ~33%) akan membuat
  // berkas yang "lulus" di klien tetapi ditolak Worker.
  assert.ok(
    m.SASARAN_BYTE < m.BATAS_BERKAS_BYTE,
    'sasaran (' + m.SASARAN_BYTE + ') harus di bawah batas Worker (' + m.BATAS_BERKAS_BYTE + ')',
  );
  const ruangBase64 = m.SASARAN_BYTE * 1.34;
  assert.ok(
    ruangBase64 <= m.BATAS_BERKAS_BYTE,
    'sasaran setelah pembengkakan base64 (' + Math.round(ruangBase64) + ') harus masih muat',
  );
});

console.log('\n' + lulus + ' lulus');
if (process.exitCode) {
  console.error('ADA TES GAGAL');
}
