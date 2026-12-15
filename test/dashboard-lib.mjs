// test/dashboard-lib.mjs
//
// Tes perilaku `src/lib/dashboard.ts`: aturan tampilan Dashboard yang dipindah
// keluar dari JSX supaya bisa diuji. Semua tes di sini menguji NILAI KEMBALIAN,
// bukan teks berkas - mutan yang mengubah arti tanpa mengubah teks harus gagal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');

// Jalur bisa diganti lewat env supaya harness uji mutasi bisa menunjuk salinan
// modul yang sudah dimutasi. Mutan WAJIB ditulis sebagai `.ts`: esbuild memilih
// loader dari ekstensi, dan salinan `.mjs` berisi anotasi tipe akan gagal dimuat -
// tesnya mati sebelum satu pun asersi jalan, dan semua mutan tampak "tertangkap".
const berkasModul = process.env.DASHBOARD_MODUL || resolve(akar, 'src/lib/dashboard.ts');
const m = await loadTsModule(berkasModul, 'dashboard.mjs');

let lulus = 0;
let gagal = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.error('  GAGAL  ' + nama);
    console.error('         ' + (e && e.message ? e.message : String(e)));
    process.exitCode = 1;
  }
};

console.log('\nPREFERENSI YANG DIPAKAI LAYAR');

tes('tanpa data server, preferensi jatuh ke nilai kosong yang aman', () => {
  const p = m.preferensiTampil(null, null);
  assert.equal(p.tabPembuka, '');
  assert.deepEqual(p.urutanTab, []);
  assert.deepEqual(p.tabTersembunyi, []);
});

tes('preferensi server dipakai saat belum ada hasil simpan lokal', () => {
  const ringkasan = {
    tab: { pembuka: 'pengiriman', urutan: ['pengiriman', 'hari-ini'], tersembunyi: ['stok'] },
  };
  const p = m.preferensiTampil(null, ringkasan);
  assert.equal(p.tabPembuka, 'pengiriman');
  assert.deepEqual(p.urutanTab, ['pengiriman', 'hari-ini']);
  assert.deepEqual(p.tabTersembunyi, ['stok']);
});

tes('hasil simpan lokal MENANG atas data server', () => {
  // Arah ini yang benar: pengguna baru menekan Simpan dan harus melihat
  // hasilnya seketika, bukan menunggu penyegaran.
  const lokal = { tabPembuka: 'selisih', urutanTab: ['selisih'], tabTersembunyi: [] };
  const ringkasan = {
    tab: { pembuka: 'pengiriman', urutan: ['pengiriman'], tersembunyi: [] },
  };
  const p = m.preferensiTampil(lokal, ringkasan);
  assert.equal(p.tabPembuka, 'selisih');
  assert.deepEqual(p.urutanTab, ['selisih']);
});

tes('bentuk tab server yang asing TIDAK diteruskan apa adanya', () => {
  // `urutan` yang bukan array akan membuat `susunTab` memperlakukannya sebagai
  // daftar kosong; meneruskannya apa adanya menyembunyikan kerusakan bentuk.
  const p = m.preferensiTampil(null, { tab: { pembuka: 7, urutan: 'x', tersembunyi: {} } });
  assert.equal(p.tabPembuka, '');
  assert.deepEqual(p.urutanTab, []);
  assert.deepEqual(p.tabTersembunyi, []);
});

tes('tab yang tidak ada sama sekali tidak melempar', () => {
  const p = m.preferensiTampil(null, {});
  assert.deepEqual(p.urutanTab, []);
});

console.log('\nKEADAAN LAYAR');

tes('belum ada data dan masih memuat -> skeleton', () => {
  assert.equal(m.keadaanDashboard(true, '', false), 'memuat');
});

tes('data sudah ada -> siap, walau sedang menyegarkan', () => {
  // Skeleton di atas data yang sudah tampil = F5: posisi gulir hilang dan
  // pengaturan yang sedang diisi ikut terbuang.
  assert.equal(m.keadaanDashboard(true, '', true), 'siap');
});

tes('galat tanpa data -> layar galat', () => {
  assert.equal(m.keadaanDashboard(false, 'jaringan putus', false), 'galat');
});

tes('galat DI ATAS data -> tetap siap, bukan layar galat', () => {
  // Datanya masih sah; galat ditampilkan sebagai bilah, bukan mengganti layar.
  assert.equal(m.keadaanDashboard(false, 'jaringan putus', true), 'siap');
});

