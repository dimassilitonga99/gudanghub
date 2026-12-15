// test/tampilan-lib.mjs
//
// Tes perilaku `src/lib/tampilan.ts`. Semua asersi menguji NILAI KEMBALIAN,
// bukan teks berkas.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');

const berkasModul = process.env.TAMPILAN_MODUL || resolve(akar, 'src/lib/tampilan.ts');
const m = await loadTsModule(berkasModul, 'tampilan.mjs');

let lulus = 0;
let gagal = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.log('  GAGAL  ' + nama + '\n        ' + (e && e.message));
  }
};

const akses = {
  tanggal: (b) => b.tanggal,
  nota: (b) => b.nota,
  item: (b) => b.item,
  cabang: (b) => b.cabang,
};

const DATA = [
  { tanggal: '2026-12-08T03:00:00Z', nota: 'SJ-B', item: 'Kursi', cabang: 'CB004' },
  { tanggal: '2026-12-01T03:00:00Z', nota: 'SJ-A', item: 'Meja', cabang: 'CB001' },
  { tanggal: '2026-12-08T05:00:00Z', nota: 'SJ-B', item: 'Kursi', cabang: 'CB004' },
  { tanggal: '2026-11-15T03:00:00Z', nota: 'SJ-C', item: 'Lemari', cabang: 'CB004' },
];

// ---------------------------------------------------------------------------
// MODE_TAMPIL: satu definisi
// ---------------------------------------------------------------------------
tes('MODE_TAMPIL memuat lima mode yang dituntut spec', () => {
  const ids = m.MODE_TAMPIL.map((x) => x.id);
  assert.deepEqual(ids, ['runtut', 'per-tanggal', 'per-nota', 'per-item', 'per-bulan']);
});

tes('modeSah menolak nilai asing, tidak menebak ke runtut', () => {
  assert.equal(m.modeSah('per-tanggal'), 'per-tanggal');
  for (const asing of ['', 'ngawur', 'RUNTUT', ' runtut', null, undefined, 0, {}, []]) {
    assert.equal(m.modeSah(asing), null, 'mode asing diterima: ' + JSON.stringify(asing));
  }
});

// ---------------------------------------------------------------------------
// kunciTanggal: bentuk, bukan Date.parse
// ---------------------------------------------------------------------------
tes('kunciTanggal menerima DUA bentuk nyata: ISO dan DD-MM-YYYY', () => {
  // Bentuk ISO: dari `getPengiriman`.
  assert.equal(m.kunciTanggal('2026-12-08'), '2026-12-08');
  assert.equal(m.kunciTanggal('2026-12-08T03:00:00Z'), '2026-12-08');

  // Bentuk DD-MM-YYYY: dari `getOrders`, yang dipakai halaman Laporan.
  // `orders.tanggal` dikembalikan apa adanya dari database dan isinya memang
  // seperti ini. Sebelum bentuk ini dikenali, SETIAP baris Laporan mendapat
  // kunci kosong sehingga tombol Naik/Turun tidak berefek - dan tesnya hijau
  // karena fixture-nya memakai ISO.
  assert.equal(m.kunciTanggal('08-12-2026 08:39:48'), '2026-12-08');
  assert.equal(m.kunciTanggal('8-12-2026'), '2026-12-08');
  assert.equal(m.kunciTanggal('01-06-2026 10:00:00'), '2026-06-01');

  for (const asing of [
    '2026',
    'Desember 8 2026',
    '08/12/2026',
    '2026-13-01',
    '2026-00-10',
    '2026-12-32',
    '32-12-2026',
    '08-13-2026',
    '',
    null,
    0,
    {},
  ]) {
    assert.equal(m.kunciTanggal(asing), '', 'tanggal asing diterima: ' + JSON.stringify(asing));
  }
});

tes('urutkan dengan tanggal bentuk NYATA (DD-MM-YYYY) benar-benar mengurutkan', () => {
  // Penjaga cacat yang pernah lolos: `urutkan` diuji hanya dengan ISO,
  // sementara data produksi berbentuk DD-MM-YYYY. Hasilnya tombol Naik/Turun
  // di halaman Laporan tidak berefek dan tidak ada tes yang menangkapnya.
  const data = [
    { tanggal: '01-06-2026 10:00:00', nota: 'A', item: '', cabang: 'CB001' },
    { tanggal: '01-01-2026 08:00:00', nota: 'B', item: '', cabang: 'CB001' },
    { tanggal: '01-12-2025 08:00:00', nota: 'C', item: '', cabang: 'CB001' },
  ];
  assert.deepEqual(
    m.urutkan(data, 'tanggal', 'turun', akses).map((x) => x.nota),
    ['A', 'B', 'C'],
  );
  assert.deepEqual(
    m.urutkan(data, 'tanggal', 'naik', akses).map((x) => x.nota),
    ['C', 'B', 'A'],
  );
});

tes('per-tanggal mengelompokkan tanggal bentuk NYATA (DD-MM-YYYY)', () => {
  const data = [
    { tanggal: '08-12-2026 08:39:48', nota: 'A', item: '', cabang: 'CB001' },
    { tanggal: '08-12-2026 15:22:12', nota: 'B', item: '', cabang: 'CB001' },
    { tanggal: '07-12-2026 15:22:12', nota: 'C', item: '', cabang: 'CB001' },
  ];
  const k = m.kelompokkan(data, 'per-tanggal', akses);
  assert.deepEqual(k.map((x) => x.kunci), ['2026-12-08', '2026-12-07']);
  assert.equal(k[0].baris.length, 2, 'dua baris di tanggal yang sama harus sekelompok');
  assert.equal(k[0].judul, '08 Des 2026');
});

// ---------------------------------------------------------------------------
// runtut
// ---------------------------------------------------------------------------
tes('runtut mengembalikan TEPAT satu kelompok berisi semua baris', () => {
  const k = m.kelompokkan(DATA, 'runtut', akses);
  assert.equal(k.length, 1);
  assert.equal(k[0].baris.length, DATA.length);
});

