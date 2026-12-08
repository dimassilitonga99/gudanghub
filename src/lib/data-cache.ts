/**
 * Cache data klien: satu-satunya jalur baca data di aplikasi.
 *
 * Berkas ini TIDAK mengimpor React dan tidak menyentuh jaringan. Ia hanya peta data
 * terakhir per kunci plus daftar pelanggan. Dua aturan yang membuatnya berguna:
 * (1) `catatGalat` tidak pernah mengosongkan `data`, sehingga penyegaran yang gagal
 * membiarkan layar tetap terisi; (2) setiap perubahan menaikkan `versi` dan memanggil
 * pelanggan secara SINKRON, sehingga `useSyncExternalStore` bisa memakai `versi`
 * sebagai penanda perubahan yang stabil.
 */

export interface Entri<T> {
  data: T | undefined;
  galat: string;
  menyegarkan: boolean;
  versi: number;
}

/** Keadaan awal sebuah kunci: belum pernah ditulis, tanpa galat, tidak menyegarkan. */
function entriKosong(): Entri<unknown> {
  return { data: undefined, galat: '', menyegarkan: false, versi: 0 };
}

const petaEntri = new Map<string, Entri<unknown>>();
const petaPelanggan = new Map<string, Set<() => void>>();

/**
 * Ambil entri dari peta, buat malas bila belum ada.
 *
 * Entri yang belum ada sengaja dimasukkan ke peta supaya `baca` selalu
 * mengembalikan objek yang sama sampai ada perubahan. `useSyncExternalStore`
 * membandingkan snapshot dengan `Object.is`; kalau setiap `baca` membuat objek
 * baru, React akan menganggap store terus berubah dan berputar tanpa henti.
 */
function ambilEntri(kunci: string): Entri<unknown> {
  let entri = petaEntri.get(kunci);
  if (!entri) {
    entri = entriKosong();
    petaEntri.set(kunci, entri);
  }
  return entri;
}

/**
 * Panggil pelanggan SETELAH data berubah, dengan salinan daftar lebih dulu.
 *
 * Pelanggan boleh melepas dirinya sendiri di tengah iterasi (React melakukannya
 * saat komponen dilepas). Mengiterasi `Set` yang sedang dimutasi bisa melewati
 * pelanggan lain, jadi iterasi dilakukan pada array salinan.
 */
function beriTahu(kunci: string): void {
  const pelanggan = petaPelanggan.get(kunci);
  if (!pelanggan || pelanggan.size === 0) return;
  for (const fn of Array.from(pelanggan)) {
    try {
      fn();
    } catch {
      // Satu pelanggan yang rusak tidak boleh menghentikan pelanggan lain.
    }
  }
}

/** Baca entri terkini. Kunci yang belum pernah ditulis mengembalikan keadaan awal. */
export function baca<T>(kunci: string): Entri<T> {
  return ambilEntri(kunci) as Entri<T>;
}

/**
 * Simpan data baru untuk sebuah kunci.
 *
 * `versi` naik SETIAP kali, termasuk bila data yang ditulis sama persis. Versi
 * adalah penanda perubahan untuk `useSyncExternalStore`; tanpa kenaikan itu,
 * layar tidak dirender ulang setelah penyegaran yang hasilnya identik dan
 * penanda `menyegarkan` bisa tertinggal.
 */
export function tulis<T>(kunci: string, data: T): void {
  const lama = ambilEntri(kunci);
  petaEntri.set(kunci, {
    data,
    // Data baru membatalkan galat lama.
    galat: '',
    menyegarkan: lama.menyegarkan,
    versi: lama.versi + 1,
  });
  beriTahu(kunci);
}

/**
 * Ubah data di tempat secara sinkron tanpa memuat ulang.
 *
 * Bila `fn` mengembalikan `undefined`, tidak ada yang berubah: data, versi, dan
 * pelanggan semuanya dibiarkan. Inilah yang membuat gulung balik aman saat data
 * lama belum pernah ada.
 */
