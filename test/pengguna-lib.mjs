// test/pengguna-lib.mjs
//
// Tes perilaku `src/lib/pengguna.ts`. Halaman Kelola User mengelola AKUN: kesalahan
// di sini tidak menimbulkan error, ia membuat orang tidak bisa login atau
// menyimpan user dengan cabang yang salah. Hanya nilai kembalian fungsi yang bisa
// membedakannya.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const akar = resolve(here, '..');
const berkasModul = process.env.PENGGUNA_MODUL || resolve(akar, 'src/lib/pengguna.ts');
const m = await loadTsModule(berkasModul, 'pengguna.mjs');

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

console.log('\nKEADAAN DAFTAR');

tes('belum ada isi dan masih memuat -> memuat', () => {
  assert.equal(m.keadaanDaftar(true, '', 0), 'memuat');
});

tes('daftar sudah tampil -> siap, walau sedang menyegarkan', () => {
  // Mengganti daftar dengan "Memuat…" setiap kali admin menyimpan sesuatu
  // membuat layar berkedip dan posisi gulir hilang.
  assert.equal(m.keadaanDaftar(true, '', 5), 'siap');
});

tes('galat tanpa isi -> galat', () => {
  assert.equal(m.keadaanDaftar(false, 'jaringan putus', 0), 'galat');
});

tes('galat DI ATAS isi -> tetap siap', () => {
  assert.equal(m.keadaanDaftar(false, 'jaringan putus', 3), 'siap');
});

tes('daftar kosong dari server yang sukses -> siap, bukan memuat selamanya', () => {
  assert.equal(m.keadaanDaftar(false, '', 0), 'siap');
});

tes('galat berisi spasi saja tidak dianggap galat', () => {
  assert.equal(m.keadaanDaftar(false, '   ', 0), 'siap');
});

tes('jumlah isi asing diperlakukan sebagai kosong', () => {
  assert.equal(m.keadaanDaftar(true, '', -2), 'memuat');
  assert.equal(m.keadaanDaftar(false, 'x', NaN), 'galat');
  // Nilai TRUTHY yang bukan angka adalah yang berbahaya: tanpa pemeriksaan
  // `Number.isFinite`, `'5' > 0` dan `Infinity > 0` bernilai benar sehingga
  // daftar yang belum pernah dimuat dianggap SIAP - skeleton tidak pernah
  // tampil dan layar diam tanpa penjelasan.
  assert.equal(m.keadaanDaftar(true, '', '5'), 'memuat');
  assert.equal(m.keadaanDaftar(true, '', Infinity), 'memuat');
  assert.equal(m.keadaanDaftar(true, '', {}), 'memuat');
});

console.log('\nPERAN DAN CABANG');

tes('hanya peran cabang yang wajib memilih satu cabang', () => {
  assert.equal(m.wajibCabang('cabang'), true);
  assert.equal(m.wajibCabang('admin'), false);
  assert.equal(m.wajibCabang('checker'), false);
  assert.equal(m.wajibCabang('picker'), false);
});

tes('hanya picker yang memakai daftar cabang akses', () => {
  assert.equal(m.wajibCabangAkses('picker'), true);
  assert.equal(m.wajibCabangAkses('cabang'), false);
  assert.equal(m.wajibCabangAkses('admin'), false);
});

tes('peran tak dikenal tidak diwajibkan apa pun', () => {
  // Nilai asing tidak boleh MENUNTUT field yang tidak berlaku: pesan galat yang
  // salah membuat admin mengisi hal yang tidak perlu.
  assert.equal(m.wajibCabang(''), false);
  assert.equal(m.wajibCabang('entah'), false);
  assert.equal(m.wajibCabangAkses('entah'), false);
});

console.log('\nVALIDASI FORMULIR USER');