tes('selesai memuat tanpa galat dan tanpa data -> tetap memuat, bukan layar kosong', () => {
  // Keadaan ini hanya mungkin bila server menjawab sukses tanpa data. Layar
  // kosong tanpa penjelasan lebih buruk daripada skeleton.
  assert.equal(m.keadaanDashboard(false, '', false), 'memuat');
});

tes('galat berisi spasi saja TIDAK dianggap galat', () => {
  assert.equal(m.keadaanDashboard(false, '   ', false), 'memuat');
});

console.log('\nPERMINTAAN SIMPAN');

tes('tab wajib TIDAK bisa ikut tersembunyi saat disimpan', () => {
  // Server menolaknya. Kalau klien mengirim juga, pengguna melihat galat untuk
  // sesuatu yang bisa dirapikan sendiri.
  const kirim = m.permintaanSimpanPreferensi({
    tabPembuka: 'hari-ini',
    urutanTab: ['perlu-tindakan', 'hari-ini'],
    tabTersembunyi: ['perlu-tindakan', 'stok'],
  });
  assert.deepEqual(kirim.tabTersembunyi, ['stok']);
});

tes('tab pembuka yang tersembunyi diganti tab yang sah', () => {
  const kirim = m.permintaanSimpanPreferensi({
    tabPembuka: 'stok',
    urutanTab: ['hari-ini', 'stok'],
    tabTersembunyi: ['stok'],
  });
  assert.notEqual(kirim.tabPembuka, 'stok');
});

tes('tab pembuka kosong menjadi tab pembuka bawaan', () => {
  const kirim = m.permintaanSimpanPreferensi({ tabPembuka: '', urutanTab: [], tabTersembunyi: [] });
  assert.equal(kirim.tabPembuka, 'hari-ini');
});

tes('nama tab yang tidak dikenal dibuang dari urutan', () => {
  const kirim = m.permintaanSimpanPreferensi({
    tabPembuka: 'hari-ini',
    urutanTab: ['hari-ini', 'tab-hantu'],
    tabTersembunyi: [],
  });
  assert.deepEqual(kirim.urutanTab, ['hari-ini']);
});

console.log('\nPREFERENSI DARI JAWABAN SERVER');

tes('jawaban server dipakai, bukan yang dikirim', () => {
  const dikirim = { tabPembuka: 'hari-ini', urutanTab: ['hari-ini'], tabTersembunyi: [] };
  const hasil = m.preferensiDariJawaban(
    { tabPembuka: 'pengiriman', urutanTab: ['pengiriman'], tabTersembunyi: ['stok'] },
    dikirim,
  );
  assert.equal(hasil.tabPembuka, 'pengiriman');
  assert.deepEqual(hasil.urutanTab, ['pengiriman']);
  assert.deepEqual(hasil.tabTersembunyi, ['stok']);
});

tes('field yang tidak dikembalikan server memakai nilai yang dikirim', () => {
  // Satu field hilang tidak boleh mengosongkan seluruh pengaturan.
  const dikirim = { tabPembuka: 'hari-ini', urutanTab: ['hari-ini', 'stok'], tabTersembunyi: ['stok'] };
  const hasil = m.preferensiDariJawaban({}, dikirim);
  assert.equal(hasil.tabPembuka, 'hari-ini');
  assert.deepEqual(hasil.urutanTab, ['hari-ini', 'stok']);
  assert.deepEqual(hasil.tabTersembunyi, ['stok']);
});

tes('jawaban bukan objek tidak melempar', () => {
  const dikirim = { tabPembuka: 'hari-ini', urutanTab: ['hari-ini'], tabTersembunyi: [] };
  const hasil = m.preferensiDariJawaban(null, dikirim);
  assert.equal(hasil.tabPembuka, 'hari-ini');
});

tes('jawaban dengan bentuk salah memakai cadangan', () => {
  const dikirim = { tabPembuka: 'hari-ini', urutanTab: ['hari-ini'], tabTersembunyi: [] };
  const hasil = m.preferensiDariJawaban({ tabPembuka: 5, urutanTab: 'x', tabTersembunyi: 7 }, dikirim);
  assert.equal(hasil.tabPembuka, 'hari-ini');
  assert.deepEqual(hasil.urutanTab, ['hari-ini']);
  assert.deepEqual(hasil.tabTersembunyi, []);
});

console.log('\nTAB AKTIF');

const ENAM = ['perlu-tindakan', 'hari-ini', 'pengiriman', 'selisih', 'stok', 'performa'];