tes('runtut tidak membuang baris bertanggal rusak', () => {
  const data = [...DATA, { tanggal: 'ngawur', nota: 'X', item: 'Y', cabang: 'CB001' }];
  const k = m.kelompokkan(data, 'runtut', akses);
  assert.equal(k[0].baris.length, data.length);
});

// ---------------------------------------------------------------------------
// per-tanggal
// ---------------------------------------------------------------------------
tes('per-tanggal mengelompokkan per YYYY-MM-DD dan mengurutkan terbaru dulu', () => {
  const k = m.kelompokkan(DATA, 'per-tanggal', akses);
  assert.deepEqual(k.map((x) => x.kunci), ['2026-12-08', '2026-12-01', '2026-11-15']);
  assert.equal(k[0].baris.length, 2, 'dua baris di tanggal yang sama harus sekelompok');
});

tes('per-tanggal memformat judul "08 Des 2026"', () => {
  const k = m.kelompokkan(DATA, 'per-tanggal', akses);
  assert.equal(k[0].judul, '08 Des 2026');
});

tes('per-tanggal menaruh tanggal rusak di kelompok tanpa-tanggal, TIDAK dibuang', () => {
  const data = [...DATA, { tanggal: 'ngawur', nota: 'X', item: 'Y', cabang: 'CB001' }];
  const k = m.kelompokkan(data, 'per-tanggal', akses);
  const tanpa = k.find((x) => x.kunci === 'tanpa-tanggal');
  assert.ok(tanpa, 'kelompok tanpa-tanggal tidak ada - barisnya HILANG');
  assert.equal(tanpa.baris.length, 1);
  assert.equal(tanpa.judul, 'Tanggal tidak diketahui');
  assert.equal(k[k.length - 1].kunci, 'tanpa-tanggal');
});

// ---------------------------------------------------------------------------
// per-bulan
// ---------------------------------------------------------------------------
tes('per-bulan mengelompokkan per YYYY-MM dengan judul bulan penuh', () => {
  const k = m.kelompokkan(DATA, 'per-bulan', akses);
  assert.deepEqual(k.map((x) => x.kunci), ['2026-12', '2026-11']);
  assert.equal(k[0].judul, 'Desember 2026');
  assert.equal(k[1].judul, 'November 2026');
  assert.equal(k[0].baris.length, 3);
});

// ---------------------------------------------------------------------------
// per-nota
// ---------------------------------------------------------------------------
tes('per-nota mengumpulkan baris dari nota yang sama', () => {
  const k = m.kelompokkan(DATA, 'per-nota', akses);
  const b = k.find((x) => x.kunci === 'SJ-B');
  assert.ok(b);
  assert.equal(b.baris.length, 2);
  assert.equal(b.judul, 'SJ-B');
});

tes('per-nota tidak membuang nota kosong', () => {
  const data = [...DATA, { tanggal: '2026-12-08', nota: '', item: 'Y', cabang: 'CB001' }];
  const k = m.kelompokkan(data, 'per-nota', akses);
  const kosong = k.find((x) => x.kunci === 'tanpa-tanggal');
  assert.ok(kosong, 'nota kosong HILANG');
  assert.equal(kosong.baris.length, 1);
});

// ---------------------------------------------------------------------------
// per-item
// ---------------------------------------------------------------------------
tes('per-item mengelompokkan per nama barang, urut nama menaik', () => {
  const k = m.kelompokkan(DATA, 'per-item', akses);
  assert.deepEqual(k.map((x) => x.judul), ['Kursi', 'Lemari', 'Meja']);
  const kursi = k.find((x) => x.judul === 'Kursi');
  assert.equal(kursi.baris.length, 2, 'baris tetap terpisah, bukan digabung');
});

// ---------------------------------------------------------------------------
// Tidak pernah ada kelompok kosong
// ---------------------------------------------------------------------------
tes('tidak pernah mengembalikan kelompok kosong, untuk mode apa pun', () => {
  for (const mode of ['runtut', 'per-tanggal', 'per-nota', 'per-item', 'per-bulan']) {
    for (const k of m.kelompokkan(DATA, mode, akses)) {
      assert.ok(k.baris.length > 0, 'mode ' + mode + ' menghasilkan kelompok kosong ' + k.kunci);
    }
  }
});

tes('daftar kosong menghasilkan daftar kelompok kosong', () => {
  for (const mode of ['runtut', 'per-tanggal', 'per-nota', 'per-item', 'per-bulan']) {
    assert.deepEqual(m.kelompokkan([], mode, akses), []);
  }
});

tes('masukan bukan larik tidak menjatuhkan fungsi', () => {
  for (const asing of [null, undefined, {}, 'x', 0]) {
    assert.deepEqual(m.kelompokkan(asing, 'per-tanggal', akses), []);
  }
});

// ---------------------------------------------------------------------------
// urutkan
// ---------------------------------------------------------------------------
tes('urutkan tanggal turun dan naik', () => {
  const turun = m.urutkan(DATA, 'tanggal', 'turun', akses);
  assert.equal(turun[0].tanggal.slice(0, 10), '2026-12-08');
  const naik = m.urutkan(DATA, 'tanggal', 'naik', akses);
  assert.equal(naik[0].tanggal.slice(0, 10), '2026-11-15');
});

tes('urutkan kunci/arah asing mengembalikan urutan ASLI, tidak menebak', () => {
  for (const kunci of ['ngawur', '', null]) {
    for (const arah of ['ngawur', '', null]) {
      const h = m.urutkan(DATA, kunci, arah, akses);
      assert.deepEqual(h.map((x) => x.nota), DATA.map((x) => x.nota));
    }
  }
});

