// Barcode 1D Code 39: penyusun pola batang dari nilai teks.
//
// Kenapa Code 39, bukan yang lain: ia hanya butuh huruf besar, angka, dan
// beberapa tanda baca - persis isi barcode NN dan barcode pabrik - dan
// polanya baku sehingga pemindai mana pun membacanya. Tanpa pustaka tambahan,
// karena yang dibutuhkan hanya tabel 44 baris; menambah dependensi barcode
// berarti menambah ratusan kilobita ke bundel hanya untuk menggambar garis.
//
// Berkas ini TANPA React: hasilnya daftar batang (lebar, gelap) yang tinggal
// digambar. Dengan begitu "barcode yang tercetak benar-benar bisa dipindai"
// bisa diuji tanpa membuka peramban.
//
// SATU HAL YANG MUDAH SALAH DAN TIDAK KETAHUAN: karakter di luar tabel.
// Code 39 tidak punya huruf kecil dan tidak punya banyak tanda baca. Kalau
// nilai yang tidak dikenal diam-diam dilewati, barcode tercetak lebih pendek
// dari nilainya - dan pemindai mengembalikan kode yang berbeda dari yang
// tertulis. Karena itu `code39()` MELEMPAR untuk karakter yang tidak dikenal.

/** Satu batang: lebar dalam satuan sempit, dan apakah gelap. */
export interface Batang {
  lebar: number;
  gelap: boolean;
}

/** Potongan batang gelap untuk SVG: posisi x dan lebarnya. */
export interface BatangGelap {
  x: number;
  lebar: number;
}

/** Lebar batang dalam satuan sempit. `w` = lebar (3x), `n` = sempit (1x). */
const TABEL: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

/** Karakter awal dan akhir Code 39. Wajib ada; tanpa ini pemindai diam. */
const PENANDA = '*';

/** Karakter yang bisa dicetak Code 39. Dipakai pemanggil untuk memeriksa data. */
export const KARAKTER_CODE39: readonly string[] = Object.freeze(
  Object.keys(TABEL).filter((k) => k !== PENANDA),
);

/**
 * Apakah nilai bisa dicetak sebagai Code 39 apa adanya.
 *
 * Dipakai halaman label untuk memilih: cetak barcode, atau tampilkan
 * peringatan bahwa nilainya memuat karakter yang tidak bisa dipindai.
 */
export function bisaCode39(nilai: unknown): boolean {
  const teks = String(nilai ?? '');
  if (!teks) return false;
  for (const c of teks) {
    if (!Object.prototype.hasOwnProperty.call(TABEL, c) || c === PENANDA) return false;
  }
  return true;
}

/**
 * Susun pola batang Code 39.
 *
 * @param nilai teks yang akan dipindai
 * @param opsi rasio batang lebar terhadap sempit
 * @throws {Error} bila nilai memuat karakter yang tidak bisa dicetak
 */
export function code39(nilai: unknown, opsi: { rasioLebar?: number } = {}): Batang[] {
  const teks = String(nilai ?? '');
  if (!teks) throw new Error('Nilai barcode kosong.');
  // Bintang adalah penanda awal/akhir, bukan isi. Kalau ia ikut di dalam nilai,
  // pemindai akan menganggapnya akhir barcode dan memotong sisanya - kode yang
  // terbaca jadi lebih pendek dari yang tertulis, tanpa error apa pun.
  if (teks.includes(PENANDA)) {
    throw new Error('Nilai barcode tidak boleh memuat penanda "' + PENANDA + '".');
  }
  const rasio = Number(opsi.rasioLebar) > 0 ? Number(opsi.rasioLebar) : 3;

  const batang: Batang[] = [];
  const dorong = (lebar: number, gelap: boolean) => batang.push({ lebar, gelap });

  // Setiap karakter diawali dan diakhiri '*'. Di antara karakter ada satu
  // batang sempit kosong (spasi pemisah) supaya dua pola tidak menyatu.
  const deret = PENANDA + teks + PENANDA;
  for (let i = 0; i < deret.length; i++) {
    const c = deret[i];
    const pola = TABEL[c];
    if (!pola) {
      throw new Error('Karakter "' + c + '" tidak bisa dicetak sebagai Code 39.');
    }
    // Pola 9 elemen bergantian: batang gelap, celah terang, batang gelap, ...
    for (let j = 0; j < pola.length; j++) {
      const lebar = pola[j] === 'w' ? rasio : 1;
      dorong(lebar, j % 2 === 0);
    }
    if (i < deret.length - 1) dorong(1, false);
  }

  return batang;
}

/** Total lebar pola dalam satuan sempit. Dipakai untuk menyusun viewBox SVG. */
export function lebarCode39(batang: Batang[]): number {
  return batang.reduce((n, b) => n + b.lebar, 0);
}

/**
 * Ubah pola menjadi daftar persegi panjang SVG: `{x, lebar}` untuk batang
 * gelap saja. Celah terang tidak digambar - latar putih sudah menjadi celahnya.
 */
export function batangGelap(batang: Batang[]): BatangGelap[] {
  const hasil: BatangGelap[] = [];
  let x = 0;
  for (const b of batang) {
    if (b.gelap) hasil.push({ x, lebar: b.lebar });
    x += b.lebar;
  }
  return hasil;
}