tes('username dan nama wajib diisi', () => {
  assert.equal(m.alasanUserTidakSah({ username: '', nama: 'Budi', role: 'admin' }), 'Username dan nama wajib diisi.');
  assert.equal(m.alasanUserTidakSah({ username: 'budi', nama: '  ', role: 'admin' }), 'Username dan nama wajib diisi.');
  assert.equal(m.alasanUserTidakSah({ username: '  ', nama: '  ', role: 'admin' }), 'Username dan nama wajib diisi.');
});

tes('pesan username/nama didahulukan atas pesan cabang', () => {
  // Formulir yang belum diisi sama sekali tidak boleh dijawab "pilih cabang":
  // itu menyesatkan dan membuat admin mengisi field yang salah.
  assert.equal(m.alasanUserTidakSah({ username: '', nama: '', role: 'cabang', idCabang: '' }), 'Username dan nama wajib diisi.');
});

tes('peran cabang tanpa cabang ditolak', () => {
  assert.equal(
    m.alasanUserTidakSah({ username: 'budi', nama: 'Budi', role: 'cabang', idCabang: '' }),
    'Pilih cabang untuk role ini.',
  );
});

tes('peran cabang dengan cabang diterima', () => {
  assert.equal(m.alasanUserTidakSah({ username: 'budi', nama: 'Budi', role: 'cabang', idCabang: 'CB004' }), '');
});

tes('admin dan checker TIDAK dituntut memilih cabang', () => {
  // Menuntutnya membuat admin tidak bisa menyimpan akun admin baru.
  assert.equal(m.alasanUserTidakSah({ username: 'a', nama: 'A', role: 'admin', idCabang: '' }), '');
  assert.equal(m.alasanUserTidakSah({ username: 'c', nama: 'C', role: 'checker', idCabang: '' }), '');
});

tes('picker tanpa cabang akses ditolak', () => {
  assert.equal(
    m.alasanUserTidakSah({ username: 'p', nama: 'P', role: 'picker', cabangAkses: [] }),
    'Pilih minimal satu cabang untuk picker.',
  );
});

tes('picker dengan cabang akses kosong-isi ditolak', () => {
  // `['']` panjangnya 1 tetapi tidak menunjuk cabang mana pun; picker itu tidak
  // akan bisa melihat order apa pun.
  assert.equal(
    m.alasanUserTidakSah({ username: 'p', nama: 'P', role: 'picker', cabangAkses: ['', '  '] }),
    'Pilih minimal satu cabang untuk picker.',
  );
});

tes('picker dengan satu cabang sah diterima', () => {
  assert.equal(
    m.alasanUserTidakSah({ username: 'p', nama: 'P', role: 'picker', cabangAkses: ['CB004'] }),
    '',
  );
});

tes('picker TIDAK dituntut idCabang tunggal', () => {
  assert.equal(
    m.alasanUserTidakSah({ username: 'p', nama: 'P', role: 'picker', cabangAkses: ['CB004'], idCabang: '' }),
    '',
  );
});

console.log('\nVALIDASI FORMULIR CABANG');

tes('kode dan nama cabang wajib diisi', () => {
  assert.equal(m.alasanCabangTidakSah({ id: '', nama: 'Cabang' }), 'Kode dan nama cabang wajib diisi.');
  assert.equal(m.alasanCabangTidakSah({ id: 'CB009', nama: '  ' }), 'Kode dan nama cabang wajib diisi.');
});

tes('kode berisi spasi saja ditolak', () => {
  // Lolos pemeriksaan `!id` dan tersimpan sebagai cabang tanpa kode yang tidak
  // bisa dipilih siapa pun.
  assert.equal(m.alasanCabangTidakSah({ id: '   ', nama: 'Cabang' }), 'Kode dan nama cabang wajib diisi.');
});

tes('kode dan nama terisi diterima', () => {
  assert.equal(m.alasanCabangTidakSah({ id: 'CB009', nama: 'Cabang Sembilan' }), '');
});

console.log('\nAPAKAH CABANG SUDAH ADA');

tes('kode yang sama persis terdeteksi', () => {
  assert.equal(m.cabangSudahAda([{ id: 'CB004' }], 'CB004'), true);
});