tes('urutkan menaruh nilai kosong di akhir, apa pun arahnya', () => {
  const data = [...DATA, { tanggal: 'ngawur', nota: 'Z', item: 'Q', cabang: '' }];
  for (const arah of ['naik', 'turun']) {
    const h = m.urutkan(data, 'tanggal', arah, akses);
    assert.equal(h[h.length - 1].nota, 'Z', 'baris tanpa tanggal tidak di akhir (' + arah + ')');
  }
});

tes('urutkan tidak mengubah larik masukan', () => {
  const asli = DATA.map((x) => x.nota);
  m.urutkan(DATA, 'nota', 'naik', akses);
  assert.deepEqual(DATA.map((x) => x.nota), asli);
});

// ---------------------------------------------------------------------------
// potongTampil
// ---------------------------------------------------------------------------
tes('potongTampil batas 200 memotong kelompok sebagian tanpa membuangnya', () => {
  const banyak = Array.from({ length: 500 }, (_, i) => ({
    tanggal: '2026-12-08',
    nota: 'SJ-' + i,
    item: 'X',
    cabang: 'CB004',
  }));
  const k = m.kelompokkan(banyak, 'per-tanggal', akses);
  const h = m.potongTampil(k, 200);
  assert.equal(h.total, 500);
  assert.equal(h.sisa, 300);
  const tampilBaris = h.tampil.reduce((n, x) => n + x.baris.length, 0);
  assert.equal(tampilBaris, 200);
  assert.equal(h.tampil.length, 1);
});

tes('potongTampil tidak mengembalikan judul kelompok kosong', () => {
  const k = [
    { kunci: 'a', judul: 'A', baris: [1, 2] },
    { kunci: 'b', judul: 'B', baris: [3, 4] },
    { kunci: 'c', judul: 'C', baris: [5, 6] },
  ];
  const h = m.potongTampil(k, 3);
  for (const x of h.tampil) {
    assert.ok(x.baris.length > 0, 'kelompok kosong ikut dikembalikan: ' + x.kunci);
  }
  assert.equal(h.sisa, 3);
});

tes('potongTampil batas rusak jatuh ke BATAS_TAMPIL_AWAL, BUKAN daftar kosong', () => {
  const k = [{ kunci: 'a', judul: 'A', baris: Array.from({ length: 300 }, (_, i) => i) }];
  for (const batas of [0, -5, Number.NaN, Infinity, -Infinity, null, undefined, '200', {}]) {
    const h = m.potongTampil(k, batas);
    const tampilBaris = h.tampil.reduce((n, x) => n + x.baris.length, 0);
    assert.equal(
      tampilBaris,
      m.BATAS_TAMPIL_AWAL,
      'batas ' + JSON.stringify(batas) + ' tidak jatuh ke bawaan',
    );
  }
});

tes('potongTampil sisa tidak pernah negatif', () => {
  const k = [{ kunci: 'a', judul: 'A', baris: [1, 2, 3] }];
  const h = m.potongTampil(k, 10);
  assert.equal(h.sisa, 0);
  assert.ok(h.sisa >= 0);
});

tes('potongTampil: batas besar mengembalikan semua', () => {
  const k = [{ kunci: 'a', judul: 'A', baris: [1, 2, 3] }];
  const h = m.potongTampil(k, 1000);
  assert.equal(h.tampil.length, 1);
  assert.equal(h.tampil[0].baris.length, 3);
  assert.equal(h.sisa, 0);
});

// ---------------------------------------------------------------------------
// AKSI_SAH & susunAksi
// ---------------------------------------------------------------------------
tes('AKSI_SAH memuat sepuluh id yang dituntut spec', () => {
  assert.deepEqual(m.ID_AKSI_SAH, [
    'lapor-stok',
    'putuskan',
    'setujui-revisi',
    'siapkan',
    'terbitkan',
    'batal-dokumen',
    'periksa',
    'berangkat',
    'pulihkan-qr',
    'buka-kembali',
  ]);
});

tes('putuskan dan periksa adalah tombol WAJIB', () => {
  assert.deepEqual(m.ID_AKSI_WAJIB, ['putuskan', 'periksa']);
});

tes('susunAksi: tombol WAJIB tetap ada walau diminta disembunyikan', () => {
  const hasil = m.susunAksi(['putuskan', 'periksa', 'siapkan'], {
    aksiTersembunyi: ['putuskan', 'periksa', 'siapkan'],
  });
  assert.deepEqual(hasil, ['putuskan', 'periksa']);
});

tes('susunAksi: id tak dikenal diabaikan', () => {
  const hasil = m.susunAksi(['siapkan', 'aksi-karangan'], { aksiTersembunyi: ['aksi-karangan'] });
  assert.deepEqual(hasil, ['siapkan']);
});

tes('susunAksi: urutan diminta dipakai, sisanya ikut AKSI_SAH', () => {
  const hasil = m.susunAksi(['terbitkan', 'siapkan', 'batal-dokumen'], {
    aksiUrutan: ['terbitkan'],
  });
  assert.deepEqual(hasil, ['terbitkan', 'siapkan', 'batal-dokumen']);
});

tes('susunAksi: tombol yang tidak disebut di aksiUrutan TIDAK hilang', () => {
  const hasil = m.susunAksi(['siapkan', 'terbitkan'], { aksiUrutan: ['terbitkan'] });
  assert.deepEqual(hasil, ['terbitkan', 'siapkan']);
});

tes('susunAksi: aksiUrutan bukan larik diabaikan seluruhnya', () => {
  for (const asing of [null, 'terbitkan', 0, {}]) {
    const hasil = m.susunAksi(['siapkan', 'terbitkan'], { aksiUrutan: asing });
    assert.deepEqual(hasil, ['siapkan', 'terbitkan']);
  }
});

