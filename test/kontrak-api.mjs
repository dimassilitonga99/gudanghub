// Tes kontrak nama field antara klien web dan API.
//
// Kenapa diuji: nama field yang tidak cocok TIDAK menimbulkan error TypeScript.
// Yang terjadi adalah server menolak dengan pesan yang membingungkan ("Daftar
// keputusan kosong") padahal layar sudah terisi penuh. Bug ini pernah terjadi
// pada `review`: klien mengirim `baris`, API membaca `keputusan`.
//
// Tes ini membaca teks kedua sisi, jadi ia akan gagal kalau salah satu sisi
// mengganti nama field tanpa sisi lain ikut berubah.
//
// Jalankan: node test/kontrak-api.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const apiTs = readFileSync(resolve(akar, 'src/lib/api.ts'), 'utf8');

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

// Ambil badan satu metode dari objek `pengiriman` di api.ts.
//
// Komentar DIBUANG dari hasilnya. Tanpa itu, kata "orderId" di dalam komentar
// penjelas ikut terbaca sebagai field yang dikirim, dan tes melaporkan
// pelanggaran yang tidak pernah ada di kode. Tes yang berbohong lebih buruk
// daripada tidak ada tes: ia melatih orang mengabaikan kegagalan.
const badanMetode = (nama) => {
  const mulai = apiTs.indexOf('  ' + nama + '(');
  if (mulai === -1) return '';
  // Berhenti di metode berikutnya (indentasi 2 spasi diikuti nama lalu '(').
  const sisa = apiTs.slice(mulai + 1);
  const berikut = sisa.search(/\n  [a-zA-Z]+\(/);
  const badan = berikut === -1 ? sisa : sisa.slice(0, berikut);
  return badan
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');
};

console.log('\nnama field yang dikirim ke API');

tes('review mengirim `keputusan`, bukan `baris`', () => {
  const badan = badanMetode('review');
  assert.ok(badan, 'metode review tidak ditemukan di api.ts');
  assert.match(badan, /callApi\('reviewPengiriman',\s*\{[^}]*keputusan/, 'harus mengirim field keputusan');
  assert.doesNotMatch(badan, /callApi\('reviewPengiriman',\s*\{[^}]*\bbaris\b/, 'tidak boleh mengirim baris');
});

tes('laporan stok mengirim `baris`', () => {
  const badan = badanMetode('simpanLaporan');
  assert.ok(badan, 'metode simpanLaporan tidak ditemukan');
  assert.match(badan, /callApi\('laporanPicker',\s*\{[^}]*baris/, 'harus mengirim field baris');
});

tes('cek checker mengirim `baris`', () => {
  const badan = badanMetode('cekChecker');
  assert.ok(badan, 'metode cekChecker tidak ditemukan');
  assert.match(badan, /callApi\('cekChecker',\s*\{[^}]*baris/, 'harus mengirim field baris');
});

tes('terbitkan mengirim data truk lengkap', () => {
  const badan = badanMetode('terbitkan');
  assert.ok(badan, 'metode terbitkan tidak ditemukan');
  for (const f of ['truk', 'plat', 'supir', 'jumlahKoli']) {
    assert.match(badan, new RegExp('\\b' + f + '\\b'), 'terbitkan harus mengirim ' + f);
  }
});

tes('berangkat mengirim data truk lengkap', () => {
  const badan = badanMetode('berangkat');
  assert.ok(badan, 'metode berangkat tidak ditemukan');
  for (const f of ['truk', 'plat', 'supir', 'jumlahKoli']) {
    assert.match(badan, new RegExp('\\b' + f + '\\b'), 'berangkat harus mengirim ' + f);
  }
});

tes('unggah foto mengirim `jenis` dan `dataUrl`', () => {
  // Nama field ini HARUS sama dengan yang dibaca rute /unggah-foto. Kalau
  // bergeser, server menolak dengan "jenis foto tidak dikenal" padahal
  // penggunanya sudah memilih jenis yang benar.
  const badan = badanMetode('unggahFoto');
  assert.ok(badan, 'metode unggahFoto tidak ditemukan');
  assert.match(badan, /callApi\('unggahFoto',\s*\{[^}]*\bjenis\b/, 'harus mengirim jenis');
  assert.match(badan, /callApi\('unggahFoto',\s*\{[^}]*\bdataUrl\b/, 'harus mengirim dataUrl');
});

tes('metode penerimaan cabang mengirim `tokenTerima`, bukan `token` dan bukan orderId', () => {
  // Cabang hanya memegang token dari QR. Kalau metode ini mengirim orderId,
  // Worker akan memanggil jalur yang salah dan penerimaan tidak pernah bisa
  // diselesaikan dari ponsel cabang.
  //
  // DAN `token` tidak boleh dipakai: nama itu milik token SESI, yang ditimpakan
  // attachToken() ke setiap payload. Selama token QR memakai nama yang sama, ia
  // tertimpa token sesi dan halaman /terima/:token selalu menjawab "Kode
  // penerimaan tidak dikenal" - penerimaan tidak akan pernah tercatat.
  for (const nama of ['terimaDetail', 'unggahTtd', 'unggahFotoBarisToken', 'terima']) {
    const badan = badanMetode(nama);
    assert.ok(badan, 'metode ' + nama + ' tidak ditemukan');
    assert.match(badan, /\{\s*tokenTerima\b/, nama + ' harus mengirim field tokenTerima');
    // `token:` sebagai KEY tidak boleh ada. Parameter fungsi bernama `token`
    // juga ditolak, karena pemanggil akan mengira fieldnya `token`.
    assert.doesNotMatch(
      badan,
      /(^|[^A-Za-z0-9_])token\s*:/,
      nama + ' tidak boleh mengirim key `token` (itu milik token sesi)',
    );
    assert.doesNotMatch(badan, /\borderId\b/, nama + ' tidak boleh mengirim orderId');
  }
});

tes('terima mengirim `baris` dan unggahTtd mengirim `peran` serta `nama`', () => {
  const terima = badanMetode('terima');
  assert.match(terima, /callApi\('terima',\s*\{[^}]*\bbaris\b/, 'terima harus mengirim baris');

  const ttd = badanMetode('unggahTtd');
  for (const f of ['peran', 'nama', 'dataUrl']) {
    assert.match(ttd, new RegExp('\\b' + f + '\\b'), 'unggahTtd harus mengirim ' + f);
  }
});

tes('batal dokumen mengirim `alasan`', () => {
  const badan = badanMetode('batalDokumen');
  assert.ok(badan, 'metode batalDokumen tidak ditemukan');
  assert.match(badan, /callApi\('batalDokumen',\s*\{[^}]*alasan/);
});

tes('buka gembok mengirim `ke` dan `alasan`', () => {
  const badan = badanMetode('bukaGembok');
  assert.ok(badan, 'metode bukaGembok tidak ditemukan');
  assert.match(badan, /\bke\b/, 'harus mengirim status tujuan');
  assert.match(badan, /\balasan\b/, 'harus mengirim alasan');
});

tes('setiap tindakan pengubah status membersihkan cache daftar', () => {
  // Tanpa ini, layar menampilkan order di tab lama setelah dipindahkan, dan
  // petugas menekan tombol yang sudah tidak berlaku (409 yang membingungkan).
  for (const nama of [
    'mulaiStok',
    'simpanLaporan',
    'review',
    'setujuiRevisi',
    'siapkan',
    'cekChecker',
    'terbitkan',
    'batalDokumen',
    'bukaGembok',
    // Fase 5: semuanya mengubah status atau stok, jadi daftar dan detail yang
    // masih memuat keadaan lama harus dibuang.
    'putuskanSelisih',
    'koreksiStok',
    'putuskanKoreksiStok',
    'selesaikan',
    'bukaKembali',
    'putuskanBukaKembali',
  ]) {
    const badan = badanMetode(nama);
    assert.ok(badan, 'metode ' + nama + ' tidak ditemukan');
    assert.match(badan, /bersihkanCachePengiriman\(\)/, nama + ' harus membersihkan cache');
  }
});

tes('keputusan selisih mengirim `cekId`, `keputusan`, dan `alasan`', () => {
  const badan = badanMetode('putuskanSelisih');
  assert.ok(badan, 'metode putuskanSelisih tidak ditemukan');
  for (const f of ['cekId', 'keputusan', 'alasan']) {
    assert.match(badan, new RegExp('\\b' + f + '\\b'), 'harus mengirim ' + f);
  }
  // `orderId` ikut dikirim, tetapi yang menentukan barisnya adalah `cekId`:
  // satu order bisa punya beberapa baris pemeriksaan penerimaan.
  assert.match(badan, /\borderId\b/);
});

tes('koreksi stok mengirim `baris`, keputusannya mengirim `setuju` boolean', () => {
  const ajukan = badanMetode('koreksiStok');
  assert.ok(ajukan, 'metode koreksiStok tidak ditemukan');
  assert.match(ajukan, /callApi\('koreksiStok',\s*\{[^}]*\bbaris\b/, 'harus mengirim baris');

  const putuskan = badanMetode('putuskanKoreksiStok');
  assert.ok(putuskan, 'metode putuskanKoreksiStok tidak ditemukan');
  // `setuju` WAJIB boolean di API. Kalau web mengirim string 'true', server
  // menolak 400 dan admin melihat pesan tentang field, bukan tentang stoknya.
  assert.match(putuskan, /setuju:\s*boolean/, 'parameter setuju harus boolean');
  assert.match(putuskan, /\bcatatan\b/, 'harus mengirim catatan');
});

tes('buka kembali mengirim `alasan` dan keputusannya mengirim `setuju`', () => {
  const ajukan = badanMetode('bukaKembali');
  assert.ok(ajukan, 'metode bukaKembali tidak ditemukan');
  assert.match(ajukan, /\balasan\b/, 'harus mengirim alasan');

  const putuskan = badanMetode('putuskanBukaKembali');
  assert.ok(putuskan, 'metode putuskanBukaKembali tidak ditemukan');
  assert.match(putuskan, /\bpengajuanId\b/, 'harus mengirim pengajuanId');
  assert.match(putuskan, /setuju:\s*boolean/, 'parameter setuju harus boolean');
});

tes('layar detail benar-benar memakai setiap aksi fase 5', () => {
  // Metode yang ada di api.ts tetapi tidak dipanggil layar mana pun adalah
  // fitur yang tidak bisa dipakai: admin memutuskan selisih hanya lewat
  // database. Tes ini memastikan tombolnya benar-benar terpasang.
  const detail = readFileSync(resolve(here, '../src/pages/PengirimanDetail.tsx'), 'utf8');
  for (const metode of [
    'putuskanSelisih',
    'koreksiStok',
    'putuskanKoreksiStok',
    'selesaikan',
    'bukaKembali',
    'putuskanBukaKembali',
  ]) {
    assert.match(
      detail,
      new RegExp('apiPengiriman\\.' + metode + '\\('),
      'PengirimanDetail tidak memanggil apiPengiriman.' + metode
    );
  }

  // Detail harus membaca data yang menahan penyelesaian, bukan hanya menampilkan
  // tombolnya: tanpa ini tombol "Selesaikan" gagal tanpa sebab yang terlihat.
  assert.match(detail, /koreksiStok: BarisKoreksi\[\]/, 'detail harus menerima koreksiStok');
  assert.match(detail, /bukaKembali: BarisBukaKembali\[\]/, 'detail harus menerima bukaKembali');
  assert.match(detail, /c\.keputusan/, 'layar harus membaca keputusan selisih per baris');
});

tes('tidak ada jalur tulis status di luar transisiStatus', () => {
  // `PATCH /orders/:id/status` dulu jalur kedua untuk satu peristiwa bisnis:
  // admin menekan "Setujui" di tab lama dan order melompat dari PENDING ke
  // APPROVED tanpa STOCK_CHECK, REVIEW, dokumen, maupun pemeriksaan checker -
  // dan tanpa satu pun baris order_kejadian. Cacat ini tidak menimbulkan error,
  // jadi hanya tes yang bisa menjaganya.
  //
  // Yang diperiksa di sisi web: metode `updateStatus` dan aksinya harus HILANG.
  // Selama masih ada, cepat atau lambat ada layar yang memakainya kembali.
  assert.doesNotMatch(
    apiTs,
    /updateStatus\s*\(/,
    'api.ts tidak boleh lagi punya metode updateStatus',
  );
  assert.doesNotMatch(
    apiTs,
    /callApi\('updateStatus'/,
    'api.ts tidak boleh lagi memanggil aksi updateStatus',
  );

  // Panel lama harus mengarahkan ke rantai, bukan menulis status.
  //
  // Komentar DIBUANG lebih dulu: komentar penjelas di berkas ini menyebut nama
  // `orders.updateStatus` justru untuk menerangkan bahwa ia sudah dihapus, dan
  // tanpa penyaringan itu tes melaporkan pelanggaran yang tidak ada di kode.
  const buangKomentar = (teks) =>
    teks
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join('\n');
  const tabLama = buangKomentar(
    readFileSync(resolve(akar, 'src/components/dashboard/tab-lama.tsx'), 'utf8'),
  );
  assert.doesNotMatch(
    tabLama,
    /orders\.updateStatus/,
    'tab-lama tidak boleh memanggil orders.updateStatus',
  );
  assert.match(
    tabLama,
    /navigate\('\/pengiriman\//,
    'tab-lama harus mengarahkan ke /pengiriman/:orderId',
  );
  // "Kirim Email" di EditModal dulu memaksa status APPROVED/REJECTED. Field
  // `kirimEmail` boleh tetap ada - sekarang artinya hanya "kirim notifikasi
  // perubahan item" - tetapi layar TIDAK boleh lagi menghitung status darinya.
  // Penjaga sebenarnya ada di sisi API (tes di atas: /edit tidak menulis
  // orders.status); tes ini menjaga sisi layar supaya tidak menampilkan janji
  // palsu "Approve & Kirim" kepada petugas.
  assert.doesNotMatch(
    tabLama,
    /statusNow/,
    'layar tidak boleh lagi menghitung status pesanan dari jumlah item',
  );
  assert.doesNotMatch(
    tabLama,
    /Approve & Kirim/,
    'tombol tidak boleh menjanjikan persetujuan - persetujuan hanya di rantai',
  );
});

// Kontrak sisi API hanya bisa diperiksa kalau repo API ada di mesin ini.
// Dicari di beberapa lokasi lazim supaya tes ini tetap berjalan tanpa
// konfigurasi tambahan, tetapi kalau tidak ditemukan sama sekali hasilnya
// DIPERINGATKAN KERAS - bukan dilewati diam-diam. Tes kontrak yang diam-diam
// tidak memeriksa apa pun lebih berbahaya daripada tidak ada tes.
const KANDIDAT_API = [
  resolve(akar, '../gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../Documents/gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../../Documents/gudanghub-api/src/routes/pengiriman.js'),
  resolve(akar, '../../gudanghub-api/src/routes/pengiriman.js'),
];
const adaApi = KANDIDAT_API.find((p) => existsSync(p)) || null;

if (adaApi) {
  console.log('\nsisi API (repo gudanghub-api ditemukan)');
  const apiJs = readFileSync(adaApi, 'utf8');

  tes('API review membaca `body.keputusan`', () => {
    assert.match(apiJs, /validasiKeputusan\(\s*body\.keputusan/);
  });
  tes('API laporan-picker membaca `body.baris`', () => {
    // Penulisan laporan dipusatkan di simpanLaporanPicker() supaya jalur Picker
    // lama dan endpoint rantai baru tidak bisa menyimpang lagi. Yang diperiksa:
    // endpoint benar-benar meneruskan `body.baris` ke fungsi itu - bukan
    // memanggilnya tanpa data, atau membaca nama field lain.
    assert.match(
      apiJs,
      /simpanLaporanPicker\(\s*sql,\s*\{[^}]*baris:\s*body\.baris/,
      'rute laporan-picker harus meneruskan body.baris ke simpanLaporanPicker',
    );
    // Fungsi bersama itu sendiri tetap wajib memvalidasi lewat validasiLaporan.
    assert.match(
      apiJs,
      /validasiLaporan\(\s*baris\s*,/,
      'simpanLaporanPicker harus memvalidasi baris lewat validasiLaporan',
    );
  });
  tes('API cek-checker membaca `body.baris` dan `body.lembarId`', () => {
    // Sejak pemeriksaan terikat pada SATU LEMBAR (Opsi A), rute ini wajib
    // menerima dua hal: kertas mana yang diperiksa, dan baris apa saja yang
    // diperiksa. Tanpa `lembarId`, server tidak tahu kertas mana yang harus
    // ditandai lengkap - dan checker bisa "menyelesaikan" kertas yang belum
    // pernah ia lihat.
    assert.match(apiJs, /validasiCekLembar\(\s*body\.baris/, 'baris pemeriksaan harus lewat validasiCekLembar');
    assert.match(apiJs, /body\.lembarId/, 'rute cek-checker harus membaca body.lembarId');
    // Kendali negatif: validator lama (satu order) tidak boleh dipakai lagi di
    // rute ini. Kalau dipakai, 40 baris satu order akan diterima untuk satu
    // kertas, dan kertas lain ikut tertandai selesai.
    assert.ok(
      !/validasiCek\(\s*body\.baris/.test(apiJs),
      'rute pemeriksaan masih memakai validasiCek tingkat order',
    );
  });
  tes('API terbitkan membaca truk, plat, supir, jumlahKoli', () => {
    for (const f of ['truk', 'plat', 'supir']) {
      assert.match(apiJs, new RegExp('body\\.' + f), 'API harus membaca body.' + f);
    }
    assert.match(apiJs, /body\.jumlahKoli/);
  });
  tes('API batal-dokumen dan buka-gembok membaca `body.alasan`', () => {
    assert.match(apiJs, /validasiBatalDokumen\(body\.alasan\)/);
    assert.match(apiJs, /validasiBukaGembok\(body\.alasan\)/);
  });

  // ── Daftar mode tampilan dan id aksi: DUA SALINAN lintas repo ──
  //
  // `AKSI_SAH` dan `MODE_TAMPIL` ada di API (`src/routes/tampilan.js`) DAN di
  // web (`src/lib/tampilan.ts`). Itu dua salinan untuk satu kebenaran, dan dua
  // salinan cepat menyimpang - persis kelas cacat yang berulang di proyek ini.
  //
  // Akibat menyimpangnya nyata: web menampilkan tombol untuk aksi yang ditolak
  // server (tombol yang selalu gagal), atau server menerima id yang tidak
  // pernah bisa dikirim layar (aturan yang tidak menjaga apa pun). Tidak satu
  // pun menimbulkan galat build.
  //
  // Karena itu daftarnya dibandingkan PERSIS, termasuk urutannya: urutan di
  // API adalah urutan dasar tombol, jadi urutan yang berbeda berarti tombol
  // berpindah tempat setiap kali halaman dimuat ulang.
  const KANDIDAT_TAMPILAN = [
    resolve(akar, '../gudanghub-api/src/routes/tampilan.js'),
    resolve(akar, '../Documents/gudanghub-api/src/routes/tampilan.js'),
    resolve(akar, '../../Documents/gudanghub-api/src/routes/tampilan.js'),
    resolve(akar, '../../gudanghub-api/src/routes/tampilan.js'),
  ];
  const adaTampilan = KANDIDAT_TAMPILAN.find((p) => existsSync(p)) || null;

  /**
   * Badan satu ekspor larik, dari `[` pembuka sampai `]` penutup yang
   * berpasangan.
   *
   * Pencarian `[` dimulai SESUDAH tanda `=`: anotasi tipe di TypeScript juga
   * memuat `[]` (`readonly DefinisiAksi[]`), dan mengambil `[` pertama akan
   * membaca anotasi tipe sebagai nilai - hasilnya larik kosong yang membuat
   * perbandingan "sama" secara hampa.
   */
  const blokLarik = (teks, nama) => {
    const mulai = teks.indexOf('export const ' + nama);
    assert.ok(mulai >= 0, 'ekspor `' + nama + '` tidak ditemukan');
    const samadengan = teks.indexOf('=', mulai);
    assert.ok(samadengan >= 0, 'nilai `' + nama + '` tidak ditemukan');
    const buka = teks.indexOf('[', samadengan);
    assert.ok(buka >= 0, 'larik `' + nama + '` tidak ditemukan');
    let dalam = 0;
    for (let i = buka; i < teks.length; i++) {
      if (teks[i] === '[') dalam++;
      else if (teks[i] === ']') {
        dalam--;
        if (dalam === 0) return teks.slice(buka + 1, i);
      }
    }
    throw new Error('larik `' + nama + '` tidak tertutup');
  };

  /** Semua string ber-kutip-tunggal di dalam sebuah potongan teks. */
  const stringDi = (potongan) => [...potongan.matchAll(/'([^']*)'/g)].map((x) => x[1]);

  /** Semua nilai `id: '...'` di dalam sebuah potongan teks. */
  const idDi = (potongan) => [...potongan.matchAll(/\bid:\s*'([^']*)'/g)].map((x) => x[1]);

  if (adaTampilan) {
    const tampilanJs = readFileSync(adaTampilan, 'utf8');
    const tampilanTs = readFileSync(resolve(akar, 'src/lib/tampilan.ts'), 'utf8');

    tes('AKSI_SAH web sama PERSIS dengan API, termasuk urutannya', () => {
      const diApi = stringDi(blokLarik(tampilanJs, 'AKSI_SAH'));
      const diWeb = idDi(blokLarik(tampilanTs, 'AKSI_SAH'));
      // Kendali positif: kedua sisi benar-benar terbaca. Tanpa ini, dua larik
      // kosong akan "sama" dan tesnya lolos secara hampa.
      assert.ok(diApi.length >= 10, 'AKSI_SAH API terbaca ' + diApi.length + ' id');
      assert.ok(diWeb.length >= 10, 'AKSI_SAH web terbaca ' + diWeb.length + ' id');
      const hanyaApi = diApi.filter((a) => !diWeb.includes(a));
      const hanyaWeb = diWeb.filter((a) => !diApi.includes(a));
      assert.deepEqual(
        { hanyaApi, hanyaWeb },
        { hanyaApi: [], hanyaWeb: [] },
        'daftar aksi menyimpang antara API dan web',
      );
      assert.deepEqual(diWeb, diApi, 'urutan aksi berbeda antara API dan web');
    });

    tes('MODE_TAMPIL web sama PERSIS dengan API, termasuk urutannya', () => {
      const diApi = stringDi(blokLarik(tampilanJs, 'MODE_TAMPIL'));
      const diWeb = idDi(blokLarik(tampilanTs, 'MODE_TAMPIL'));
      assert.ok(diApi.length >= 5, 'MODE_TAMPIL API terbaca ' + diApi.length + ' mode');
      assert.ok(diWeb.length >= 5, 'MODE_TAMPIL web terbaca ' + diWeb.length + ' mode');
      assert.deepEqual(diWeb, diApi, 'daftar mode menyimpang antara API dan web');
    });

    tes('aksi WAJIB sama PERSIS antara API dan web', () => {
      const diApi = stringDi(blokLarik(tampilanJs, 'AKSI_WAJIB'));
      assert.deepEqual([...diApi].sort(), ['periksa', 'putuskan'], 'AKSI_WAJIB API: ' + diApi);

      // Sisi web TIDAK menyimpan larik id wajib: ia menurunkannya dari penanda
      // `wajib: true` pada tiap aksi. Membaca larik literal di sini akan
      // "berhasil" dengan larik kosong dan membandingkan dua hal kosong. Yang
      // dibaca harus sumber turunannya, supaya aksi yang ditandai wajib di web
      // tetapi tidak di API benar-benar tertangkap.
      const blokAksi = blokLarik(tampilanTs, 'AKSI_SAH');
      assert.match(
        tampilanTs,
        /ID_AKSI_WAJIB[^=]*=\s*AKSI_SAH\.filter\(\(a\) => a\.wajib\)/,
        'ID_AKSI_WAJIB web tidak lagi diturunkan dari `wajib: true`',
      );
      const wajibWeb = [...blokAksi.matchAll(/\{[^{}]*\bid:\s*'([^']*)'[^{}]*\bwajib:\s*true[^{}]*\}/g)].map(
        (m) => m[1],
      );
      assert.deepEqual(
        [...wajibWeb].sort(),
        [...diApi].sort(),
        'aksi wajib menyimpang: web ' + JSON.stringify(wajibWeb) + ', API ' + JSON.stringify(diApi),
      );
    });

    tes('kunci urut dan arah sama PERSIS antara API dan web', () => {
      const urutApi = stringDi(blokLarik(tampilanJs, 'URUT_SAH'));
      const urutWeb = stringDi(blokLarik(tampilanTs, 'KUNCI_URUT_SAH'));
      const arahApi = stringDi(blokLarik(tampilanJs, 'ARAH_SAH'));
      const arahWeb = stringDi(blokLarik(tampilanTs, 'ARAH_URUT_SAH'));
      assert.ok(urutApi.length > 0 && arahApi.length > 0, 'daftar urut/arah API kosong');
      assert.deepEqual(urutWeb, urutApi, 'kunci urut menyimpang');
      assert.deepEqual(arahWeb, arahApi, 'arah urut menyimpang');
    });

    tes('setiap id aksi di AKSI_SAH punya peran dan status di web', () => {
      // Sisi web menyimpan `status`/`roles` per aksi; sisi API tidak. Aksi yang
      // lupa diberi peran tidak akan pernah muncul untuk siapa pun - tombol yang
      // hilang tanpa pesan, bukan galat.
      const blok = blokLarik(tampilanTs, 'AKSI_SAH');
      const objek = blok.split('{').slice(1);
      assert.ok(objek.length >= 10, 'objek aksi web terbaca ' + objek.length);
      for (const o of objek) {
        const id = /\bid:\s*'([^']*)'/.exec(o);
        if (!id) continue;
        assert.match(o, /\bstatus:\s*\[[^\]]+\]/, 'aksi ' + id[1] + ' tidak punya status');
        assert.match(o, /\broles:\s*\[[^\]]+\]/, 'aksi ' + id[1] + ' tidak punya peran');
      }
    });
  } else {
    console.log('\nsisi daftar tampilan TIDAK DIPERIKSA: src/routes/tampilan.js tidak ditemukan.');
  }

  // ── Jalur tulis status kedua di app.js harus tetap tertutup ──
  const KANDIDAT_APP = [
    resolve(akar, '../gudanghub-api/src/app.js'),
    resolve(akar, '../Documents/gudanghub-api/src/app.js'),
    resolve(akar, '../../Documents/gudanghub-api/src/app.js'),
    resolve(akar, '../../gudanghub-api/src/app.js'),
  ];
  const adaApp = KANDIDAT_APP.find((p) => existsSync(p)) || null;
  if (adaApp) {
    const appJs = readFileSync(adaApp, 'utf8');

    tes('PATCH /orders/:id/status tidak lagi menulis orders.status', () => {
      const mulai = appJs.indexOf("app.patch('/orders/:id/status'");
      assert.ok(mulai >= 0, 'rute PATCH /orders/:id/status tidak ditemukan');
      // Potong sampai rute berikutnya, bukan sampai akhir berkas: kalau tidak,
      // pemeriksaan ini ikut membaca rute lain dan hasilnya menyesatkan.
      const sisa = appJs.slice(mulai);
      const berikut = sisa.indexOf('\napp.');
      const blok = berikut === -1 ? sisa : sisa.slice(0, berikut);
      assert.doesNotMatch(
        blok,
        /UPDATE orders SET status/,
        'rute status tidak boleh menulis orders.status - itu jalur kedua yang melewati rantai',
      );
      assert.match(blok, /410/, 'rute status harus menjawab 410 Gone');
    });

    tes('edit order tidak lagi menulis orders.status', () => {
      const mulai = appJs.indexOf("app.post('/orders/:id/edit'");
      assert.ok(mulai >= 0, "rute POST /orders/:id/edit tidak ditemukan");
      const sisa = appJs.slice(mulai);
      const berikut = sisa.indexOf('\napp.');
      const blok = berikut === -1 ? sisa : sisa.slice(0, berikut);
      assert.doesNotMatch(
        blok,
        /UPDATE orders SET status/,
        'edit order tidak boleh menulis status: persetujuan hanya lewat transisiStatus',
      );
      assert.doesNotMatch(
        blok,
        /newStatus/,
        'edit order tidak boleh lagi menghitung status header',
      );
    });
  } else {
    console.log('\nsisi app.js TIDAK DIPERIKSA: gudanghub-api/src/app.js tidak ditemukan.');
  }
} else {
  console.log('\nsisi API TIDAK DIPERIKSA: repo gudanghub-api tidak ditemukan.');
  console.log('Dicari di:');
  for (const p of KANDIDAT_API) console.log('  ' + p);
  console.log('Kontrak nama field hanya diuji dari sisi web.');
}

// ── Kontrak Worker: setiap aksi yang dipanggil web harus punya `case` ────
//
// Kenapa diuji: kalau web memanggil aksi yang lupa ditambahkan ke Worker,
// jawabannya adalah "Action tidak dikenal" - pesan yang terlihat seperti
// kesalahan pengguna, bukan kesalahan pemasangan. Fitur yang sudah selesai di
// API dan web menjadi tidak bisa dipakai sama sekali di produksi, tanpa satu
// pun error saat build.
const KANDIDAT_WORKER = [
  resolve(akar, '../cf-workers/gudanghub-proxy/worker.js'),
  resolve(akar, '../Documents/cf-workers/gudanghub-proxy/worker.js'),
  resolve(akar, '../../Documents/cf-workers/gudanghub-proxy/worker.js'),
];
const adaWorker = KANDIDAT_WORKER.find((p) => existsSync(p)) || null;

if (adaWorker) {
  console.log('\nsisi Worker (gudanghub-proxy ditemukan)');
  const workerJs = readFileSync(adaWorker, 'utf8');

  // Semua aksi yang mungkin dikirim web.
  const aksiWeb = [...apiTs.matchAll(/callApi\('([A-Za-z]+)'/g)].map((m) => m[1]);
  const unik = [...new Set(aksiWeb)];

  // Semua label `case "..."` di Worker.
  const caseWorker = new Set([...workerJs.matchAll(/case\s+"([A-Za-z]+)"\s*:/g)].map((m) => m[1]));

  tes('ada aksi yang terbaca dari api.ts', () => {
    assert.ok(unik.length >= 20, 'hanya terbaca ' + unik.length + ' aksi, pola callApi berubah?');
  });

  tes('Worker membaca `tokenTerima` untuk aksi penerimaan, bukan `token`', () => {
    // Sisi lain kontrak yang sama dengan tes `tokenTerima` di api.ts. Kalau
    // Worker membaca `P.token`, ia membaca token SESI - bukan token QR - dan
    // seluruh jalur penerimaan cabang mati tanpa pesan yang jelas.
    const mulai = workerJs.indexOf('case "terimaDetail"');
    assert.ok(mulai > 0, 'blok case terimaDetail tidak ditemukan');
    const sesudah = workerJs.indexOf('\n    // ── ', mulai);
    const blok = workerJs.slice(mulai, sesudah > mulai ? sesudah : mulai + 1200);
    assert.match(blok, /P\.tokenTerima/, 'Worker harus membaca P.tokenTerima');
    assert.doesNotMatch(blok, /P\.token\b/, 'Worker tidak boleh membaca P.token untuk token QR');
    // Field token QR juga tidak boleh diteruskan ke body permintaan backend:
    // backend membacanya dari URL, dan body yang memuat token berarti token
    // ikut tercatat di log.
    assert.match(
      blok,
      /k === "tokenTerima"/,
      'token QR harus dibuang dari body sebelum diteruskan ke backend',
    );
  });

  tes('setiap aksi web punya case di Worker', () => {
    const hilang = unik.filter((a) => !caseWorker.has(a));
    assert.deepEqual(
      hilang,
      [],
      'aksi ini dipanggil web tetapi tidak ditangani Worker: ' + hilang.join(', ')
    );
  });

  tes('setiap aksi pengiriman punya case di Worker', () => {
    const aksiKirim = [
      'getPengiriman',
      'getPengirimanDetail',
      'getPengirimanTimeline',
      'getLaporanPicker',
      'mulaiStok',
      'laporanPicker',
      'reviewPengiriman',
      'setujuiRevisi',
      'siapkanPengiriman',
      'cekChecker',
      'terbitkanDokumen',
      'batalDokumen',
      'bukaGembok',
      'unggahFoto',
      'berangkat',
      'unggahFotoBaris',
      'terimaDetail',
      'unggahTtd',
      'unggahFotoBarisToken',
      'terima',
      'putuskanSelisih',
      'koreksiStok',
      'putuskanKoreksiStok',
      'selesaikanPengiriman',
      'bukaKembali',
      'putuskanBukaKembali',
    ];
    const hilang = aksiKirim.filter((a) => !caseWorker.has(a));
    assert.deepEqual(hilang, [], 'aksi pengiriman tidak ditangani Worker: ' + hilang.join(', '));
  });

  tes('setiap aksi pengubah status pengiriman dipetakan ke path REST', () => {
    // Kalau aksi ada di `case` tetapi tidak ada di PATH_AKSI, Worker akan
    // memanggil `/pengiriman/<id>/undefined` - 404 yang menyamar sebagai
    // "order tidak ditemukan".
    const blok = workerJs.slice(workerJs.indexOf('const PATH_AKSI'));
    const isi = blok.slice(0, blok.indexOf('};'));
    for (const a of [
      'mulaiStok',
      'laporanPicker',
      'reviewPengiriman',
      'setujuiRevisi',
      'siapkanPengiriman',
      'cekChecker',
      'terbitkanDokumen',
      'batalDokumen',
      'bukaGembok',
      'unggahFoto',
      'berangkat',
    ]) {
      assert.match(isi, new RegExp('\\b' + a + '\\s*:'), a + ' tidak ada di PATH_AKSI');
    }
    assert.doesNotMatch(isi, /undefined/, 'PATH_AKSI tidak boleh berisi undefined');
  });

  tes('aksi penerimaan cabang memakai jalur token, bukan orderId', () => {
    // Cabang hanya memegang token dari QR; ia tidak tahu orderId. Kalau ketiga
    // aksi ini dipetakan lewat PATH_AKSI (yang menyisipkan orderId), jalurnya
    // menjadi /pengiriman//terima/... dan setiap penerimaan gagal 404.
    //
    // Batas potongnya adalah penanda bagian berikutnya (`// ── `), bukan teks
    // bebas: memakai penanda bagian membuat pemeriksaan ini tetap tepat saat
    // aksi lain ditambahkan sesudah blok penerimaan.
    const mulai = workerJs.indexOf('case "terimaDetail"');
    assert.ok(mulai >= 0, 'blok aksi penerimaan tidak ditemukan di Worker');
    const sesudah = workerJs.indexOf('\n    // ── ', mulai);
    assert.ok(sesudah > mulai, 'penanda bagian setelah penerimaan tidak ditemukan');
    const isi = workerJs.slice(mulai, sesudah);

    assert.match(isi, /\/pengiriman\/terima\//, 'harus memakai jalur /pengiriman/terima/:token');
    assert.doesNotMatch(
      isi,
      /PATH_AKSI/,
      'penerimaan tidak boleh lewat PATH_AKSI yang menyisipkan orderId'
    );
    assert.match(isi, /encodeURIComponent\(String\(P\.token/, 'token harus di-encode');
    assert.match(isi, /status === 404/, '404 harus diteruskan sebagai kode yang jujur');
    assert.match(isi, /status === 410/, '410 (kedaluwarsa/sudah dipakai) harus diteruskan');
  });

  tes('aksi fase 5 memakai jalur REST yang benar di Worker', () => {
    // Kelima aksi ini punya segmen di TENGAH jalur (`/selisih/:id/putuskan`),
    // jadi tidak bisa lewat PATH_AKSI. Kalau salah satu lupa dipetakan, admin
    // memutuskan selisih dan Worker memanggil `/pengiriman/<id>/undefined`.
    const mulai = workerJs.indexOf('case "putuskanSelisih"');
    assert.ok(mulai >= 0, 'blok aksi fase 5 tidak ditemukan di Worker');
    const sesudah = workerJs.indexOf('\n    // ── ', mulai);
    assert.ok(sesudah > mulai, 'penanda bagian setelah fase 5 tidak ditemukan');
    const isi = workerJs.slice(mulai, sesudah);

    for (const [aksi, jalur] of [
      ['putuskanSelisih', '"/selisih/"'],
      ['koreksiStok', '"/koreksi-stok"'],
      ['putuskanKoreksiStok', '"/koreksi-stok/"'],
      ['selesaikanPengiriman', '"/selesaikan"'],
      ['bukaKembali', '"/buka-kembali"'],
      ['putuskanBukaKembali', '"/buka-kembali/"'],
    ]) {
      assert.match(isi, new RegExp('case "' + aksi + '"'), aksi + ' harus punya case');
      assert.ok(isi.includes(jalur), aksi + ' harus memanggil jalur ' + jalur);
    }

    // `setuju` harus boolean dari web, jadi Worker tidak boleh mengubahnya
    // menjadi string - API menolak 400 bila tipenya salah.
    assert.doesNotMatch(isi, /setuju:\s*String\(/, 'setuju tidak boleh diubah menjadi string');
  });

  tes('jalur berkas internal dijaga kunci, bukan terbuka', () => {
    // Endpoint /arsip bisa dijangkau siapa pun yang tahu URL Worker. Tanpa
    // pemeriksaan X-Catalog-Sync, siapa pun bisa menulis ke bucket produksi.
    assert.match(workerJs, /case "arsip":/, 'aksi arsip harus ada');
    assert.match(
      workerJs,
      /case "arsip":\s*\{[\s\S]{0,200}?kunciInternalCocok\(env, request\)/,
      'arsip wajib memeriksa kunci internal'
    );
    assert.match(workerJs, /function kunciInternalCocok/, 'harus ada pemeriksa kunci');
    // Perbandingan harus waktu-tetap, bukan ===, supaya kunci tidak bisa
    // ditebak lewat perbedaan waktu jawaban.
    assert.doesNotMatch(
      workerJs,
      /dikirim\s*===\s*diharapkan|diharapkan\s*===\s*dikirim/,
      'perbandingan kunci tidak boleh memakai ==='
    );
  });

  tes('prefix berkas dibatasi daftar putih', () => {
    // Tanpa batas prefix, jalur ini bisa dipakai menimpa gambar produk.
    assert.match(workerJs, /PREFIX_BERKAS\s*=\s*\[[^\]]*"pengiriman\/"/);
    assert.match(workerJs, /PREFIX_BERKAS\.some/);
    assert.match(workerJs, /indexOf\("\.\."\)/, 'harus menolak key yang memuat titik-titik');
  });

  tes('batas ukuran berkas konsisten dengan kompresi web', () => {
    assert.match(workerJs, /BATAS_BERKAS\s*=\s*400\s*\*\s*1024/);
  });

  tes('runAction menerima request, karena jalur berkas memeriksa headernya', () => {
    // Tanpa ini, `kunciInternalCocok(env, request)` melempar ReferenceError dan
    // Worker menjawab 500 HTML. Gejalanya: "berkas gagal disimpan" tanpa sebab
    // yang jelas, padahal akarnya variabel yang tidak pernah diteruskan.
    assert.match(
      workerJs,
      /async function runAction\([^)]*request\)/,
      'runAction harus menerima request'
    );
    // Semua pemanggil harus meneruskannya.
    const pemanggil = [...workerJs.matchAll(/runAction\(([^)]*)\)/g)]
      .map((m) => m[1])
      .filter((a) => !a.startsWith('action, payload, env, ctx, request'));
    assert.deepEqual(pemanggil, [], 'semua pemanggil runAction harus meneruskan request');
  });

  tes('Worker menerima payload JSON, bukan hanya FormData', () => {
    // Backend memanggil Worker dengan JSON. Kalau hanya FormData yang dibaca,
    // payload sampai kosong dan endpoint menolak dengan pesan yang menyalahkan
    // isi ("Lokasi berkas tidak diizinkan") padahal bentuknya yang tidak cocok.
    assert.match(
      workerJs,
      /content-type[\s\S]{0,120}application\/json[\s\S]{0,200}request\.text\(\)/,
      'harus membaca body JSON'
    );
    // Bentuk `{ payload: {...} }` juga harus diterima.
    assert.match(workerJs, /payload\.payload/, 'harus menerima payload terbungkus');
  });
} else {
  console.log('\nsisi Worker TIDAK DIPERIKSA: gudanghub-proxy tidak ditemukan.');
  for (const p of KANDIDAT_WORKER) console.log('  ' + p);
}

console.log('');
if (process.exitCode) console.error('ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
