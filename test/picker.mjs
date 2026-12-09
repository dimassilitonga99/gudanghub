// test/picker.mjs
//
// Aturan halaman picker (`/picker`): penyaringan cabang, penyaringan filter,
// pengurutan, nilai stok dari server, dan kelengkapan laporan.
//
// Kenapa diuji di sini: kesalahan pada aturan-aturan ini TIDAK menimbulkan
// error. Halaman tetap tampil, tombol tetap bisa ditekan, dan hasil akhirnya
// sering terlihat benar - yang hilang hanya ketikan picker, satu baris order
// yang tidak muncul, atau laporan yang terkirim dengan sebagian barang kosong.
// Itu persis jenis cacat yang lolos dari tes klik biasa, jadi aturannya diuji
// sebagai fungsi murni.
//
// Jalankan: node test/picker.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Jalur bisa diganti lewat env supaya harness uji mutasi bisa menunjuk salinan
// modul yang sudah dimutasi tanpa menyalin berkas tes ini. Mutan WAJIB ditulis
// sebagai .ts: esbuild memilih loader dari ekstensi, dan salinan .mjs berisi
// anotasi tipe akan gagal dimuat - tesnya mati sebelum satu pun asersi jalan.
const berkasModul = process.env.PICKER_MODUL || resolve(here, '../src/lib/picker.ts');
const p = await loadTsModule(berkasModul, 'picker.mjs');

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
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

/** Order dalam bentuk `getOrders`: kunci HURUF BESAR. */
const order = (ubahan = {}) => ({
  ORDER_ID: 'ORD-1',
  ID_CABANG: 'CB1',
  STATUS: 'PENDING',
  TANGGAL_ORDER: '01-06-2026 10:00:00',
  DETAIL: [
    { KODE_BARANG: 'A-1', NAMA_BARANG: 'Kursi', QTY: 5, SATUAN: 'PCS' },
    { KODE_BARANG: 'B-2', NAMA_BARANG: 'Meja', QTY: 2, SATUAN: 'UNIT' },
  ],
  ...ubahan,
});

console.log('\nSTATUS ORDER');

tes('status dipangkas dan dijadikan huruf besar', () => {
  assert.equal(p.statusOrder({ STATUS: '  pending ' }), 'PENDING');
  assert.equal(p.statusOrder({ STATUS: 'stock_check' }), 'STOCK_CHECK');
});

tes('status yang tidak terbaca menjadi string KOSONG, bukan PENDING', () => {
  // `STATUS || 'PENDING'` versi lama membuat order rusak tampil sebagai order
  // baru dan tombol lapor hidup. Arah yang menguntungkan seperti itu dilarang.
  assert.equal(p.statusOrder({ STATUS: undefined }), '');
  assert.equal(p.statusOrder({ STATUS: null }), '');
  assert.equal(p.statusOrder({ STATUS: 123 }), '');
  assert.equal(p.statusOrder({}), '');
  assert.equal(p.statusOrder(null), '');
  assert.equal(p.statusOrder(undefined), '');
});

tes('status kosong TIDAK boleh diedit', () => {
  assert.equal(p.bolehEditStok(p.statusOrder({ STATUS: '' })), false);
});

tes('hanya PENDING, STOCK_CHECK, dan PICKED yang boleh diedit', () => {
  assert.equal(p.bolehEditStok('PENDING'), true);
  assert.equal(p.bolehEditStok('STOCK_CHECK'), true);
  assert.equal(p.bolehEditStok('PICKED'), true);
  for (const s of ['REVIEW', 'APPROVED', 'PREPARED', 'ISSUED', 'REJECTED', 'ENTAH', '']) {
    assert.equal(p.bolehEditStok(s), false, 'status ' + s + ' tidak boleh diedit');
  }
});

tes('laporan dianggap pembaruan hanya untuk STOCK_CHECK dan PICKED', () => {
  assert.equal(p.laporanSudahAda('STOCK_CHECK'), true);
  assert.equal(p.laporanSudahAda('PICKED'), true);
  assert.equal(p.laporanSudahAda('PENDING'), false);
  // Status asing tidak boleh diklaim "laporan diperbarui".
  assert.equal(p.laporanSudahAda('REVIEW'), false);
  assert.equal(p.laporanSudahAda(''), false);
});

console.log('\nTAMPILAN STATUS');

tes('status dikenal punya label yang dibaca picker', () => {
  assert.equal(p.tampilanStatus('PENDING').label, 'Menunggu');
  assert.equal(p.tampilanStatus('STOCK_CHECK').label, 'Sudah Dilapor');
  assert.equal(p.tampilanStatus('PICKED').label, 'Sudah Diverifikasi');
  assert.equal(p.tampilanStatus('APPROVED').label, 'Disetujui');
  assert.equal(p.tampilanStatus('REJECTED').label, 'Ditolak');
});

tes('status asing TIDAK dilipat menjadi status yang dikenal', () => {
  // Melipatnya menyamarkan status baru dari server sebagai status lama, dan
  // picker mengira ordernya ada di tahap yang salah.
  const t = p.tampilanStatus('MENUNGGU_GUDANG');
  assert.equal(t.label, 'MENUNGGU_GUDANG');
  assert.equal(t.kelas, p.KELAS_DANGER);
});

tes('status kosong tetap punya label yang jujur', () => {
  assert.equal(p.tampilanStatus('').label, 'Status tidak dikenal');
});

tes('warna badge PENDING berbeda dari APPROVED', () => {
  // Kalau semua status memakai satu kelas, layar kehilangan satu-satunya
  // penanda visual tahap order.
  assert.notEqual(p.tampilanStatus('PENDING').kelas, p.tampilanStatus('APPROVED').kelas);
  assert.equal(p.tampilanStatus('APPROVED').kelas, p.KELAS_SUCCESS);
});

console.log('\nNILAI STOK DARI SERVER');

tes('angka dan teks sah dipakai apa adanya', () => {
  assert.equal(p.keTeksStokPicker(0), '0');
  assert.equal(p.keTeksStokPicker(7), '7');
  assert.equal(p.keTeksStokPicker(2.5), '2.5');
  assert.equal(p.keTeksStokPicker('  12 '), '12');
});

