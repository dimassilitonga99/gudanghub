// Mutan untuk Task 10, 11, dan 12 (repo web).
//
// Setiap mutan menunjuk tes yang PERILAKUNYA benar-benar berubah bila mutasi
// dipasang. Mutan yang tidak mengubah perilaku apa pun adalah mutan ekuivalen:
// ia akan selalu LOLOS dan tidak membuktikan apa pun, jadi tidak ditulis di
// sini.
//
// Jalankan SENDIRIAN, tidak bersamaan dengan tes lain atau harness lain pada
// berkas yang sama: dua harness pada satu berkas saling menimpa cadangan, dan
// penjalanan kedua memulihkan dari cadangan yang SUDAH TERMUTASI.
//
//   node scripts/mutan-task10-12.mjs
//
// Berkas produksi yang dimutasi ditulis sebagai `.ts`/`.tsx` DI DALAM repo,
// bukan salinan `.mjs` di direktori sementara: `loadTsModule` memilih loader
// esbuild dari ekstensi, dan salinan `.mjs` berisi anotasi tipe akan gagal
// dimuat - tesnya mati sebelum satu pun asersi jalan.
import { jalankanMutan, periksaPola, BERKAS_UTILS, BERKAS_PENGIRIMAN, BERKAS_DETAIL, BERKAS_DASHBOARD, BERKAS_TAMPILAN } from './harness-mutan.mjs';

// ── formatJml (Task 10) ──────────────────────────────────────────────
const mutanUtils = [
  {
    nama: 'formatJml menerima string angka',
    // `'144'` harus DITOLAK. Kalau typeof diperlonggar, surat jalan bisa
    // mencetak angka yang datang dari kolom teks tanpa ada yang sadar.
    cari: "if (typeof n !== 'number' || !Number.isFinite(n)) {",
    ganti: "if (!Number.isFinite(Number(n))) {",
  },
  {
    nama: 'formatJml mengembalikan 0,00 untuk NaN alih-alih melempar',
    cari: "    throw new Error('Angka yang akan dicetak tidak terbaca: ' + String(n));",
    ganti: "    return '0,00';",
  },
  {
    nama: 'formatJml memakai satu desimal',
    cari: "{ minimumFractionDigits: 2, maximumFractionDigits: 2 }",
    ganti: "{ minimumFractionDigits: 1, maximumFractionDigits: 1 }",
  },
  {
    nama: 'rapikanSpasiAngka membiarkan spasi tak-putus',
    // Mutan ini dulu dipasang pada `.replace` DI DALAM `formatJml`, dan LOLOS
    // karena `toLocaleString('id-ID')` pada mesin ini tidak pernah menghasilkan
    // U+00A0 - mutannya ekuivalen. Sekarang aturannya hidup di fungsi sendiri
    // yang diuji dengan masukan SINTETIS, jadi penghapusannya benar-benar
    // mengubah perilaku yang diuji.
    cari: "  return teks.replace(/[\\u00a0\\u202f]/g, ' ');",
    ganti: '  return teks;',
  },
  {
    nama: 'rapikanSpasiAngka menerima nilai bukan teks',
    cari: "  if (typeof teks !== 'string') {",
    ganti: '  if (teks === undefined) {',
  },
];

// ── pengiriman.ts: ruteTerbitkan, labelRevisi, ringkasLembar (Task 11) ──
const mutanPengiriman = [
  {
    nama: 'ruteTerbitkan mengarahkan REVISI_DOKUMEN ke terbitkan',
    // Kalau REVISI_DOKUMEN masuk jalur `terbitkan`, SELURUH lembar diterbitkan
    // ulang padahal checker mungkin hanya menemukan satu baris di satu kertas.
    cari: "  if (status === 'PREPARED') return 'terbitkan';",
    ganti:
      "  if (status === 'PREPARED') return 'terbitkan';\n  if (status === 'REVISI_DOKUMEN') return 'terbitkan';",
  },
  {
    nama: 'ruteTerbitkan mengembalikan terbitkan untuk status asing',
    cari: "  if (status === 'PROBLEM') return 'terbitkan-revisi';",
    ganti: "  if (status === 'PROBLEM') return 'terbitkan-revisi';\n  return 'terbitkan';",
  },
  {
    nama: 'bolehTerbitkanLembar menerima PENDING',
    // PENDING belum punya dokumen apa pun; mengizinkannya membuat tombol
    // "terbitkan ulang" muncul di order yang belum pernah terbit.
    cari: "    status === 'PROBLEM'\n  );",
    ganti: "    status === 'PROBLEM' ||\n    status === 'PENDING'\n  );",
  },
  {
    nama: 'labelRevisi menampilkan Revisi 0',
    cari: "  if (typeof revisiKe !== 'number' || !Number.isInteger(revisiKe) || revisiKe < 1) return '';",
    ganti: "  if (typeof revisiKe !== 'number' || !Number.isInteger(revisiKe) || revisiKe < 0) return '';",
  },
  {
    nama: 'labelRevisi menerima angka pecahan',
    cari: "  if (typeof revisiKe !== 'number' || !Number.isInteger(revisiKe) || revisiKe < 1) return '';",
    ganti: "  if (typeof revisiKe !== 'number' || revisiKe < 1) return '';",
  },
  {
    nama: 'ringkasLembar menghitung lembar BATAL',
    cari: "  const aktif = daftar.filter((l) => l && typeof l === 'object' && l.status === 'AKTIF');",
    ganti: "  const aktif = daftar.filter((l) => l && typeof l === 'object');",
  },
];