tes('susunAksi: preferensi kosong/null mengembalikan urutan AKSI_SAH', () => {
  for (const pref of [null, undefined, {}]) {
    const hasil = m.susunAksi(['terbitkan', 'siapkan'], pref);
    assert.deepEqual(hasil, ['siapkan', 'terbitkan']);
  }
});

tes('susunAksi: tersedia bukan larik menghasilkan daftar kosong', () => {
  for (const asing of [null, undefined, 'siapkan', 0, {}]) {
    assert.deepEqual(m.susunAksi(asing, null), []);
  }
});

// ---------------------------------------------------------------------------
// barisUntukTampilan
// ---------------------------------------------------------------------------
const PENGIRIMAN = [
  {
    id: 'ORD-A',
    nomor: 'NO-A',
    cabangId: 'CB004',
    tanggal: '2026-12-08T03:00:00Z',
    status: 'ISSUED',
  },
  {
    id: 'ORD-B',
    nomor: 'NO-B',
    cabangId: 'CB001',
    tanggal: '2026-12-01T03:00:00Z',
    status: 'PREPARED',
  },
];

const ITEMS = [
  {
    orderId: 'ORD-A',
    orderItemId: 11,
    nomor: 'NO-A',
    cabangId: 'CB004',
    tanggal: '2026-12-08T03:00:00Z',
    status: 'ISSUED',
    namaBarang: 'Kursi Lipat',
    kodeBarang: 'BK-1',
    qty: 4,
    satuan: 'PCS',
    stokPicker: null,
  },
  {
    orderId: 'ORD-A',
    orderItemId: 12,
    nomor: 'NO-A',
    cabangId: 'CB004',
    tanggal: '2026-12-08T03:00:00Z',
    status: 'ISSUED',
    namaBarang: 'Meja Lipat',
    kodeBarang: 'BK-2',
    qty: 2,
    satuan: 'UNIT',
    stokPicker: null,
  },
  {
    orderId: 'ORD-B',
    orderItemId: 13,
    nomor: 'NO-B',
    cabangId: 'CB001',
    tanggal: '2026-12-01T03:00:00Z',
    status: 'PREPARED',
    namaBarang: 'Kursi Lipat',
    kodeBarang: 'BK-1',
    qty: 9,
    satuan: 'PCS',
    stokPicker: null,
  },
];

tes('mode selain per-item: satu baris per pengiriman, urutan masuk dipertahankan', () => {
  for (const mode of ['runtut', 'per-tanggal', 'per-nota', 'per-bulan']) {
    const h = m.barisUntukTampilan(PENGIRIMAN, ITEMS, mode);
    assert.equal(h.length, PENGIRIMAN.length, 'mode ' + mode + ' salah jumlah baris');
    assert.deepEqual(h.map((x) => x.induk.id), ['ORD-A', 'ORD-B']);
    for (const b of h) {
      assert.equal(b.barang, null, 'mode ' + mode + ' tidak boleh mengisi barang');
      assert.equal(b.namaItem, '');
    }
  }
});

tes('mode per-item: satu baris per BARANG', () => {
  const h = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  assert.equal(h.length, 3);
  assert.deepEqual(h.map((x) => x.barang.orderItemId), [11, 12, 13]);
});

tes('mode per-item: kunciBaris UNIK untuk setiap barang', () => {
  const h = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const kunci = h.map((x) => x.kunciBaris);
  assert.equal(new Set(kunci).size, kunci.length, 'kunciBaris bertabrakan: ' + kunci.join(', '));
});

tes('mode per-item: namaItem dipakai untuk pengelompokan', () => {
  const h = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  assert.equal(h[0].namaItem, 'Kursi Lipat');
  assert.equal(h[1].namaItem, 'Meja Lipat');
});

tes('mode per-item: pengiriman tanpa barang TETAP tampil, tidak lenyap', () => {
  const h = m.barisUntukTampilan(PENGIRIMAN, [], 'per-item');
  assert.equal(h.length, PENGIRIMAN.length, 'pengiriman lenyap saat items kosong');
  for (const b of h) {
    assert.equal(b.barang, null);
    assert.ok(b.kunciBaris, 'baris tanpa kunci');
  }
});

tes('mode per-item: items bukan larik diperlakukan sebagai kosong', () => {
  for (const asing of [null, undefined, {}, 'x', 0]) {
    const h = m.barisUntukTampilan(PENGIRIMAN, asing, 'per-item');
    assert.equal(
      h.length,
      PENGIRIMAN.length,
      'items asing ' + JSON.stringify(asing) + ' menghilangkan baris',
    );
  }
});

tes('mode per-item: baris yatim (order tidak ada) DIBUANG', () => {
  const yatim = [
    ...ITEMS,
    {
      orderId: 'ORD-TIDAK-ADA',
      orderItemId: 99,
      nomor: 'X',
      cabangId: 'CB999',
      tanggal: '2026-12-08',
      status: 'ISSUED',
      namaBarang: 'Hantu',
      kodeBarang: 'H',
      qty: 1,
      satuan: 'PCS',
      stokPicker: null,
    },
  ];
  const h = m.barisUntukTampilan(PENGIRIMAN, yatim, 'per-item');
  assert.ok(
    !h.some((x) => x.barang && x.barang.orderItemId === 99),
    'baris yatim ikut tampil tanpa induk',
  );
  assert.equal(h.length, 3);
});

tes('barisUntukTampilan: masukan bukan larik tidak menjatuhkan fungsi', () => {
  for (const asing of [null, undefined, {}, 'x', 0]) {
    assert.deepEqual(m.barisUntukTampilan(asing, ITEMS, 'runtut'), []);
    assert.deepEqual(m.barisUntukTampilan(asing, ITEMS, 'per-item'), []);
  }
});