tes('beda huruf besar-kecil tetap terdeteksi', () => {
  // Server memperlakukan `cb004` dan `CB004` sebagai cabang yang sama; halaman
  // yang peka huruf akan mengira sedang MENAMBAH lalu memanggil create.
  assert.equal(m.cabangSudahAda([{ id: 'CB004' }], 'cb004'), true);
  assert.equal(m.cabangSudahAda([{ id: 'cb004' }], 'CB004'), true);
});

tes('spasi di tepi tidak membuat kode dianggap baru', () => {
  assert.equal(m.cabangSudahAda([{ id: 'CB004' }], ' cb004 '), true);
});

tes('kode yang belum ada terdeteksi sebagai baru', () => {
  assert.equal(m.cabangSudahAda([{ id: 'CB004' }], 'CB005'), false);
});

tes('kode kosong TIDAK dianggap sudah ada', () => {
  // Kalau dianggap ada, formulir "Tambah Cabang" langsung berubah jadi "Edit
  // Cabang" sebelum admin mengetik apa pun.
  assert.equal(m.cabangSudahAda([{ id: '' }], ''), false);
  assert.equal(m.cabangSudahAda([{ id: 'CB004' }], '   '), false);
});

tes('daftar asing tidak melempar', () => {
  assert.equal(m.cabangSudahAda(null, 'CB004'), false);
  assert.equal(m.cabangSudahAda(undefined, 'CB004'), false);
  assert.equal(m.cabangSudahAda('x', 'CB004'), false);
});

console.log('\nKIRIMAN KE SERVER');

tes('id hanya disertakan bila mengubah user yang ada', () => {
  const baru = m.kirimanUser({ id: 0, username: 'a', nama: 'A', role: 'admin' });
  assert.equal('id' in baru, false);
  const ubah = m.kirimanUser({ id: 7, username: 'a', nama: 'A', role: 'admin' });
  assert.equal(ubah.id, 7);
});

tes('id asing tidak dikirim sebagai id', () => {
  // Mengirim `id: 0` membuat server memperlakukannya sebagai "user id 0".
  assert.equal('id' in m.kirimanUser({ id: 'abc', username: 'a', nama: 'A', role: 'admin' }), false);
  assert.equal('id' in m.kirimanUser({ id: -5, username: 'a', nama: 'A', role: 'admin' }), false);
  assert.equal('id' in m.kirimanUser({ id: null, username: 'a', nama: 'A', role: 'admin' }), false);
});

tes('idCabang dikosongkan untuk admin dan checker', () => {
  // Sisa pilihan sebelumnya ikut terkirim dan server menyimpannya.
  for (const role of ['admin', 'checker']) {
    const k = m.kirimanUser({ username: 'a', nama: 'A', role, idCabang: 'CB004' });
    assert.equal(k.idCabang, '', role + ' tidak boleh membawa idCabang');
  }
});

tes('idCabang dipertahankan untuk peran cabang', () => {
  const k = m.kirimanUser({ username: 'a', nama: 'A', role: 'cabang', idCabang: 'CB004' });
  assert.equal(k.idCabang, 'CB004');
});

tes('cabangAkses hanya dikirim untuk picker', () => {
  const admin = m.kirimanUser({ username: 'a', nama: 'A', role: 'admin', cabangAkses: ['CB004'] });
  assert.deepEqual(admin.cabangAkses, []);
  const picker = m.kirimanUser({ username: 'p', nama: 'P', role: 'picker', cabangAkses: [' CB004 ', ''] });
  assert.deepEqual(picker.cabangAkses, ['CB004']);
});

tes('username dan nama di-trim', () => {
  const k = m.kirimanUser({ username: '  budi ', nama: ' Budi  ', role: 'admin' });
  assert.equal(k.username, 'budi');
  assert.equal(k.nama, 'Budi');
});

