// Tes logika murni pengiriman: label, warna, ikon, tab, dan format angka.
//
// Tidak membuka peramban. Yang diuji di sini adalah hal-hal yang kalau salah
// tidak menimbulkan error: status tanpa label tampil kosong, ikon yang tidak ada
// tampil sebagai kotak, dan order yang tidak masuk tab mana pun HILANG dari
// layar tanpa pesan apa pun.
//
// Jalankan: node test/pengiriman-lib.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const p = await loadTsModule(resolve(here, '../src/lib/pengiriman.ts'), 'pengiriman.mjs');
const tampilan = await loadTsModule(resolve(here, '../src/lib/tampilan.ts'), 'tampilan.mjs');

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('         ' + e.message);
    process.exitCode = 1;
  }
};

console.log('\nSTATUS_PENGIRIMAN');
tes('memuat 15 status', () => {
  assert.equal(p.STATUS_PENGIRIMAN.length, 15);
});
tes('memuat REVISI_DOKUMEN dan PICKED', () => {
  assert.ok(p.STATUS_PENGIRIMAN.includes('REVISI_DOKUMEN'));
  assert.ok(p.STATUS_PENGIRIMAN.includes('PICKED'));
});
tes('tidak ada status kembar', () => {
  assert.equal(new Set(p.STATUS_PENGIRIMAN).size, p.STATUS_PENGIRIMAN.length);
});

console.log('\nLABEL_STATUS');
tes('setiap status punya label', () => {
  for (const s of p.STATUS_PENGIRIMAN) {
    assert.ok(p.LABEL_STATUS[s], 'label kosong untuk ' + s);
  }
});
tes('tidak ada label kembar', () => {
  const label = p.STATUS_PENGIRIMAN.map((s) => p.LABEL_STATUS[s]);
  assert.equal(new Set(label).size, label.length, 'label harus unik: ' + label.join(' | '));
});
tes('label berbahasa Indonesia', () => {
  assert.equal(p.LABEL_STATUS.STOCK_CHECK, 'Diperiksa Stok');
  assert.equal(p.LABEL_STATUS.RECEIVED_ISSUE, 'Diterima dengan Selisih');
  assert.equal(p.LABEL_STATUS.REVISI_DOKUMEN, 'Perlu Revisi Dokumen');
});
tes('label REVIEW menyebut aktor yang benar (cabang, bukan admin)', () => {
  // `REVIEW` = keputusan admin sudah tersimpan, tinggal persetujuan cabang.
  // Tombol "Setujui Revisi" hanya dirender untuk peran cabang (Pengiriman.tsx),
  // jadi label yang menyebut "admin" membuat pihak yang harus bertindak tidak
  // tahu bahwa dirinya sedang ditunggu.
  assert.equal(p.LABEL_STATUS.REVIEW, 'Menunggu Persetujuan Cabang');
});
tes('label STOCK_CHECK menyebut pemeriksaan stok, bukan review admin', () => {
  // `STOCK_CHECK` = picker sudah melapor dan admin harus memutuskan tiap baris.
  // Ini antrean kerja admin, jadi labelnya tidak boleh menyebut pihak lain.
  assert.equal(p.LABEL_STATUS.STOCK_CHECK, 'Diperiksa Stok');
  assert.ok(
    !/admin/i.test(p.LABEL_STATUS.STOCK_CHECK),
    'label STOCK_CHECK tidak boleh menyebut admin: ' + p.LABEL_STATUS.STOCK_CHECK,
  );
});

console.log('\nWARNA_STATUS dan IKON_STATUS');
tes('setiap status punya warna dan ikon', () => {
  for (const s of p.STATUS_PENGIRIMAN) {
    assert.ok(p.WARNA_STATUS[s], 'warna kosong untuk ' + s);
    assert.ok(p.IKON_STATUS[s], 'ikon kosong untuk ' + s);
  }
});
tes('setiap ikon benar-benar ada di font', () => {
  const font = readFileSync(
    'node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css',
    'utf8',
  );
  for (const s of p.STATUS_PENGIRIMAN) {
    const nama = p.IKON_STATUS[s];
    assert.ok(
      font.includes('.fi-sr-' + nama + ':before'),
      'ikon "' + nama + '" untuk ' + s + ' tidak ada di font',
    );
  }
});
tes('REVISI_DOKUMEN berwarna danger', () => {
  // Barang tidak boleh bergerak selama order ada di sini; warnanya harus
  // menuntut perhatian, bukan menyamar sebagai status biasa.
  assert.equal(p.WARNA_STATUS.REVISI_DOKUMEN, 'danger');
});

