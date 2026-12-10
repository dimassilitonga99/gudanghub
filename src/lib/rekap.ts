// Keputusan tampilan halaman Rekap, dipindah keluar dari JSX supaya bisa diuji
// sebagai perilaku.
//
// Kenapa perlu: seluruh cacat di halaman ini berbentuk "angka yang benar untuk
// waktu yang salah". Tidak ada satu pun yang menimbulkan error - rekap tetap
// tampil, tombol tetap bisa ditekan, dan berkasnya tetap terunduh. Yang salah
// hanya rentangnya. Itu jenis kesalahan yang lolos semua tes klik, jadi
// aturannya diuji sebagai nilai kembalian fungsi murni.
//
// Berkas ini murni: tanpa React, tanpa jaringan, tanpa `window`.

/**
 * Identitas satu kombinasi filter pratinjau.
 *
 * Empat parameter masuk ke dalamnya, dan itu wajib: satu kunci untuk semua
 * filter berarti berpindah periode menampilkan angka periode sebelumnya, dan
 * berpindah cabang menampilkan angka cabang sebelumnya. Keduanya terlihat wajar
 * di layar karena bentuk tabelnya sama persis.
 *
 * Pemisah `|` dipakai dan setiap nilai di-`trim`: tanpa itu, `('a','bc')` dan
 * `('ab','c')` menghasilkan kunci yang sama.
 */
export function kunciPratinjau(
  jenis: string,
  dari: string,
  sampai: string,
  cabang: string | null | undefined,
): string {
  const bagian = [jenis, dari, sampai, cabang ?? ''].map((x) => String(x ?? '').trim());
  return bagian.join('|');
}

/** Bentuk tanggal yang diterima `<input type="date">` dan server. */
const BENTUK_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Apakah rentang tanggal tidak sah.
 *
 * Tiga syarat: kedua tanggal berbentuk `YYYY-MM-DD`, dan `dari` tidak melewati
 * `sampai`. Perbandingan teks sah untuk bentuk itu karena urut secara
 * leksikografis.
 *
 * BENTUK DIPERIKSA, bukan hanya "tidak kosong". Tanpa itu, nilai asing seperti
 * `0` atau `2026-1-5` lolos sebagai tanggal yang sah (karena `String(0)` = `'0'`
 * dan `'0' > '0'` salah), tombol Buat menyala, dan server menerima rentang yang
 * tidak pernah dimaksudkan. Arah salahnya MENGIZINKAN, jadi ia harus ditutup.
 *
 * Tanggal kosong BUKAN "salah" dalam arti yang sama - ia berarti "belum
 * dipilih", dan tombol Buat tetap harus mati. Karena itu keduanya digabung di
 * sini: satu jawaban untuk satu pertanyaan.
 */
export function rentangSalah(dari: string, sampai: string): boolean {
  const a = String(dari ?? '').trim();
  const b = String(sampai ?? '').trim();
  if (!BENTUK_TANGGAL.test(a) || !BENTUK_TANGGAL.test(b)) return true;
  return a > b;
}

/** Keadaan blok pratinjau. */
export type KeadaanPratinjau = 'memuat' | 'galat' | 'siap';

/**
 * Keadaan blok pratinjau.
 *
 * `adaData` menang atas segalanya: pratinjau yang sudah tampil tidak boleh
 * diganti skeleton hanya karena penyegaran berjalan. Galat di atas data yang
 * sudah ada ditampilkan sebagai bilah, bukan mengganti tabelnya.
 *
 * Tanpa data dan tanpa galat berarti masih memuat - termasuk saat filter baru
 * saja diubah, karena data untuk kombinasi filter itu memang belum diketahui.
 * Menampilkan pratinjau LAMA di sini akan menjadi persis cacat yang dilarang:
 * angka periode sebelumnya di bawah label periode baru.
 */
export function keadaanPratinjau(
  memuat: boolean,
  galat: string,
  adaData: boolean,
): KeadaanPratinjau {
  if (adaData === true) return 'siap';
  if (memuat === true) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  return 'memuat';
}

/** Keadaan blok arsip. */
export type KeadaanArsip = 'memuat' | 'galat' | 'kosong' | 'siap';

