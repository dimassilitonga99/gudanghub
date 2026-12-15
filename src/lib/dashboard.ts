// Aturan tampilan Dashboard yang mudah salah dan tidak menimbulkan error.
//
// Semua fungsi di sini MURNI: tanpa React, tanpa jaringan. Alasannya sama dengan
// `lib/picker.ts` dan `components/dashboard/preferensi.ts` - keputusan yang
// tinggal di dalam JSX tidak bisa diuji. Mutannya tetap "terlihat benar" di layar
// dan lolos semua tes berbasis teks.
//
// Tiga keputusan yang dipindahkan ke sini, semuanya pernah salah di halaman:
//
//   1. Preferensi yang dipakai layar: hasil simpan lokal SELAMA belum tercermin
//      di data server, lalu data server. Kalau arahnya dibalik, penyimpanan yang
//      ditolak server tetap tampil seolah tersimpan.
//   2. Apakah skeleton/galat/layar penuh yang ditampilkan. Skeleton di atas data
//      yang sudah ada membuat pengguna kehilangan posisi gulir, persis seperti F5.
//   3. Bentuk nilai yang dikirim saat menyimpan pengaturan: selalu dirapikan
//      lebih dulu, sehingga layar tidak pernah menampilkan pengaturan yang
//      sebenarnya akan ditolak server.
import type { PreferensiDashboard } from '../components/dashboard/preferensi';
import { rapikanPreferensiKlien } from '../components/dashboard/preferensi';
import type { RingkasanDashboard } from '../components/dashboard/tipe';

/** Keadaan layar Dashboard, diputuskan satu tempat. */
export type KeadaanDashboard = 'memuat' | 'galat' | 'siap';

/**
 * Preferensi yang ditampilkan layar.
 *
 * `lokal` adalah hasil penyimpanan yang BELUM tercermin di data server. Selama
 * `lokal` ada, ia yang dipakai: pengguna baru saja menekan Simpan dan harus
 * melihat hasilnya seketika. Setelah penyegaran selesai, pemanggil mengosongkan
 * `lokal` sehingga server kembali menjadi satu-satunya sumber kebenaran.
 *
 * Nilai asing dari server TIDAK boleh lolos ke sini: `ringkasan.tab` bisa
 * berbentuk apa pun (versi lama, respons terpotong). Setiap field diperiksa
 * bentuknya, dan yang tidak sah menjadi daftar kosong - bukan diteruskan apa
 * adanya ke `susunTab`, yang akan memperlakukannya sebagai urutan tab.
 */
export function preferensiTampil(
  lokal: PreferensiDashboard | null | undefined,
  ringkasan: RingkasanDashboard | null | undefined,
): PreferensiDashboard {
  if (lokal && typeof lokal === 'object') return lokal;
  const tab = ringkasan?.tab;
  return {
    tabPembuka: typeof tab?.pembuka === 'string' ? tab.pembuka : '',
    urutanTab: Array.isArray(tab?.urutan) ? tab.urutan : [],
    tabTersembunyi: Array.isArray(tab?.tersembunyi) ? tab.tersembunyi : [],
  };
}

/**
 * Layar apa yang ditampilkan.
 *
 * Skeleton HANYA saat data belum pernah ada. Setelah data pertama tiba,
 * penyegaran berikutnya tidak boleh mengganti layar dengan skeleton: pengguna
 * kehilangan posisi gulir dan pengaturan yang sedang diisi.
 *
 * Galat hanya menguasai layar bila TIDAK ada data. Galat di atas data yang sudah
 * tampil ditampilkan sebagai bilah, bukan layar penuh - datanya masih sah.
 */
export function keadaanDashboard(
  memuat: boolean,
  galat: string,
  adaData: boolean,
): KeadaanDashboard {
  if (adaData) return 'siap';
  if (memuat) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  return 'memuat';
}

