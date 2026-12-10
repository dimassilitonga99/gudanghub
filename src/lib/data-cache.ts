/**
 * Cache data klien: satu-satunya jalur baca data di aplikasi.
 *
 * Berkas ini TIDAK mengimpor React dan tidak menyentuh jaringan. Ia hanya peta data
 * terakhir per kunci plus daftar pelanggan. Dua aturan yang membuatnya berguna:
 * (1) `catatGalat` tidak pernah mengosongkan `data`, sehingga penyegaran yang gagal
 * membiarkan layar tetap terisi; (2) setiap perubahan pada `data` menaikkan `versi`
 * dan memanggil pelanggan secara SINKRON. `catatGalat` dan `tandaiSegar` mengubah
 * entri TANPA menaikkan `versi`, karena kegagalan penyegaran bukan perubahan data.
 * Akibatnya `useSyncExternalStore` WAJIB memakai identitas objek entri dari `baca()`
 * sebagai `getSnapshot`, BUKAN `versi`: hanya identitas objek yang berubah pada
 * ketiga jenis perubahan itu.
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
 * `versi` naik SETIAP kali, termasuk bila data yang ditulis sama persis, dan
 * entri diganti dengan objek baru sehingga snapshot `useSyncExternalStore`
 * berubah. Tanpa itu, penyegaran yang hasilnya identik tidak memberi kabar yang
 * bisa dibedakan dan penanda `menyegarkan` bisa tertinggal.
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
 * Kosongkan seluruh peta data DAN seluruh daftar pelanggan. Hanya untuk tes
 * (mis. reset antar kasus), bukan untuk alur aplikasi.
 *
 * Tidak ada komponen terpasang saat fungsi ini dipanggil, karena ia hanya
 * dipakai tes. Langganan yang lupa dilepas harus ikut mati supaya tidak
 * mengontaminasi kasus tes berikutnya.
 */
export function bersihkanSemua(): void {
  petaEntri.clear();
  petaPelanggan.clear();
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
  terima(token: string): string;
  dashboard: string;
  laporan: string;
  laporanDaftar: string;
  rekap: string;
  rekapPratinjau(kunci: string): string;
  rekapArsip: string;
  label: string;
  labelDaftar(q: string, belum: boolean): string;
  penggunaDaftar: string;
  cabangDaftar: string;
  picker: string;
  pickerDaftar: string;
} = Object.freeze({
  pengirimanDaftar: 'pengiriman:daftar',
  pengirimanDetail(orderId: string): string {
    return 'pengiriman:detail:' + orderId;
  },
  /**
   * Data halaman penerimaan cabang, per TOKEN QR.
   *
   * Sengaja TIDAK memakai `pengirimanDetail(orderId)`: halaman `/terima/:token`
   * tidak tahu `orderId`, dan dua token berbeda untuk order yang sama (token
   * lama kedaluwarsa lalu diterbitkan ulang) tidak boleh berbagi entri cache -
   * yang satu sudah habis dipakai, yang lain masih sah.
   */
  terima(token: string): string {
    return 'terima:' + token;
  },
  dashboard: 'dashboard',
  laporan: 'laporan',
  /**
   * Daftar order untuk halaman Laporan.
   *
   * Terpisah dari `laporan`: kunci `laporan` menyimpan data rekap/statistik yang
   * bentuknya berbeda. Berbagi satu kunci berarti salah satu halaman membaca
   * bentuk milik halaman lain dan tampil kosong tanpa galat.
   */
  laporanDaftar: 'laporan:daftar',
  rekap: 'rekap',
  /**
   * Pratinjau rekap, PER KOMBINASI FILTER.
   *
   * Satu kunci untuk semua filter berarti berpindah periode menampilkan angka
   * periode sebelumnya - angka yang benar untuk waktu yang salah, dan tidak
   * pernah terlihat sebagai galat.
   */
  rekapPratinjau(kunci: string): string {
    return 'rekap:pratinjau:' + kunci;
  },
  rekapArsip: 'rekap:arsip',
  label: 'label',
  /**
   * Daftar label, PER pencarian dan PER saringan "belum dicetak".
   *
   * Sama alasannya dengan `rekapPratinjau`: hasilnya bergantung pada filter, dan
   * satu kunci bersama akan menampilkan hasil pencarian sebelumnya.
   */
  labelDaftar(q: string, belum: boolean): string {
    return 'label:daftar:' + q + ':' + (belum ? '1' : '0');
  },
  /**
   * Daftar akun untuk halaman Kelola User.
   *
   * Terpisah dari `cabangDaftar`: user dan cabang adalah dua aksi Worker dengan
   * bentuk data berbeda. Berbagi satu kunci berarti salah satu daftar membaca
   * bentuk milik yang lain dan tampil kosong tanpa galat.
   */
  penggunaDaftar: 'pengguna:daftar',
  /**
   * Daftar cabang untuk halaman Kelola User.
   *
   * Sengaja TIDAK memakai cache bersama `cabang-store`: store itu menyimpan peta
   * `id -> { nama, pic }` untuk kebutuhan tampilan, sedangkan halaman ini butuh
   * baris lengkap (`telepon`, `alamat`) untuk formulir edit. Bentuknya berbeda,
   * jadi kuncinya harus berbeda.
   */
  cabangDaftar: 'cabang:daftar',
  picker: 'picker',
  /**
   * Daftar order untuk halaman picker, dari aksi Worker `getOrders`.
   *
   * Sengaja TERPISAH dari `pengirimanDaftar`: `getOrders` memakai kunci HURUF
   * BESAR (`ORDER_ID`, `ID_CABANG`, `STATUS`, `TANGGAL_ORDER`, `DETAIL`,
   * `STOK_PICKER`), sedangkan `getPengiriman` memakai huruf kecil (`id`,
   * `cabangId`, `status`). Berbagi satu kunci berarti salah satu halaman
   * membaca bentuk milik halaman lain: daftar pengiriman akan tampil kosong
   * atau barisnya kehilangan seluruh field.
   */
  pickerDaftar: 'picker:daftar',
});