tes('null dan undefined menjadi KOSONG, bukan teks "null"', () => {
  // Versi lama hanya memeriksa `!== undefined && !== ''`, sehingga null
  // berubah menjadi teks "null", dihitung "sudah diisi", dikunci otomatis, dan
  // dikirim balik ke server sebagai stok.
  assert.equal(p.keTeksStokPicker(null), '');
  assert.equal(p.keTeksStokPicker(undefined), '');
});

tes('angka tidak berhingga dan bentuk asing menjadi kosong', () => {
  assert.equal(p.keTeksStokPicker(NaN), '');
  assert.equal(p.keTeksStokPicker(Infinity), '');
  assert.equal(p.keTeksStokPicker(true), '');
  assert.equal(p.keTeksStokPicker({}), '');
  assert.equal(p.keTeksStokPicker([]), '');
});

console.log('\nKUNCI ISIAN DAN AKSI');

tes('angka dibaca sebagai BILANGAN BULAT, bukan bilangan pecahan', () => {
  // QTY dan isian dibandingkan sebagai bilangan bulat. Membacanya dengan
  // `Number` membuat '12abc' menjadi NaN (lalu 0, seolah qty-nya nol) dan
  // '7.9' menjadi 7.9, sehingga perbandingan "isian kurang dari qty" berubah
  // arah pada data yang tidak rapi.
  assert.equal(p.angkaInt('12abc'), 12);
  assert.equal(p.angkaInt('7.9'), 7);
  assert.equal(p.angkaInt('  5 '), 5);
  assert.equal(p.angkaInt(3), 3);
});

tes('angka yang tidak terbaca menjadi 0, bukan NaN', () => {
  assert.equal(p.angkaInt(''), 0);
  assert.equal(p.angkaInt('abc'), 0);
  assert.equal(p.angkaInt(null), 0);
  assert.equal(p.angkaInt(undefined), 0);
  assert.equal(p.angkaInt({}), 0);
});

tes('kunci isian memakai orderId dan indeks', () => {
  assert.equal(p.kunciItemPicker('ORD-1', 0), 'ORD-1_0');
  assert.notEqual(p.kunciItemPicker('ORD-1', 1), p.kunciItemPicker('ORD-2', 1));
});

tes('kunci isian berbeda untuk SETIAP indeks barang', () => {
  // Indeks yang tidak ikut jadi bagian kunci membuat dua barang dalam satu
  // order berbagi satu isian: mengetik qty barang kedua menimpa yang pertama.
  const kunci = [0, 1, 2, 10].map((idx) => p.kunciItemPicker('ORD-1', idx));
  assert.equal(new Set(kunci).size, 4, kunci.join(','));
  assert.equal(p.kunciItemPicker('ORD-1', 10), 'ORD-1_10');
  assert.ok(p.kunciItemPicker('ORD-1', 3).includes('ORD-1'));
});

tes('kunci aksi lapor memuat orderId', () => {
  assert.equal(p.kunciAksiLapor('ORD-1'), 'lapor-ORD-1');
  assert.notEqual(p.kunciAksiLapor('ORD-1'), p.kunciAksiLapor('ORD-2'));
});

tes('kunci aksi lapor TIDAK bertabrakan dengan kunci isian', () => {
  // Kalau keduanya bertabrakan, satu aksi yang sedang berjalan mematikan
  // tombol order lain, atau sebaliknya tombol lapor ikut mati saat mengetik.
  for (const id of ['ORD-1', 'ORD-2', 'x']) {
    for (const idx of [0, 1]) {
      assert.notEqual(p.kunciAksiLapor(id), p.kunciItemPicker(id, idx));
    }
  }
  assert.notEqual(p.kunciAksiLapor('1'), p.kunciAksiLapor('11'));
});

tes('kunci aksi lapor berbeda untuk setiap order, termasuk yang mirip', () => {
  // Kunci yang tidak memuat orderId utuh membuat dua tombol berbagi satu
  // penanda proses: menekan satu menonaktifkan yang lain.
  const kunci = ['ORD-1', 'ORD-2', 'ORD-11', 'X'].map((id) => p.kunciAksiLapor(id));
  assert.equal(new Set(kunci).size, 4, kunci.join(','));
  assert.ok(p.kunciAksiLapor('ORD-11').includes('ORD-11'));
});

tes('detail yang bukan larik menjadi daftar kosong', () => {
  assert.deepEqual(p.detailOrder({ DETAIL: null }), []);
  assert.deepEqual(p.detailOrder({ DETAIL: 'abc' }), []);
  assert.deepEqual(p.detailOrder(null), []);
  assert.equal(p.detailOrder(order()).length, 2);
});

tes('detail yang sah dikembalikan UTUH, bukan disalin atau dipotong', () => {
  // Pemotongan atau penyalinan dangkal di sini membuat indeks barang bergeser
  // dari indeks yang dikirim ke server.
  const satu = order();
  assert.equal(p.detailOrder(satu), satu.DETAIL);
  assert.deepEqual(
    p.detailOrder(satu).map((d) => d.KODE_BARANG),
    ['A-1', 'B-2'],
  );
});

console.log('\nSARING CABANG');

tes('hanya order milik cabang yang diizinkan', () => {
  const hasil = p.saringCabang(
    [order({ ORDER_ID: 'A', ID_CABANG: 'CB1' }), order({ ORDER_ID: 'B', ID_CABANG: 'CB2' })],
    ['CB1'],
  );
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['A']);
});

tes('perbandingan cabang tidak peka huruf besar dan spasi', () => {
  // Kedua sisi harus dinormalkan. Kalau hanya sisi order yang dirapikan,
  // sesi yang cabangnya tersimpan sebagai ' cb1 ' atau 'cb1' kehilangan
  // seluruh daftarnya dan halaman tampak kosong tanpa sebab.
  assert.equal(p.saringCabang([order({ ID_CABANG: ' cb1 ' })], ['CB1']).length, 1);
  assert.equal(p.saringCabang([order({ ID_CABANG: 'CB1' })], [' cb1 ']).length, 1);
  assert.equal(p.saringCabang([order({ ID_CABANG: 'cb1' })], ['CB1']).length, 1);
  assert.equal(p.saringCabang([order({ ID_CABANG: 'CB1' })], ['cb1']).length, 1);
});

