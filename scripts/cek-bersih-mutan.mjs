// Verifikasi kode produksi TIDAK tertinggal termutasi.
//
// Memeriksa bahwa setiap teks `ganti` dari harness mutan TIDAK hadir di kode
// produksi. Kalau hadir, berarti harness terbunuh sebelum sempat memulihkan.
import fs from 'node:fs';

const periksa = [
  ['src/lib/utils.ts', ['  if (teks === undefined) {', '  return teks;', '{ minimumFractionDigits: 1']],
  ['src/lib/pengiriman.ts', ["status === 'PENDING'", 'Number(l.revisiKe)']],
  [
    'src/lib/pengiriman-detail.ts',
    ['l.lengkapDiperiksa === false', "daftar.find((l) => l && l.status === 'AKTIF');"],
  ],
  // `revisi_aktif` hanya boleh muncul di KOMENTAR penjelas, bukan di kode.
  // Pemeriksaan memakai bentuk pemakaian nyata, bukan kata telanjang - kalau
  // tidak, komentar yang menjelaskan kenapa field itu tidak dipakai justru
  // dilaporkan sebagai sisa mutan.
  ['src/lib/dashboard.ts', ['(baris as { revisi_aktif?: unknown })', 'revisi >= 0', 'jumlah >= 1']],
  ['src/lib/tampilan.ts', ['        false ||']],
];

let buruk = 0;
for (const [berkas, daftar] of periksa) {
  const isi = fs.readFileSync(berkas, 'utf8');
  for (const pola of daftar) {
    if (isi.includes(pola)) {
      console.log('MASIH ADA:', berkas, JSON.stringify(pola));
      buruk++;
    }
  }
}
console.log(buruk === 0 ? 'KODE PRODUKSI BERSIH' : 'ADA ' + buruk + ' SISA MUTAN');
process.exitCode = buruk === 0 ? 0 : 1;