console.log('\nTAHAP_TAB');
tes('setiap status masuk TEPAT satu tab', () => {
  for (const s of p.STATUS_PENGIRIMAN) {
    const tab = p.TAHAP_TAB.filter((t) => t.status.includes(s));
    assert.equal(tab.length, 1, s + ' masuk ' + tab.length + ' tab');
  }
});
tes('tidak ada tab kosong', () => {
  for (const t of p.TAHAP_TAB) {
    assert.ok(t.status.length > 0, 'tab ' + t.kunci + ' kosong');
  }
});
tes('REVISI_DOKUMEN masuk Perlu Tindakan', () => {
  const tab = p.TAHAP_TAB.find((t) => t.kunci === 'perlu-tindakan');
  assert.ok(tab.status.includes('REVISI_DOKUMEN'));
});
tes('kunci tab tidak kembar', () => {
  const kunci = p.TAHAP_TAB.map((t) => t.kunci);
  assert.equal(new Set(kunci).size, kunci.length);
});

console.log('\nkelompokkanPerTab');
tes('menghitung per tab', () => {
  const h = p.kelompokkanPerTab([
    { status: 'REVIEW' },
    { status: 'REVISI_DOKUMEN' },
    { status: 'SHIPPED' },
    { status: 'COMPLETED' },
  ]);
  assert.equal(h['perlu-tindakan'], 2);
  assert.equal(h['perjalanan'], 1);
  assert.equal(h.selesai, 1);
  assert.equal(h.tidakDikenal, 0);
});
tes('status tak dikenal dihitung, bukan dibuang diam-diam', () => {
  const h = p.kelompokkanPerTab([{ status: 'NGAWUR' }, { status: 'REVIEW' }]);
  assert.equal(h.tidakDikenal, 1);
  assert.equal(h['perlu-tindakan'], 1);
});
tes('daftar kosong tidak melempar', () => {
  const h = p.kelompokkanPerTab([]);
  assert.equal(h.tidakDikenal, 0);
  assert.equal(h['perlu-tindakan'], 0);
});
tes('masukan aneh tidak melempar', () => {
  assert.doesNotThrow(() => p.kelompokkanPerTab(null));
  assert.doesNotThrow(() => p.kelompokkanPerTab([{}]));
});

console.log('\nformatSelisih');
tes('positif pakai tanda plus', () => {
  assert.equal(p.formatSelisih(3), '+3');
});
tes('negatif pakai tanda minus', () => {
  assert.equal(p.formatSelisih(-2), '-2');
});
tes('nol tanpa tanda', () => {
  assert.equal(p.formatSelisih(0), '0');
});
tes('angka berbentuk string tetap benar', () => {
  assert.equal(p.formatSelisih('4'), '+4');
  assert.equal(p.formatSelisih('-4'), '-4');
});
tes('nilai kosong jadi nol', () => {
  assert.equal(p.formatSelisih(null), '0');
  assert.equal(p.formatSelisih(undefined), '0');
});

console.log('\nringkasKurang');
tes('hanya menghitung baris yang kurang', () => {
  const r = p.ringkasKurang([{ kurang: 2 }, { kurang: 0 }, { kurang: 3 }]);
  assert.deepEqual(r, { barisKurang: 2, totalKurang: 5 });
});
tes('kurang negatif tidak dihitung', () => {
  const r = p.ringkasKurang([{ kurang: -2 }, { kurang: 1 }]);
  assert.deepEqual(r, { barisKurang: 1, totalKurang: 1 });
});
tes('daftar kosong', () => {
  assert.deepEqual(p.ringkasKurang([]), { barisKurang: 0, totalKurang: 0 });
});

console.log('\nperluTindakan');
tes('status antrean admin dianggap perlu tindakan', () => {
  assert.equal(p.perluTindakan('REVISI_DOKUMEN'), true);
  assert.equal(p.perluTindakan('REVIEW'), true);
});
tes('status berjalan bukan perlu tindakan', () => {
  assert.equal(p.perluTindakan('SHIPPED'), false);
  assert.equal(p.perluTindakan('COMPLETED'), false);
});