tes('daftar izin KOSONG menghasilkan daftar kosong, bukan semua order', () => {
  // Sesi tanpa cabang tidak boleh melihat data siapa pun. Meloloskan semua
  // order di sini adalah kebocoran data antar cabang.
  assert.deepEqual(p.saringCabang([order(), order({ ORDER_ID: 'B' })], []), []);
  assert.deepEqual(p.saringCabang([order()], undefined), []);
});

tes('SEMUA cabang yang diizinkan dipakai, bukan hanya yang pertama', () => {
  // Sesi yang memegang beberapa cabang harus melihat order dari semuanya.
  // Memakai izin pertama saja membuat cabang lain tampak tanpa order.
  const hasil = p.saringCabang(
    [
      order({ ORDER_ID: 'A', ID_CABANG: 'CB1' }),
      order({ ORDER_ID: 'B', ID_CABANG: 'CB2' }),
      order({ ORDER_ID: 'C', ID_CABANG: 'CB3' }),
    ],
    ['CB1', 'CB2'],
  );
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['A', 'B']);
});

tes('masukan bukan larik tidak melempar', () => {
  assert.deepEqual(p.saringCabang(null, ['CB1']), []);
  assert.deepEqual(p.saringCabang('abc', ['CB1']), []);
  assert.deepEqual(p.saringCabang(undefined, ['CB1']), []);
});

console.log('\nPENGURUTAN');

tes('order terbaru di atas', () => {
  // ID sengaja dibuat BERLAWANAN dengan tanggal: kalau daftar diurutkan
  // menurut ID, hasilnya justru terbalik dan tes ini gagal.
  const hasil = p.urutkanTerbaru([
    order({ ORDER_ID: 'a-terlama', TANGGAL_ORDER: '01-01-2026 08:00:00' }),
    order({ ORDER_ID: 'z-terbaru', TANGGAL_ORDER: '01-06-2026 08:00:00' }),
  ]);
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['z-terbaru', 'a-terlama']);
});

tes('order tanpa tanggal yang terbaca jatuh ke BAWAH, bukan ke atas', () => {
  // Pembanding memakai tanggal LAMPAU (2020): kalau tanggal rusak diganti
  // "sekarang", baris rusak naik ke atas dan tes ini gagal.
  const hasil = p.urutkanTerbaru([
    order({ ORDER_ID: 'tanpa', TANGGAL_ORDER: '' }),
    order({ ORDER_ID: 'rusak', TANGGAL_ORDER: 'bukan tanggal' }),
    order({ ORDER_ID: 'ada', TANGGAL_ORDER: '01-01-2020 08:00:00' }),
  ]);
  assert.equal(hasil[0].ORDER_ID, 'ada');
  assert.deepEqual(hasil.slice(1).map((o) => o.ORDER_ID).sort(), ['rusak', 'tanpa']);
});

tes('tanggal rusak tidak pernah menyalip tanggal yang sah', () => {
  // Tanggal tak terbaca dianggap paling tua (0), bukan "sekarang". Kalau
  // dianggap sekarang, satu order yang tanggalnya keliru - mis. jam server
  // maju setahun - justru naik ke puncak daftar di atas order yang tanggalnya
  // benar-benar paling baru. Kedua sisi pembanding diuji: baris rusak di
  // depan maupun di belakang larik.
  const rusakDiBelakang = p.urutkanTerbaru([
    order({ ORDER_ID: 'sah-lama', TANGGAL_ORDER: '01-01-2020 08:00:00' }),
    order({ ORDER_ID: 'rusak', TANGGAL_ORDER: 'bukan tanggal' }),
  ]);
  assert.deepEqual(rusakDiBelakang.map((o) => o.ORDER_ID), ['sah-lama', 'rusak']);

  const rusakDiDepan = p.urutkanTerbaru([
    order({ ORDER_ID: 'rusak', TANGGAL_ORDER: 'bukan tanggal' }),
    order({ ORDER_ID: 'sah-baru', TANGGAL_ORDER: '01-01-2030 08:00:00' }),
  ]);
  assert.deepEqual(rusakDiDepan.map((o) => o.ORDER_ID), ['sah-baru', 'rusak']);
});

tes('masukan bukan larik tidak melempar', () => {
  assert.deepEqual(p.urutkanTerbaru(null), []);
  assert.deepEqual(p.urutkanTerbaru(undefined), []);
  assert.deepEqual(p.urutkanTerbaru('abc'), []);
  assert.deepEqual(p.urutkanTerbaru([]), []);
});

tes('pengurutan tidak mengubah daftar asli', () => {
  const asli = [
    order({ ORDER_ID: 'a', TANGGAL_ORDER: '01-01-2026 08:00:00' }),
    order({ ORDER_ID: 'b', TANGGAL_ORDER: '01-06-2026 08:00:00' }),
  ];
  const salinan = asli.map((o) => o.ORDER_ID);
  p.urutkanTerbaru(asli);
  assert.deepEqual(asli.map((o) => o.ORDER_ID), salinan);
});

console.log('\nFILTER DAFTAR');

const daftarFilter = () => [
  order({ ORDER_ID: 'A', STATUS: 'PENDING', ID_CABANG: 'CB1', TANGGAL_ORDER: '01-06-2026 10:00:00' }),
  order({ ORDER_ID: 'B', STATUS: 'STOCK_CHECK', ID_CABANG: 'CB2', TANGGAL_ORDER: '15-06-2026 10:00:00' }),
  order({ ORDER_ID: 'C', STATUS: 'pending', ID_CABANG: 'CB1', TANGGAL_ORDER: '30-06-2026 23:00:00' }),
];

tes('filter ALL tidak menyaring status', () => {
  assert.equal(p.saringDaftar(daftarFilter(), { status: 'ALL' }).length, 3);
});

