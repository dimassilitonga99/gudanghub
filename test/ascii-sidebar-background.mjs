// Penjaga sumber untuk latar ASCII sidebar dan beberapa detail halaman Order.
//
// Jalur berkas dibangun dari lokasi berkas ini, bukan dari direktori kerja.
// Versi sebelumnya memakai jalur relatif ('src/...') sehingga hanya berjalan
// kalau dipanggil dari akar repo - dan berkas ini dulu TIDAK terdaftar di
// `npm test`, jadi tidak pernah ada yang tahu.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const akar = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baca = (relatif) => fs.readFileSync(resolve(akar, relatif), 'utf8');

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

const component = baca('src/components/ui/vignette-bloom.tsx');
const shell = baca('src/components/layout/AppShell.tsx');
const menu = baca('src/lib/menu.ts');
const styles = baca('src/index.css');
const order = baca('src/pages/Order.tsx');

tes('latar ASCII memakai aset video dan poster yang benar', () => {
  assert.match(
    component,
    /assets\.21st\.dev\/ascii-recipes\/videos\/user_2nElBLvklOKlAURm6W1PTu6yYFh\/ce2c1d6e-d203-4519-8bd5-8fabf950352b\.mp4/,
  );
  assert.match(
    component,
    /assets\.21st\.dev\/ascii-recipes\/thumbnails\/user_2nElBLvklOKlAURm6W1PTu6yYFh\/0920f00b-2ec1-4cb9-87ec-5ba0d33c1d32\.webp/,
  );
});

tes('video latar memakai atribut autoplay yang benar', () => {
  assert.match(component, /autoPlay/);
  assert.match(component, /loop/);
  assert.match(component, /muted/);
  assert.match(component, /playsInline/);
  assert.match(component, /Vignette Bloom — animated ASCII art/);
});

tes('sidebar menumpuk latar di bawah isi, bukan menutupinya', () => {
  // Tanpa `pointer-events-none` latar menelan klik menu; tanpa `relative z-10`
  // isi sidebar tertutup video. Keduanya tidak menimbulkan galat - hanya menu
  // yang tidak bisa ditekan.
  assert.match(shell, /pointer-events-none/);
  assert.match(shell, /relative z-10/);
});

tes('logo sidebar memakai gambar dengan alt yang terbaca', () => {
  assert.match(shell, /src="\/android-chrome-512x512\.png"[\s\S]*?alt="Logo GudangHub"/);
});

tes('tombol keluar ada di sidebar', () => {
  assert.match(shell, /Keluar/);
});

tes('label menu tinggal di lib/menu.ts, BUKAN ditulis di AppShell', () => {
  // Fase A memindahkan daftar menu ke `src/lib/menu.ts` sebagai satu sumber
  // kebenaran. Asersi lama di berkas ini mencari 'Dashboard' di AppShell dan
  // menjadi SALAH setelah pemindahan - tidak ketahuan karena berkas ini tidak
  // pernah dijalankan `npm test`.
  assert.match(menu, /label: 'Dashboard'/, 'label Dashboard hilang dari lib/menu.ts');
  assert.match(
    shell,
    /menuUntukPeran/,
    'AppShell tidak lagi merender menu dari lib/menu.ts - daftar menu kembali ditulis ganda',
  );
  assert.doesNotMatch(
    shell,
    /label: 'Dashboard'/,
    'label menu kembali ditulis di AppShell - dua sumber untuk satu daftar',
  );
});

tes('gaya latar ASCII punya aturan video, poster, dan reduced-motion', () => {
  assert.match(styles, /prefers-reduced-motion: reduce/);
  assert.match(styles, /vignette-bloom__video/);
  assert.match(styles, /vignette-bloom__poster/);
});

tes('halaman Order memakai kode tampilan yang aman saat kosong', () => {
  assert.match(order, /const displayKode = data\.kode \|\| '-';/);
});

tes('stok kosong di halaman Order diperlakukan sebagai 0, bukan NaN', () => {
  assert.match(order, /stokGudang: data\.stokGudang === '' \? 0 : data\.stokGudang/);
  assert.match(order, /stokToko: data\.stokToko === '' \? 0 : data\.stokToko/);
});

tes('baris manual dan CP dikecualikan dari pemeriksaan stok wajib', () => {
  assert.match(order, /items\.filter\(\(i\) => !i\.isManual && i\.sumberKatalog !== 'cp' && isEmpty\(i\.stokGudang\)\)/);
  assert.match(order, /items\.filter\(\(i\) => !i\.isManual && i\.sumberKatalog !== 'cp' && isEmpty\(i\.stokToko\)\)/);
});

tes('tanda wajib pada label formulir Order tetap ada', () => {
  assert.match(order, /Nama Barang <span className="text-danger">\*<\/span>/);
  assert.match(order, /Jumlah <span className="text-danger">\*<\/span>/);
  assert.match(order, /Satuan <span className="text-danger">\*<\/span>/);
  assert.match(order, /Kode Barang \(opsional\)/);
});

console.log('');
if (process.exitCode) console.log('SELESAI: ' + lulus + ' lulus, ADA TES GAGAL');
else console.log('SEMUA ' + lulus + ' TES LULUS');