console.log('\ntambalStatus');
tes('mengubah status baris yang cocok saja', () => {
  const d = [{ id: 'a', status: 'PREPARED' }, { id: 'b', status: 'PREPARED' }];
  const h = p.tambalStatus(d, 'a', 'ISSUED');
  assert.equal(h[0].status, 'ISSUED');
  assert.equal(h[1].status, 'PREPARED');
});
tes('tidak mengubah daftar asli', () => {
  const d = [{ id: 'a', status: 'PREPARED' }];
  p.tambalStatus(d, 'a', 'ISSUED');
  assert.equal(d[0].status, 'PREPARED', 'daftar asli harus tetap utuh untuk gulung balik');
});
tes('id yang tidak ada mengembalikan daftar setara', () => {
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.deepEqual(p.tambalStatus(d, 'zz', 'ISSUED'), d);
});
tes('status kosong tidak diterapkan', () => {
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.equal(p.tambalStatus(d, 'a', '')[0].status, 'PREPARED');
});
tes('status hanya spasi tidak diterapkan', () => {
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.equal(p.tambalStatus(d, 'a', '   ')[0].status, 'PREPARED');
});
tes('daftar kosong aman', () => {
  assert.deepEqual(p.tambalStatus([], 'a', 'ISSUED'), []);
});
tes('baris lain mempertahankan identitas objeknya', () => {
  // Baris yang tidak berubah harus tetap objek yang sama. Kalau semua baris
  // dibuat ulang, React merender ulang seluruh daftar dan animasi baris
  // berkedip padahal hanya satu baris yang berubah.
  const d = [{ id: 'a', status: 'X' }, { id: 'b', status: 'Y' }];
  const h = p.tambalStatus(d, 'a', 'Z');
  assert.equal(h[1], d[1]);
  assert.notEqual(h[0], d[0]);
});
tes('status dipangkas sebelum diterapkan', () => {
  // Spasi di ujung status berasal dari masukan pengguna atau API. Kalau tidak
  // dipangkas, status 'ISSUED ' tidak akan pernah cocok dengan daftar transisi
  // sah di server dan tombol berikutnya akan tampak tidak berfungsi.
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.equal(p.tambalStatus(d, 'a', 'ISSUED ')[0].status, 'ISSUED');
});
tes('status tidak dinormalisasi huruf besar', () => {
  // Normalisasi diam-diam akan menyamarkan nilai yang salah ketik menjadi
  // status yang sah, sehingga bug di pemanggil tidak pernah terlihat.
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.equal(p.tambalStatus(d, 'a', 'issued')[0].status, 'issued');
});
tes('selalu mengembalikan larik baru walau tidak ada yang berubah', () => {
  // Pemanggil boleh membandingkan identitas larik untuk memutuskan apakah
  // perlu memberi tahu pelanggan. Larik yang sama menyamarkan perubahan.
  const d = [{ id: 'a', status: 'PREPARED' }];
  assert.notEqual(p.tambalStatus(d, 'zz', 'ISSUED'), d);
  assert.notEqual(p.tambalStatus(d, 'a', ''), d);
  assert.notEqual(p.tambalStatus(d, 'a', '   '), d);
});
tes('masukan bukan larik aman', () => {
  // Nilai dari API bisa berupa null/objek saat terjadi galat bentuk. Melempar
  // di sini akan menjatuhkan seluruh halaman.
  assert.deepEqual(p.tambalStatus(null, 'a', 'ISSUED'), []);
  assert.deepEqual(p.tambalStatus(undefined, 'a', 'ISSUED'), []);
  assert.deepEqual(p.tambalStatus({}, 'a', 'ISSUED'), []);
});
tes('elemen null dalam daftar tidak melempar', () => {
  // API bisa mengembalikan elemen kosong. Satu elemen null tidak boleh
  // menjatuhkan seluruh daftar.
  const d = [null, { id: 'a', status: 'PREPARED' }, undefined];
  const h = p.tambalStatus(d, 'a', 'ISSUED');
  assert.equal(h[1].status, 'ISSUED');
  assert.equal(h[0], null);
});