/**
 * Apakah daftar selisih yang ditampilkan lebih sedikit daripada angka header.
 *
 * Angka header berasal dari COUNT di server; daftar di bawahnya dibatasi LIMIT.
 * Pada data besar keduanya berbeda, dan header "150 selisih" di atas daftar
 * berisi 100 baris membuat admin mengira 50 sisanya sudah hilang. Angka server
 * tetap dipakai - ia yang benar - tetapi keterbatasan daftar WAJIB disebut.
 *
 * `terbatas` adalah penanda server bahwa daftar memang dipotong. Tanpa penanda
 * itu, selisih angka bisa berarti hal lain, dan menuduh "dipotong" akan salah.
 */
export function selisihTerpotong(
  terbatas: boolean,
  terbuka: number,
  jumlahBelum: number,
): boolean {
  if (terbatas !== true) return false;
  // Angka yang tidak terbaca BUKAN nol. Menebaknya nol akan membuat fungsi ini
  // mengklaim "daftar dipotong" untuk data yang sebenarnya belum diketahui -
  // peringatan palsu yang lama-lama diabaikan petugas.
  if (typeof terbuka !== 'number' || !Number.isFinite(terbuka)) return false;
  if (typeof jumlahBelum !== 'number' || !Number.isFinite(jumlahBelum)) return false;
  return terbuka > jumlahBelum;
}

/**
 * Badge ringkas jumlah kertas surat jalan pada satu baris pengiriman.
 *
 * Kenapa di sini, bukan di JSX: keputusan bercabang di dalam komponen tidak
 * bisa diuji tanpa merender seluruh halaman, dan itulah kelas cacat yang
 * berulang di proyek ini. Fungsi ini murni supaya bisa diuji langsung.
 *
 * Aturan, semuanya disengaja:
 *
 *  - `revisi_maks` (basis 0) MENANG atas jumlah lembar. Kertas yang pernah
 *    terbit ulang adalah hal yang paling perlu diketahui admin: nomornya
 *    berubah, dan kertas lama sudah tidak berlaku.
 *  - Tanpa revisi dan hanya SATU lembar, badge kosong. Satu kertas adalah
 *    keadaan normal; menuliskannya di setiap kartu hanya menambah kebisingan.
 *  - Nilai yang tidak terbaca menghasilkan badge kosong, BUKAN angka karangan.
 *    `'3'` bukan angka: mencetak "+3 lembar" dari string berarti badge
 *    mengklaim sesuatu yang tidak pernah dikatakan server.
 *  - Field lama `revisi_aktif` tidak dibaca sama sekali. Server sudah tidak
 *    mengirimnya; membacanya akan membuat badge tampak benar karena kebetulan
 *    ada angka lain di baris yang sama.
 */
export function badgePengiriman(baris: unknown): string {
  if (!baris || typeof baris !== 'object') return '';
  const r = baris as { jumlah_lembar?: unknown; revisi_maks?: unknown };

  const revisi = r.revisi_maks;
  // `revisi_maks` yang terbaca sebagai bilangan bulat >= 0 berarti kertas ini
  // pernah terbit ulang. `null` (belum ada lembar aktif) BUKAN revisi.
  if (typeof revisi === 'number' && Number.isInteger(revisi) && revisi > 0) {
    return 'revisi ' + revisi;
  }

  const jumlah = r.jumlah_lembar;
  if (typeof jumlah === 'number' && Number.isInteger(jumlah) && jumlah > 1) {
    return '+' + jumlah + ' lembar';
  }

  return '';
}

/**
 * Nilai yang dikirim saat menyimpan pengaturan dashboard.
 *
 * Selalu lewat `rapikanPreferensiKlien`: tab wajib dikeluarkan dari daftar
 * tersembunyi dan tab pembuka yang tidak sah diganti. Tanpa ini, layar bisa
 * menampilkan pengaturan yang pasti ditolak server, lalu pengguna melihat pesan
 * galat untuk sesuatu yang bisa dirapikan sendiri.
 */
export function permintaanSimpanPreferensi(nilai: PreferensiDashboard): {
  tabPembuka: string;
  urutanTab: string[];
  tabTersembunyi: string[];
} {
  return rapikanPreferensiKlien(nilai);
}