tes('filter status tidak peka huruf besar', () => {
  const hasil = p.saringDaftar(daftarFilter(), { status: 'PENDING' });
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['A', 'C']);
});

tes('filter status yang tidak cocok menghasilkan daftar kosong', () => {
  assert.deepEqual(p.saringDaftar(daftarFilter(), { status: 'APPROVED' }), []);
});

tes('filter toko memakai ID_CABANG huruf besar', () => {
  // Nilai filter datang dari pilihan UI yang bisa berupa 'cb2' kecil; order
  // dari server memakai 'CB2'. Kalau hanya satu sisi dinormalkan, filter
  // toko diam-diam mengosongkan daftar.
  assert.deepEqual(
    p.saringDaftar(daftarFilter(), { status: 'ALL', toko: 'CB2' }).map((o) => o.ORDER_ID),
    ['B'],
  );
  assert.deepEqual(
    p.saringDaftar(daftarFilter(), { status: 'ALL', toko: 'cb2' }).map((o) => o.ORDER_ID),
    ['B'],
  );
  assert.deepEqual(
    p.saringDaftar([order({ ORDER_ID: 'L', ID_CABANG: 'cb1' })], { status: 'ALL', toko: 'CB1' }).map(
      (o) => o.ORDER_ID,
    ),
    ['L'],
  );
  assert.deepEqual(p.saringDaftar(daftarFilter(), { status: 'ALL', toko: ' cb2 ' }).length, 1);
});

tes('filter status dan toko berlaku bersamaan', () => {
  const hasil = p.saringDaftar(daftarFilter(), { status: 'PENDING', toko: 'CB1' });
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['A', 'C']);
});

tes('batas tanggal memakai hari WITA, termasuk jam 23:00 WITA', () => {
  // 30-06-2026 23:00 WITA masih tanggal 30 Juni di WITA. Perbandingan dengan
  // zona perangkat bisa menggeser baris ini ke luar periode.
  const hasil = p.saringDaftar(daftarFilter(), {
    status: 'ALL',
    dari: '2026-06-30',
    sampai: '2026-06-30',
  });
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['C']);
});

tes('batas awal saja dan batas akhir saja sama-sama bekerja', () => {
  const dari = p.saringDaftar(daftarFilter(), { status: 'ALL', dari: '2026-06-15' });
  assert.deepEqual(dari.map((o) => o.ORDER_ID), ['B', 'C']);
  const sampai = p.saringDaftar(daftarFilter(), { status: 'ALL', sampai: '2026-06-15' });
  assert.deepEqual(sampai.map((o) => o.ORDER_ID), ['A', 'B']);
});

tes('order tanpa tanggal terbaca DIBUANG saat filter tanggal aktif', () => {
  // Order yang tanggalnya tidak diketahui tidak bisa dibuktikan masuk
  // periode yang diminta; menampilkannya membuat filter berbohong.
  const hasil = p.saringDaftar(
    [order({ ORDER_ID: 'X', TANGGAL_ORDER: 'bukan tanggal' })],
    { status: 'ALL', dari: '2026-06-01' },
  );
  assert.deepEqual(hasil, []);
});

tes('tanpa filter tanggal, order tanpa tanggal tetap tampil', () => {
  const hasil = p.saringDaftar([order({ ORDER_ID: 'X', TANGGAL_ORDER: '' })], { status: 'ALL' });
  assert.equal(hasil.length, 1);
});

tes('batas tanggal inklusif: order tepat di awal periode IKUT tampil', () => {
  // Batas awal adalah 00:00 WITA hari itu. Memakai `<` menjadi `<=` membuang
  // order yang masuk tepat pada detik pertama periode.
  const hasil = p.saringDaftar(
    [order({ ORDER_ID: 'AWAL', TANGGAL_ORDER: '01-06-2026 00:00:00' })],
    { status: 'ALL', dari: '2026-06-01' },
  );
  assert.deepEqual(hasil.map((o) => o.ORDER_ID), ['AWAL']);
});

tes('nilai filter yang bukan teks tidak diterapkan dan tidak mengosongkan daftar', () => {
  // Filter berasal dari state bertipe string. Bila nilainya rusak (angka,
  // objek), membandingkannya apa adanya mengosongkan daftar tanpa sebab yang
  // terlihat pengguna. Nilai yang tidak terbaca diperlakukan sebagai "tanpa
  // filter", bukan sebagai filter yang tidak cocok.
  assert.equal(p.saringDaftar(daftarFilter(), { status: 123 }).length, 3);
  assert.equal(p.saringDaftar(daftarFilter(), { status: {} }).length, 3);
});

tes('masukan dan filter kosong tidak melempar', () => {
  assert.deepEqual(p.saringDaftar(null, { status: 'ALL' }), []);
  assert.deepEqual(p.saringDaftar(daftarFilter(), null).length, 3);
  assert.deepEqual(p.saringDaftar(daftarFilter(), {}).length, 3);
});

console.log('\nSTATISTIK');

tes('setiap status masuk keranjang yang benar', () => {
  const s = p.hitungStatistik([
    order({ STATUS: 'PENDING' }),
    order({ STATUS: 'STOCK_CHECK' }),
    order({ STATUS: 'PICKED' }),
    order({ STATUS: 'APPROVED' }),
    order({ STATUS: 'PREPARED' }),
    order({ STATUS: 'REJECTED' }),
  ]);
  assert.deepEqual(s, { pending: 1, picked: 2, approved: 2, rejected: 1, total: 6 });
});

tes('status asing hanya menambah total, tidak masuk keranjang lain', () => {
  // Memasukkannya ke "Disetujui" akan menjanjikan pekerjaan yang sudah beres
  // padahal belum.
  const s = p.hitungStatistik([order({ STATUS: 'SHIPPED' }), order({ STATUS: '' })]);
  assert.deepEqual(s, { pending: 0, picked: 0, approved: 0, rejected: 0, total: 2 });
});

tes('daftar kosong menghasilkan nol, bukan undefined', () => {
  assert.deepEqual(p.hitungStatistik([]), {
    pending: 0,
    picked: 0,
    approved: 0,
    rejected: 0,
    total: 0,
  });
  assert.equal(p.hitungStatistik(null).total, 0);
});

