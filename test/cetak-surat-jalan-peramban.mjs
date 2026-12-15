// Uji hasil CETAK SURAT JALAN di PERAMBAN SUNGGUHAN.
//
// Kenapa di peramban, bukan di Node: `bangunSuratJalan` menghasilkan HTML yang
// disuntik ke DOM. Tes Node hanya bisa memeriksa string sumber - dan string
// yang "mengandung" kata `Jml` tetap lolos walaupun tabelnya berisi kolom
// harga, atau walaupun label "Revisi 1" muncul pada kertas yang belum pernah
// direvisi. Semua asersi di bawah membaca DOM NYATA.
//
// Halaman uji memuat modul cetak lewat Vite dev server, memanggil
// `bangunSuratJalan` di dalam peramban, menyuntikkan hasilnya ke `#wadah`, lalu
// mengembalikan struktur yang dibaca dari DOM - bukan dari HTML mentah.
//
// Jalankan: node test/cetak-surat-jalan-peramban.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

let lulus = 0;
let gagal = 0;
const tes = async (nama, fn) => {
  try {
    await fn();
    lulus++;
    console.log('  ok  ' + nama);
  } catch (e) {
    gagal++;
    console.error('  GAGAL  ' + nama);
    console.error('         ' + (e && e.message ? e.message : String(e)));
    process.exitCode = 1;
  }
};

const akar = process.cwd();
const dirUji = join(akar, `.tmp-uji-cetak-${process.pid}`);