console.log('\ntambalDokumen');
tes('mengisi nomor dokumen pada baris yang cocok saja', () => {
  const d = [
    { id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 },
    { id: 'b', nomorSj: '', revisiKe: null, jumlahLembar: 0 },
  ];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 1, jumlahLembar: 3 });
  assert.equal(h[0].nomorSj, 'SJ-1');
  assert.equal(h[0].revisiKe, 1);
  assert.equal(h[0].jumlahLembar, 3);
  assert.equal(h[1].nomorSj, '');
});
tes('DokumenServer tidak lagi memuat nomorFaktur', () => {
  // Faktur tidak lagi dicetak dan tidak lagi diterbitkan API. Membiarkan field
  // `nomorFaktur` bertipe `''` berarti layar punya tempat untuk nomor yang
  // tidak pernah ada - dan pembaca berikutnya akan mengira faktur masih hidup.
  const h = p.tambalDokumen(
    [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }],
    'a',
    { nomorSj: 'ELT 000001-1226', revisiKe: 0, jumlahLembar: 3 },
  );
  assert.equal(h[0].nomorSj, 'ELT 000001-1226');
  assert.equal(h[0].jumlahLembar, 3);
  assert.equal('nomorFaktur' in h[0], false, 'nomorFaktur masih ditambal');
});
tes('tambalDokumen tidak memutasi daftar asli', () => {
  const d = [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }];
  p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 1, jumlahLembar: 1 });
  assert.equal(d[0].nomorSj, '', 'daftar asli harus tetap utuh untuk gulung balik');
});
tes('tambalDokumen mempertahankan identitas baris lain', () => {
  const d = [
    { id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 },
    { id: 'b', nomorSj: 'X', revisiKe: 2, jumlahLembar: 2 },
  ];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 1, jumlahLembar: 3 });
  assert.equal(h[1], d[1]);
});
tes('tambalDokumen selalu mengembalikan larik baru', () => {
  const d = [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }];
  assert.notEqual(p.tambalDokumen(d, 'zz', { nomorSj: 'S', revisiKe: 1, jumlahLembar: 1 }), d);
});
tes('tambalDokumen aman untuk masukan bukan larik', () => {
  assert.deepEqual(p.tambalDokumen(null, 'a', { nomorSj: 'S', revisiKe: 1, jumlahLembar: 1 }), []);
  assert.deepEqual(p.tambalDokumen(undefined, 'a', { nomorSj: 'S', revisiKe: 1, jumlahLembar: 1 }), []);
});
tes('tambalDokumen aman untuk elemen null', () => {
  const d = [null, { id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 1, jumlahLembar: 1 });
  assert.equal(h[0], null);
  assert.equal(h[1].nomorSj, 'SJ-1');
});
tes('nomor dokumen dipangkas spasi di ujungnya', () => {
  // Nomor ini dicetak di surat jalan dan dicocokkan checker dengan kertas di
  // tangannya. Satu spasi tak terlihat membuat nomor yang sama terlihat beda,
  // dan checker menolak dokumen yang sebenarnya cocok.
  const d = [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: '  SJ-1 \n', revisiKe: 1, jumlahLembar: 1 });
  assert.equal(h[0].nomorSj, 'SJ-1');
});
tes('revisiKe tidak terbaca disimpan null, bukan 0', () => {
  // "Revisi 0" tidak pernah ada. Angka palsu di layar lebih menyesatkan
  // daripada tanda "-" yang jujur.
  const d = [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 0 }];
  for (const buruk of [undefined, null, '3', NaN, Infinity]) {
    const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: buruk, jumlahLembar: 1 });
    assert.equal(h[0].revisiKe, null, 'revisiKe=' + String(buruk) + ' harus jadi null');
  }
  const h2 = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 2, jumlahLembar: 1 });
  assert.equal(h2[0].revisiKe, 2);
});
tes('jumlahLembar tidak terbaca disimpan 0, bukan angka karangan', () => {
  // Jumlah lembar menentukan apakah kartu menulis "+2 lembar". Angka karangan
  // di sini membuat admin mengira ada kertas yang harus dicari padahal tidak.
  const d = [{ id: 'a', nomorSj: '', revisiKe: null, jumlahLembar: 5 }];
  for (const buruk of [undefined, null, '3', NaN, Infinity, -1, 1.5]) {
    const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 0, jumlahLembar: buruk });
    assert.equal(h[0].jumlahLembar, 0, 'jumlahLembar=' + String(buruk) + ' harus jadi 0');
  }
  const h2 = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', revisiKe: 0, jumlahLembar: 4 });
  assert.equal(h2[0].jumlahLembar, 4);
});
tes('nomor kosong tidak membatalkan tambalan baris', () => {
  // Respons cacat bentuk tidak boleh membuat status order tetap tampil lama:
  // statusnya tetap ditambal terpisah oleh pemanggil. Yang penting fungsi ini
  // tetap mengembalikan larik baru dengan baris yang cocok.
  const d = [{ id: 'a', nomorSj: 'LAMA', revisiKe: 3, jumlahLembar: 2 }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: '', revisiKe: null, jumlahLembar: 0 });
  assert.notEqual(h, d);
  assert.equal(h[0].nomorSj, '');
  assert.equal(h[0].revisiKe, null);
  assert.equal(d[0].nomorSj, 'LAMA');
});
tes('id dicocokkan ketat, bukan lewat konversi teks', () => {
  // Dua order berbeda yang kebetulan bernilai sama setelah diubah ke teks akan
  // tertukar nomor dokumennya kalau pencocokan dilonggarkan - dan surat jalan
  // tercetak dengan nomor milik order lain.
  const d = [
    { id: '1', nomorSj: '', revisiKe: null, jumlahLembar: 0 },
    { id: '01', nomorSj: '', revisiKe: null, jumlahLembar: 0 },
  ];
  const h = p.tambalDokumen(d, '1', { nomorSj: 'SJ-1', revisiKe: 1, jumlahLembar: 1 });
  assert.equal(h[0].nomorSj, 'SJ-1');
  assert.equal(h[1].nomorSj, '');
});

console.log('\nTRANSISI_OPTIMIS');
tes('setiap entri menunjuk status yang benar-benar sah', () => {
  const kunci = Object.keys(p.TRANSISI_OPTIMIS);
  // Kendali positif: tanpa ini, tabel kosong membuat seluruh perulangan di
  // bawah tidak berjalan dan tesnya hijau tanpa memeriksa apa pun.
  assert.ok(kunci.length >= 5, 'tabel hanya berisi ' + kunci.length + ' aksi');
  for (const aksi of kunci) {
    const aturan = p.TRANSISI_OPTIMIS[aksi];
    assert.ok(aturan.dari.length > 0, 'aksi ' + aksi + ' tidak punya status asal');
    for (const s of aturan.dari) {
      assert.ok(
        p.STATUS_PENGIRIMAN.includes(s),
        'aksi ' + aksi + ' berangkat dari status tak dikenal: ' + s,
      );
    }
    assert.ok(
      p.STATUS_PENGIRIMAN.includes(aturan.hasil),
      'aksi ' + aksi + ' menghasilkan status tak dikenal: ' + aturan.hasil,
    );
  }
});

tes('setiap aksi optimistis memang mengubah status (bukan hasil yang sama)', () => {
  // Entri yang `hasil`-nya sama dengan status asal akan "berhasil" menambal
  // tanpa memindahkan apa pun - dan tombolnya tampak tidak bereaksi.
  for (const [aksi, aturan] of Object.entries(p.TRANSISI_OPTIMIS)) {
    assert.ok(
      !aturan.dari.includes(aturan.hasil),
      'aksi ' + aksi + ' menghasilkan status yang sama dengan asalnya',
    );
  }
});