/**
 * Preferensi hasil jawaban server, dengan cadangan nilai yang tadi dikirim.
 *
 * Server mengembalikan preferensi yang SUDAH dirapikan. Yang dipakai adalah
 * jawaban server, bukan yang dikirim: kalau tidak, layar menampilkan pengaturan
 * yang sebenarnya ditolak. Field yang tidak dikembalikan (atau bentuknya salah)
 * memakai nilai yang dikirim, supaya satu field hilang tidak mengosongkan
 * seluruh pengaturan.
 */
export function preferensiDariJawaban(
  jawaban: unknown,
  dikirim: PreferensiDashboard,
): Required<PreferensiDashboard> {
  const d = (jawaban && typeof jawaban === 'object' ? jawaban : {}) as PreferensiDashboard;
  const teks = (nilai: unknown, cadangan: string): string =>
    typeof nilai === 'string' ? nilai : cadangan;
  const daftar = (nilai: unknown, cadangan: string[] | undefined): string[] =>
    Array.isArray(nilai) ? nilai.map((x) => String(x ?? '')) : Array.isArray(cadangan) ? cadangan : [];
  return {
    tabPembuka: teks(d.tabPembuka, String(dikirim.tabPembuka ?? '')),
    urutanTab: daftar(d.urutanTab, dikirim.urutanTab),
    tabTersembunyi: daftar(d.tabTersembunyi, dikirim.tabTersembunyi),
  };
}

/**
 * Tab yang aktif setelah keadaan berubah.
 *
 * Kenapa ini dipisah dan bukan `if` di dalam efek: tab pembuka dari preferensi
 * SERVER datang BELAKANGAN. Versi sebelumnya hanya memeriksa "apakah tab aktif
 * masih ada di daftar" - dan tab bawaan SELALU ada di daftar, sehingga preferensi
 * `tabPembuka` dari server TIDAK PERNAH dipakai. Admin yang menyetel "buka
 * Pengiriman" tetap mendarat di Hari Ini, tanpa satu pun galat.
 *
 * `siap` WAJIB diperhatikan. Sebelum data tiba, preferensi masih kosong dan
 * `tabPembukaValid` mengembalikan tab bawaan; menerapkannya saat itu membuat
 * pembuka dari server dianggap "sudah diterapkan" dan diabaikan selamanya. Jadi
 * pembuka baru diterapkan SETELAH data ada, dan hanya SEKALI - sesudah itu
 * pilihan pengguna tidak pernah ditimpa, termasuk saat penyegaran datang dengan
 * preferensi yang sama.
 *
 * Nilai asing tidak boleh menang: pembuka yang tidak ada di daftar tab tampil
 * jatuh ke tab pertama, bukan ke tab tersembunyi (yang akan membuka layar kosong).
 */
export function tabAktifBerikutnya(keadaan: {
  tabAktif: string;
  idTampil: readonly string[] | null | undefined;
  pembuka: string;
  pembukaSudahDiterapkan: boolean;
  siap: boolean;
}): { tabAktif: string; pembukaSudahDiterapkan: boolean } {
  const idTampil = (Array.isArray(keadaan?.idTampil) ? keadaan.idTampil : [])
    .map((x) => String(x ?? ''))
    .filter(Boolean);
  const sekarang = String(keadaan?.tabAktif ?? '');
  const pembuka = String(keadaan?.pembuka ?? '');
  const sudah = keadaan?.pembukaSudahDiterapkan === true;

  // Belum ada data: preferensi masih kosong, jadi belum ada yang bisa diterapkan.
  if (keadaan?.siap !== true) return { tabAktif: sekarang, pembukaSudahDiterapkan: sudah };

  if (idTampil.length === 0) return { tabAktif: sekarang, pembukaSudahDiterapkan: sudah };

  if (!sudah) {
    const pilihan = idTampil.includes(pembuka) ? pembuka : idTampil[0];
    return { tabAktif: pilihan, pembukaSudahDiterapkan: true };
  }

  if (sekarang && idTampil.includes(sekarang)) {
    return { tabAktif: sekarang, pembukaSudahDiterapkan: sudah };
  }
  return { tabAktif: idTampil[0], pembukaSudahDiterapkan: sudah };
}