tes('per-item + kelompokkan: kelompok per nama barang dari namaItem', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const aksesItem = {
    tanggal: (b) => b.induk.tanggal,
    nota: (b) => b.induk.nomor,
    item: (b) => b.namaItem,
  };
  const k = m.kelompokkan(baris, 'per-item', aksesItem);
  assert.deepEqual(k.map((x) => x.judul), ['Kursi Lipat', 'Meja Lipat']);
  assert.equal(k[0].baris.length, 2, 'dua baris Kursi harus sekelompok');
});

// ---------------------------------------------------------------------------
// saringBarisTampil
// ---------------------------------------------------------------------------
tes('saringBarisTampil: kata kosong TIDAK menyaring', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  for (const kosong of ['', '   ', null, undefined]) {
    assert.equal(
      m.saringBarisTampil(baris, kosong).length,
      baris.length,
      'kata kosong ' + JSON.stringify(kosong) + ' mengosongkan daftar',
    );
  }
});

tes('saringBarisTampil mode Per Item: mencari NAMA BARANG, bukan hanya nomor', () => {
  // Cacat yang dijaga: versi pertama menyaring ORDER lebih dulu. Karena nama
  // barang tidak ada di baris pengiriman, pencarian "meja" selalu kosong dan
  // pengguna menyimpulkan barangnya tidak ada.
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const hasil = m.saringBarisTampil(baris, 'meja');
  assert.equal(hasil.length, 1, 'pencarian nama barang tidak menemukan apa pun');
  assert.equal(hasil[0].barang.orderItemId, 12);
});

tes('saringBarisTampil mode Per Item: mencari KODE BARANG', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const hasil = m.saringBarisTampil(baris, 'bk-2');
  assert.equal(hasil.length, 1);
  assert.equal(hasil[0].barang.orderItemId, 12);
});

tes('saringBarisTampil: nomor order tetap menemukan semua barangnya', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const hasil = m.saringBarisTampil(baris, 'no-a');
  assert.equal(hasil.length, 2, 'nomor order harus menemukan dua barangnya');
});

tes('saringBarisTampil: nomor surat jalan kertas KEDUA ikut ditemukan', () => {
  // Satu order bisa dipecah jadi beberapa kertas, dan tiap kertas punya nomor
  // sendiri. Supir dan cabang menyebut kertas yang mereka pegang; kalau
  // pencarian hanya mencocokkan nomor pertama, mencari kertas kedua tidak
  // menemukan apa pun dan petugas menyimpulkan ordernya tidak ada.
  const kirim = (ubahan = {}) => ({
    id: 'ORD-A',
    nomor: 'NO-A',
    cabangId: 'CB004',
    tanggal: '2026-12-08T03:00:00Z',
    status: 'ISSUED',
    nomorSj: 'ELT 000001-1226',
    nomorSjSemua: ['ELT 000001-1226', 'ELT 000002-1226'],
    ...ubahan,
  });
  const baris = m.barisUntukTampilan([kirim()], [], 'runtut');
  // Kendali positif: nomor pertama memang ditemukan, jadi tes ini tidak lolos
  // hampa karena pencariannya rusak secara umum.
  assert.equal(m.saringBarisTampil(baris, '000001').length, 1);
  assert.equal(m.saringBarisTampil(baris, '000002').length, 1, 'nomor kertas kedua tidak ditemukan');
  // Kendali negatif: nomor yang tidak ada di kertas mana pun tetap kosong.
  assert.equal(m.saringBarisTampil(baris, '000009').length, 0);
  // Bentuk lama (tanpa `nomorSjSemua`) tidak boleh melempar: server yang belum
  // diperbarui menjawab tanpa field itu, dan satu field hilang tidak boleh
  // menjatuhkan seluruh halaman.
  const lama = m.barisUntukTampilan([kirim({ nomorSjSemua: undefined })], [], 'runtut');
  assert.equal(m.saringBarisTampil(lama, '000001').length, 1);
  assert.equal(m.saringBarisTampil(lama, '000002').length, 0);
  // Nilai asing di dalam larik tidak boleh melempar. `nomorSj` dikosongkan
  // supaya yang diuji benar-benar lariknya, bukan nomor pertama yang kebetulan
  // cocok - kalau tidak, asersinya lolos karena sumber lain.
  const asing = m.barisUntukTampilan(
    [kirim({ nomorSj: '', nomorSjSemua: [null, 7, {}] })],
    [],
    'runtut',
  );
  assert.equal(m.saringBarisTampil(asing, '000001').length, 0);
});

tes('saringBarisTampil: tanpa beda huruf besar-kecil', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  assert.equal(m.saringBarisTampil(baris, 'KURSI').length, 2);
  assert.equal(m.saringBarisTampil(baris, 'kursi').length, 2);
  // Nomor order juga harus ditemukan walau diketik HURUF BESAR: kata kunci
  // dihuruf-kecilkan, jadi sisi data WAJIB ikut dihuruf-kecilkan. Tanpa itu
  // pencarian dari ponsel (yang sering mengapitalkan huruf pertama) kosong.
  assert.equal(m.saringBarisTampil(baris, 'NO-A').length, 2, 'nomor order huruf besar tidak ditemukan');
  assert.equal(m.saringBarisTampil(baris, 'No-B').length, 1);
  // Tiap field induk diuji SENDIRI-SENDIRI: satu field yang lupa
  // dihuruf-kecilkan tidak tertutup oleh field lain yang cocok kebetulan.
  assert.equal(m.saringBarisTampil(baris, 'ORD-A').length, 2, 'id order huruf besar tidak ditemukan');
  assert.equal(m.saringBarisTampil(baris, 'CB004').length, 2, 'cabang huruf besar tidak ditemukan');
});

