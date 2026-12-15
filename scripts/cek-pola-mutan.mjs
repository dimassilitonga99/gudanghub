// Periksa pola TANPA memutasi apa pun. Baca-saja.
import fs from 'node:fs';

const daftar = [
  {
    berkas: 'src/lib/utils.ts',
    pola: [
      "if (typeof n !== 'number' || !Number.isFinite(n)) {",
      "    throw new Error('Angka yang akan dicetak tidak terbaca: ' + String(n));",
      '{ minimumFractionDigits: 2, maximumFractionDigits: 2 }',
      "  return teks.replace(/[\\u00a0\\u202f]/g, ' ');",
      "  if (typeof teks !== 'string') {",
    ],
  },
  {
    berkas: 'src/lib/pengiriman.ts',
    pola: [
      "  if (status === 'PREPARED') return 'terbitkan';",
      "  if (status === 'PROBLEM') return 'terbitkan-revisi';",
      "    status === 'PROBLEM'\n  );",
      "  if (typeof revisiKe !== 'number' || !Number.isInteger(revisiKe) || revisiKe < 1) return '';",
      "  const aktif = daftar.filter((l) => l && typeof l === 'object' && l.status === 'AKTIF');",
    ],
  },
  {
    berkas: 'src/lib/pengiriman-detail.ts',
    pola: [
      '    .map((l) => Number(l.id))',
      "  const dipilih = daftar.find(\n    (l) => l && l.status === 'AKTIF' && Number(l.id) === Number(lembarId),\n  );",
      '    if (!Array.isArray(l.item) || l.item.length === 0) continue;',
      '    if (l.lengkapDiperiksa === true) continue;',
    ],
  },
  {
    berkas: 'src/lib/dashboard.ts',
    pola: [
      '  const revisi = r.revisi_maks;',
      "  if (typeof jumlah === 'number' && Number.isInteger(jumlah) && jumlah > 1) {",
      "  if (typeof revisi === 'number' && Number.isInteger(revisi) && revisi > 0) {",
    ],
  },
  {
    berkas: 'src/lib/tampilan.ts',
    pola: ['        semuaNomor.some((n) => n.includes(q)) ||'],
  },
];

let buruk = 0;
for (const d of daftar) {
  const asli = fs.readFileSync(d.berkas, 'utf8');
  const crlf = asli.includes('\r\n');
  for (const p of d.pola) {
    const cari = crlf ? p.replace(/\n/g, '\r\n') : p;
    const jumlah = asli.split(cari).length - 1;
    if (jumlah !== 1) {
      console.log(`[?] ${d.berkas}: pola muncul ${jumlah}x -> ${JSON.stringify(p)}`);
      buruk++;
    }
  }
}
console.log(buruk === 0 ? 'SEMUA POLA UNIK' : `${buruk} POLA BERMASALAH`);
