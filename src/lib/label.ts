// Aturan tampilan halaman Label, dipindah keluar dari JSX supaya bisa diuji.
//
// Halaman ini mencetak label fisik. Kesalahan yang paling mahal di sini bukan
// error, melainkan label yang tercetak dua kali atau label yang tidak pernah
// tercetak: keduanya terlihat wajar di layar, dan baru ketahuan saat stok
// dihitung. Karena itu aturannya diuji sebagai nilai kembalian fungsi murni.
//
// Berkas ini murni: tanpa React, tanpa jaringan, tanpa `window`.

/** Keadaan daftar label. */
export type KeadaanLabel = 'memuat' | 'galat' | 'siap';

/**
 * Keadaan daftar label.
 *
 * `adaBaris` menang atas segalanya: daftar yang sudah tampil tidak boleh
 * diganti skeleton hanya karena pencarian baru sedang berjalan. Kalau diganti,
 * pengguna kehilangan posisi gulir DAN centang yang sedang ia susun - dan
 * centang itu satu-satunya hal yang mencegah label tercetak dua kali.
 *
 * Galat di atas daftar yang sudah tampil ditampilkan sebagai bilah, bukan
 * mengganti isinya.
 */
export function keadaanLabel(memuat: boolean, galat: string, jumlahBaris: number): KeadaanLabel {
  const baris = Number.isFinite(jumlahBaris) ? jumlahBaris : 0;
  if (baris > 0) return 'siap';
  if (memuat === true) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  return 'siap';
}

/**
 * Barang yang boleh dicentang untuk dicetak.
 *
 * `perluDilengkapi` berarti barcode-nya belum bisa dibuat (kode tidak ada di
 * katalog, atau kode mengandung karakter di luar Code 39). Barang seperti itu
 * TIDAK boleh masuk hitungan "siap dicetak": menghitungnya membuat tombol
 * "Pilih semua yang siap" menjanjikan jumlah yang tidak bisa dipenuhi.
 */
export function bisaDipilih<T extends { perluDilengkapi?: unknown }>(daftar: T[] | null | undefined): T[] {
  if (!Array.isArray(daftar)) return [];
  // Arah aman: buang setiap nilai yang TRUTHY, bukan hanya `=== true`.
  //
  // `!== true` terlihat lebih "ketat", tetapi justru arah salah: nilai asing
  // seperti string `'false'` atau angka `1` lolos sebagai "boleh dicetak", dan
  // hasilnya label tercetak tanpa barcode. Membuang semua yang truthy hanya
  // membuat sebagian label TIDAK tercetak - dan itu bisa diulang, sedangkan
  // label yang sudah tercetak tanpa barcode tidak bisa ditarik kembali.
  return daftar.filter((b) => !b?.perluDilengkapi);
}

/**
 * Pilihan setelah satu kotak centang diklik.
 *
 * Mengembalikan himpunan BARU, bukan mengubah yang lama: React hanya
 * menggambar ulang bila identitasnya berubah. Mengubah `Set` di tempat membuat
 * centang tidak bergerak di layar walaupun isinya sudah berubah - dan pengguna
 * menekan tombol Cetak dengan pilihan yang berbeda dari yang ia lihat.
 */
export function alihkanPilihan(lama: ReadonlySet<string>, kode: string): Set<string> {
  const baru = new Set<string>(lama);
  if (baru.has(kode)) baru.delete(kode);
  else baru.add(kode);
  return baru;
}

/**
 * Pilihan yang masih sah setelah daftar berubah.
 *
 * Dipakai saat kunci pencarian berganti: kode yang tidak lagi tampil tidak
 * boleh ikut tercetak hanya karena pernah dicentang. Mengembalikan `null` bila
 * tidak ada yang perlu dibuang, supaya pemanggil tidak menggambar ulang tanpa
 * sebab (menggambar ulang menutup dialog dan menghapus fokus kotak pencarian).
 */
export function saringPilihan(
  dipilih: ReadonlySet<string>,
  kodeTampil: readonly string[] | null | undefined,
): Set<string> | null {
  const tampil = new Set<string>(Array.isArray(kodeTampil) ? kodeTampil.map((k) => String(k ?? '')) : []);
  const baru = new Set<string>();
  let berubah = false;
  for (const kode of dipilih) {
    if (tampil.has(kode)) baru.add(kode);
    else berubah = true;
  }
  return berubah ? baru : null;
}

/**
 * Apakah kartu ringkasan ditampilkan.
 *
 * Kartu ini menampilkan empat angka. Kalau bentuknya tidak lengkap (respons
 * terpotong, versi server lama), menampilkan `undefined` sebagai angka membuat
 * layar berbunyi "undefined" - lebih buruk daripada tidak menampilkan kartu.
 */
export function ringkasanLabelTampil(
  ringkasan: unknown,
): ringkasan is { total: number; belumDicetak: number; labelNN: number; tanpaBarcode: number } {
  if (!ringkasan || typeof ringkasan !== 'object') return false;
  const r = ringkasan as Record<string, unknown>;
  return (
    typeof r.total === 'number' &&
    typeof r.belumDicetak === 'number' &&
    typeof r.labelNN === 'number' &&
    typeof r.tanpaBarcode === 'number'
  );
}

/**
 * Kunci cache daftar label.
 *
 * Satu kunci untuk semua pencarian berarti mengetik "meja" menampilkan hasil
 * "kursi" yang tersimpan sebelumnya - dan label yang tercetak adalah label
 * barang yang salah. Nilai di-`trim`: spasi di tepi ketikan tidak boleh
 * menghasilkan kunci berbeda untuk pencarian yang sama.
 */
export function kunciLabel(q: string, hanyaBelum: boolean): string {
  return String(q ?? '').trim() + '|' + (hanyaBelum === true ? '1' : '0');
}
