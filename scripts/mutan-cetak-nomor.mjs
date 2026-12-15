// Kendali negatif untuk komponen CETAK: membuktikan tes peramban benar-benar
// menangkap kertas yang mencetak nomor transaksi menyimpang.
//
// Jalankan: node scripts/mutan-cetak-nomor.mjs
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const AKAR = 'C:/Users/kassa/gudanghub';
const BERKAS = AKAR + '/src/components/pengiriman/cetak-dokumen.tsx';
const TES = AKAR + '/test/cetak-surat-jalan-peramban.mjs';

const daftar = [
  {
    nama: 'komponen cetak memakai field nomorTransaksi dari server',
    cari: 'const nomorTransaksi = nomorTransaksiDari(lembar.nomorSj, lembar.kodeToko);',
    ganti: 'const nomorTransaksi = (lembar as any).nomorTransaksi || "";',
    harusGagal: 'nomor transaksi TIDAK diambil dari field kedua yang menyimpang',
  },
  {
    nama: 'nomor transaksi mencetak nomor surat jalan LENGKAP',
    cari: 'const nomorTransaksi = nomorTransaksiDari(lembar.nomorSj, lembar.kodeToko);',
    ganti: 'const nomorTransaksi = lembar.nomorSj;',
    harusGagal: 'nomor transaksi adalah nomor surat jalan TANPA kode toko',
  },
];

const b = BERKAS + '.mutan-backup';
if (existsSync(b)) throw new Error('cadangan lama tertinggal: ' + b);
const asli = readFileSync(BERKAS, 'utf8');

let tertangkap = 0;
for (const m of daftar) {
  const jumlah = asli.split(m.cari).length - 1;
  if (jumlah !== 1) throw new Error('pola muncul ' + jumlah + ' kali: ' + m.cari);
  let keluaran = '';
  let gagal = true;
  writeFileSync(b, asli, 'utf8');
  try {
    writeFileSync(BERKAS, asli.replace(m.cari, m.ganti), 'utf8');
    const r = spawnSync(process.execPath, [TES], { cwd: AKAR, encoding: 'utf8' });
    keluaran = (r.stdout || '') + (r.stderr || '');
    gagal = r.status !== 0;
  } finally {
    writeFileSync(BERKAS, readFileSync(b, 'utf8'), 'utf8');
    unlinkSync(b);
  }
  const menunjuk = keluaran.includes(m.harusGagal);
  const ok = gagal && menunjuk;
  if (ok) tertangkap++;
  console.log(
    (ok ? 'TERTANGKAP  ' : 'LOLOS       ') + m.nama + ' | gagal: ' + gagal + ' | menunjuk: ' + menunjuk,
  );
  if (!ok) console.log('   keluaran: ' + keluaran.slice(-600));
}

console.log('');
console.log(tertangkap + '/' + daftar.length + ' TERTANGKAP');
if (tertangkap !== daftar.length) process.exitCode = 1;
