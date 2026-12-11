// Tes peran di sisi web.
//
// Kenapa diuji: peran `checker` baru. Kalau ia tidak dikenali di sini, ia akan
// diam-diam diperlakukan sebagai cabang dan melihat menu yang salah, atau
// diarahkan ke halaman yang tidak boleh dibukanya. Keduanya tidak akan
// ketahuan dari typecheck.
//
// Jalankan: node test/peran-web.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadTsModule } from './helpers/load-ts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const config = await loadTsModule(resolve(here, '../src/lib/config.ts'), 'config.mjs');
const session = await loadTsModule(resolve(here, '../src/lib/session.ts'), 'session.mjs');

const SEMUA_PERAN = ['admin', 'cabang', 'picker', 'checker'];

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

// Peta rute -> peran yang diizinkan, dibaca dari App.tsx (sumber sebenarnya).
// Diurai PER BLOK <Route>, bukan dengan satu regex yang melintasi blok: regex
// melintas akan menyerobot peran milik rute berikutnya.
const appTsx = readFileSync(resolve(here, '../src/App.tsx'), 'utf8');
const ruteDiizinkan = {};
for (const blok of appTsx.split('<Route').slice(1)) {
  const path = blok.match(/path=\{(ROUTES\.(\w+))\}/);
  const roles = blok.match(/roles=\{\[([^\]]*)\]\}/);
  if (!path) continue;
  if (!roles) {
    // Rute tanpa `roles` terbuka untuk siapa saja yang sudah login.
    ruteDiizinkan[path[2]] = SEMUA_PERAN.slice();
    continue;
  }
  ruteDiizinkan[path[2]] = [...roles[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}
// `session.ts` menambahkan ?cabang= untuk role cabang; bandingkan path-nya saja.
const pathSaja = (url) => String(url).split('?')[0];

console.log('\ngetHomeRoute()');
tes('checker diarahkan ke halaman yang mengizinkannya', () => {
  const tujuan = config.getHomeRoute('checker');
  // Meja kerja checker adalah halaman Pengiriman: pemeriksaan fisik terjadi di
  // titik muat, bukan di halaman profil.
  assert.equal(tujuan, '/pengiriman');
});
tes('picker tetap ke halaman Picker', () => {
  assert.equal(config.getHomeRoute('picker'), '/picker');
});
tes('admin tetap ke Dashboard', () => {
  assert.equal(config.getHomeRoute('admin'), '/dashboard');
});
tes('cabang tetap ke Order', () => {
  assert.equal(config.getHomeRoute('cabang'), '/order');
});
tes('peran tak dikenal tidak diarahkan ke halaman admin', () => {
  assert.notEqual(config.getHomeRoute('entah'), '/dashboard');
  assert.equal(config.getHomeRoute('entah'), '/order');
});

console.log('\nATURAN PENTING: halaman awal setiap peran harus mengizinkannya');
// Kalau tidak, pengguna terlempar ke rute yang menolaknya, penolakan itu
// mengarah balik ke halaman awal, dan terjadi loop redirect tanpa henti.
// Inilah yang dulu terjadi pada `checker`.
// Nama rute -> path sebenarnya, supaya perbandingan memakai path asli.
const namaRuteUntukPath = (path) =>
  Object.keys(config.ROUTES).find((k) => config.ROUTES[k] === path);
for (const peran of SEMUA_PERAN) {
  tes(peran + ': rute tujuannya mengizinkan peran itu', () => {
    const tujuan = pathSaja(config.getHomeRoute(peran));
    const nama = namaRuteUntukPath(tujuan);
    assert.ok(nama, 'rute ' + tujuan + ' tidak ada di ROUTES');
    assert.ok(
      nama in ruteDiizinkan,
      'rute ' + tujuan + ' tidak terdaftar di App.tsx sebagai rute yang bisa dituju',
    );
    assert.ok(
      ruteDiizinkan[nama].includes(peran),
      'rute ' + tujuan + ' tidak mengizinkan ' + peran +
        ' (hanya: ' + ruteDiizinkan[nama].join(', ') + ') -> akan terjadi loop redirect',
    );
  });
}

tes('setiap peran punya minimal satu rute yang bisa dibuka', () => {
  for (const peran of SEMUA_PERAN) {
    const boleh = Object.entries(ruteDiizinkan).filter(([, roles]) => roles.includes(peran));
    assert.ok(boleh.length > 0, peran + ' tidak bisa membuka rute apa pun');
  }
});

console.log('\nhomeRouteForSession()');
tes('checker lewat jalur login juga tidak loop', () => {
  const tujuan = pathSaja(
    session.homeRouteForSession({ role: 'checker', idCabang: null }),
  );
  const nama = namaRuteUntukPath(tujuan);
  assert.ok(nama && nama in ruteDiizinkan, 'rute ' + tujuan + ' tidak terdaftar');
  assert.ok(ruteDiizinkan[nama].includes('checker'), 'rute ' + tujuan + ' menolak checker');
});
tes('cabang tetap membawa idCabang di URL', () => {
  const url = session.homeRouteForSession({ role: 'cabang', idCabang: 'CBG01' });
  assert.equal(url, '/order?cabang=CBG01');
});
tes('sesi kosong diarahkan ke login', () => {
  assert.equal(session.homeRouteForSession(null), '/login');
});

console.log('\nRoleBadge & menu');
// Berkas komponen tidak diimpor (butuh React/DOM), jadi diperiksa sebagai teks.
const appShell = readFileSync(
  resolve(here, '../src/components/layout/AppShell.tsx'),
  'utf8',
);

// Menu TIDAK lagi ditulis di AppShell: satu definisi tinggal di
// `src/lib/menu.ts` dan diuji lewat NILAI, bukan cocok-teks JSX. Tes lama di
// bawah dulu mencari `/to: ROUTES.rekap/` di AppShell - pola itu tidak akan
// pernah cocok lagi, dan asersi "tidak ada menu yang diperiksa" adalah
// kegagalan yang benar: tes yang tidak memeriksa apa pun lebih buruk daripada
// tidak ada tes.
const menuMod = await loadTsModule(resolve(here, '../src/lib/menu.ts'), 'menu.mjs');

tes('RoleBadge punya label dan warna untuk checker', () => {
  assert.match(appShell, /checker:\s*'Checker'/);
  assert.match(appShell, /checker:\s*'bg-warning/);
});

tes('peran diambil dari sesi, bukan ditebak dari flag boolean', () => {
  // Dulu: isAdmin ? 'admin' : isPicker ? 'picker' : 'cabang'
  // Pola itu membuat checker jatuh ke 'cabang'.
  //
  // Nilai bawaan '' (bukan 'cabang'): peran asing harus menghasilkan menu
  // KOSONG. Dulu bawaannya 'cabang', sehingga sesi yang belum siap sempat
  // menampilkan menu cabang.
  assert.match(appShell, /const role = session\?\.role \|\| ''/);
  assert.doesNotMatch(appShell, /isPicker \? 'picker' : 'cabang'/);
  assert.doesNotMatch(appShell, /session\?\.role \|\| 'cabang'/, 'peran asing jatuh ke cabang');
});

tes('AppShell merender menu dari `menuUntukPeran`, bukan daftar tulis tangan', () => {
  // Kalau daftar menu ditulis ulang di JSX, `lib/menu.ts` menjadi sumber
  // kebenaran KEDUA dan tes menu tidak lagi menjaga apa yang tampil.
  assert.match(appShell, /menuUntukPeran\(role\)/);
  assert.doesNotMatch(appShell, /to: ROUTES\./, 'menu masih ditulis langsung di AppShell');
});

tes('setiap menu menunjuk rute yang benar-benar terdaftar di App.tsx', () => {
  const semua = [];
  for (const peran of SEMUA_PERAN) {
    for (const item of menuMod.itemMenuUntukPeran(peran)) semua.push(item.to);
  }
  assert.ok(semua.length > 0, 'tidak ada menu yang diperiksa');
  for (const to of new Set(semua)) {
    // `to` berupa path jadi, bukan nama kunci ROUTES. Cocokkan dengan nilai
    // rute yang diizinkan: kunci -> path lewat config.
    const kunci = Object.keys(config.ROUTES).find((k) => config.ROUTES[k] === to);
    assert.ok(kunci, 'menu menunjuk rute yang tidak ada di ROUTES: ' + to);
    assert.ok(kunci in ruteDiizinkan, 'menu menunjuk ROUTES.' + kunci + ' yang tidak terdaftar di App.tsx');
  }
});

tes('menu Rekap hanya muncul untuk admin', () => {
  // Rekap memuat angka keuangan seluruh cabang. Menu yang terlihat tetapi
  // ditolak server hanya membuat admin mengira fiturnya rusak.
  for (const peran of SEMUA_PERAN) {
    const punya = menuMod
      .itemMenuUntukPeran(peran)
      .some((i) => i.to === config.ROUTES.rekap);
    assert.equal(punya, peran === 'admin', 'menu Rekap salah untuk peran ' + peran);
  }
});

tes('menu Label Barcode muncul untuk admin dan picker', () => {
  // Picker yang mencetak label di gudang; admin yang memutuskan sumbernya.
  for (const peran of SEMUA_PERAN) {
    const punya = menuMod
      .itemMenuUntukPeran(peran)
      .some((i) => i.to === config.ROUTES.label);
    const harus = peran === 'admin' || peran === 'picker';
    assert.equal(punya, harus, 'menu Label salah untuk peran ' + peran);
  }
});

tes('halaman rekap dan label hanya bisa dibuka peran yang mengizinkannya', () => {
  assert.deepEqual(ruteDiizinkan.rekap, ['admin'], '/rekap harus khusus admin');
  assert.deepEqual(ruteDiizinkan.label, ['admin', 'picker'], '/label untuk admin dan picker');
});

tes('menu yang tampil untuk satu peran SELALU boleh dibuka peran itu', () => {
  // Menu yang menunjuk rute terlarang menghasilkan pantulan balik ke halaman
  // awal setiap kali diklik. Ini yang membuat pengguna mengira aplikasinya
  // rusak, dan tidak ketahuan dari typecheck.
  for (const peran of SEMUA_PERAN) {
    for (const item of menuMod.itemMenuUntukPeran(peran)) {
      const kunci = Object.keys(config.ROUTES).find((k) => config.ROUTES[k] === item.to);
      assert.ok(kunci, 'rute tidak dikenal: ' + item.to);
      const izin = ruteDiizinkan[kunci] || [];
      assert.ok(
        izin.includes(peran),
        'peran ' + peran + ' melihat menu ' + item.label + ' tetapi rute ' + item.to + ' menolaknya',
      );
    }
  }
});

tes('setiap ikon menu ada di font', () => {
  const font = readFileSync(
    resolve(here, '../node_modules/@flaticon/flaticon-uicons/css/all/all.rounded.css'),
    'utf8',
  );
  const nama = [];
  for (const peran of SEMUA_PERAN) {
    for (const item of menuMod.itemMenuUntukPeran(peran)) nama.push(item.ikon);
  }
  // Ikon yang dipakai langsung di AppShell (topbar dan tombol sidebar) juga
  // diperiksa: nama yang tidak ada di font hanya tampil sebagai kotak kosong.
  for (const m of appShell.matchAll(/<Icon name="([a-z0-9-]+)"/g)) nama.push(m[1]);
  assert.ok(nama.length > 0, 'tidak ada ikon yang diperiksa');
  for (const n of new Set(nama)) {
    assert.ok(font.includes('.fi-sr-' + n + ':before'), 'ikon tidak ada di font: ' + n);
  }
});

console.log('\nAuthContext');
const authCtx = readFileSync(resolve(here, '../src/context/AuthContext.tsx'), 'utf8');
tes('AuthContext menyediakan isChecker', () => {
  assert.match(authCtx, /isChecker: boolean/);
  assert.match(authCtx, /const isChecker = session\?\.role === 'checker'/);
  assert.match(authCtx, /^\s*isChecker,$/m);
});

console.log('\ncabangMilikSaya() / bolehAksesCabang()');
const utils = await loadTsModule(resolve(here, '../src/lib/utils.ts'), 'utils.mjs');
tes('checker tidak dibatasi cabang (sama seperti admin)', () => {
  // Di API, checker ada di luar SCOPED_ROLES. Kalau di web ia dianggap punya
  // nol cabang, ia tidak akan melihat data apa pun.
  // PENTING: idCabang sengaja DIISI. Kalau kosong, hasilnya [] baik benar
  // maupun salah, sehingga tes tidak membedakan apa pun.
  assert.deepEqual(utils.cabangMilikSaya({ role: 'checker', idCabang: 'CBG01' }), []);
  assert.equal(utils.bolehAksesCabang('CBG01', { role: 'checker', idCabang: 'CBG01' }), true);
  assert.equal(utils.bolehAksesCabang('CBG99', { role: 'checker', idCabang: 'CBG01' }), true);
});
tes('cabang tetap dibatasi cabangnya', () => {
  assert.deepEqual(utils.cabangMilikSaya({ role: 'cabang', idCabang: 'cbg01' }), ['CBG01']);
  assert.equal(utils.bolehAksesCabang('CBG02', { role: 'cabang', idCabang: 'CBG01' }), false);
});

console.log('\nUserManagement');
const userMgmt = readFileSync(resolve(here, '../src/pages/UserManagement.tsx'), 'utf8');
tes('ada pilihan peran checker di layar Kelola User', () => {
  assert.match(userMgmt, /<SelectItem value="checker">/);
});
tes('checker tidak mengirim idCabang', () => {
  // Dulu tes ini mencari teks `uForm.role === 'admin' || uForm.role === 'checker' ? ''`
  // di dalam halaman. Teks itu sudah tidak ada karena keputusannya dipindah ke
  // `kirimanUser` di src/lib/pengguna.ts - dan asersi substring seperti itu
  // memang tidak pernah membuktikan perilaku apa pun: `void f(); return x;`
  // mempertahankan teksnya. Sekarang perilakunya diuji langsung.
  //
  // Halaman tetap diperiksa, tetapi hanya untuk hal yang benar-benar bisa
  // dibuktikan dari teks: bahwa ia MEMAKAI kirimanUser, bukan merakit payload
  // sendiri. Perilaku per peran diuji di test/pengguna-lib.mjs.
  assert.match(userMgmt, /kirimanUser\(uForm\)/);
  assert.doesNotMatch(
    userMgmt,
    /idCabang:\s*uForm\.idCabang/,
    'halaman tidak boleh merakit idCabang sendiri; itu tugas kirimanUser',
  );
});
tes('label peran checker berbahasa Indonesia', () => {
  assert.match(userMgmt, /checker:\s*'Checker'/);
});

console.log('\n' + lulus + ' tes lulus');
