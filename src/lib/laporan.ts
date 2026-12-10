// Keputusan tampilan halaman Laporan, dipindah keluar dari JSX supaya bisa
// diuji sebagai perilaku.
//
// Kenapa perlu berkas terpisah: syarat "tampilkan skeleton" dan "tampilkan layar
// galat" adalah dua `if` yang mudah dibalik tanpa mengubah teks apa pun. Mutan
// seperti `jumlahBaris > 0` menjadi `jumlahBaris >= 0` membuat tabel kosong
// SELALU tampil di atas skeleton, dan tidak ada tes berbasis berkas yang bisa
// melihatnya. Di sini keputusannya berupa nilai kembalian yang bisa diperiksa.
//
// Berkas ini murni: tanpa React, tanpa jaringan.

/** Keadaan isi halaman Laporan. */
export type KeadaanLaporan = 'memuat' | 'galat' | 'siap';

/**
 * Keadaan isi halaman.
 *
 * Tiga aturan yang mengikat, semuanya punya alasan:
 *
 * 1. Ada baris berarti SIAP, apa pun penanda lainnya. Skeleton atau layar galat
 *    di atas laporan yang sudah tampil membuat pengguna kehilangan posisi gulir
 *    dan filter yang sedang diisi - persis seperti menekan F5. Galat pada
 *    keadaan ini ditampilkan sebagai bilah, bukan mengganti isi.
 * 2. Tanpa baris dan masih memuat berarti MEMUAT. Ini satu-satunya keadaan yang
 *    boleh menampilkan skeleton.
 * 3. Tanpa baris, selesai memuat, dan ada pesan galat berarti GALAT.
 *
 * Daftar KOSONG dari server yang sukses BUKAN galat dan BUKAN muat: laporan
 * kosong itu sah, dan menggantungkannya pada skeleton selamanya akan membuat
 * pengguna mengira halaman rusak. Karena itu jatuh ke SIAP.
 */
export function keadaanLaporan(
  memuat: boolean,
  galat: string,
  jumlahBaris: number,
): KeadaanLaporan {
  const baris = Number.isFinite(jumlahBaris) ? jumlahBaris : 0;
  if (baris > 0) return 'siap';
  if (memuat === true) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  return 'siap';
}

/**
 * Apakah header ringkasan menampilkan angka atau penanda "memuat…".
 *
 * `stats.total` bernilai 0 sebelum data tiba. Menampilkan "0 order" membuat
 * laporan terlihat kosong padahal sedang dimuat; menampilkan "memuat…" saat
 * laporan memang kosong membuatnya terlihat rusak. Yang membedakan keduanya
 * hanya "pernah ada data dari server atau belum", yaitu `data === undefined`.
 */
export function headerSudahSiap(adaData: boolean): boolean {
  return adaData === true;
}