tes('statusOptimistis mengembalikan hasil untuk status asal yang sah', () => {
  assert.equal(p.statusOptimistis('siapkan', 'APPROVED'), 'PREPARED');
  assert.equal(p.statusOptimistis('setujui-revisi', 'REVIEW'), 'APPROVED');
  assert.equal(p.statusOptimistis('batal-dokumen', 'ISSUED'), 'PREPARED');
  assert.equal(p.statusOptimistis('mulai-stok', 'PENDING'), 'STOCK_CHECK');
  assert.equal(p.statusOptimistis('review', 'STOCK_CHECK'), 'REVIEW');
});

tes('statusOptimistis mengembalikan null untuk status asal yang TIDAK sah', () => {
  // Ini yang mencegah baris dipindah ke tab yang tidak pernah ia tinggali.
  // `batal` hanya sah dari ISSUED: status.js server tidak punya CHECKED ->
  // PREPARED, dan AKSI_SAH yang mencantumkan CHECKED adalah kekeliruan.
  assert.equal(p.statusOptimistis('batal-dokumen', 'CHECKED'), null);
  assert.equal(p.statusOptimistis('siapkan', 'ISSUED'), null);
  assert.equal(p.statusOptimistis('review', 'PENDING'), null);
});

tes('statusOptimistis mengembalikan null untuk aksi atau status asing', () => {
  for (const asing of ['', 'terbitkan', 'hapus-semua', 'PERIKSA']) {
    assert.equal(p.statusOptimistis(asing, 'APPROVED'), null, 'aksi asing ' + asing);
  }
  for (const asing of [null, undefined, '', 'approved', ' APPROVED']) {
    assert.equal(p.statusOptimistis('siapkan', asing), null, 'status asing ' + String(asing));
  }
});

tes('statusSebelumOptimistis mengembalikan status YANG SEDANG DITAMPILKAN', () => {
  // Gulung balik wajib memakai status asal yang nyata, bukan tebakan dari
  // tabel: aksi yang sah dari dua status akan kembali ke status yang salah.
  assert.equal(p.statusSebelumOptimistis('siapkan', 'APPROVED'), 'APPROVED');
  assert.equal(p.statusSebelumOptimistis('setujui-revisi', 'REVIEW'), 'REVIEW');
  assert.equal(p.statusSebelumOptimistis('batal-dokumen', 'ISSUED'), 'ISSUED');
  assert.equal(p.statusSebelumOptimistis('batal-dokumen', 'CHECKED'), null);
});

tes('pasangan hasil dan gulung balik selalu konsisten dengan tabel', () => {
  // Untuk setiap status asal yang sah: `statusSebelum` = asal, `statusOptimistis`
  // = hasil. Kalau salah satu mengembalikan null sementara yang lain tidak,
  // halaman akan menambal tanpa bisa menggulung balik.
  for (const [aksi, aturan] of Object.entries(p.TRANSISI_OPTIMIS)) {
    for (const asal of aturan.dari) {
      assert.equal(p.statusSebelumOptimistis(aksi, asal), asal, aksi + ' gulung balik');
      assert.equal(p.statusOptimistis(aksi, asal), aturan.hasil, aksi + ' hasil');
    }
  }
});

tes('TRANSISI_OPTIMIS TIDAK memuat aksi yang hasilnya bergantung temuan', () => {
  // `periksa` bisa berakhir CHECKED atau REVISI_DOKUMEN. Menambalnya berarti
  // menampilkan "lolos" padahal ada temuan, dan barang bisa berangkat atas
  // dasar tampilan yang salah. Aksi seperti ini WAJIB disegarkan, bukan ditebak.
  assert.equal(p.TRANSISI_OPTIMIS.periksa, undefined, 'periksa tidak boleh ditambal');
  assert.equal(p.TRANSISI_OPTIMIS.berangkat, undefined, 'berangkat tidak ditambal');
});

tes('setiap entri TRANSISI_OPTIMIS punya padanan di TRANSISI_SAH server', () => {
  // Dua salinan lintas repo: tabel klien dan rantai status server. Kalau klien
  // menambal ke status yang tidak mungkin dicapai server, baris berpindah ke tab
  // yang tidak akan pernah ia tinggali - dan pengguna melihat barang "sudah
  // siap" padahal servernya menolak.
  const berkasStatus = resolve(here, '../../gudanghub-api/src/lib/status.js');
  const berkasStatus2 = resolve(here, '../../Documents/gudanghub-api/src/lib/status.js');
  const kandidat = [berkasStatus, berkasStatus2].find((f) => {
    try {
      readFileSync(f);
      return true;
    } catch {
      return false;
    }
  });
  if (!kandidat) {
    console.log('         (sisi API tidak ditemukan - kesetaraan tidak diperiksa)');
    return;
  }
  const teks = readFileSync(kandidat, 'utf8');
  const mulai = teks.indexOf('export const TRANSISI_SAH');
  assert.ok(mulai >= 0, 'TRANSISI_SAH tidak ditemukan di status.js');
  const blok = teks.slice(mulai, teks.indexOf('});', mulai));
  for (const [aksi, aturan] of Object.entries(p.TRANSISI_OPTIMIS)) {
    for (const asal of aturan.dari) {
      const pola = new RegExp('\\b' + asal + ':\\s*Object\\.freeze\\(\\[([^\\]]*)\\]');
      const cocok = pola.exec(blok);
      assert.ok(cocok, 'status ' + asal + ' tidak ada di TRANSISI_SAH server');
      const tujuan = [...cocok[1].matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]);
      assert.ok(
        tujuan.includes(aturan.hasil),
        'aksi ' + aksi + ': klien menambal ke ' + aturan.hasil + ' tapi server hanya mengizinkan ' +
          asal + ' -> [' + tujuan.join(', ') + ']',
      );
    }
  }
});

