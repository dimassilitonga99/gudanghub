// Penjaga statis untuk cetak SURAT JALAN.
//
// Kenapa statis: sebagian cacat di sini tidak bisa dilihat dari perilaku satu
// pemanggilan. Contohnya `nomorFaktur` yang masih hidup di satu halaman lain -
// fungsinya tetap berjalan, tidak ada galat, tetapi layar menampilkan kolom
// dokumen yang tidak pernah dibuat lagi. Penjaga ini memindai SELURUH `src/`
// supaya satu sisa pemakaian di berkas mana pun ketahuan.
//
// Setiap penjaga punya KENDALI POSITIF (pola yang memang harus ada) dan KENDALI
// NEGATIF (pola yang harus hilang). Penjaga yang hanya memeriksa "tidak ada X"
// lolos hampa bila berkasnya tidak terbaca sama sekali.
//
// Jalankan: node test/cetak-dokumen.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akarSrc = resolve(here, '../src');

/** Semua berkas .ts/.tsx di bawah `src/`, rekursif. */
function berkasSrc(dir = akarSrc, keluar = []) {
  for (const nama of readdirSync(dir)) {
    const p = join(dir, nama);
    if (statSync(p).isDirectory()) berkasSrc(p, keluar);
    else if (/\.tsx?$/.test(nama)) keluar.push(p);
  }
  return keluar;
}

const SEMUA = berkasSrc().map((p) => ({
  jalur: p.slice(akarSrc.length + 1).replace(/\\/g, '/'),
  isi: readFileSync(p, 'utf8'),
}));

const cetak = SEMUA.find((b) => b.jalur === 'components/pengiriman/cetak-dokumen.tsx');
assert.ok(cetak, 'berkas cetak-dokumen.tsx tidak ditemukan; penjaga tidak memindai apa pun');

