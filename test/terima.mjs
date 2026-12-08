// test/terima.mjs
//
// Aturan pengisian dan pemilihan layar halaman penerimaan cabang
// (`/terima/:token`).
//
// Kenapa diuji: kesalahan di sini TIDAK menimbulkan error. Halaman tetap tampil,
// tombol tetap bisa ditekan, dan hasil akhirnya benar - yang hilang hanya
// ketikan pemeriksaan yang belum dikirim, atau layar yang salah dipilih (mis.
// formulir tetap tampil untuk token yang sudah habis). Tidak ada tes klik yang
// bisa menangkapnya, jadi aturannya diuji sebagai fungsi murni.
//
// Jalankan: node test/terima.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Jalur bisa diganti lewat env supaya harness uji mutasi bisa menunjuk salinan
// modul yang sudah dimutasi tanpa menyalin berkas tes ini.
const berkasModul = process.env.TERIMA_MODUL || resolve(here, '../src/lib/terima.ts');
const t = await loadTsModule(berkasModul, 'terima.mjs');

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

/** Dua baris surat, seperti yang dikirim `pengiriman.js` baris 2257-2264. */
const baris = () => [
  { orderItemId: 11, kodeBarang: 'A-1', nama: 'Kursi', qty: 3, satuan: 'pcs', harga: 100 },
  { orderItemId: 22, kodeBarang: 'B-2', nama: 'Meja', qty: 1, satuan: 'unit', harga: 900 },
];

/** Satu baris `pengiriman_cek` tahap PENERIMA yang sudah tersimpan. */
const cek = (ubahan = {}) => ({
  orderItemId: 11,
  hasil: 'KURANG_LEBIH',
  qtySurat: 3,
  qtyNyata: 2,
  selisih: -1,
  catatan: 'kurang satu',
  fotoKey: 'foto/11.jpg',
  ...ubahan,
});

console.log('\nPERAN TANDA TANGAN');

tes('PERAN_TTD_TERIMA persis SUPIR dan PENERIMA', () => {
  // Daftar ini harus sama dengan `PERAN_TTD` di server (`pengiriman.js` baris
  // 665). Peran lain ditolak rute unggah tanda tangan, jadi halaman yang
  // membuat slot tambahan hanya menampilkan tombol yang selalu gagal.
  assert.deepEqual([...t.PERAN_TTD_TERIMA], ['SUPIR', 'PENERIMA']);
});

console.log('\nKUNCI PENGISIAN ULANG');

tes('kunci memuat token dan jumlah baris', () => {
  assert.equal(t.kunciIsiTerima('tok-1', baris()), 'tok-1:2');
  assert.equal(t.kunciIsiTerima('tok-1', []), 'tok-1:0');
});

tes('kunci berbeda per token', () => {
  assert.notEqual(t.kunciIsiTerima('tok-1', baris()), t.kunciIsiTerima('tok-2', baris()));
});

tes('kunci berbeda saat jumlah baris berubah', () => {
  assert.notEqual(t.kunciIsiTerima('tok-1', baris()), t.kunciIsiTerima('tok-1', []));
});

tes('kunci stabil saat data yang sama datang berulang', () => {
  // Ini inti janji halaman: penyegaran biasa TIDAK boleh mengisi ulang isian.
  // Kunci dihitung ulang setiap render dari data baru; kalau ia bergantung pada
  // identitas objek, setiap penyegaran akan menghapus ketikan pengguna.
  const a = baris();
  const b = baris();
  assert.notEqual(a, b, 'prasyarat: dua salinan adalah objek berbeda');
  assert.equal(t.kunciIsiTerima('tok-1', a), t.kunciIsiTerima('tok-1', b));
});

tes('kunci tidak melempar untuk baris yang tidak ada', () => {
  assert.equal(t.kunciIsiTerima('tok-1', undefined), 'tok-1:0');
  assert.equal(t.kunciIsiTerima('tok-1', null), 'tok-1:0');
});