tes('halaman TIDAK lagi menulis pasangan status optimistis dengan tangan', () => {
  // Sebelum tabel murni ini ada, kelima belas tempat di dua halaman menulis
  // `tambalStatusOrder('PREPARED')` / `tambalDaftarStatus(lama, id, 'APPROVED')`
  // sendiri-sendiri. Setiap salinan adalah tebakan yang berdiri sendiri, dan
  // tebakan yang salah tidak menimbulkan galat - baris hanya berpindah tab
  // lalu berkedip kembali. Penjaga ini memastikan tebakan itu tidak kembali.
  //
  // Daftar berkas DITURUNKAN dari isi folder `src/pages`, bukan ditulis tangan:
  // daftar tulis tangan akan melewatkan halaman baru, dan halaman baru itulah
  // yang paling mungkin mengulang pola lama.
  const dirPages = resolve(here, '../src/pages');
  const halaman = readdirSync(dirPages)
    .filter((n) => n.endsWith('.tsx'))
    .sort();
  // Kendali positif: folder benar-benar terbaca.
  assert.ok(halaman.length >= 5, 'hanya ' + halaman.length + ' halaman terbaca');

  const pelanggar = [];
  for (const nama of halaman) {
    const isi = readFileSync(resolve(dirPages, nama), 'utf8');
    // Panggilan tambal dengan STATUS LITERAL: itu tebakan status yang ditulis
    // tangan. Memanggil dengan variabel (mis. `hasil` dari tabel) tetap sah.
    if (/tambalStatusOrder\('[A-Z_]+'\)/.test(isi)) pelanggar.push(nama + ': tambalStatusOrder');
    if (/tambalDaftarStatus\([^)]*'[A-Z_]+'\)/.test(isi)) pelanggar.push(nama + ': tambalDaftarStatus');
  }
  assert.deepEqual(
    pelanggar,
    [],
    'halaman masih menulis status optimistis dengan tangan (pakai TRANSISI_OPTIMIS): ' +
      pelanggar.join(', '),
  );
});

tes('status asal TRANSISI_OPTIMIS sama dengan status tombol di AKSI_SAH', () => {
  // Inilah penjaga yang menangkap cacat nyata: `AKSI_SAH` mencantumkan
  // `batal-dokumen` di status ISSUED **dan CHECKED**, sementara rantai server
  // hanya mengizinkan ISSUED -> PREPARED. Akibatnya tombol "Batalkan Dokumen"
  // muncul di CHECKED dan SELALU ditolak server - tombol yang tidak pernah bisa
  // berhasil, tanpa pesan apa pun saat dirender.
  //
  // Dua tabel ini menjawab pertanyaan yang sama ("aksi ini sah dari status
  // apa?"). Kalau jawabannya berbeda, salah satunya bohong. `AKSI_SAH`
  // menentukan tombolnya MUNCUL; `TRANSISI_OPTIMIS` menentukan tambalannya
  // DIPASANG. Tombol yang muncul di status yang tidak ada di tabel transisi
  // adalah tombol yang ditekan tanpa efek.
  const optimis = p.TRANSISI_OPTIMIS;
  const kunciOptimis = Object.keys(optimis);
  assert.ok(kunciOptimis.length >= 5, 'tabel transisi hanya berisi ' + kunciOptimis.length);

  const idAksi = tampilan.AKSI_SAH.map((a) => a.id);
  assert.ok(idAksi.length >= 10, 'AKSI_SAH terbaca ' + idAksi.length + ' aksi');

  const diperiksa = [];
  for (const aksi of kunciOptimis) {
    const definisi = tampilan.AKSI_SAH.find((a) => a.id === aksi);
    // Aksi yang tidak punya tombol di daftar kartu (`mulai-stok`, `review`)
    // tidak bisa dicocokkan; keduanya dipicu dari panel halaman detail.
    if (!definisi) continue;
    diperiksa.push(aksi);
    assert.deepEqual(
      [...optimis[aksi].dari].sort(),
      [...definisi.status].sort(),
      'aksi ' + aksi + ': TRANSISI_OPTIMIS.dari dan AKSI_SAH.status berbeda - ' +
        'tombol bisa muncul di status yang tidak bisa ditambal',
    );
  }
  // Kendali positif: tanpa ini, semua aksi bisa saja "tidak ditemukan" dan
  // perulangan di atas tidak memeriksa apa pun.
  assert.ok(diperiksa.length >= 3, 'hanya ' + diperiksa.length + ' aksi tercocokkan');
  assert.ok(diperiksa.includes('batal-dokumen'), 'batal-dokumen tidak ikut diperiksa');
});