tes('pembuka dari server dipakai saat data sudah siap', () => {
  // Cacat nyata yang ditemukan uji peramban: pembuka dari server tidak pernah
  // dipakai karena tab aktif sudah terisi nilai bawaan pada render pertama.
  const h = m.tabAktifBerikutnya({
    tabAktif: '',
    idTampil: ENAM,
    pembuka: 'pengiriman',
    pembukaSudahDiterapkan: false,
    siap: true,
  });
  assert.equal(h.tabAktif, 'pengiriman');
  assert.equal(h.pembukaSudahDiterapkan, true);
});

tes('sebelum data siap, pembuka TIDAK diterapkan', () => {
  // Tanpa ini, tab bawaan dianggap "sudah diterapkan" dan pembuka server
  // diabaikan selamanya.
  const h = m.tabAktifBerikutnya({
    tabAktif: '',
    idTampil: ENAM,
    pembuka: 'hari-ini',
    pembukaSudahDiterapkan: false,
    siap: false,
  });
  assert.equal(h.pembukaSudahDiterapkan, false);
});

tes('pilihan pengguna TIDAK ditimpa setelah pembuka diterapkan', () => {
  const h = m.tabAktifBerikutnya({
    tabAktif: 'selisih',
    idTampil: ENAM,
    pembuka: 'pengiriman',
    pembukaSudahDiterapkan: true,
    siap: true,
  });
  assert.equal(h.tabAktif, 'selisih');
});

tes('tab aktif yang disembunyikan pindah ke tab pertama yang tampil', () => {
  // Membiarkannya berarti layar kosong: tab yang tidak ada di daftar tidak
  // dirender, dan admin mengira datanya hilang.
  const h = m.tabAktifBerikutnya({
    tabAktif: 'stok',
    idTampil: ['perlu-tindakan', 'hari-ini'],
    pembuka: 'hari-ini',
    pembukaSudahDiterapkan: true,
    siap: true,
  });
  assert.equal(h.tabAktif, 'perlu-tindakan');
});

tes('pembuka yang tidak ada di daftar tampil jatuh ke tab pertama', () => {
  const h = m.tabAktifBerikutnya({
    tabAktif: '',
    idTampil: ['perlu-tindakan', 'hari-ini'],
    pembuka: 'stok',
    pembukaSudahDiterapkan: false,
    siap: true,
  });
  assert.equal(h.tabAktif, 'perlu-tindakan');
});

tes('tanpa tab tampil, tab aktif tidak diubah', () => {
  const h = m.tabAktifBerikutnya({
    tabAktif: 'hari-ini',
    idTampil: [],
    pembuka: 'hari-ini',
    pembukaSudahDiterapkan: false,
    siap: true,
  });
  assert.equal(h.tabAktif, 'hari-ini');
  assert.equal(h.pembukaSudahDiterapkan, false);
});

tes('bentuk keadaan yang asing tidak melempar', () => {
  const h = m.tabAktifBerikutnya({});
  assert.equal(typeof h.tabAktif, 'string');
  assert.equal(h.pembukaSudahDiterapkan, false);
});

console.log('\nPEMAKAIAN DI HALAMAN');

tes('Dashboard.tsx memakai aturan bersama, bukan menyalin logikanya', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Dashboard.tsx'), 'utf8');
  // Asersi pernyataan UTUH: mutan yang memanggil fungsi lalu membuang hasilnya
  // (`void f(...); return x;`) tidak lolos.
  for (const pola of [
    '() => preferensiTampil(preferensiLokal, ringkasan)',
    'keadaanDashboard(memuat, galat, Boolean(ringkasan))',
    'const dikirim = permintaanSimpanPreferensi(nilai);',
    'setPreferensiLokal(preferensiDariJawaban(r.data, dikirim));',
    'siap: Boolean(ringkasan),',
  ]) {
    assert.ok(halaman.includes(pola), 'pola wajib ada: ' + pola);
  }
});

tes('Dashboard.tsx tidak lagi memegang state pemuatan sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Dashboard.tsx'), 'utf8');
  for (const terlarang of ['setMemuat(', 'const muat =', 'setMenyimpan(', 'setRingkasan(']) {
    assert.ok(!halaman.includes(terlarang), 'tidak boleh ada: ' + terlarang);
  }
});

