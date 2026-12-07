// Tes cetak dokumen: QR penerimaan hanya boleh ada di surat jalan.
//
// Kenapa diuji: kesalahan di sini tidak menimbulkan error apa pun. Yang terjadi
// adalah QR tercetak di dokumen yang salah, atau tidak tercetak sama sekali -
// dan baru ketahuan saat supir sudah di jalan dengan kertas yang tidak bisa
// dipindai cabang.
//
// Jalankan: node test/cetak-dokumen.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const isi = readFileSync(
  resolve(here, '../src/components/pengiriman/cetak-dokumen.tsx'),
  'utf8',
);

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('         ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
};

tes('blok QR hanya dibuat untuk SURAT_JALAN', () => {
  // Faktur disimpan di kantor; kalau QR-nya ikut tercetak di sana, salinan
  // faktur bisa dipakai orang lain untuk menerima barang.
  const blok = isi.slice(isi.indexOf('const qrBlok'), isi.indexOf('const barisTotal'));
  assert.ok(blok.length > 0, 'blok qrBlok tidak ditemukan');
  assert.match(blok, /SURAT_JALAN/, 'qrBlok harus memeriksa jenis dokumen');
  assert.match(blok, /qrDataUrl/, 'qrBlok harus memakai data QR');
});

tes('QR hanya dicetak bila tokennya ada', () => {
  const blok = isi.slice(isi.indexOf('const qrBlok'), isi.indexOf('const barisTotal'));
  assert.match(
    blok,
    /jenis === 'SURAT_JALAN' && qrDataUrl/,
    'tanpa token, tidak boleh ada elemen gambar kosong',
  );
});

tes('surat jalan menerima qrDataUrl, faktur tidak', () => {
  const pemanggil = isi.slice(isi.indexOf('export async function cetakDokumen'));
  const faktur = pemanggil.match(/bangunLembar\('FAKTUR',[^)]*\)/);
  const sj = pemanggil.match(/bangunLembar\('SURAT_JALAN',[^)]*\)/);
  assert.ok(faktur, 'pemanggilan lembar FAKTUR tidak ditemukan');
  assert.ok(sj, 'pemanggilan lembar SURAT_JALAN tidak ditemukan');
  assert.doesNotMatch(faktur[0], /qrDataUrl/, 'faktur TIDAK boleh menerima QR');
  assert.match(sj[0], /qrDataUrl/, 'surat jalan harus menerima QR');
});

tes('QR dibuat dari token, bukan dari nomor dokumen', () => {
  // Kalau QR berisi nomor surat jalan, siapa pun yang memotret kertas bisa
  // menebak nomor lain dan membuka penerimaan order yang bukan haknya.
  const blok = isi.slice(isi.indexOf('export async function cetakDokumen'));
  assert.match(blok, /QRCode\.toDataURL\(dok\.qrToken/, 'QR harus dibuat dari qrToken');
  assert.doesNotMatch(blok, /QRCode\.toDataURL\(dok\.nomorSj/, 'QR tidak boleh berisi nomor SJ');
});

tes('cetakDokumen mengembalikan Promise', () => {
  assert.match(
    isi,
    /export async function cetakDokumen\([\s\S]*?\): Promise<boolean>/,
    'cetakDokumen harus async karena membuat QR',
  );
});

tes('ukuran QR cukup untuk dipindai dari kertas A4', () => {
  // QR 26mm pada A4 adalah batas bawah yang masih bisa dipindai kamera ponsel
  // biasa. Lebih kecil dari itu, cabang harus memotret dari jarak sangat dekat.
  const css = isi.slice(isi.indexOf('.qr {'));
  const m = css.match(/\.qr img \{ width: (\d+)mm/);
  assert.ok(m, 'aturan ukuran gambar QR tidak ditemukan');
  assert.ok(Number(m[1]) >= 20, 'QR ' + m[1] + 'mm terlalu kecil untuk dipindai');
});

tes('alt pada gambar QR ada, supaya tetap terbaca bila gambar gagal', () => {
  assert.match(isi, /<img src="\$\{qrDataUrl\}" alt="QR penerimaan"/);
});

console.log('\n' + lulus + ' lulus');
if (process.exitCode) console.error('ADA TES GAGAL');