tes('jumlah per toko dihitung per ID_CABANG huruf besar', () => {
  const c = p.hitungPerToko([order({ ID_CABANG: 'cb1' }), order({ ID_CABANG: 'CB1' })]);
  assert.deepEqual(c, { CB1: 2 });
});

tes('setiap order menambah satu, bukan menimpa', () => {
  // Menimpa membuat hitungan per toko selalu 1 dan badge toko berbohong.
  const c = p.hitungPerToko([
    order({ ID_CABANG: 'CB1' }),
    order({ ID_CABANG: 'CB1' }),
    order({ ID_CABANG: 'CB1' }),
    order({ ID_CABANG: 'CB2' }),
  ]);
  assert.deepEqual(c, { CB1: 3, CB2: 1 });
});

tes('toko tanpa cabang tetap punya hitungan, masukan asing tidak melempar', () => {
  const c = p.hitungPerToko([order({ ID_CABANG: undefined }), order({ ID_CABANG: '' })]);
  assert.deepEqual(c, { '': 2 });
  assert.deepEqual(p.hitungPerToko(null), {});
  assert.deepEqual(p.hitungPerToko('abc'), {});
});

console.log('\nCATATAN PICKER');

tes('catatan diambil dari penanda [PICKER] pada REASON', () => {
  const c = p.catatanPicker([{ REASON: 'lain' }, { REASON: '[PICKER]   stok kurang  ' }]);
  assert.equal(c, 'stok kurang');
});

tes('hanya catatan PERTAMA yang dipakai, bukan gabungan semuanya', () => {
  // Menggabungkan beberapa baris menghasilkan teks yang tidak pernah dikirim
  // siapa pun, lalu catatan itu terkirim balik ke server sebagai alasan baru.
  const c = p.catatanPicker([
    { REASON: '[PICKER] kurang dua' },
    { REASON: '[PICKER] rusak satu' },
  ]);
  assert.equal(c, 'kurang dua');
});

tes('alasan lengkap tanpa penanda tidak dipakai sebagai catatan', () => {
  const c = p.catatanPicker([{ REASON: 'barang rusak di jalan' }]);
  assert.equal(c, '');
});

tes('tanpa penanda berarti catatan kosong', () => {
  assert.equal(p.catatanPicker([{ REASON: 'tanpa penanda' }]), '');
  assert.equal(p.catatanPicker(null), '');
  assert.equal(p.catatanPicker([]), '');
  assert.equal(p.catatanPicker([{}]), '');
});

console.log('\nNILAI SATU BARIS');

const item = (ubahan = {}) => ({ KODE_BARANG: 'A-1', QTY: 5, STOK_PICKER: 3, ...ubahan });

tes('isian lokal yang sudah disentuh TIDAK ditimpa nilai server', () => {
  // Ini janji inti halaman: penyegaran tidak boleh menghapus ketikan picker.
  const row = p.hitungBarisPicker(item(), { value: '4', locked: false, history: [], touched: true });
  assert.equal(row.currentValue, '4');
  assert.equal(row.sinkron, null);
});

tes('isian lokal kosong yang SUDAH disentuh tetap kosong, tidak diisi server', () => {
  // Nilai kosong setelah disentuh berarti "sedang dikosongkan". Mengisinya
  // kembali dari server membuat picker tidak bisa menghapus nilainya.
  const row = p.hitungBarisPicker(item(), { value: '', locked: false, history: [], touched: true });
  assert.equal(row.currentValue, '');
  assert.equal(row.sinkron, null);
});

tes('baris yang belum disentuh disalin dari server SEKALI dan dikunci', () => {
  const row = p.hitungBarisPicker(item(), undefined);
  assert.equal(row.currentValue, '3');
  assert.equal(row.isLocked, true);
  assert.equal(row.isFilled, true);
  assert.deepEqual(row.sinkron, {
    value: '3',
    history: [{ value: '3', time: 'dari server', action: 'Sinkron' }],
  });
});

tes('baris tanpa nilai server tidak menghasilkan salinan', () => {
  const row = p.hitungBarisPicker(item({ STOK_PICKER: null }), undefined);
  assert.equal(row.currentValue, '');
  assert.equal(row.isLocked, false);
  assert.equal(row.isFilled, false);
  assert.equal(row.sinkron, null);
});

tes('riwayat yang sudah ada dipakai ulang saat menyalin nilai server', () => {
  const riwayat = [{ value: '1', time: '01/06 10:00:00', action: 'Diisi pertama' }];
  const row = p.hitungBarisPicker(item(), { value: '', locked: false, history: riwayat });
  assert.deepEqual(row.sinkron.history, riwayat);
});

tes('gembok lokal dihormati', () => {
  const row = p.hitungBarisPicker(item({ STOK_PICKER: '' }), {
    value: '9',
    locked: true,
    history: [],
  });
  assert.equal(row.isLocked, true);
  assert.equal(row.isFilled, true);
});

tes('warna qty merah bila isian kurang dari qty order', () => {
  assert.equal(p.hitungBarisPicker(item(), { value: '2', locked: true, history: [] }).qtyColor, 'text-danger');
  assert.equal(p.hitungBarisPicker(item(), { value: '5', locked: true, history: [] }).qtyColor, 'text-success');
  assert.equal(
    p.hitungBarisPicker(item({ STOK_PICKER: '' }), undefined).qtyColor,
    'text-brand',
  );
});

tes('hitungan edit dan riwayat terakhir diambil dari isian', () => {
  const riwayat = [
    { value: '1', time: '01/06 10:00:00', action: 'Diisi pertama' },
    { value: '2', time: '01/06 10:05:00', action: 'Diedit ke-1' },
  ];
  const row = p.hitungBarisPicker(item(), { value: '2', locked: true, history: riwayat });
  assert.equal(row.editCount, 2);
  assert.equal(row.lastEntry.time, '01/06 10:05:00');
});