// ---------------------------------------------------------------------------
// Rute terbitkan: DUA rute berbeda untuk satu tombol
// ---------------------------------------------------------------------------
//
// Order PROBLEM (dibuka kembali) TIDAK boleh memakai rute `terbitkan`: rute itu
// memindahkan status ke ISSUED, yang berarti checker memeriksa ulang dan truk
// "berangkat" lagi untuk barang yang sudah ada di cabang. Keputusan ini
// menentukan rute JARINGAN yang dipanggil, jadi salah cabang tidak memunculkan
// galat apa pun - dokumennya hanya terbit di jalur yang salah.

tes('ruteTerbitkan: PROBLEM memakai terbitkan-revisi, bukan terbitkan', () => {
  assert.equal(p.ruteTerbitkan('PROBLEM'), 'terbitkan-revisi');
});

tes('ruteTerbitkan: hanya PREPARED yang memakai terbitkan', () => {
  assert.equal(p.ruteTerbitkan('PREPARED'), 'terbitkan');
});

tes('ruteTerbitkan: REVISI_DOKUMEN/ISSUED/CHECKED TIDAK lewat terbitkan lagi', () => {
  // Sejak satu lembar berdiri sendiri, menerbitkan ulang kertas yang bermasalah
  // adalah urusan PER LEMBAR (`terbitkan-lembar`). Kalau halaman masih menawarkan
  // `terbitkan` untuk status ini, server menolaknya (400) dan admin melihat
  // tombol yang selalu gagal - atau lebih buruk, seluruh lembar terbit ulang
  // padahal hanya satu yang bermasalah.
  for (const status of ['REVISI_DOKUMEN', 'ISSUED', 'CHECKED']) {
    assert.equal(p.ruteTerbitkan(status), null, status);
  }
});

tes('ruteTerbitkan: status lain TIDAK menawarkan terbit sama sekali', () => {
  // Kendali negatif: kalau fungsi ini menjawab 'terbitkan' untuk status apa pun,
  // tombolnya muncul di tempat yang tidak seharusnya dan selalu ditolak server.
  for (const status of [
    'PENDING', 'STOCK_CHECK', 'REVIEW', 'APPROVED', 'SHIPPED', 'RECEIVED',
    'RECEIVED_ISSUE', 'COMPLETED', 'REJECTED', 'PICKED', '', 'problem', ' PROBLEM',
  ]) {
    assert.equal(p.ruteTerbitkan(status), null, 'status ' + JSON.stringify(status));
  }
});

tes('ruteTerbitkan: nilai tak terbaca TIDAK jatuh ke rute yang menguntungkan', () => {
  // `undefined` dan `null` dulu bisa cocok dengan perbandingan longgar dan
  // menghasilkan 'terbitkan' - rute yang memindahkan status ke ISSUED.
  for (const status of [undefined, null, 0, false, {}, [], 'PREPARED ', 'prepared']) {
    assert.equal(p.ruteTerbitkan(status), null, 'status ' + String(status));
  }
});

tes('bolehTerbitkanLembar hanya untuk status yang punya lembar', () => {
  for (const s of ['REVISI_DOKUMEN', 'ISSUED', 'CHECKED', 'PROBLEM']) {
    assert.equal(p.bolehTerbitkanLembar(s), true, s);
  }
  for (const s of [
    'PENDING', 'STOCK_CHECK', 'REVIEW', 'APPROVED', 'PREPARED', 'SHIPPED',
    'RECEIVED', 'RECEIVED_ISSUE', 'COMPLETED', 'REJECTED', 'PICKED', '', undefined,
  ]) {
    assert.equal(p.bolehTerbitkanLembar(s), false, String(s));
  }
});

tes('nomorTransaksiDari: nomor transaksi adalah nomor surat jalan tanpa kode toko', () => {
  // Aturan yang diminta pengguna: "No Transaksi yang sama hanya hilangan kode
  // toko ELT di depannya saja". Diuji untuk beberapa kode toko supaya
  // pemotongan yang mengandalkan panjang tetap ("buang 4 karakter") ketahuan.
  assert.equal(p.nomorTransaksiDari('ELT 000187-0926', 'ELT'), '000187-0926');
  assert.equal(p.nomorTransaksiDari('PM 000188-0926', 'PM'), '000188-0926');
  assert.equal(p.nomorTransaksiDari('TDM 000189-0926', 'TDM'), '000189-0926');
  assert.equal(p.nomorTransaksiDari('KEF 000190-0926', 'KEF'), '000190-0926');
  assert.equal(p.nomorTransaksiDari('ABCDEFG 000191-0926', 'ABCDEFG'), '000191-0926');
});