tes('kunci token kosong tetap berbentuk sama', () => {
  assert.equal(t.kunciIsiTerima('', undefined), ':0');
});

tes('kunci hanya menghitung daftar baris yang sungguhan', () => {
  // Bentuk yang tidak terduga tidak boleh ikut menentukan kunci. Nilai yang
  // kebetulan punya `length` (teks, objek mirip) akan membuat kunci berubah
  // tanpa isian benar-benar berubah - atau sebaliknya, menahan pengisian ulang
  // saat susunan barang memang berubah.
  assert.equal(t.kunciIsiTerima('tok-1', 'abc'), 'tok-1:0');
  assert.equal(t.kunciIsiTerima('tok-1', { length: 9 }), 'tok-1:0');
  assert.equal(t.kunciIsiTerima('tok-1', 7), 'tok-1:0');
});

console.log('\nISIAN AWAL PEMERIKSAAN');

tes('setiap baris surat mendapat isian, termasuk yang belum diperiksa', () => {
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek()] });
  assert.deepEqual(Object.keys(isi).sort(), ['11', '22']);
  assert.equal(isi[22].hasil, 'SESUAI');
  assert.equal(isi[22].qtyNyata, '');
  assert.equal(isi[22].catatan, '');
  assert.equal(isi[22].fotoKey, '');
});

tes('pemeriksaan tersimpan dipakai ulang apa adanya', () => {
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek()] });
  assert.equal(isi[11].hasil, 'KURANG_LEBIH');
  assert.equal(isi[11].qtyNyata, '2');
  assert.equal(isi[11].catatan, 'kurang satu');
  assert.equal(isi[11].fotoKey, 'foto/11.jpg');
});

tes('pencocokan memakai orderItemId, bukan urutan', () => {
  // Kalau pencocokan memakai indeks, catatan dan foto milik barang sebelah
  // menempel pada barang yang salah - dan tidak ada error yang muncul.
  const isi = t.isiCekAwal({
    baris: baris(),
    cek: [cek({ orderItemId: 22, catatan: 'meja penyok', fotoKey: 'foto/22.jpg' })],
  });
  assert.equal(isi[22].catatan, 'meja penyok');
  assert.equal(isi[22].fotoKey, 'foto/22.jpg');
  assert.equal(isi[11].catatan, '');
  assert.equal(isi[11].fotoKey, '');
});

tes('qty nyata nol tetap "0", bukan kosong', () => {
  // Nol adalah qty nyata yang SAH (barang tidak datang sama sekali). Kalau
  // berubah menjadi string kosong, ringkasan kelengkapan menganggap isian
  // belum diisi dan tombol terima mati padahal cabang sudah mengisi.
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek({ qtyNyata: 0 })] });
  assert.equal(isi[11].qtyNyata, '0');
});

tes('qty nyata null menjadi kosong', () => {
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek({ qtyNyata: null })] });
  assert.equal(isi[11].qtyNyata, '');
});

tes('qty nyata pecahan dipertahankan', () => {
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek({ qtyNyata: 2.5 })] });
  assert.equal(isi[11].qtyNyata, '2.5');
});

tes('qty nyata yang bukan angka berhingga menjadi kosong', () => {
  // Server menghitungnya dengan Number(...), jadi kolom yang rusak bisa menjadi
  // NaN. Menampilkan "NaN" di kolom qty nyata membuat cabang mengira isian itu
  // sah, lalu mengirimnya dan ditolak server dengan pesan yang membingungkan.
  assert.equal(t.isiCekAwal({ baris: baris(), cek: [cek({ qtyNyata: NaN })] })[11].qtyNyata, '');
  assert.equal(
    t.isiCekAwal({ baris: baris(), cek: [cek({ qtyNyata: Infinity })] })[11].qtyNyata,
    '',
  );
});