tes('isian berbentuk rusak tidak melempar dan riwayatnya dianggap kosong', () => {
  // Data localStorage bisa rusak (versi lama, suntingan manual). Bentuk yang
  // tidak terduga tidak boleh menjatuhkan halaman; nilai yang tidak terbaca
  // diabaikan, dan baris tanpa `touched` tetap boleh disalin dari server.
  const row = p.hitungBarisPicker(item(), { value: 5, locked: 'ya', history: 'x' });
  assert.equal(row.currentValue, '3');
  assert.equal(row.editCount, 0);
  assert.equal(p.hitungBarisPicker(null, null).qtyOrder, 0);
});

console.log('\nPERSENTASE TERISI');

tes('persentase daftar kosong adalah 0, bukan 100', () => {
  // 0/0 dihitung sebagai 100 akan membuat bilah kemajuan penuh untuk order
  // yang tidak punya barang sama sekali.
  assert.equal(p.persenTerisi(0, 0), 0);
  assert.equal(p.persenTerisi(0, -3), 0);
});

tes('persentase dibulatkan', () => {
  assert.equal(p.persenTerisi(1, 3), 33);
  assert.equal(p.persenTerisi(2, 3), 67);
  assert.equal(p.persenTerisi(3, 3), 100);
});

tes('pembilang yang bukan angka dihitung NOL, bukan NaN', () => {
  // NaN menyebar ke lebar bilah dan teks persentase menjadi "NaN%". Teks
  // angka juga TIDAK di-koersi: nilainya datang dari hitungan internal, jadi
  // teks di posisi itu berarti ada yang salah dan aman dianggap nol.
  assert.equal(p.persenTerisi(NaN, 4), 0);
  assert.equal(p.persenTerisi(undefined, 4), 0);
  assert.equal(p.persenTerisi('2', 4), 0);
});

tes('warna progres hanya hijau saat benar-benar penuh', () => {
  assert.equal(p.warnaProgres(100), 'bg-success');
  assert.equal(p.warnaProgres(99), 'bg-info');
  assert.equal(p.warnaProgres(0), 'bg-muted');
});

console.log('\nISI LAPORAN');

tes('indeks laporan diambil dari URUTAN DETAIL, bukan urutan isian', () => {
  // Server mencocokkan laporan per indeks barang. Kalau indeks dihitung dari
  // isian yang ada, satu barang terlewat menggeser seluruh nilai sesudahnya.
  const isian = { 'ORD-1_1': { value: '7', locked: true, history: [] } };
  const baris = p.susunBarisLaporan('ORD-1', order().DETAIL, isian);
  assert.deepEqual(baris.map((b) => b.index), [0, 1]);
  assert.equal(baris[0].stokPicker, '');
  assert.equal(baris[1].stokPicker, '7');
});

tes('kode barang dinormalkan dan riwayat ikut dikirim', () => {
  const riwayat = [{ value: '7', time: '01/06 10:00:00', action: 'Diisi pertama' }];
  const baris = p.susunBarisLaporan('ORD-1', [{ KODE_BARANG: 'a-1', QTY: 1 }], {
    'ORD-1_0': { value: '7', locked: true, history: riwayat },
  });
  assert.equal(baris[0].kode, 'A-1');
  assert.equal(baris[0].editCount, 1);
  assert.equal(baris[0].lastEdit, '01/06 10:00:00');
});

tes('waktu edit terakhir diambil dari riwayat TERAKHIR, bukan yang pertama', () => {
  // Riwayat berisi beberapa koreksi. Kalau yang dikirim entri pertama, admin
  // membaca waktu edit yang sudah usang dan mengira stok tidak pernah diubah
  // lagi sesudahnya.
  const baris = p.susunBarisLaporan('ORD-1', [{ KODE_BARANG: 'A-1', QTY: 1 }], {
    'ORD-1_0': {
      value: '9',
      locked: true,
      history: [
        { value: '5', time: '01/06 10:00:00', action: 'Diisi pertama' },
        { value: '7', time: '01/06 11:00:00', action: 'Dikoreksi' },
        { value: '9', time: '01/06 12:00:00', action: 'Dikoreksi lagi' },
      ],
    },
  });
  assert.equal(baris[0].editCount, 3);
  assert.equal(baris[0].lastEdit, '01/06 12:00:00');
});

tes('barang tanpa isian tetap dikirim dengan nilai kosong', () => {
  // Menyembunyikannya membuat jumlah baris laporan lebih kecil dari jumlah
  // barang, dan gembok REVIEW di server menolaknya tanpa pesan yang jelas.
  const baris = p.susunBarisLaporan('ORD-1', order().DETAIL, {});
  assert.equal(baris.length, 2);
  assert.equal(baris[0].stokPicker, '');
  assert.equal(baris[0].editCount, 0);
  assert.equal(baris[0].lastEdit, '');
});

tes('jumlah baris laporan SELALU sama dengan jumlah barang', () => {
  // Baris yang dibuang karena bentuknya aneh menggeser indeks seluruh barang
  // sesudahnya, dan server mencocokkan laporan per indeks.
  const baris = p.susunBarisLaporan('ORD-1', order().DETAIL, {
    'ORD-1_0': { value: '5', locked: true, history: [] },
  });
  assert.equal(baris.length, order().DETAIL.length);
  assert.deepEqual(baris.map((b) => b.index), [0, 1]);
});

tes('detail dan isian kosong tidak melempar', () => {
  assert.deepEqual(p.susunBarisLaporan('ORD-1', null, null), []);
  assert.deepEqual(p.susunBarisLaporan('ORD-1', undefined, undefined), []);
  assert.deepEqual(p.susunBarisLaporan('ORD-1', 'abc', {}), []);
});

tes('isian yang belum ada sama sekali tetap menghasilkan baris kosong', () => {
  // `isian` bernilai null saat localStorage belum pernah diisi. Mengindeks
  // null melempar, dan laporan tidak pernah bisa dikirim pada order pertama
  // yang dibuka picker di perangkat baru.
  const baris = p.susunBarisLaporan('ORD-1', order().DETAIL, null);
  assert.equal(baris.length, 2);
  assert.deepEqual(baris.map((b) => b.stokPicker), ['', '']);
  assert.deepEqual(baris.map((b) => b.index), [0, 1]);
});