tes('saringBarisTampil: surat jalan dan supir ikut dicari, tanpa beda huruf', () => {
  const pengiriman = [
    {
      id: 'ORD-X',
      nomor: 'NO-X',
      cabangId: 'CB009',
      tanggal: '2026-12-08',
      status: 'ISSUED',
      nomorSj: 'SJ-20261208-CB009',
      supir: 'Budi Santoso',
    },
  ];
  const baris = m.barisUntukTampilan(pengiriman, [], 'runtut');
  assert.equal(m.saringBarisTampil(baris, 'sj-2026').length, 1, 'surat jalan tidak dicari');
  assert.equal(m.saringBarisTampil(baris, 'SJ-2026').length, 1, 'surat jalan huruf besar tidak ditemukan');
  assert.equal(m.saringBarisTampil(baris, 'budi').length, 1, 'supir tidak dicari');
  assert.equal(m.saringBarisTampil(baris, 'BUDI').length, 1, 'supir huruf besar tidak ditemukan');
});

tes('saringBarisTampil: kata yang tidak ada menghasilkan daftar kosong', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  assert.deepEqual(m.saringBarisTampil(baris, 'zzzz-tidak-ada'), []);
});

tes('saringBarisTampil: mode non per-item tetap mencari lewat induk', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'runtut');
  assert.equal(m.saringBarisTampil(baris, 'no-b').length, 1);
  // Baris tanpa barang tidak boleh cocok lewat nama barang.
  assert.deepEqual(m.saringBarisTampil(baris, 'meja'), []);
});

tes('saringBarisTampil: masukan bukan larik tidak menjatuhkan fungsi', () => {
  for (const asing of [null, undefined, {}, 'x', 0]) {
    assert.deepEqual(m.saringBarisTampil(asing, 'a'), []);
  }
});

tes('saringBarisTampil tidak mengubah larik masukan', () => {
  const baris = m.barisUntukTampilan(PENGIRIMAN, ITEMS, 'per-item');
  const sebelum = baris.length;
  m.saringBarisTampil(baris, 'meja');
  assert.equal(baris.length, sebelum);
});

// ---------------------------------------------------------------------------
// bilahDariPreferensi / preferensiDariBilah / aksiTersedia
// ---------------------------------------------------------------------------
tes('bilahDariPreferensi: preferensi kosong -> bawaan utuh', () => {
  for (const asing of [null, undefined, {}, 'x', 0, true, []]) {
    assert.deepEqual(m.bilahDariPreferensi(asing), m.BILAH_BAWAAN);
  }
});

tes('bilahDariPreferensi: nilai sah dipakai apa adanya', () => {
  const b = m.bilahDariPreferensi({
    mode: 'per-item',
    urut: 'nota',
    arah: 'naik',
    filterCabang: ['CB004'],
  });
  assert.equal(b.mode, 'per-item');
  assert.equal(b.kunciUrut, 'nota');
  assert.equal(b.arah, 'naik');
  assert.equal(b.cabang, 'CB004');
  // `cari` TIDAK pernah datang dari server: kata kunci sesaat, bukan preferensi.
  assert.equal(b.cari, '');
});

tes('bilahDariPreferensi: `cari` dari server DIBUANG, bukan diteruskan', () => {
  // Cacat yang dijaga: kata kunci pencarian yang tersimpan membuat pengguna
  // membuka halaman besok dengan daftar tersaring oleh pencarian kemarin, tanpa
  // cara tahu mengapa barisnya hilang. Server tidak mengirimnya, tetapi nilai
  // asing dari server yang lebih baru tidak boleh bocor ke layar.
  const b = m.bilahDariPreferensi({ cari: 'kursi', mode: 'runtut' });
  assert.equal(b.cari, '');
});

tes('bilahDariPreferensi: nilai asing jatuh ke bawaan SATU PER SATU', () => {
  // Seluruh objek TIDAK boleh dibuang: server yang lebih baru boleh menambah
  // mode yang belum dikenal klien ini, dan pengguna tetap layak mendapat
  // urutan serta filternya.
  const b = m.bilahDariPreferensi({ mode: 'per-minggu', urut: 'harga', arah: 'menyamping' });
  assert.equal(b.mode, 'runtut');
  assert.equal(b.kunciUrut, 'tanggal');
  assert.equal(b.arah, 'turun');
  const c = m.bilahDariPreferensi({ mode: 'per-minggu', urut: 'nota', arah: 'naik' });
  assert.equal(c.mode, 'runtut', 'mode asing menyeret urutan yang sah');
  assert.equal(c.kunciUrut, 'nota', 'urutan yang sah ikut dibuang');
  assert.equal(c.arah, 'naik');
});

tes('bilahDariPreferensi: filter cabang di luar daftar sah diabaikan', () => {
  // Menyaring dengan cabang yang tidak ada menghasilkan layar kosong yang
  // terlihat seperti "tidak ada data".
  const b = m.bilahDariPreferensi({ filterCabang: ['CB999'] }, ['CB001', 'CB004']);
  assert.equal(b.cabang, 'semua');
  const c = m.bilahDariPreferensi({ filterCabang: ['CB999', 'CB004'] }, ['CB001', 'CB004']);
  assert.equal(c.cabang, 'CB004', 'cabang sah sesudah yang asing tidak dipakai');
});

tes('bilahDariPreferensi: filter cabang diperlakukan tanpa beda huruf besar-kecil', () => {
  const b = m.bilahDariPreferensi({ filterCabang: ['cb004'] }, ['CB004']);
  assert.equal(b.cabang, 'CB004');
});

tes('preferensiDariBilah: nilai bilah -> muatan PATCH', () => {
  const p = m.preferensiDariBilah({
    mode: 'per-tanggal',
    kunciUrut: 'cabang',
    arah: 'naik',
    cari: 'kursi',
    cabang: 'cb004',
  });
  assert.deepEqual(p, {
    mode: 'per-tanggal',
    urut: 'cabang',
    arah: 'naik',
    filterCabang: ['CB004'],
  });
});