tes('hasil asing dari server jatuh ke SESUAI', () => {
  // Nilai di luar tiga tombol membuat TIDAK ADA tombol yang tersorot, padahal
  // tombol terima menganggap baris itu sudah diputuskan.
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek({ hasil: 'ENTAH' })] });
  assert.equal(isi[11].hasil, 'SESUAI');
});

tes('hasil SALAH_BARANG dari server dipertahankan', () => {
  const isi = t.isiCekAwal({ baris: baris(), cek: [cek({ hasil: 'SALAH_BARANG' })] });
  assert.equal(isi[11].hasil, 'SALAH_BARANG');
});

tes('sumber kosong tidak melempar', () => {
  assert.deepEqual(t.isiCekAwal(), {});
  assert.deepEqual(t.isiCekAwal({}), {});
  assert.deepEqual(t.isiCekAwal({ baris: null, cek: null }), {});
});

tes('catatan dan fotoKey kosong dari server menjadi string kosong', () => {
  const isi = t.isiCekAwal({
    baris: baris(),
    cek: [cek({ catatan: null, fotoKey: null })],
  });
  assert.equal(isi[11].catatan, '');
  assert.equal(isi[11].fotoKey, '');
});

console.log('\nISIAN AWAL TANDA TANGAN');

tes('kedua peran selalu punya slot', () => {
  const isi = t.isiTtdAwal();
  assert.deepEqual(Object.keys(isi).sort(), ['PENERIMA', 'SUPIR']);
  assert.deepEqual(isi.SUPIR, { nama: '', dataUrl: null, terkirim: false });
});

tes('tanda tangan tersimpan di server ditandai terkirim', () => {
  const isi = t.isiTtdAwal([{ peran: 'SUPIR', nama: 'Budi', ttdKey: 'ttd/s.jpg' }]);
  assert.deepEqual(isi.SUPIR, { nama: 'Budi', dataUrl: null, terkirim: true });
  assert.equal(isi.PENERIMA.terkirim, false);
});

tes('tanda tangan yang belum ada di server dibiarkan kosong', () => {
  // `terkirim` hanya berasal dari server. Keadaan lokal sengaja TIDAK dipakai:
  // saat kunci berganti (rute pindah ke token lain) tanda tangan token lama
  // tidak boleh terbawa dan tampil "Tersimpan" untuk pengiriman yang belum
  // ditandatangani siapa pun. Penyegaran biasa tidak menjalankan pengisian
  // ulang sama sekali, jadi status di layar tetap utuh tanpa dipulihkan di sini.
  const isi = t.isiTtdAwal([]);
  assert.deepEqual(isi.SUPIR, { nama: '', dataUrl: null, terkirim: false });
  assert.deepEqual(isi.PENERIMA, { nama: '', dataUrl: null, terkirim: false });
});

tes('isiTtdAwal hanya menerima data server (tidak ada keadaan lokal)', () => {
  // Dijaga lewat jumlah parameter: penambahan parameter kedua berarti ada yang
  // mencoba membawa status token lama ke token baru.
  assert.ok(t.isiTtdAwal.length <= 1, 'isiTtdAwal tidak boleh menerima keadaan lokal');
  const isi = t.isiTtdAwal([{ peran: 'SUPIR', nama: 'Budi' }], {
    SUPIR: { nama: 'Lama', dataUrl: null, terkirim: true },
  });
  // Argumen kedua diabaikan sepenuhnya: nama dan status datang dari server.
  assert.equal(isi.SUPIR.nama, 'Budi');
  assert.equal(isi.PENERIMA.terkirim, false);
});

tes('nama dari server dipakai apa adanya', () => {
  const isi = t.isiTtdAwal([{ peran: 'SUPIR', nama: 'Budi' }]);
  assert.equal(isi.SUPIR.nama, 'Budi');
});

tes('nama kosong dari server menjadi string kosong', () => {
  const isi = t.isiTtdAwal([{ peran: 'SUPIR', nama: '' }]);
  assert.deepEqual(isi.SUPIR, { nama: '', dataUrl: null, terkirim: true });
});