/**
 * Keadaan blok "Arsip tersimpan".
 *
 * Berbeda dari `keadaanPratinjau` karena daftar arsip memakai `awal: []`:
 * `memuat` sudah `false` sejak render pertama walau server belum menjawab.
 * Tanpa pemeriksaan `menyegarkan`, cabang "Belum ada arsip" tampil lebih dulu -
 * pernyataan definitif yang salah, dan admin bisa menyimpulkan rekap bulan lalu
 * tidak pernah dibuat lalu membuatnya ulang.
 *
 * Urutannya mengikat:
 * 1. Daftar sudah berisi -> `siap`. Penyegaran tidak boleh menyembunyikan daftar.
 * 2. Masih memuat atau sedang menyegarkan daftar kosong -> `memuat`.
 * 3. Galat tanpa data -> `galat`, BUKAN `kosong`.
 * 4. Sisanya benar-benar kosong.
 */
export function keadaanArsip(
  memuat: boolean,
  galat: string,
  jumlahArsip: number,
  menyegarkan: boolean,
): KeadaanArsip {
  // Jumlah yang tidak terbaca BUKAN nol. Menebaknya nol membuat fungsi ini
  // mengklaim "Belum ada arsip" tentang data yang tidak bisa ia hitung. Selama
  // jumlahnya tidak diketahui, satu-satunya pernyataan jujur adalah "memuat".
  const jumlahTerbaca = typeof jumlahArsip === 'number' && Number.isFinite(jumlahArsip);
  if (jumlahTerbaca && jumlahArsip > 0) return 'siap';
  if (memuat === true) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  if (menyegarkan === true) return 'memuat';
  if (!jumlahTerbaca) return 'memuat';
  return 'kosong';
}

/**
 * Keterangan ringkas di atas tombol Buat & unduh.
 *
 * `totalBaris` dibaca dari pratinjau, bukan dari daftar baris yang ditampilkan:
 * pratinjau bisa DIPOTONG, dan memakai `baris.length` membuat admin mengira
 * berkasnya berisi sepuluh baris padahal seribu.
 *
 * Saat belum ada pratinjau, teksnya menyebut sebabnya dengan jujur: sedang
 * disusun, atau memang belum pernah disusun. Menampilkan "0 baris" untuk
 * keduanya adalah angka yang salah untuk salah satunya.
 */
export function ringkasanPratinjau(
  pratinjau: { totalBaris?: unknown; baris?: unknown[]; dipotong?: unknown } | null | undefined,
  memuat: boolean,
  dari: string,
  sampai: string,
  cabang: string | null | undefined,
): string {
  const rentang = `${String(dari ?? '')} sampai ${String(sampai ?? '')} | ${cabang || 'semua cabang'}`;
  if (!pratinjau) return (memuat === true ? 'Menyusun pratinjau…' : 'Belum ada pratinjau') + ' | ' + rentang;

  const total = Number(pratinjau.totalBaris);
  const jumlahBaris = Number.isFinite(total) ? total : 0;
  const dipotong = pratinjau.dipotong === true;
  const tampil = Array.isArray(pratinjau.baris) ? pratinjau.baris.length : 0;
  const potongan = dipotong ? ' (pratinjau menampilkan ' + tampil + ' baris pertama)' : '';
  return jumlahBaris + ' baris' + potongan + ' | ' + rentang;
}

/**
 * Nama berkas saat mengunduh ulang dari arsip.
 *
 * Urutan sumbernya mengikat: nama dari server menang, lalu nama susunan sendiri,
 * lalu `'rekap'`. Nama kosong dari server TIDAK boleh menang - mengunduh berkas
 * tanpa nama membuat peramban menamainya `download` dan admin tidak bisa
 * membedakan dua rekap berbeda di folder Unduhan.
 */
export function namaBerkasUnduhan(
  arsip: { jenis?: unknown; format?: unknown; parameter?: { dari?: unknown; sampai?: unknown } | null },
  namaDariServer: unknown,
): string {
  const dariServer = String(namaDariServer ?? '').trim();
  if (dariServer) return dariServer;
  const jenis = String(arsip?.jenis ?? '').replace('REKAP_', '').toLowerCase();
  const dari = String(arsip?.parameter?.dari ?? '');
  const sampai = String(arsip?.parameter?.sampai ?? '');
  const ekstensi = String(arsip?.format ?? '').toLowerCase();
  return 'rekap-' + jenis + '-' + dari + '-' + sampai + '.' + ekstensi;
}