tes('preferensiDariBilah: "semua" menjadi filter KOSONG, bukan ["semua"]', () => {
  // `["semua"]` akan ditolak server sebagai cabang tak dikenal, dan seluruh
  // simpanan preferensi gagal hanya karena pengguna memilih "Semua cabang".
  const p = m.preferensiDariBilah({ ...m.BILAH_BAWAAN, cabang: 'semua' });
  assert.deepEqual(p.filterCabang, []);
});

tes('preferensiDariBilah: masukan asing menjadi muatan bawaan yang sah', () => {
  for (const asing of [null, undefined, 'x', 0, {}]) {
    const p = m.preferensiDariBilah(asing);
    assert.equal(p.mode, 'runtut');
    assert.equal(p.urut, 'tanggal');
    assert.equal(p.arah, 'turun');
    assert.deepEqual(p.filterCabang, []);
  }
});

tes('preferensiDariBilah + bilahDariPreferensi: bolak-balik menghasilkan nilai yang sama', () => {
  const awal = {
    mode: 'per-bulan',
    kunciUrut: 'nota',
    arah: 'naik',
    cari: '',
    cabang: 'CB001',
  };
  const balik = m.bilahDariPreferensi(m.preferensiDariBilah(awal), ['CB001']);
  assert.deepEqual(balik, awal);
});

tes('aksiTersedia: hanya aksi untuk status DAN peran itu', () => {
  // Kendali positif dulu: APPROVED + admin memang menghasilkan `siapkan`.
  const admin = m.aksiTersedia('APPROVED', 'admin');
  assert.ok(admin.includes('siapkan'), 'siapkan hilang untuk admin APPROVED');
  assert.ok(!admin.includes('setujui-revisi'), 'aksi peran lain ikut muncul');
  assert.ok(!admin.includes('terbitkan'), 'aksi status lain ikut muncul');
  // Kendali negatif: peran tanpa aksinya mendapat daftar kosong.
  assert.deepEqual(m.aksiTersedia('APPROVED', 'checker'), []);
});

tes('aksiTersedia: peran asing tidak mendapat aksi apa pun', () => {
  for (const peran of ['', 'Admin', 'admin ', 'root', null, undefined]) {
    assert.deepEqual(m.aksiTersedia('APPROVED', peran), [], 'peran ' + JSON.stringify(peran));
  }
});

tes('aksiTersedia: picker tetap mendapat `siapkan` di APPROVED', () => {
  // Rute API `POST /:orderId/siapkan` membuka untuk picker DAN admin. Daftar
  // peran yang lebih sempit dari rutenya membuat tombol yang sah hilang dari
  // layar picker tanpa pesan apa pun.
  assert.ok(
    m.aksiTersedia('APPROVED', 'picker').includes('siapkan'),
    'picker kehilangan tombol Tandai Siap',
  );
});

tes('aksiTersedia: daftar peran tiap aksi mencerminkan rute API', () => {
  // Kendali positif: tabelnya tidak kosong dan tiap entri punya peran.
  assert.ok(m.AKSI_SAH.length >= 10, 'AKSI_SAH menyusut: ' + m.AKSI_SAH.length);
  for (const a of m.AKSI_SAH) {
    assert.ok(a.roles.length > 0, 'aksi ' + a.id + ' tidak punya peran');
    assert.ok(a.status.length > 0, 'aksi ' + a.id + ' tidak punya status');
  }
  // Pasangan status+peran yang benar-benar dibuka rute API.
  const HARUS = [
    ['siapkan', 'APPROVED', 'admin'],
    ['siapkan', 'APPROVED', 'picker'],
    ['terbitkan', 'PREPARED', 'admin'],
    ['periksa', 'ISSUED', 'checker'],
    ['periksa', 'ISSUED', 'admin'],
    ['berangkat', 'CHECKED', 'admin'],
    ['buka-kembali', 'COMPLETED', 'cabang'],
    ['setujui-revisi', 'REVIEW', 'cabang'],
    ['putuskan', 'STOCK_CHECK', 'admin'],
  ];
  for (const [id, status, peran] of HARUS) {
    assert.ok(
      m.aksiTersedia(status, peran).includes(id),
      id + ' hilang untuk ' + peran + ' pada ' + status,
    );
  }
});

tes('preferensiAksiDari: hanya id teks yang lolos, bukan larik utuh', () => {
  const p = m.preferensiAksiDari({
    aksiTersembunyi: ['terbitkan', 7, null, 'periksa'],
    aksiUrutan: ['siapkan', {}],
  });
  assert.deepEqual(p.aksiTersembunyi, ['terbitkan', 'periksa']);
  assert.deepEqual(p.aksiUrutan, ['siapkan']);
});

tes('preferensiAksiDari: masukan asing menjadi larik kosong', () => {
  for (const asing of [null, undefined, 'x', 0, [], { aksiTersembunyi: 'x' }]) {
    const p = m.preferensiAksiDari(asing);
    assert.deepEqual(p.aksiTersembunyi, []);
    assert.deepEqual(p.aksiUrutan, []);
  }
});

tes('bolehSembunyikanAksi: aksi wajib TIDAK boleh, sisanya boleh', () => {
  // Penjaga ini dipakai untuk mematikan tombol DAN menolak perubahan. Di
  // peramban ia tidak bisa dibuktikan: tombol yang mati tidak bisa diklik, jadi
  // pengendali kliknya tidak pernah berjalan. Karena itu diuji di sini dengan
  // masukan sintetis.
  assert.deepEqual([...m.ID_AKSI_WAJIB].sort(), ['periksa', 'putuskan'], 'daftar wajib berubah');
  for (const id of m.ID_AKSI_WAJIB) {
    assert.equal(m.bolehSembunyikanAksi(id), false, 'aksi wajib ' + id + ' bisa disembunyikan');
  }
  // Kendali NEGATIF: aksi yang tidak wajib memang boleh.
  for (const id of m.ID_AKSI_SAH.filter((x) => !m.ID_AKSI_WAJIB.includes(x))) {
    assert.equal(m.bolehSembunyikanAksi(id), true, 'aksi ' + id + ' tidak bisa disembunyikan');
  }
  // Id asing tidak dianggap wajib - server yang menolaknya, bukan penjaga ini.
  assert.equal(m.bolehSembunyikanAksi('hapus-semua'), true);
});