tes('sandi kosong TIDAK dikirim', () => {
  // Mengirim string kosong membuat server menyimpan hash dari string kosong, dan
  // user itu tidak bisa login.
  assert.equal('password' in m.kirimanUser({ username: 'a', nama: 'A', role: 'admin', password: '   ' }), false);
  assert.equal('password' in m.kirimanUser({ username: 'a', nama: 'A', role: 'admin' }), false);
});

tes('sandi terisi dikirim', () => {
  assert.equal(m.kirimanUser({ username: 'a', nama: 'A', role: 'admin', password: ' rahasia ' }).password, 'rahasia');
});

tes('active hanya `false` yang dianggap nonaktif', () => {
  // `Boolean('false')` bernilai true; arah salahnya MENGAKTIFKAN akun yang
  // seharusnya dimatikan.
  assert.equal(m.kirimanUser({ username: 'a', nama: 'A', role: 'admin', active: false }).active, false);
  assert.equal(m.kirimanUser({ username: 'a', nama: 'A', role: 'admin', active: true }).active, true);
  assert.equal(m.kirimanUser({ username: 'a', nama: 'A', role: 'admin' }).active, true);
});

console.log('\nTOMBOL SIMPAN');

tes('tombol mati hanya saat menyimpan', () => {
  assert.equal(m.tombolSimpanMati(true), true);
  assert.equal(m.tombolSimpanMati(false), false);
});

tes('nilai asing tidak mematikan tombol', () => {
  assert.equal(m.tombolSimpanMati('false'), false);
  assert.equal(m.tombolSimpanMati(undefined), false);
});

console.log('\nPEMAKAIAN DI HALAMAN');

tes('UserManagement.tsx memakai aturan bersama, bukan menyalin logikanya', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/UserManagement.tsx'), 'utf8');
  for (const pola of [
    'const keadaanUser = keadaanDaftar(memuatUser, galatUser, daftar.length);',
    'const keadaanCabang = keadaanDaftar(memuatCabang, galatCabang, cabangs.length);',
    'const alasan = alasanUserTidakSah(uForm);',
    'const alasan = alasanCabangTidakSah(cForm);',
    'const baru = !cabangSudahAda(cabangs, cForm.id);',
    'const payload = kirimanUser(uForm);',
  ]) {
    assert.ok(halaman.includes(pola), 'pola wajib ada: ' + pola);
  }
});

tes('UserManagement.tsx tidak lagi memegang state pemuatan sendiri', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/UserManagement.tsx'), 'utf8');
  for (const terlarang of ['setLoading(', 'const load = ', 'setDaftar(', 'setCabangs(']) {
    assert.ok(!halaman.includes(terlarang), 'tidak boleh ada: ' + terlarang);
  }
});

tes('UserManagement.tsx memakai dua resource dengan kunci berbeda', () => {
  const halaman = readFileSync(resolve(akar, 'src/pages/UserManagement.tsx'), 'utf8');
  assert.ok(halaman.includes('KUNCI.penggunaDaftar'));
  assert.ok(halaman.includes('KUNCI.cabangDaftar'));
  // Kedua penyegar dipanggil BERSAMAAN sesudah setiap aksi yang mengubah data.
  // Satu penyegar bersama berarti menyimpan cabang tidak memperbarui nama cabang
  // yang tampil di baris user.
  assert.ok(
    halaman.includes('await Promise.all([segarkanUser(true), segarkanCabang(true)]);'),
    'penyegaran bersama wajib ada',
  );
  for (const aksi of ['simpanUser', 'hapusUser', 'resetPassword', 'simpanCabang', 'hapusCabang']) {
    const blok = halaman.slice(halaman.indexOf('const ' + aksi + ' = async'));
    const akhir = blok.indexOf('\n  };');
    assert.ok(
      blok.slice(0, akhir > 0 ? akhir : blok.length).includes('await segarkanSemua();'),
      aksi + ' wajib menyegarkan daftar sesudah sukses',
    );
  }
});

console.log(
  gagal === 0 ? '\nSEMUA ' + lulus + ' TES LULUS' : '\nSELESAI: ' + lulus + ' lulus, ' + gagal + ' GAGAL',
);