tes('nomorTransaksiDari tidak pernah menyisakan kode toko', () => {
  // Kendali negatif: kalau fungsi diam-diam mengembalikan nomor lengkap, tes di
  // atas masih bisa lolos bila pemeriksaannya keliru. Di sini yang diperiksa
  // justru KETIADAAN kode toko dan huruf di awal.
  const nomorSj = 'ELT 000187-0926';
  const hasil = p.nomorTransaksiDari(nomorSj, 'ELT');
  assert.ok(!hasil.includes('ELT'), 'nomor transaksi masih memuat kode toko: ' + hasil);
  assert.ok(!/^[A-Za-z]/.test(hasil), 'nomor transaksi diawali huruf: ' + hasil);
  // Kebalikannya: nomor SURAT JALAN memang wajib memuat kode toko.
  assert.ok(nomorSj.includes('ELT'));
});

tes('nomorTransaksiDari mengosongkan nilai asing, tidak mengarang nomor', () => {
  // Nilai asing menghasilkan string KOSONG, bukan potongan nomor. Kertas dengan
  // kolom kosong terlihat jelas belum lengkap; nomor karangan tampak sah.
  for (const buruk of ['', '   ', 'PM 000187-0926', 'ELT', '000187-0926', null, undefined, 42, {}]) {
    assert.equal(
      p.nomorTransaksiDari(buruk, 'ELT'),
      '',
      'nomorTransaksiDari(' + JSON.stringify(buruk) + ') harus kosong',
    );
  }
  for (const kode of ['', '   ', null, undefined, 42]) {
    assert.equal(p.nomorTransaksiDari('ELT 000187-0926', kode), '');
  }
});

tes('labelRevisi tidak pernah menampilkan Revisi 0', () => {
  assert.equal(p.labelRevisi(0), '');
  assert.equal(p.labelRevisi(1), 'Revisi 1');
  assert.equal(p.labelRevisi(3), 'Revisi 3');
  for (const buruk of [-1, 1.5, '1', null, undefined, NaN, Infinity]) {
    assert.equal(
      p.labelRevisi(buruk),
      '',
      'labelRevisi(' + String(buruk) + ') harus kosong, bukan mengarang',
    );
  }
});

tes('ringkasLembar memakai lembar AKTIF saja', () => {
  const lembar = [
    { status: 'AKTIF', urutan: 1, revisi_ke: 0, nomor_sj: 'ELT 000001-1226' },
    { status: 'AKTIF', urutan: 2, revisi_ke: 2, nomor_sj: 'ELT 000005-1226' },
    { status: 'BATAL', urutan: 2, revisi_ke: 0, nomor_sj: 'ELT 000002-1226' },
    { status: 'HILANG', urutan: 3, revisi_ke: 0, nomor_sj: 'ELT 000003-1226' },
  ];
  const h = p.ringkasLembar(lembar);
  assert.equal(h.jumlahAktif, 2);
  assert.equal(h.revisiMaks, 2);
  assert.equal(h.nomorPertama, 'ELT 000001-1226');
  assert.equal(p.ringkasLembar([]).jumlahAktif, 0);
  assert.equal(p.ringkasLembar(null).nomorPertama, '');
});

tes('ringkasLembar: nomor pertama dari lembar AKTIF berurutan terkecil', () => {
  // Kalau nomor pertama diambil dari elemen pertama larik, urutan kiriman server
  // menentukan hasilnya - dan kartu daftar bisa menampilkan nomor kertas BATAL.
  const lembar = [
    { status: 'BATAL', urutan: 1, revisi_ke: 0, nomor_sj: 'ELT 000009-1226' },
    { status: 'AKTIF', urutan: 2, revisi_ke: 0, nomor_sj: 'ELT 000002-1226' },
    { status: 'AKTIF', urutan: 1, revisi_ke: 1, nomor_sj: 'ELT 000001-1226' },
  ];
  assert.equal(p.ringkasLembar(lembar).nomorPertama, 'ELT 000001-1226');
});

tes('bolehSelesaikan: PROBLEM boleh ditutup lagi setelah dokumen pengganti terbit', () => {
  // Tanpa ini, order yang dibuka kembali tidak punya jalan keluar dari layar -
  // gembok server menahannya, tetapi tidak ada tombol untuk mencoba.
  assert.equal(p.bolehSelesaikan('PROBLEM'), true);
  assert.equal(p.bolehSelesaikan('RECEIVED'), true);
  assert.equal(p.bolehSelesaikan('RECEIVED_ISSUE'), true);
});

tes('bolehSelesaikan: status sebelum penerimaan TIDAK boleh ditutup', () => {
  for (const status of [
    'PENDING', 'STOCK_CHECK', 'REVIEW', 'APPROVED', 'PREPARED', 'ISSUED',
    'CHECKED', 'SHIPPED', 'COMPLETED', 'REJECTED', 'PICKED', '', ' problem',
  ]) {
    assert.equal(p.bolehSelesaikan(status), false, 'status ' + JSON.stringify(status));
  }
});

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');