tes('peran asing dari server tidak membuat slot tambahan', () => {
  const isi = t.isiTtdAwal([{ peran: 'SAKSI', nama: 'X' }]);
  assert.deepEqual(Object.keys(isi).sort(), ['PENERIMA', 'SUPIR']);
});

tes('server bukan array tidak melempar', () => {
  assert.equal(t.isiTtdAwal(null).SUPIR.terkirim, false);
  assert.equal(t.isiTtdAwal('bukan array').SUPIR.terkirim, false);
});

console.log('\nTAMBAL TANDA TANGAN');

tes('tambal menambahkan peran yang belum ada', () => {
  const hasil = t.tambalTtd([{ peran: 'SUPIR', nama: 'Budi' }], 'PENERIMA', 'Siti', 'ttd/p.jpg');
  assert.equal(hasil.length, 2);
  const penerima = hasil.find((x) => x.peran === 'PENERIMA');
  assert.equal(penerima.nama, 'Siti');
  assert.equal(penerima.ttdKey, 'ttd/p.jpg');
});

tes('tambal MENGGANTI peran yang sama, bukan menduplikasinya', () => {
  // Server menyimpan satu tanda tangan per peran (`pengiriman.js` baris
  // 2352-2357 menghapus yang lama lebih dulu). Dua entri untuk satu peran
  // membuat halaman tidak jelas mana yang sah.
  const hasil = t.tambalTtd([{ peran: 'SUPIR', nama: 'Lama' }], 'SUPIR', 'Baru', 'k');
  assert.equal(hasil.length, 1);
  assert.equal(hasil[0].nama, 'Baru');
});

tes('tambal tanpa kunci tidak menulis ttdKey kosong', () => {
  const hasil = t.tambalTtd([], 'SUPIR', 'Budi', '');
  assert.equal('ttdKey' in hasil[0], false);
});

tes('tambal pada daftar kosong/undefined tetap menghasilkan satu entri', () => {
  assert.equal(t.tambalTtd(undefined, 'SUPIR', 'Budi', 'k').length, 1);
  assert.equal(t.tambalTtd([], 'SUPIR', 'Budi', 'k').length, 1);
});

tes('tambal tidak mengubah daftar lama', () => {
  const lama = [{ peran: 'SUPIR', nama: 'Budi' }];
  const hasil = t.tambalTtd(lama, 'PENERIMA', 'Siti', 'k');
  assert.equal(lama.length, 1, 'daftar lama tidak boleh ikut berubah');
  assert.notEqual(lama, hasil);
});

console.log('\nKODE GALAT');

tes('kode dipakai bila token dan pesannya cocok', () => {
  const kode = t.kodeGalatTampil(
    { token: 'tok-1', kode: 'GONE', pesan: 'Kode habis.' },
    'Kode habis.',
    'tok-1',
  );
  assert.equal(kode, 'GONE');
});

tes('kode TIDAK dipakai bila pesannya berbeda', () => {
  // Dua permintaan bisa berjalan bersamaan. Tanpa pencocokan pesan, kode dari
  // respons lama menempel pada pesan respons baru dan layar menampilkan sebab
  // yang salah.
  const kode = t.kodeGalatTampil(
    { token: 'tok-1', kode: 'GONE', pesan: 'Kode habis.' },
    'Jaringan putus.',
    'tok-1',
  );
  assert.equal(kode, '');
});

tes('kode TIDAK dipakai bila tokennya berbeda', () => {
  // Komponen dipakai ulang saat rute berpindah dari satu token ke token lain.
  // Ref masih berisi kode token sebelumnya saat token baru mulai dimuat; tanpa
  // pencocokan token, pesan galat token baru bisa memakai kode token lama.
  const kode = t.kodeGalatTampil(
    { token: 'tok-lama', kode: 'GONE', pesan: 'Kode habis.' },
    'Kode habis.',
    'tok-baru',
  );
  assert.equal(kode, '');
});