let lulus = 0;
const tes = (nama, fn) => {
  try {
    fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    console.error('  GAGAL  ' + nama);
    console.error('         ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
};

/** Berkas yang memuat pola, untuk pesan galat yang menunjuk tempatnya. */
const pemuat = (pola) =>
  SEMUA.filter((b) => pola.test(b.isi)).map((b) => b.jalur);

console.log('\npenjaga statis: faktur tidak ada lagi di seluruh src/');

tes('KENDALI POSITIF: pemindaian benar-benar membaca banyak berkas', () => {
  assert.ok(SEMUA.length > 40, 'hanya ' + SEMUA.length + ' berkas terbaca; pemindaian rusak');
  assert.ok(
    SEMUA.some((b) => b.jalur === 'lib/utils.ts'),
    'lib/utils.ts tidak terbaca; akar pemindaian salah',
  );
});

tes('tidak ada nomorFaktur di SELURUH src/, bukan hanya komponen cetak', () => {
  // Faktur resmi dikeluarkan iPOS di komputer lain. Setelah Task 13, sisa
  // pemakaian di berkas mana pun harus hilang: tipe data, halaman, dan komponen
  // sama-sama tidak boleh lagi membawa kolom dokumen yang tidak pernah dibuat.
  //
  // Komentar yang MENJELASKAN mengapa kolom itu tidak ada tetap diizinkan -
  // justru komentar itulah yang mencegah orang menambahkannya kembali. Karena
  // itu pemeriksaannya per BARIS: baris yang isinya komentar dilewati, baris
  // yang memuat kode tidak.
  const pelanggar = [];
  for (const b of SEMUA) {
    const baris = b.isi.split(/\r?\n/);
    for (let i = 0; i < baris.length; i++) {
      if (!/nomorFaktur|nomor_faktur/.test(baris[i])) continue;
      const rapi = baris[i].trim();
      // Komentar penuh: `// ...`, `* ...` (blok JSDoc), `/* ...`.
      if (rapi.startsWith('//') || rapi.startsWith('*') || rapi.startsWith('/*')) continue;
      pelanggar.push(b.jalur + ':' + (i + 1));
    }
  }
  assert.deepEqual(pelanggar, [], 'nomorFaktur masih dipakai di kode: ' + pelanggar.join(', '));

  // Kendali POSITIF: pemeriksaannya benar-benar menemukan pola saat pola itu
  // ada di KODE. Tanpa kendali ini, penjaga bisa lolos hanya karena regex-nya
  // salah tulis dan tidak pernah mencocokkan apa pun.
  const contoh = ['const x = { nomorFaktur: 1 };', ' * nomorFaktur hanya di komentar'];
  const tertangkap = contoh.filter((baris) => {
    const rapi = baris.trim();
    if (rapi.startsWith('//') || rapi.startsWith('*') || rapi.startsWith('/*')) return false;
    return /nomorFaktur|nomor_faktur/.test(baris);
  });
  assert.deepEqual(tertangkap, [contoh[0]], 'kendali positif gagal: pola di kode tidak tertangkap');

  // Kendali NEGATIF: komentar yang menyebutnya TIDAK boleh dianggap pelanggaran.
  assert.equal(tertangkap.includes(contoh[1]), false, 'komentar tidak boleh dihitung pelanggaran');
});

tes('tidak ada buatNomorDokumen / PREFIX_DOKUMEN di src/', () => {
  const ada = pemuat(/buatNomorDokumen|PREFIX_DOKUMEN/);
  assert.deepEqual(ada, [], 'pembuat nomor faktur masih ada di: ' + ada.join(', '));
});

tes('KENDALI NEGATIF: kata "faktur" tidak tercetak di komponen cetak', () => {
  // Komentar boleh menyebut faktur (menjelaskan MENGAPA tidak dicetak), tetapi
  // isi HTML-nya tidak boleh. Yang diperiksa: string yang masuk ke markup, yaitu
  // badan `bangunHalaman` - satu-satunya tempat HTML surat jalan disusun.
  const badan = cetak.isi.slice(
    cetak.isi.indexOf('function bangunHalaman'),
    cetak.isi.indexOf('export function bangunSuratJalan'),
  );
  assert.ok(badan.length > 0, 'badan bangunHalaman tidak ditemukan');
  assert.doesNotMatch(
    badan,
    /FAKTUR|Faktur/,
    'komponen cetak masih membentuk teks faktur di dalam HTML-nya',
  );
  // Kendali positif: badan fungsi memang terbaca dan memuat judul surat jalan.
  assert.match(badan, /SURAT JALAN/, 'badan bangunHalaman tidak terbaca dengan benar');
});

console.log('\npenjaga statis: bentuk dan isi surat jalan');

tes('tabel tepat lima kolom: No., Kode, Nama Item, Jml, Satuan', () => {
  for (const kolom of ['No.', 'Kode', 'Nama Item', 'Jml', 'Satuan']) {
    assert.ok(
      cetak.isi.includes('>' + kolom + '</th>'),
      'kolom "' + kolom + '" tidak ada di kepala tabel',
    );
  }
  assert.doesNotMatch(cetak.isi, />Harga</, 'kolom Harga tidak boleh ada di surat jalan');
  assert.doesNotMatch(cetak.isi, />Subtotal</, 'kolom Subtotal tidak boleh ada di surat jalan');
});

tes('Jml dan Total Item memakai formatJml, bukan angka mentah', () => {
  const badan = cetak.isi.slice(
    cetak.isi.indexOf('function bangunHalaman'),
    cetak.isi.indexOf('export function bangunSuratJalan'),
  );
  assert.ok(badan.length > 0, 'badan bangunHalaman tidak ditemukan');
  assert.match(badan, /formatJml\(it\.qty\)/, 'Jml harus lewat formatJml');
  assert.match(badan, /formatJml\(totalItem\)/, 'Total Item harus lewat formatJml');
  // Kendali negatif: qty mentah tidak boleh masuk ke sel Jml.
  assert.doesNotMatch(badan, /\$\{escapeHtml\(it\.qty\)\}/, 'qty mentah tercetak tanpa format');
});

tes('label revisi tidak pernah "Revisi 0"', () => {
  // Kertas pertama yang bertuliskan "Revisi 0" (atau "Revisi 1" pada kertas
  // pertama) membuat cabang mengira ada dokumen lain yang harus dicari.
  const badan = cetak.isi.slice(
    cetak.isi.indexOf('function labelRevisi'),
    cetak.isi.indexOf('function bagiHalaman'),
  );
  assert.ok(badan.length > 0, 'fungsi labelRevisi tidak ditemukan');
  assert.match(badan, /revisiKe\s*<\s*1/, 'labelRevisi harus menolak revisiKe < 1');
  assert.match(badan, /return ''/, 'labelRevisi harus mengembalikan string kosong');
});

tes('waktu cetak menolak tanggal tak terbaca', () => {
  const badan = cetak.isi.slice(
    cetak.isi.indexOf('function waktuCetak'),
    cetak.isi.indexOf('function labelRevisi'),
  );
  assert.match(badan, /parseAnyDate/, 'waktuCetak harus memakai parseAnyDate');
  assert.match(badan, /throw new Error/, 'tanggal tak terbaca harus MELEMPAR, bukan dikarang');
});

tes('CSS cetak: A4 landscape, margin 8 mm, satu lembar per halaman', () => {
  assert.match(cetak.isi, /@page \{ size: A4 landscape; margin: 8mm; \}/, 'aturan @page salah');
  assert.match(cetak.isi, /page-break-after: always/, 'tiap lembar harus mulai di halaman baru');
});

tes('QR 22 mm dan hanya disisipkan bila tokennya ada', () => {
  const m = cetak.isi.match(/\.qr img \{ width: (\d+)mm/);
  assert.ok(m, 'aturan ukuran gambar QR tidak ditemukan');
  assert.equal(Number(m[1]), 22, 'ukuran QR harus 22 mm seperti rancangan');

  // Tanpa token, tidak boleh ada elemen gambar: kertas dengan kotak QR kosong
  // akan dipindai sia-sia di cabang.
  assert.match(
    cetak.isi,
    /const qrBlok = qrDataUrl\s*\?/,
    'blok QR harus bergantung pada qrDataUrl',
  );
  assert.match(
    cetak.isi,
    /qrToken\s*\n?\s*\?\s*await QRCode\.toDataURL\(l\.qrToken/,
    'QR harus dibuat dari token lembar, bukan dari nomor surat jalan',
  );
});

tes('gambar QR punya alt supaya tetap terbaca bila gambar gagal', () => {
  assert.match(cetak.isi, /<img src="\$\{qrDataUrl\}" alt="QR penerimaan"/);
});

tes('cetakSuratJalan async dan mengembalikan boolean', () => {
  assert.match(
    cetak.isi,
    /export async function cetakSuratJalan\(lembar: LembarCetak\[\]\): Promise<boolean>/,
    'cetakSuratJalan harus async karena membuat QR',
  );
});

tes('TombolCetak menerima DAFTAR lembar, bukan satu dokumen', () => {
  assert.match(cetak.isi, /lembar: LembarCetak\[\];/, 'TombolCetak harus menerima lembar[]');
  assert.match(cetak.isi, /label = 'Cetak Surat Jalan'/, 'label bawaan harus "Cetak Surat Jalan"');
});

tes('galat cetak tidak ditelan diam-diam', () => {
  // Kalau `cetakSuratJalan` melempar karena tanggal tak terbaca, tombol yang
  // menelan galatnya akan tampak berhasil sementara tidak ada kertas tercetak.
  const badan = cetak.isi.slice(cetak.isi.indexOf('const klik = useCallback'));
  assert.match(badan, /catch \(e\)/, 'galat cetak harus ditangkap untuk ditampilkan');
  assert.match(badan, /setGagal\(/, 'pesan galat harus tampil di layar');
});

tes('nomor transaksi DITURUNKAN dari nomor surat jalan, bukan dibaca dari data', () => {
  // Cacat nyata: kertas mencetak nomor surat jalan `ELT 000001-1226` tetapi No
  // Transaksi `000187-0926` dari field kedua. Satu dokumen tidak boleh punya
  // dua nomor yang bisa menyimpang. Komponen cetak WAJIB menurunkan sendiri.
  assert.match(
    cetak.isi,
    /const nomorTransaksi = nomorTransaksiDari\(lembar\.nomorSj, lembar\.kodeToko\)/,
    'komponen cetak harus menurunkan nomor transaksi dari nomor surat jalan',
  );
  // Kendali NEGATIF: bentuk lama `lembar.nomorTransaksi` tidak boleh kembali.
  // Tanpa pemeriksaan ini, menambah field kedua di samping penurunan akan lolos.
  assert.doesNotMatch(
    cetak.isi,
    /lembar\.nomorTransaksi/,
    'komponen cetak masih membaca lembar.nomorTransaksi dari data',
  );
  // Kendali NEGATIF: antarmuka `LembarCetak` tidak boleh punya field itu lagi.
  assert.doesNotMatch(
    cetak.isi,
    /^\s*nomorTransaksi:\s*string;/m,
    'LembarCetak masih punya field nomorTransaksi',
  );
  // Kendali POSITIF: nomor surat jalan MEMANG wajib ada di bentuk cetak.
  assert.match(cetak.isi, /^\s*nomorSj:\s*string;/m, 'LembarCetak kehilangan nomorSj');
});

tes('tidak ada emoji di komponen cetak', () => {
  // Emoji di kertas cetak tampil sebagai kotak pada printer thermal dan
  // mengacaukan tata letak kolom.
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  assert.doesNotMatch(cetak.isi, emoji, 'komponen cetak memuat emoji');
});

console.log('\n' + lulus + ' lulus');
if (process.exitCode) console.error('ADA TES GAGAL');
