// Tes logika murni pengiriman: label, warna, ikon, tab, dan format angka.
//
// Tidak membuka peramban. Yang diuji di sini adalah hal-hal yang kalau salah
// tidak menimbulkan error: status tanpa label tampil kosong, ikon yang tidak ada
// tampil sebagai kotak, dan order yang tidak masuk tab mana pun HILANG dari
// layar tanpa pesan apa pun.
//
// Jalankan: node test/pengiriman-lib.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const p = await loadTsModule(resolve(here, '../src/lib/pengiriman.ts'), 'pengiriman.mjs');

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
    { id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null },
    { id: 'b', nomorSj: '', nomorFaktur: '', revisiKe: null },
  ];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 1 });
  assert.equal(h[0].nomorSj, 'SJ-1');
  assert.equal(h[0].nomorFaktur, 'INV-1');
  assert.equal(h[0].revisiKe, 1);
  assert.equal(h[1].nomorSj, '');
});
tes('tambalDokumen tidak memutasi daftar asli', () => {
  const d = [{ id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }];
  p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 1 });
  assert.equal(d[0].nomorSj, '', 'daftar asli harus tetap utuh untuk gulung balik');
});
tes('tambalDokumen mempertahankan identitas baris lain', () => {
  const d = [{ id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }, { id: 'b', nomorSj: 'X', nomorFaktur: 'Y', revisiKe: 2 }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 1 });
  assert.equal(h[1], d[1]);
});
tes('tambalDokumen selalu mengembalikan larik baru', () => {
  const d = [{ id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }];
  assert.notEqual(p.tambalDokumen(d, 'zz', { nomorSj: 'S', nomorFaktur: 'F', revisiKe: 1 }), d);
});
tes('tambalDokumen aman untuk masukan bukan larik', () => {
  assert.deepEqual(p.tambalDokumen(null, 'a', { nomorSj: 'S', nomorFaktur: 'F', revisiKe: 1 }), []);
  assert.deepEqual(p.tambalDokumen(undefined, 'a', { nomorSj: 'S', nomorFaktur: 'F', revisiKe: 1 }), []);
});
tes('tambalDokumen aman untuk elemen null', () => {
  const d = [null, { id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 1 });
  assert.equal(h[0], null);
  assert.equal(h[1].nomorSj, 'SJ-1');
});
tes('nomor dokumen dipangkas spasi di ujungnya', () => {
  // Nomor ini dicetak di surat jalan dan dicocokkan checker dengan kertas di
  // tangannya. Satu spasi tak terlihat membuat nomor yang sama terlihat beda,
  // dan checker menolak dokumen yang sebenarnya cocok.
  const d = [{ id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: '  SJ-1 \n', nomorFaktur: ' INV-1 ', revisiKe: 1 });
  assert.equal(h[0].nomorSj, 'SJ-1');
  assert.equal(h[0].nomorFaktur, 'INV-1');
});
tes('revisiKe tidak terbaca disimpan null, bukan 0', () => {
  // "Revisi 0" tidak pernah ada. Angka palsu di layar lebih menyesatkan
  // daripada tanda "-" yang jujur.
  const d = [{ id: 'a', nomorSj: '', nomorFaktur: '', revisiKe: null }];
  for (const buruk of [undefined, null, '3', NaN, Infinity]) {
    const h = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: buruk });
    assert.equal(h[0].revisiKe, null, 'revisiKe=' + String(buruk) + ' harus jadi null');
  }
  const h2 = p.tambalDokumen(d, 'a', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 2 });
  assert.equal(h2[0].revisiKe, 2);
});
tes('nomor kosong tidak membatalkan tambalan baris', () => {
  // Respons cacat bentuk tidak boleh membuat status order tetap tampil lama:
  // statusnya tetap ditambal terpisah oleh pemanggil. Yang penting fungsi ini
  // tetap mengembalikan larik baru dengan baris yang cocok.
  const d = [{ id: 'a', nomorSj: 'LAMA', nomorFaktur: 'LAMA', revisiKe: 3 }];
  const h = p.tambalDokumen(d, 'a', { nomorSj: '', nomorFaktur: '', revisiKe: null });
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
    { id: '1', nomorSj: '', nomorFaktur: '', revisiKe: null },
    { id: '01', nomorSj: '', nomorFaktur: '', revisiKe: null },
  ];
  const h = p.tambalDokumen(d, '1', { nomorSj: 'SJ-1', nomorFaktur: 'INV-1', revisiKe: 1 });
  assert.equal(h[0].nomorSj, 'SJ-1');
  assert.equal(h[1].nomorSj, '');
});

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