tes('baris detail yang kosong tetap dihitung supaya indeks tidak bergeser', () => {
  // Server mencocokkan laporan per indeks barang. Membuang baris kosong di
  // tengah membuat barang sesudahnya terkirim dengan indeks yang salah.
  const baris = p.susunBarisLaporan('ORD-1', [order().DETAIL[0], null, order().DETAIL[1]], {
    'ORD-1_2': { value: '2', locked: true, history: [] },
  });
  assert.equal(baris.length, 3);
  assert.deepEqual(baris.map((b) => b.index), [0, 1, 2]);
  assert.equal(baris[1].kode, '');
  assert.equal(baris[2].stokPicker, '2');
});

console.log('\nKELENGKAPAN LAPORAN');

const isianLengkap = () => ({
  'ORD-1_0': { value: '5', locked: true, history: [] },
  'ORD-1_1': { value: '2', locked: true, history: [] },
});

tes('semua terisi dan terkunci berarti boleh dikirim', () => {
  const siap = p.periksaSiapLapor('ORD-1', order().DETAIL, isianLengkap());
  assert.equal(siap.boleh, true);
  assert.equal(siap.alasan, '');
  assert.equal(siap.filledCount, 2);
  assert.equal(siap.total, 2);
});

tes('belum ada satu pun diisi ditolak', () => {
  const siap = p.periksaSiapLapor('ORD-1', order().DETAIL, {});
  assert.equal(siap.boleh, false);
  assert.ok(siap.alasan.includes('minimal 1'));
});

tes('sebagian terisi ditolak dan menyebut jumlah yang kurang', () => {
  const siap = p.periksaSiapLapor('ORD-1', order().DETAIL, {
    'ORD-1_0': { value: '5', locked: true, history: [] },
  });
  assert.equal(siap.boleh, false);
  assert.ok(siap.alasan.includes('1 barang belum diisi'), siap.alasan);
});

tes('nilai yang belum dikunci ditolak', () => {
  const isian = isianLengkap();
  isian['ORD-1_1'] = { value: '2', locked: false, history: [] };
  const siap = p.periksaSiapLapor('ORD-1', order().DETAIL, isian);
  assert.equal(siap.boleh, false);
  assert.ok(siap.alasan.includes('belum dikunci'), siap.alasan);
});

tes('order tanpa barang tidak pernah dianggap siap', () => {
  // 0 dari 0 lolos semua pemeriksaan jumlah kalau tidak dijaga; laporan kosong
  // seperti itu tidak ada gunanya bagi admin.
  const siap = p.periksaSiapLapor('ORD-1', [], {});
  assert.equal(siap.boleh, false);
});

tes('nilai kosong TIDAK dihitung terisi walau terkunci', () => {
  const siap = p.periksaSiapLapor('ORD-1', order().DETAIL, {
    'ORD-1_0': { value: '', locked: true, history: [] },
    'ORD-1_1': { value: '', locked: true, history: [] },
  });
  assert.equal(siap.boleh, false);
  assert.equal(siap.filledCount, 0);
});

console.log('\nSKELETON');

tes('skeleton hanya saat data belum pernah ada', () => {
  assert.equal(p.tampilkanSkeleton(true, 0), true);
  // Penyegaran di atas data yang sudah tampil TIDAK boleh memasang skeleton.
  assert.equal(p.tampilkanSkeleton(true, 5), false);
  assert.equal(p.tampilkanSkeleton(false, 0), false);
  assert.equal(p.tampilkanSkeleton(false, 5), false);
});

console.log('\nPESAN KOSONG');

tes('pesan kosong menyebut filter yang aktif', () => {
  assert.equal(p.pesanKosong({ status: 'ALL' }), 'Tidak ada order.');
  assert.equal(p.pesanKosong({ status: 'PENDING' }), 'Tidak ada order status "PENDING".');
  assert.equal(
    p.pesanKosong({ status: 'ALL', tokoNama: 'Cabang Satu', adaTanggal: true }),
    'Tidak ada order dari Cabang Satu pada periode terpilih.',
  );
});

tes('keadaan filter yang tidak diberikan tidak melempar', () => {
  assert.equal(p.pesanKosong({}), 'Tidak ada order.');
  assert.equal(p.pesanKosong(null), 'Tidak ada order.');
  assert.equal(p.pesanKosong(undefined), 'Tidak ada order.');
});

console.log('\nRENTANG CEPAT');

tes('Bulan Ini mulai dari tanggal 1 bulan berjalan', () => {
  const r = p.rentangCepat('month', new Date('2026-06-15T03:00:00Z'));
  assert.deepEqual(r, { dari: '2026-06-01', sampai: '2026-06-15' });
});

tes('Hari Ini memakai tanggal WITA, bukan UTC', () => {
  // 2026-06-15T20:00Z adalah 16 Juni 04:00 WITA. Memakai UTC akan memilih
  // tanggal 15 dan melewatkan order hari ini.
  const r = p.rentangCepat('today', new Date('2026-06-15T20:00:00Z'));
  assert.deepEqual(r, { dari: '2026-06-16', sampai: '2026-06-16' });
});

tes('Kemarin memakai satu hari penuh', () => {
  const r = p.rentangCepat('yesterday', new Date('2026-06-15T03:00:00Z'));
  assert.deepEqual(r, { dari: '2026-06-14', sampai: '2026-06-14' });
});

tes('7 Hari mulai tujuh hari sebelum hari ini', () => {
  const r = p.rentangCepat('week', new Date('2026-06-15T03:00:00Z'));
  assert.deepEqual(r, { dari: '2026-06-08', sampai: '2026-06-15' });
});

tes('Semua berarti tanpa batas', () => {
  assert.deepEqual(p.rentangCepat('all', new Date('2026-06-15T03:00:00Z')), {
    dari: '',
    sampai: '',
  });
});