tes('kode kosong berarti tanpa kode', () => {
  assert.equal(t.kodeGalatTampil({ token: 't', kode: '', pesan: 'x' }, 'x', 't'), '');
  assert.equal(t.kodeGalatTampil(undefined, 'x', 't'), '');
});

tes('pesan kosong tidak boleh menghasilkan kode', () => {
  // Server bisa menjawab galat tanpa pesan; `useResource` lalu memakai pesan
  // cadangannya sendiri, yang tidak pernah sama dengan string kosong.
  assert.equal(t.kodeGalatTampil({ token: 't', kode: 'GONE', pesan: '' }, '', 't'), '');
});

console.log('\nSTATUS AKHIR');

tes('status akhir hanya untuk RECEIVED dan RECEIVED_ISSUE', () => {
  assert.equal(t.statusAkhirTerima('RECEIVED'), 'RECEIVED');
  assert.equal(t.statusAkhirTerima('RECEIVED_ISSUE'), 'RECEIVED_ISSUE');
  assert.equal(t.statusAkhirTerima('SHIPPED'), null);
  assert.equal(t.statusAkhirTerima('COMPLETED'), null);
  assert.equal(t.statusAkhirTerima(undefined), null);
});

console.log('\nPILIH LAYAR');

const layar = (ubahan = {}) =>
  t.pilihLayar({
    adaData: true,
    galat: '',
    statusAkhir: null,
    kodeGalat: '',
    ...ubahan,
  });

tes('belum ada data dan belum ada galat: spinner', () => {
  assert.deepEqual(layar({ adaData: false }), { jenis: 'memuat' });
});

tes('belum ada data tetapi ada galat: layar galat', () => {
  assert.deepEqual(layar({ adaData: false, galat: 'putus' }), { jenis: 'galat' });
});

tes('data ada: formulir dirender', () => {
  assert.deepEqual(layar(), { jenis: 'siap' });
});

tes('galat saat data sudah ada TIDAK mengganti formulir', () => {
  // Isian yang belum dikirim tidak boleh hilang hanya karena satu permintaan
  // gagal; pesannya tampil sebagai bilah di atas formulir.
  assert.deepEqual(layar({ galat: 'jaringan putus' }), { jenis: 'siap' });
});

tes('token kedaluwarsa atau tidak dikenal menang atas data lama', () => {
  // Formulir untuk token yang sudah habis hanya menawarkan tombol yang pasti
  // ditolak server. Data lama di cache bukan alasan menampilkannya.
  assert.deepEqual(layar({ galat: 'habis', kodeGalat: 'GONE' }), { jenis: 'galat' });
  assert.deepEqual(layar({ galat: 'tidak ada', kodeGalat: 'NOT_FOUND' }), { jenis: 'galat' });
});

tes('kode galat lain tetap menampilkan formulir', () => {
  assert.deepEqual(layar({ galat: 'putus', kodeGalat: 'NETWORK_ERROR' }), { jenis: 'siap' });
});

tes('layar selesai menang atas galat apa pun', () => {
  // Penerimaan sudah tercatat dan tokennya sudah habis. Galat penyegaran yang
  // datang setelahnya tidak boleh menggantikan layar final itu.
  assert.deepEqual(
    layar({ galat: 'habis', kodeGalat: 'GONE', statusAkhir: 'RECEIVED' }),
    { jenis: 'selesai', status: 'RECEIVED' },
  );
  assert.deepEqual(
    layar({ adaData: false, galat: 'putus', statusAkhir: 'RECEIVED_ISSUE' }),
    { jenis: 'selesai', status: 'RECEIVED_ISSUE' },
  );
});