export function tambal<T>(kunci: string, fn: (lama: T | undefined) => T | undefined): void {
  const lama = ambilEntri(kunci);
  const hasil = fn(lama.data as T | undefined);
  if (hasil === undefined) return;
  petaEntri.set(kunci, {
    data: hasil,
    galat: lama.galat,
    menyegarkan: lama.menyegarkan,
    versi: lama.versi + 1,
  });
  beriTahu(kunci);
}

/**
 * Catat galat tanpa menyentuh data dan tanpa menaikkan versi.
 *
 * Ini janji inti kepada pengguna: penyegaran yang gagal tidak boleh mengosongkan
 * layar. Yang berubah hanya pesan galat, dan pelanggan tetap diberi tahu supaya
 * pesan itu terlihat.
 */
export function catatGalat(kunci: string, pesan: string): void {
  const lama = ambilEntri(kunci);
  if (lama.galat === pesan) return;
  petaEntri.set(kunci, {
    data: lama.data,
    galat: pesan,
    menyegarkan: lama.menyegarkan,
    versi: lama.versi,
  });
  beriTahu(kunci);
}

/** Ubah penanda penyegaran saja; data dan versi tidak disentuh. */
export function tandaiSegar(kunci: string, nilai: boolean): void {
  const lama = ambilEntri(kunci);
  if (lama.menyegarkan === nilai) return;
  petaEntri.set(kunci, {
    data: lama.data,
    galat: lama.galat,
    menyegarkan: nilai,
    versi: lama.versi,
  });
  beriTahu(kunci);
}

/**
 * Berlangganan perubahan satu kunci.
 *
 * Pelepasnya idempoten: komponen React boleh memanggilnya lebih dari sekali
 * (StrictMode) tanpa melempar. Pelanggan kunci lain tidak pernah dipanggil.
 */
export function langgan(kunci: string, fn: () => void): () => void {
  let pelanggan = petaPelanggan.get(kunci);
  if (!pelanggan) {
    pelanggan = new Set<() => void>();
    petaPelanggan.set(kunci, pelanggan);
  }
  // Pembungkus unik membuat dua langganan dengan fungsi yang sama tetap bisa
  // dilepas satu per satu.
  let aktif = true;
  const pembungkus = () => {
    if (aktif) fn();
  };
  pelanggan.add(pembungkus);
  return () => {
    if (!aktif) return;
    aktif = false;
    pelanggan.delete(pembungkus);
    if (pelanggan.size === 0) petaPelanggan.delete(kunci);
  };
}

/**
 * Lupakan data satu kunci dan kembalikan ke keadaan belum pernah ditulis.
 * Pelanggannya diberi tahu supaya layar yang memakai kunci itu ikut kosong.
 */
export function lupakan(kunci: string): void {
  petaEntri.delete(kunci);
  beriTahu(kunci);
}

/**
 * Kosongkan seluruh peta data. Hanya untuk tes (mis. reset antar kasus), bukan
 * untuk alur aplikasi.
 *
 * Daftar pelanggan sengaja TIDAK dibuang dan pelanggannya tetap diberi tahu:
 * komponen yang sedang terpasang tidak boleh kehilangan langganannya hanya
 * karena cache direset. Kalau langganan ikut dihapus, komponen itu tidak akan
 * pernah menerima kabar lagi dan layarnya membeku pada data lama.
 */
export function bersihkanSemua(): void {
  const kunciBerpelanggan = Array.from(petaPelanggan.keys());
  petaEntri.clear();
  for (const kunci of kunciBerpelanggan) {
    beriTahu(kunci);
  }
}

/**
 * Kunci cache yang dipakai bersama seluruh halaman.
 *
 * Nilainya string sederhana dan unik per jenis data; kunci detail menyertakan
 * `orderId` supaya tiap order punya cache sendiri.
 */
export const KUNCI: {
  pengirimanDaftar: string;
  pengirimanDetail(orderId: string): string;
  dashboard: string;
  laporan: string;
  rekap: string;
  label: string;
  picker: string;
} = Object.freeze({
  pengirimanDaftar: 'pengiriman:daftar',
  pengirimanDetail(orderId: string): string {
    return 'pengiriman:detail:' + orderId;
  },
  dashboard: 'dashboard',
  laporan: 'laporan',
  rekap: 'rekap',
  label: 'label',
  picker: 'picker',
});
