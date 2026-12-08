/**
 * Satu tempat untuk seluruh aksi yang mengubah data. Urutannya mengikat: tambal
 * tampilan lebih dulu (supaya pengguna melihat hasilnya di milidetik yang sama),
 * baru server diverifikasi, dan bila server menolak, tampilan dikembalikan. Modul ini
 * juga menahan klik ganda per kunci, karena dua transisi untuk satu peristiwa membuat
 * yang kedua ditolak 409 dan tampilan bergulung balik padahal yang pertama berhasil.
 *
 * Modul ini murni logika: tidak menyentuh jaringan, `window`, maupun `document`.
 * Semua efek samping datang dari callback yang diberikan pemanggil.
 */

/**
 * Bentuk minimal hasil API yang dibutuhkan modul ini.
 *
 * Sengaja dideklarasikan sendiri, bukan diimpor dari `@/lib/api`, supaya modul ini
 * tetap bisa diimpor di Node tanpa ikut memuat kode jaringan atau peramban. Bentuknya
 * tetap assignable dua arah dengan `ApiResult` dari `@/lib/api`.
 *
 * `status` sengaja dipersempit ke `'ok' | 'error'`, bukan `string`. Dengan `string`,
 * server yang menjawab status di luar kedua nilai itu akan lolos pemeriksaan
 * `status !== 'ok'` sebagai sukses, sehingga gulung balik dilewati dan pesan sukses
 * muncul untuk pekerjaan yang tidak tersimpan. Tipe yang sempit membuat pemanggil
 * wajib memikirkan status lain di batas API, bukan di sini.
 *
 * `T` adalah tipe `data` agar halaman bisa memakai hasilnya tanpa cast; nilai
 * bawaannya `unknown` sehingga pemanggil yang tidak peduli tetap bisa memakainya.
 */
export interface HasilApi<T = unknown> {
  status: 'ok' | 'error';
  message?: string;
  code?: string;
  data?: T;
  [k: string]: unknown;
}

export interface OpsiAksi {
  tambal?: () => void;
  gulungBalik?: () => void;
  sukses?: string;
}

export interface EfekAksi {
  proses: (kunci: string, aktif: boolean) => void;
  galat: (pesan: string) => void;
  sukses: (pesan: string) => void;
}

/** Pesan cadangan saat server tidak memberi alasan. Tidak boleh memuat "undefined". */
const PESAN_GALAT_BAWAAN = 'Aksi gagal. Silakan coba lagi.';

/**
 * Kunci aksi yang sedang berjalan.
 *
 * Disimpan di tingkat modul, bukan di dalam komponen, karena dua klik pada tombol
 * yang sama bisa berasal dari dua render berbeda. Kunci dilepas di `finally` agar
 * tombol tidak mati permanen setelah satu kegagalan.
 */
const aksiBerjalan = new Set<string>();

/** Ambil pesan dari nilai yang dilempar; nilai tanpa pesan memakai cadangan. */
function pesanDariLemparan(galat: unknown): string {
  if (typeof galat === 'string' && galat.trim()) return galat;
  // `Error` maupun objek biasa sama-sama membawa `message`. Keduanya dipakai apa
  // adanya supaya "jaringan putus" dan "Server lambat (timeout)" tidak terlihat
  // sebagai masalah yang sama.
  if (typeof galat === 'object' && galat !== null && 'message' in galat) {
    const pesan = (galat as { message?: unknown }).message;
    if (typeof pesan === 'string' && pesan.trim()) return pesan;
  }
  return PESAN_GALAT_BAWAAN;
}

/** Ambil pesan galat dari hasil API; pesan kosong memakai cadangan. */
function pesanDariHasil(hasil: HasilApi): string {
  if (typeof hasil.message === 'string' && hasil.message.trim()) return hasil.message;
  return PESAN_GALAT_BAWAAN;
}

/**
 * Jalankan satu aksi yang mengubah data dengan urutan yang sudah ditentukan.
 *
 * Alur: tolak klik ganda, tandai proses menyala, tambal tampilan, tunggu server,
 * lalu tampilkan sukses atau gulung balik tampilan dan tampilkan galat. Kunci
 * selalu dilepas dan penanda proses selalu dimatikan di `finally`.
 *
 * `T` hanya menyalurkan tipe `data` dari hasil API, sehingga halaman bisa memakai
 * `r.data` tanpa cast. Nilai bawaannya `unknown` untuk pemanggil yang tidak peduli.
 */
export async function jalankanAksi<T = unknown>(
  kunci: string,
  aksi: () => Promise<HasilApi<T>>,
  opsi: OpsiAksi,
  efek: EfekAksi,
): Promise<HasilApi<T> | null> {
  // Klik kedua pada kunci yang sama tidak boleh mengirim transisi kedua.
  if (aksiBerjalan.has(kunci)) return null;

  aksiBerjalan.add(kunci);

  try {
    efek.proses(kunci, true);

    // Tambal tampilan SEBELUM menunggu server. Kegagalan tambal tidak boleh
    // menghalangi aksi, jadi dibungkus try sendiri.
    try {
      opsi.tambal?.();
    } catch {
      // Tampilan gagal diperbarui; server tetap diverifikasi.
    }

    let hasil: HasilApi<T>;
    try {
      hasil = await aksi();
    } catch (galat) {
      // Jaringan putus membuat fetch melempar, bukan mengembalikan status error.
      hasil = { status: 'error', message: pesanDariLemparan(galat) };
    }

    if (hasil.status !== 'ok') {
      try {
        opsi.gulungBalik?.();
      } catch {
        // Gulung balik yang rusak tidak boleh menelan pesan galat.
      }
      efek.galat(pesanDariHasil(hasil));
      return null;
    }

    if (opsi.sukses?.trim()) efek.sukses(opsi.sukses);
    return hasil;
  } finally {
    // Lepas kunci lebih dulu supaya tombol tetap bisa dipakai walau callback
    // proses melempar.
    aksiBerjalan.delete(kunci);
    efek.proses(kunci, false);
  }
}
