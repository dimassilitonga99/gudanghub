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
 * tetap bisa diimpor di Node tanpa ikut memuat kode jaringan atau peramban.
 */
type HasilApi = { status: string; message?: string; [k: string]: unknown };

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
  if (galat instanceof Error && galat.message.trim()) return galat.message;
  if (typeof galat === 'string' && galat.trim()) return galat;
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
 */
export async function jalankanAksi(
  kunci: string,
  aksi: () => Promise<HasilApi>,
  opsi: OpsiAksi,
  efek: EfekAksi,
): Promise<HasilApi | null> {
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

    let hasil: HasilApi;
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

    if (opsi.sukses) efek.sukses(opsi.sukses);
    return hasil;
  } finally {
    // Lepas kunci lebih dulu supaya tombol tetap bisa dipakai walau callback
    // proses melempar.
    aksiBerjalan.delete(kunci);
    efek.proses(kunci, false);
  }
}