tes('urutanAksiLengkap: aksi TERSEMBUNYI tetap ada di daftar pengaturan', () => {
  // Cacat yang dijaga: panel yang hanya menampilkan aksi tampil membuat aksi
  // yang pernah disembunyikan hilang dari layar, dan tidak akan pernah bisa
  // dipulihkan lewat UI. Server tetap menyimpannya, tetapi pengguna tidak punya
  // jalan mengembalikannya.
  const hasil = m.urutanAksiLengkap({ aksiTersembunyi: ['terbitkan'], aksiUrutan: [] });
  assert.ok(hasil.includes('terbitkan'), 'aksi tersembunyi hilang dari panel pengaturan');
  // Kendali positif: seluruh id sah ikut, tidak ada yang terlewat.
  assert.deepEqual([...hasil].sort(), [...m.ID_AKSI_SAH].sort());
});

tes('urutanAksiLengkap: urutan pilihan pengguna dipakai lebih dulu', () => {
  const hasil = m.urutanAksiLengkap({ aksiUrutan: ['buka-kembali', 'lapor-stok'] });
  assert.equal(hasil[0], 'buka-kembali');
  assert.equal(hasil[1], 'lapor-stok');
  // Sisanya tetap ada, tanpa duplikat.
  assert.equal(hasil.length, m.ID_AKSI_SAH.length);
  assert.equal(new Set(hasil).size, hasil.length, 'ada id ganda di daftar pengaturan');
});

tes('urutanAksiLengkap: id asing di urutan diabaikan', () => {
  const hasil = m.urutanAksiLengkap({ aksiUrutan: ['hapus-semua', 'terbitkan'] });
  assert.ok(!hasil.includes('hapus-semua'));
  assert.equal(hasil[0], 'terbitkan');
});

tes('urutanAksiLengkap: masukan asing tetap menghasilkan daftar penuh', () => {
  for (const asing of [null, undefined, 'x', 0, [], { aksiUrutan: 'x' }]) {
    const hasil = m.urutanAksiLengkap(asing);
    assert.deepEqual([...hasil].sort(), [...m.ID_AKSI_SAH].sort(), 'masukan ' + JSON.stringify(asing));
  }
});

tes('preferensiAksiDari + susunAksi: preferensi tersembunyi benar-benar menyembunyikan', () => {
  const tersedia = m.aksiTersedia('APPROVED', 'admin');
  assert.ok(tersedia.includes('siapkan'), 'kendali positif gagal: siapkan tidak tersedia');
  const tampil = m.susunAksi(tersedia, m.preferensiAksiDari({ aksiTersembunyi: ['siapkan'] }));
  assert.deepEqual(tampil, [], 'aksi yang disembunyikan masih tampil');
  // Dan aksi wajib TETAP tampil walau diminta disembunyikan.
  const wajib = m.susunAksi(
    m.aksiTersedia('ISSUED', 'admin'),
    m.preferensiAksiDari({ aksiTersembunyi: ['periksa'] }),
  );
  assert.ok(wajib.includes('periksa'), 'aksi wajib ikut tersembunyi');
});

tes('aksiTersedia: aksi wajib muncul untuk perannya', () => {
  // `putuskan` adalah satu-satunya jalan keluar dari selisih yang memblokir.
  assert.ok(m.aksiTersedia('STOCK_CHECK', 'admin').includes('putuskan'));
  // `periksa` untuk checker dan admin.
  assert.ok(m.aksiTersedia('ISSUED', 'checker').includes('periksa'));
  assert.ok(m.aksiTersedia('ISSUED', 'admin').includes('periksa'));
});

tes('aksiTersedia: tambahan dari pemanggil tetap disaring ke id yang sah', () => {
  const hasil = m.aksiTersedia('APPROVED', 'admin', ['terbitkan', 'hapus-semua']);
  assert.ok(hasil.includes('terbitkan'), 'tambahan sah tidak dipakai');
  assert.ok(!hasil.includes('hapus-semua'), 'id asing ikut masuk');
});


tes('normalDaftar: bentuk LAMA (larik) tetap terbaca, items kosong', () => {
  const h = m.normalDaftar(PENGIRIMAN);
  assert.equal(h.pengiriman.length, PENGIRIMAN.length);
  assert.deepEqual(h.items, []);
});

tes('normalDaftar: bentuk BARU diteruskan utuh', () => {
  const h = m.normalDaftar({ pengiriman: PENGIRIMAN, items: ITEMS });
  assert.equal(h.pengiriman.length, 2);
  assert.equal(h.items.length, 3);
});

tes('normalDaftar: bentuk asing menjadi KOSONG, tidak menebak', () => {
  for (const asing of [null, undefined, 'x', 0, true]) {
    assert.deepEqual(m.normalDaftar(asing), { pengiriman: [], items: [] });
  }
});

tes('normalDaftar: anggota bukan objek dibuang, bukan dirender sebagai baris hantu', () => {
  const h = m.normalDaftar({ pengiriman: [null, PENGIRIMAN[0], 'x', 0], items: [null, ITEMS[0]] });
  assert.equal(h.pengiriman.length, 1);
  assert.equal(h.items.length, 1);
});

tes('normalDaftar: `pengiriman`/`items` bukan larik menjadi kosong', () => {
  const h = m.normalDaftar({ pengiriman: 'x', items: {} });
  assert.deepEqual(h.pengiriman, []);
  assert.deepEqual(h.items, []);
});

console.log(
  gagal === 0
    ? '\nSEMUA ' + lulus + ' TES LULUS'
    : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
if (gagal > 0) process.exitCode = 1;