// ── pengiriman-detail.ts: kunciRevisi, isiCekBaris, lembarUntukDiperiksa ──
const mutanDetail = [
  {
    nama: 'kunciRevisi memakai revisiKe, bukan id lembar',
    // Dua kertas yang sama-sama revisi 0 akan menghasilkan kunci yang SAMA,
    // sehingga isian pemeriksaan kertas 1 terbawa ke kertas 2.
    cari: '    .map((l) => Number(l.id))',
    ganti: '    .map((l) => Number(l.revisiKe))',
  },
  {
    nama: 'isiCekBaris memakai lembar pertama, bukan lembar yang diminta',
    // Pemeriksaan terikat pada SATU kertas. Kalau lembar yang diminta diabaikan,
    // kertas 2 ikut terisi hasil pemeriksaan kertas 1.
    cari: '  const dipilih = daftar.find(\n    (l) => l && l.status === \'AKTIF\' && Number(l.id) === Number(lembarId),\n  );',
    ganti: '  const dipilih = daftar.find((l) => l && l.status === \'AKTIF\');',
  },
  {
    nama: 'lembarUntukDiperiksa menerima lembar tanpa item',
    cari: '    if (!Array.isArray(l.item) || l.item.length === 0) continue;',
    ganti: '    if (!Array.isArray(l.item)) continue;',
  },
  {
    nama: 'lembarUntukDiperiksa mengabaikan tanda lengkap',
    cari: '    if (l.lengkapDiperiksa === true) continue;',
    ganti: '    if (l.lengkapDiperiksa === false) continue;',
  },
];

// ── dashboard.ts: badgePengiriman (Task 12) ────────────────────────────
const mutanDashboard = [
  {
    nama: 'badgePengiriman memakai field lama revisi_aktif',
    cari: '  const revisi = r.revisi_maks;',
    ganti: '  const revisi = (baris as { revisi_aktif?: unknown }).revisi_aktif;',
  },
  {
    nama: 'badgePengiriman menampilkan +N untuk satu lembar',
    cari: '  if (typeof jumlah === \'number\' && Number.isInteger(jumlah) && jumlah > 1) {',
    ganti: '  if (typeof jumlah === \'number\' && Number.isInteger(jumlah) && jumlah >= 1) {',
  },
  {
    nama: 'badgePengiriman menerima jumlah_lembar berupa string',
    cari: '  if (typeof jumlah === \'number\' && Number.isInteger(jumlah) && jumlah > 1) {',
    ganti: '  if (Number.isInteger(Number(jumlah)) && Number(jumlah) > 1) {',
  },
  {
    nama: 'badgePengiriman menampilkan revisi 0',
    cari: '  if (typeof revisi === \'number\' && Number.isInteger(revisi) && revisi > 0) {',
    ganti: '  if (typeof revisi === \'number\' && Number.isInteger(revisi) && revisi >= 0) {',
  },
];

// ── tampilan.ts: pencarian semua nomor surat jalan (Task 12) ───────────
const mutanTampilan = [
  {
    nama: 'pencarian mengabaikan nomor surat jalan kertas kedua',
    cari: '        semuaNomor.some((n) => n.includes(q)) ||',
    ganti: '        false ||',
  },
];

const tugas = [
  { berkas: BERKAS_UTILS, berkasTes: 'test/lib-utils.mjs', daftar: mutanUtils },
  { berkas: BERKAS_PENGIRIMAN, berkasTes: 'test/pengiriman-lib.mjs', daftar: mutanPengiriman },
  { berkas: BERKAS_DETAIL, berkasTes: 'test/pengiriman-detail.mjs', daftar: mutanDetail },
  { berkas: BERKAS_DASHBOARD, berkasTes: 'test/dashboard-lib.mjs', daftar: mutanDashboard },
  { berkas: BERKAS_TAMPILAN, berkasTes: 'test/tampilan-lib.mjs', daftar: mutanTampilan },
];

// Periksa SEMUA pola lebih dulu. Pola yang tidak unik akan dilaporkan
// `POLA-GANDA` dan mutannya tidak pernah diuji - lebih baik ketahuan sebelum
// satu berkas pun ditulis.
let buruk = 0;
for (const t of tugas) buruk += periksaPola(t.berkas, t.daftar);
if (buruk > 0) {
  console.log(`\n${buruk} pola bermasalah. Tidak ada mutan yang dijalankan.`);
  process.exit(1);
}

// Satu berkas hanya dimutasi SATU proses, berurutan.
for (const t of tugas) {
  console.log(`\n=== ${t.berkas} ===`);
  await jalankanMutan(t);
}