tes('layar selesai mempertahankan jenis temuannya', () => {
  // Penerimaan berselisih tidak boleh tampil sebagai penerimaan bersih.
  assert.equal(layar({ statusAkhir: 'RECEIVED_ISSUE' }).status, 'RECEIVED_ISSUE');
  assert.equal(layar({ statusAkhir: 'RECEIVED' }).status, 'RECEIVED');
});

console.log('\nHALAMAN TERIMA.TSX');

// Pemeriksaan statis berkas halaman. Bukan pengganti uji React, tetapi ia
// menjaga hal-hal yang mudah dikembalikan tanpa sadar saat berkas ini disunting
// ulang: pola pemuatan lama, kunci cache yang salah, dan bentrok nama `ubah`.
const halaman = readFileSync(resolve(here, '../src/pages/Terima.tsx'), 'utf8');

tes('halaman memakai useResource dengan kunci per token', () => {
  assert.ok(halaman.includes('useResource<DataTerima>'), 'useResource wajib dipakai');
  assert.ok(halaman.includes('KUNCI.terima(token)'), 'kunci cache wajib per token');
  assert.ok(
    !halaman.includes('KUNCI.pengirimanDetail'),
    'halaman ini tidak tahu orderId; kunci detail tidak boleh dipakai',
  );
});

tes('pola pemuatan lama tidak kembali', () => {
  // `setMemuat(true)` adalah pola yang membuat seluruh layar mati selama data
  // diambil; penjaga test/tanpa-muat-ulang.mjs juga memeriksanya, tetapi
  // pemeriksaan di sini menjaga berkas ini secara khusus.
  assert.ok(!halaman.includes('setMemuat'), 'setMemuat tidak boleh kembali');
  assert.ok(!/const muat\s*=/.test(halaman), 'fungsi muat() tidak boleh kembali');
  assert.ok(!/if\s*\(\s*memuat\s*\)/.test(halaman), 'guard memuat tidak boleh kembali');
});