tes('jenis rentang yang tidak dikenal TIDAK membatasi awal periode', () => {
  // Nilai asing berarti "belum/tidak dipilih". Batas akhir tetap hari ini,
  // tetapi batas AWAL harus kosong: memaksakan "dari hari ini" menyembunyikan
  // seluruh order lama dan halaman tampak kosong padahal datanya ada.
  for (const jenis of ['entah', '', 'custom']) {
    assert.equal(p.rentangCepat(jenis, new Date('2026-06-15T03:00:00Z')).dari, '', jenis);
  }
});

console.log('\nHALAMAN PICKER.TSX');

// Pemeriksaan statis halaman. BUKAN pengganti uji React: tes ini hanya
// memastikan halaman MEMAKAI aturan bersama di atas dan tidak mengembalikan
// pola lama yang sudah dihapus. Keputusan bercabangnya sendiri diuji sebagai
// fungsi murni di atas, karena tes substring tidak bisa membedakan
// implementasi benar dari yang salah.
const halaman = readFileSync(resolve(here, '../src/pages/Picker.tsx'), 'utf8');

tes('halaman memakai useResource dengan kunci cache TERSENDIRI', () => {
  assert.ok(halaman.includes('useResource<Order[]>'), 'useResource wajib dipakai');
  assert.ok(halaman.includes('KUNCI.pickerDaftar'), 'kunci pickerDaftar wajib dipakai');
  assert.ok(
    !halaman.includes('KUNCI.pengirimanDaftar'),
    'kunci pengirimanDaftar DILARANG: bentuk getOrders berbeda dari getPengiriman',
  );
});

tes('pola pemuatan lama tidak kembali', () => {
  assert.ok(!halaman.includes('setLoading'), 'setLoading tidak boleh kembali');
  assert.ok(!halaman.includes('setLoadError'), 'setLoadError tidak boleh kembali');
  assert.ok(!/const loadOrders\s*=/.test(halaman), 'fungsi loadOrders tidak boleh kembali');
});

tes('laporan dikirim lewat jalankanAksi dengan penanda HIMPUNAN', () => {
  assert.ok(halaman.includes('jalankanAksi('), 'jalankanAksi wajib dipakai');
  assert.ok(
    halaman.includes('useState<ReadonlySet<string>>'),
    'penanda proses wajib himpunan, bukan satu string',
  );
  assert.ok(
    halaman.includes('kunciAksiLapor(orderId)'),
    'kunci aksi wajib lewat aturan bersama',
  );
  assert.ok(
    !/sedangProses\s*===\s*/.test(halaman),
    'penanda proses tidak boleh dibandingkan dengan === (satu slot)',
  );
});

tes('penyaringan, pengurutan, dan kelengkapan memakai aturan bersama', () => {
  assert.ok(halaman.includes('saringCabang(semua, assignedCabang)'), 'saring cabang wajib dipakai');
  assert.ok(halaman.includes('urutkanTerbaru(semuaOrder'), 'pengurutan wajib lewat aturan bersama');
  assert.ok(halaman.includes('saringDaftar(allOrders'), 'filter wajib lewat aturan bersama');
  assert.ok(halaman.includes('periksaSiapLapor(orderId, details'), 'kelengkapan wajib lewat aturan bersama');
  assert.ok(halaman.includes('susunBarisLaporan(orderId, details'), 'isi laporan wajib lewat aturan bersama');
  assert.ok(halaman.includes('tampilanStatus(status)'), 'tampilan status wajib lewat aturan bersama');
  assert.ok(halaman.includes('statusOrder(order)'), 'status wajib dibaca lewat aturan bersama');
  assert.ok(halaman.includes('tampilkanSkeleton(memuat, allOrders.length)'), 'skeleton wajib lewat aturan bersama');
  assert.ok(
    halaman.includes('dari: filterDateFrom,\n        sampai: filterDateTo,'),
    'rentang tanggal filter wajib diteruskan ke aturan bersama',
  );
  assert.ok(
    halaman.includes('status: filter,\n        toko: filterToko,'),
    'status dan toko filter wajib diteruskan ke aturan bersama',
  );
  assert.ok(
    !/STATUS\s*\|\|\s*'PENDING'/.test(halaman),
    'status kosong tidak boleh jatuh ke PENDING',
  );
});

tes('nilai baris dan isi laporan dihitung DENGAN isian lokal', () => {
  // Baris ini menjaga WIRING, bukan logikanya: logikanya diuji sebagai fungsi
  // murni di atas. Kalau halaman memanggil aturan bersama tanpa isian lokal,
  // hasilnya selalu kosong - halaman tampak benar padahal semua nilai yang
  // diketik picker tidak pernah dipakai.
  assert.ok(
    halaman.includes('hitungBarisPicker(item, pickerData[kunciItemPicker(orderId, idx)])'),
    'nilai baris wajib dihitung dari isian lokal',
  );
  assert.ok(
    halaman.includes('susunBarisLaporan(orderId, details, pickerDataRef.current)'),
    'isi laporan wajib disusun dari isian lokal',
  );
  assert.ok(
    halaman.includes('periksaSiapLapor(orderId, details, pickerDataRef.current)'),
    'kelengkapan wajib diperiksa dari isian lokal',
  );
});

tes('mekanisme penyimpanan isian tidak berubah', () => {
  assert.ok(halaman.includes("const PICKER_DATA_KEY = 'gudanghub_picker_data'"), 'kunci penyimpanan wajib tetap');
  assert.ok(halaman.includes('localStorage.setItem(PICKER_DATA_KEY'), 'penulisan isian wajib tetap');
  assert.ok(halaman.includes('localStorage.getItem(PICKER_DATA_KEY'), 'pembacaan isian wajib tetap');
});

tes('penyegaran dijalankan sesudah laporan berhasil', () => {
  // Respons pickerVerify tidak memuat status hasil, jadi klien tidak punya
  // cara lain mengetahui status sebenarnya.
  assert.ok(
    halaman.includes('await segarkan(true)'),
    'penyegaran paksa wajib dijalankan sesudah aksi berhasil',
  );
});

tes('tidak ada `as any`', () => {
  assert.ok(!halaman.includes('as any'), 'cast `as any` dilarang');
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