tes('Dashboard.tsx membaca lewat useResource dan menulis lewat jalankanAksi', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/Dashboard.tsx'), 'utf8');
  assert.ok(halaman.includes('useResource<RingkasanDashboard>(KUNCI.dashboard'));
  assert.ok(halaman.includes('await jalankanAksi('));
  // Penanda proses wajib HIMPUNAN: satu slot mematikan penanda aksi lain.
  assert.ok(halaman.includes('useState<ReadonlySet<string>>'));
});

// ---------------------------------------------------------------------------
// selisihTerpotong: angka header berasal dari COUNT server, daftar di bawahnya
// dibatasi LIMIT. Header yang menyebut "150" di atas 100 baris membuat admin
// mengira sisanya hilang.
// ---------------------------------------------------------------------------
tes('selisihTerpotong: hanya bila server MENANDAI daftar dipotong', () => {
  assert.equal(m.selisihTerpotong(true, 150, 100), true);
  // Tanpa penanda server, selisih angka bisa berarti hal lain; menuduh
  // "dipotong" akan salah.
  assert.equal(m.selisihTerpotong(false, 150, 100), false);
});

tes('selisihTerpotong: daftar yang memuat semua baris bukan terpotong', () => {
  assert.equal(m.selisihTerpotong(true, 100, 100), false);
  assert.equal(m.selisihTerpotong(true, 3, 100), false);
});

tes('selisihTerpotong: nilai asing tidak jatuh ke "terpotong"', () => {
  for (const asing of [Number.NaN, Infinity, undefined, null, '5', {}]) {
    assert.equal(m.selisihTerpotong(true, asing, 0), false);
  }
  for (const asing of [Number.NaN, Infinity, undefined, null, '5', {}]) {
    assert.equal(m.selisihTerpotong(true, 10, asing), false);
  }
});

tes('badgePengiriman menampilkan jumlah lembar saat belum ada revisi', () => {
  // Angka-angka ini datang MENTAH dari server: `jumlah_lembar` dan `revisi_maks`
  // (basis 0). Web tidak boleh mengubahnya menjadi "terbitan ke berapa" di sini,
  // karena badge ini berbicara tentang KERTAS, bukan tentang nomor terbitan.
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: 0 }), '+3 lembar');
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: 2 }), 'revisi 2');
  // Satu lembar tanpa revisi adalah keadaan normal: tidak ada yang perlu
  // ditambahkan ke kartu, dan badge kosong berarti kartu tidak merender apa pun.
  assert.equal(m.badgePengiriman({ jumlah_lembar: 1, revisi_maks: 0 }), '');
  assert.equal(m.badgePengiriman({}), '');
  assert.equal(m.badgePengiriman(null), '');
  assert.equal(m.badgePengiriman(undefined), '');
  // Nilai tak terbaca TIDAK BOLEH dikarang menjadi angka. `'3'` bukan angka,
  // dan mencetak "+3 lembar" dari string berarti badge mengklaim sesuatu yang
  // tidak pernah dikatakan server.
  assert.equal(m.badgePengiriman({ jumlah_lembar: '3', revisi_maks: 0 }), '');
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: '2' }), '+3 lembar');
  assert.equal(m.badgePengiriman({ jumlah_lembar: 3, revisi_maks: null }), '+3 lembar');
  assert.equal(m.badgePengiriman({ jumlah_lembar: Number.NaN, revisi_maks: 0 }), '');
  // Kendali negatif terhadap `revisi_aktif` (nama field LAMA): field itu sudah
  // tidak dikirim server, jadi membacanya harus menghasilkan badge kosong -
  // bukan badge yang tampak benar karena kebetulan ada angka lain.
  assert.equal(m.badgePengiriman({ revisi_aktif: 2, jumlah_lembar: 1, revisi_maks: 0 }), '');
});

tes('TabSelisih menerima penanda terbatas dan menyebut daftar dipotong', () => {
  const komponen = readFileSync(resolve(akar, 'src/components/dashboard/tab-selisih.tsx'), 'utf8');
  assert.ok(komponen.includes('selisihTerpotong(terbatas, terbuka, belum.length)'));
  assert.ok(komponen.includes('Daftar di bawah menampilkan'));
  // Kendali negatif: syarat lama dihitung langsung di komponen.
  assert.ok(!komponen.includes('terbatas && terbuka > belum.length'));
  const halaman = readFileSync(resolve(akar, 'src/pages/Dashboard.tsx'), 'utf8');
  assert.ok(halaman.includes('terbatas={ringkasan.terbatas}'));
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