function siapkanHalaman() {
  mkdirSync(dirUji, { recursive: true });

  // Halaman uji: satu-satunya tempat yang tahu cara memanggil modul cetak.
  // `window.__siapkan(opsi)` mengembalikan data yang DIBACA DARI DOM, sehingga
  // tes tidak perlu tahu apa pun tentang markup internalnya.
  writeFileSync(
    join(dirUji, 'index.html'),
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>uji cetak</title></head>
<body><div id="wadah"></div>
<script type="module">
import { bangunSuratJalan } from '@/components/pengiriman/cetak-dokumen';
import { formatJml } from '@/lib/utils';

const itemDari = (n, qty) =>
  Array.from({ length: n }, (_, i) => ({
    kodeBarang: 'NN' + (12221 + i),
    nama: 'GELAS MULIA GLASS BMK ' + (19006 + i) + ' POLOS',
    qty: qty ? qty[i] : 1,
    satuan: 'PCS',
  }));

const lembarDari = (opsi) => ({
  urutan: 1,
  revisiKe: opsi.revisiKe ?? 0,
  nomorSj: opsi.nomorSj ?? 'ELT 000001-1226',
  kodeToko: opsi.kodeToko ?? 'ELT',
  tanggal: '2026-12-12T05:35:10Z',
  kasir: 'admin',
  pelanggan: 'CB001-TOKO NASIONAL KITCHEN',
  alamat: 'Jl. Eltari, Kupang',
  catatan: '',
  qrToken: opsi.qrToken,
  item: itemDari(opsi.jumlahItem ?? 6, opsi.qty),
  // SENGAJA tidak ada field nomorTransaksi. Komponen cetak harus MENURUNKANNYA
  // dari nomor surat jalan. Kalau field itu suatu hari dibutuhkan lagi, tes di
  // bawah akan gagal - dan itu memang tujuannya.
  ...(opsi.nomorTransaksiMenyimpang ? { nomorTransaksi: opsi.nomorTransaksiMenyimpang } : {}),
});

window.__siapkan = (opsi = {}) => {
  const lembar = lembarDari(opsi);
  const qrDataUrl = opsi.qrToken
    ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
    : undefined;
  const html = bangunSuratJalan(lembar, qrDataUrl);
  const wadah = document.getElementById('wadah');
  wadah.innerHTML = html;

  const halaman = Array.from(wadah.querySelectorAll('section.lembar'));
  const pertama = halaman[0];
  const tabel = pertama.querySelector('table');
  const kolom = Array.from(tabel.querySelectorAll('thead th')).map((th) =>
    th.textContent.trim(),
  );
  const baris = Array.from(tabel.querySelectorAll('tbody tr'));
  const jml = baris.map((tr) => tr.children[3].textContent.trim());
  const teksSemua = wadah.innerText.replace(/\\s+/g, ' ');

  // Teks tiap seluruh halaman DIBACA DARI DOM, bukan dari HTML mentah.
  const baca = (label) => {
    const el = Array.from(pertama.querySelectorAll('*')).find(
      (n) => n.children.length === 0 && n.textContent.trim().startsWith(label),
    );
    return el ? el.textContent.trim() : '';
  };

  const qrImg = pertama.querySelector('img');
  const totalItem = pertama.querySelector('.total-item');

  return {
    jumlahHalaman: halaman.length,
    kolom,
    jml,
    totalItem: totalItem ? totalItem.textContent.replace(/^Total Item\\s*:?\\s*/i, '').trim() : '',
    sales: baca('Sales'),
    noTransaksi: baca('No Transaksi'),
    pelanggan: baca('Pelanggan'),
    teks: teksSemua,
    adaHarga: /harga|subtotal|rupiah/i.test(teksSemua),
    adaQr: Boolean(qrImg && qrImg.getAttribute('src')),
    adaKataFaktur: /faktur/i.test(teksSemua),
    adaKataRevisi: /revisi/i.test(teksSemua),
    // Fungsi TIDAK bisa menyeberang page.evaluate (nilainya diubah menjadi
    // data), jadi hasilnya dihitung DI DALAM peramban lalu dikirim sebagai
    // string. Yang diuji: ICU peramban memformat sama dengan Node - penting
    // karena toLocaleString('id-ID') bergantung pada data ICU mesin.
    formatJml1144: formatJml(1144),
  };
};
</script></body></html>`,
    'utf8',
  );
}

siapkanHalaman();

const server = await createServer({
  root: dirUji,
  configFile: false,
  logLevel: 'silent',
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': join(akar, 'src') } },
  server: { port: 0, strictPort: false, host: '127.0.0.1', fs: { allow: [akar] } },
});

await server.listen();
const alamat = server.resolvedUrls.local[0];
const peramban = await chromium.launch({ headless: true });

async function buka() {
  const konteks = await peramban.newContext();
  const halaman = await konteks.newPage();
  const galat = [];
  const pesan = [];
  halaman.on('pageerror', (e) => galat.push(e.message));
  halaman.on('console', (m) => pesan.push(m.type() + ': ' + m.text()));
  await halaman.goto(alamat, { waitUntil: 'domcontentloaded' });
  await halaman
    .waitForFunction(() => typeof window.__siapkan === 'function', null, {
      timeout: 20000,
    })
    // Kegagalan impor modul muncul sebagai timeout tanpa sebab. Tanpa pesan
    // galat di bawah, satu galat sintaks di komponen tampak seperti "tes
    // menggantung" dan menghabiskan waktu menebak.
    .catch(() => {
      throw new Error(
        'halaman uji tidak siap. galat: ' +
          (galat.join('; ') || '(tidak ada)') +
          ' | konsol: ' +
          (pesan.join('; ') || '(tidak ada)'),
      );
    });
  halaman.__galat = galat;
  return halaman;
}

const render = async (h, opsi) => {
  const hasil = await h.evaluate((o) => window.__siapkan(o), opsi);
  if (h.__galat.length) throw new Error('galat halaman: ' + h.__galat.join('; '));
  return hasil;
};

try {
  console.log('\nPERAMBAN CETAK SURAT JALAN: STRUKTUR MENGIKUTI FOTO ACUAN');

  const h = await buka();

  await tes('struktur mengikuti foto, dalam urutan yang benar', async () => {
    const d = await render(h, { revisiKe: 0, jumlahItem: 6 });
    const urut = [
      'SURAT JALAN',
      'Sales',
      'No Transaksi',
      'Tanggal',
      'Pelanggan',
      'Kasir',
      'No.',
      'Kode',
      'Nama Item',
      'Jml',
      'Satuan',
      'Total Item',
      'Keterangan',
      'Diperiksa oleh',
      'Mengetahui',
      'Penerima',
      'MANAGER',
    ];
    let posisi = -1;
    for (const u of urut) {
      const i = d.teks.indexOf(u);
      if (i < 0) throw new Error(`"${u}" tidak ada di hasil cetak`);
      if (i <= posisi) throw new Error(`"${u}" muncul sebelum unsur sebelumnya`);
      posisi = i;
    }
  });

  await tes('tabel tepat 5 kolom dan tanpa harga', async () => {
    const d = await render(h, { revisiKe: 0, jumlahItem: 6 });
    const harap = ['No.', 'Kode', 'Nama Item', 'Jml', 'Satuan'];
    if (JSON.stringify(d.kolom) !== JSON.stringify(harap)) {
      throw new Error('kolom salah: ' + JSON.stringify(d.kolom));
    }
    if (d.adaHarga) throw new Error('surat jalan memuat harga/subtotal');
  });

  await tes('enam belas item satu halaman, tujuh belas item dua halaman', async () => {
    const satu = await render(h, { jumlahItem: 6 });
    if (satu.jumlahHalaman !== 1) throw new Error('6 item jadi ' + satu.jumlahHalaman + ' halaman');
    const enam = await render(h, { jumlahItem: 16 });
    if (enam.jumlahHalaman !== 1) throw new Error('16 item jadi ' + enam.jumlahHalaman + ' halaman');
    const tujuh = await render(h, { jumlahItem: 17 });
    if (tujuh.jumlahHalaman !== 2) {
      throw new Error('17 item jadi ' + tujuh.jumlahHalaman + ' halaman, harus 2');
    }
  });

  await tes('Jml dan Total Item berformat Indonesia', async () => {
    const d = await render(h, {
      jumlahItem: 6,
      qty: [144, 120, 384, 48, 160, 288],
    });
    const harap = ['144,00', '120,00', '384,00', '48,00', '160,00', '288,00'];
    if (JSON.stringify(d.jml) !== JSON.stringify(harap)) {
      throw new Error('Jml salah: ' + JSON.stringify(d.jml));
    }
    if (d.totalItem !== '1.144,00') {
      throw new Error('Total Item salah: ' + JSON.stringify(d.totalItem));
    }
  });

  await tes('tanpa revisi tidak ada kata Revisi sama sekali', async () => {
    // Label revisi HANYA muncul kalau kertas ini benar-benar terbit ulang.
    // Kertas pertama yang bertuliskan "Revisi 1" membuat cabang mengira ada
    // dokumen lain yang harus dicari.
    const d = await render(h, { revisiKe: 0, jumlahItem: 3 });
    if (d.adaKataRevisi) throw new Error('kata "revisi" muncul pada kertas tanpa revisi');
  });

  await tes('revisi pertama menampilkan Revisi 1', async () => {
    const d = await render(h, { revisiKe: 1, jumlahItem: 3 });
    if (!/Revisi 1/.test(d.teks)) throw new Error('"Revisi 1" tidak tercetak');
  });

  await tes('tidak pernah ada teks FAKTUR', async () => {
    const d = await render(h, { revisiKe: 2, jumlahItem: 3 });
    if (d.adaKataFaktur) throw new Error('kata "faktur" tercetak di surat jalan');
  });

  await tes('nomor transaksi dan kode toko tercetak terpisah', async () => {
    const d = await render(h, { revisiKe: 0, jumlahItem: 3 });
    if (d.sales !== 'Sales : ELT' && d.sales !== 'Sales: ELT') {
      throw new Error('Sales salah: ' + JSON.stringify(d.sales));
    }
    if (!d.noTransaksi.includes('000001-1226')) {
      throw new Error('No Transaksi salah: ' + JSON.stringify(d.noTransaksi));
    }
    if (!d.pelanggan.includes('CB001-TOKO NASIONAL KITCHEN')) {
      throw new Error('Pelanggan salah: ' + JSON.stringify(d.pelanggan));
    }
  });

  await tes('nomor transaksi adalah nomor surat jalan TANPA kode toko', async () => {
    // Aturan pengguna: "No Transaksi yang sama hanya hilangan kode toko ELT di
    // depannya saja". Diuji dengan nomor yang tidak bulat supaya tidak bisa
    // lolos karena kebetulan cocok.
    const d = await render(h, { nomorSj: 'ELT 000187-0926', kodeToko: 'ELT', jumlahItem: 3 });
    if (!d.noTransaksi.includes('000187-0926')) {
      throw new Error('No Transaksi salah: ' + JSON.stringify(d.noTransaksi));
    }
    if (d.noTransaksi.includes('ELT')) {
      throw new Error('No Transaksi masih memuat kode toko: ' + JSON.stringify(d.noTransaksi));
    }
    // Kebalikannya: nomor SURAT JALAN memang WAJIB memuat kode toko.
    if (!d.teks.includes('ELT 000187-0926')) {
      throw new Error('nomor surat jalan tidak tercetak lengkap: ' + d.teks.slice(0, 200));
    }
  });

  await tes('nomor transaksi TIDAK diambil dari field kedua yang menyimpang', async () => {
    // Kendali negatif untuk cacat yang pernah terjadi: kertas mencetak nomor
    // surat jalan `ELT 000001-1226` tetapi nomor transaksi `000187-0926`.
    // Komponen cetak harus MENGABAIKAN field kedua dan menurunkan sendiri.
    const d = await render(h, {
      nomorSj: 'ELT 000001-1226',
      kodeToko: 'ELT',
      nomorTransaksiMenyimpang: '000187-0926',
      jumlahItem: 3,
    });
    if (d.noTransaksi.includes('000187-0926')) {
      throw new Error(
        'komponen mencetak nomor transaksi dari field kedua: ' + JSON.stringify(d.noTransaksi),
      );
    }
    if (!d.noTransaksi.includes('000001-1226')) {
      throw new Error('No Transaksi tidak diturunkan: ' + JSON.stringify(d.noTransaksi));
    }
  });

  await tes('kode toko berbeda tetap menghasilkan nomor transaksi yang benar', async () => {
    // Pemotongan yang mengandalkan panjang tetap ("buang 4 karakter") akan
    // ketahuan di sini: PM dan TDM panjangnya berbeda.
    for (const [kode, nomor] of [
      ['PM', '000188-0926'],
      ['TDM', '000189-0926'],
      ['KEF', '000190-0926'],
    ]) {
      const d = await render(h, { nomorSj: kode + ' ' + nomor, kodeToko: kode, jumlahItem: 2 });
      if (!d.noTransaksi.includes(nomor)) {
        throw new Error('kode ' + kode + ': No Transaksi salah: ' + JSON.stringify(d.noTransaksi));
      }
      if (d.noTransaksi.includes(kode)) {
        throw new Error('kode ' + kode + ': kode toko masih tercetak di No Transaksi');
      }
    }
  });

  await tes('QR tercetak di surat jalan', async () => {
    const d = await render(h, { revisiKe: 0, jumlahItem: 3, qrToken: 'token-uji' });
    if (!d.adaQr) throw new Error('QR tidak tercetak');
  });

  await tes('tanpa token QR, tidak ada gambar QR palsu', async () => {
    // Kendali negatif: kalau komponen selalu menyisipkan <img>, tes QR di atas
    // akan lolos tanpa membuktikan apa pun tentang tokennya.
    const d = await render(h, { revisiKe: 0, jumlahItem: 3 });
    if (d.adaQr) throw new Error('QR muncul padahal tidak ada token');
  });

  await tes('formatJml di peramban sama dengan di Node', async () => {
    const d = await render(h, { jumlahItem: 2 });
    if (d.formatJml1144 !== '1.144,00') {
      throw new Error('formatJml peramban: ' + JSON.stringify(d.formatJml1144));
    }
  });

  await h.close();
} finally {
  await peramban.close().catch(() => {});
  await server.close().catch(() => {});
  rmSync(dirUji, { recursive: true, force: true });
}

console.log(
  gagal === 0
    ? `\nSEMUA ${lulus} TES PERAMBAN CETAK SURAT JALAN LULUS`
    : `\nSELESAI: ${lulus} lulus, ${gagal} GAGAL`,
);