tes('ubah dari hook di-alias, fungsi lokal ubah tetap ada', () => {
  // Halaman ini punya fungsi lokal `ubah` (mengubah isian pemeriksaan). Nama
  // itu sudah tepat dan dipakai di banyak tempat, jadi yang di-alias adalah
  // `ubah` dari hook - bukan sebaliknya.
  assert.ok(halaman.includes('ubah: ubahData'), 'ubah dari hook wajib di-alias menjadi ubahData');
  assert.ok(/const ubah = \(/.test(halaman), 'fungsi lokal ubah wajib dipertahankan');
  assert.ok(!/const ubahData = \(/.test(halaman), 'ubahData tidak boleh menjadi fungsi lokal');
});

tes('isian hanya diisi SEKALI per kunci, bukan setiap data berubah', () => {
  // Ini inti janji halaman. `data` berganti identitas pada setiap penyegaran
  // (termasuk saat tab kembali terlihat), jadi tanpa penjaga kunci, setiap
  // penyegaran akan menghapus ketikan pemeriksaan yang belum dikirim.
  assert.ok(
    halaman.includes('if (kunciTerisiRef.current === kunciIsi) return;'),
    'efek pengisian wajib berhenti bila kunci belum berubah',
  );
  assert.ok(
    halaman.includes('kunciTerisiRef.current = kunciIsi;'),
    'penanda kunci wajib diperbarui setelah isian diisi',
  );
  assert.ok(
    halaman.includes('kunciIsiTerima(token, data?.baris)'),
    'kunci isi wajib dihitung lewat aturan bersama',
  );
});

tes('tanda tangan terkirim tidak dikosongkan saat penyegaran', () => {
  // Penyegaran TIDAK menjalankan pengisian ulang sama sekali (dijaga penjaga
  // kunci di atas), jadi status `terkirim` di layar tidak pernah tersentuh.
  // Yang perlu dijaga di halaman: `setTtd` hanya dipanggil dari efek pengisian
  // berkunci dan dari aksi pengguna sendiri.
  const pemanggilSetTtd = halaman.split('setTtd(').length - 1;
  assert.ok(pemanggilSetTtd >= 2, 'setTtd wajib dipakai untuk isian awal dan aksi pengguna');
  assert.ok(
    !halaman.includes('isiTtdAwal(data.ttd, lama)'),
    'keadaan lokal tidak boleh dibawa saat mengisi ulang: token bisa berbeda',
  );
  assert.ok(
    halaman.includes('isiTtdAwal(data.ttd)'),
    'isian awal tanda tangan wajib dari data server',
  );
});

tes('tanda tangan yang tersimpan ditambal ke cache, bukan hanya ke layar', () => {
  // Tanpa tambalan ini, membuka ulang halaman dari cache menampilkan kanvas
  // kosong untuk peran yang sudah menandatangani, dan cabang menggores ulang
  // tanda tangan yang sebenarnya sudah sah di server.
  assert.ok(halaman.includes('tambalTtd('), 'tambalTtd wajib dipakai setelah unggah tanda tangan');
  assert.ok(halaman.includes('ubahData('), 'cache wajib ditambal lewat ubahData');
});

tes('kode galat disimpan di ref pada setiap respons', () => {
  // Kode galat bukan bagian dari data, jadi `useResource` tidak menyimpannya.
  // Kalau ref ini tidak diisi, layar "kode sudah tidak berlaku" tidak pernah
  // bisa dibedakan dari galat jaringan biasa.
  assert.ok(
    halaman.includes('kodeGalatRef.current ='),
    'kode galat wajib disimpan dari respons',
  );
  assert.ok(
    halaman.includes("kode: String(r.code || '')"),
    'kode galat wajib diambil dari r.code, bukan ditebak',
  );
  assert.ok(
    halaman.includes('kodeGalatTampil(kodeGalatRef.current, galat, token)'),
    'kode galat wajib dibaca lewat pencocokan token dan pesan',
  );
});

tes('daftar peran tanda tangan di halaman sama dengan aturan bersama', () => {
  // Dua daftar peran (satu untuk slot isian, satu untuk render) yang menyimpang
  // membuat slot tanda tangan yang dirender tidak pernah dianggap terkirim oleh
  // ringkasan kelengkapan - tombol terima mati tanpa penjelasan.
  for (const peran of t.PERAN_TTD_TERIMA) {
    assert.ok(
      halaman.includes("peran: '" + peran + "'"),
      'halaman wajib merender peran ' + peran,
    );
  }
  assert.ok(
    !halaman.includes("peran: 'SAKSI'"),
    'halaman tidak boleh merender peran di luar aturan bersama',
  );
});

tes('layar selesai tetap diputuskan dari status, bukan dari penyegaran', () => {
  assert.ok(halaman.includes('setSelesai('), 'layar selesai wajib dipertahankan');
  assert.ok(
    halaman.includes('statusAkhirTerima('),
    'status akhir wajib dibaca lewat aturan bersama',
  );
  // Status akhir harus dibaca dari DATA yang tersimpan, bukan hanya dari
  // `setSelesai` sesi ini. Tanpa itu, membuka ulang token yang sudah diterima
  // (mis. menekan kembali di peramban) menampilkan formulir yang pasti ditolak
  // 410 - tokennya sudah diklaim server.
  assert.ok(
    halaman.includes('statusAkhirTerima(data?.order.status)'),
    'status akhir dari data cache wajib dibaca',
  );
  // Penanda sesi juga harus terikat token: komponen dipakai ulang saat rute
  // berpindah ke token lain, dan status "selesai" milik token lama tidak boleh
  // tampil untuk token baru yang belum diterima.
  assert.ok(
    halaman.includes('selesai.token === token'),
    'status selesai sesi wajib dicocokkan dengan token yang tampil',
  );
  assert.ok(
    halaman.includes('setSelesai({ token, status: akhir })'),
    'status selesai sesi wajib menyimpan token yang menerimanya',
  );
});

console.log(gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL');
