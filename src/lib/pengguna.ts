// Aturan tampilan halaman Kelola User, dipindah keluar dari JSX supaya bisa
// diuji sebagai perilaku.
//
// Halaman ini mengelola AKUN dan CABANG. Kesalahan di sini tidak menimbulkan
// error: ia membuat admin mengira daftar sudah kosong, atau menyimpan user
// dengan cabang yang salah, dan baru ketahuan saat orang itu tidak bisa login.
//
// Berkas ini murni: tanpa React, tanpa jaringan, tanpa `window`.

/** Keadaan satu daftar (user atau cabang) di halaman. */
export type KeadaanDaftar = 'memuat' | 'galat' | 'siap';

/**
 * Keadaan sebuah daftar.
 *
 * Tiga aturan yang mengikat:
 *
 * 1. Ada isi berarti SIAP, apa pun penanda lainnya. Mengganti daftar yang sudah
 *    tampil dengan "Memuat…" setiap kali admin menyimpan sesuatu membuat layar
 *    berkedip dan posisi gulir hilang - persis seperti menekan F5.
 * 2. Kosong dan masih memuat berarti MEMUAT. Ini satu-satunya keadaan yang boleh
 *    menampilkan penanda muat.
 * 3. Kosong, selesai memuat, dan ada pesan galat berarti GALAT.
 *
 * Daftar KOSONG dari server yang sukses BUKAN galat dan BUKAN muat: "Belum ada
 * user" adalah keadaan yang sah. Karena itu jatuh ke SIAP - menggantungkannya
 * pada penanda muat selamanya membuat admin mengira halaman rusak.
 */
export function keadaanDaftar(
  memuat: boolean,
  galat: string,
  jumlahIsi: number,
): KeadaanDaftar {
  const isi = Number.isFinite(jumlahIsi) ? jumlahIsi : 0;
  if (isi > 0) return 'siap';
  if (memuat === true) return 'memuat';
  const pesan = typeof galat === 'string' ? galat.trim() : '';
  if (pesan) return 'galat';
  return 'siap';
}

/** Apakah cabang wajib dipilih untuk peran ini. */
export function wajibCabang(peran: string): boolean {
  // Hanya peran `cabang` yang terikat SATU cabang. `admin` dan `checker`
  // bekerja lintas cabang; `picker` memakai `cabangAkses` (banyak cabang),
  // sehingga `idCabang` tunggal tidak berlaku untuknya.
  return peran === 'cabang';
}

/** Apakah daftar cabang akses dipakai untuk peran ini. */
export function wajibCabangAkses(peran: string): boolean {
  return peran === 'picker';
}

/**
 * Alasan formulir user tidak boleh disimpan, atau `''` bila boleh.
 *
 * Dipisah dari halaman supaya bisa diuji tanpa merender apa pun. Versi lama
 * memeriksa `uForm.role === 'picker' && cabangAkses.length === 0` dan
 * `role === 'cabang' && !idCabang` di dalam handler; dua syarat itu mudah
 * tertukar tanpa mengubah teks apa pun.
 *
 * Urutan pemeriksaan mengikat: username/nama lebih dulu, karena pesan "pilih
 * cabang" untuk formulir yang belum diisi sama sekali menyesatkan.
 */
export function alasanUserTidakSah(bentuk: {
  username?: unknown;
  nama?: unknown;
  role?: unknown;
  idCabang?: unknown;
  cabangAkses?: unknown;
}): string {
  const username = String(bentuk?.username ?? '').trim();
  const nama = String(bentuk?.nama ?? '').trim();
  if (!username || !nama) return 'Username dan nama wajib diisi.';

  const peran = String(bentuk?.role ?? '');
  if (wajibCabangAkses(peran)) {
    const akses = Array.isArray(bentuk?.cabangAkses) ? bentuk.cabangAkses : [];
    // Setiap entri harus terisi: `['']` panjangnya 1 tetapi tidak menunjuk
    // cabang mana pun, dan picker itu tidak akan bisa melihat order apa pun.
    const sah = akses.filter((c) => String(c ?? '').trim() !== '');
    if (sah.length === 0) return 'Pilih minimal satu cabang untuk picker.';
  }
  if (wajibCabang(peran)) {
    if (!String(bentuk?.idCabang ?? '').trim()) return 'Pilih cabang untuk role ini.';
  }
  return '';
}

/**
 * Alasan formulir cabang tidak boleh disimpan, atau `''` bila boleh.
 *
 * Kode cabang di-`trim`: kode berisi spasi saja lolos pemeriksaan `!id` dan
 * tersimpan sebagai cabang tanpa kode yang tidak bisa dipilih siapa pun.
 */
export function alasanCabangTidakSah(bentuk: {
  id?: unknown;
  nama?: unknown;
}): string {
  const id = String(bentuk?.id ?? '').trim();
  const nama = String(bentuk?.nama ?? '').trim();
  if (!id || !nama) return 'Kode dan nama cabang wajib diisi.';
  return '';
}

/**
 * Apakah cabang dengan kode ini SUDAH ada.
 *
 * Dibandingkan dalam huruf besar dan setelah `trim`: kode `cb004` dan `CB004`
 * adalah cabang yang sama bagi server, tetapi perbandingan peka huruf membuat
 * halaman mengira sedang MENAMBAH cabang baru lalu memanggil `create` untuk kode
 * yang sudah ada.
 */
export function cabangSudahAda(daftar: readonly { id?: unknown }[] | null | undefined, kode: string): boolean {
  const cari = String(kode ?? '').trim().toUpperCase();
  if (!cari || !Array.isArray(daftar)) return false;
  return daftar.some((c) => String(c?.id ?? '').trim().toUpperCase() === cari);
}

/**
 * Bentuk kiriman user ke server.
 *
 * Dua aturan yang mengikat:
 *
 * 1. `idCabang` dikosongkan untuk peran yang tidak terikat satu cabang. Tanpa
 *    ini, sisa pilihan sebelumnya ikut terkirim dan server menyimpannya.
 * 2. `cabangAkses` hanya untuk picker. Mengirimnya untuk peran lain membuat
 *    server menyimpan akses yang tidak pernah ditampilkan di formulir.
 *
 * `id` hanya disertakan bila memang mengubah user yang sudah ada: mengirim
 * `id: 0` membuat server memperlakukannya sebagai "user id 0".
 */
export function kirimanUser(bentuk: {
  id?: unknown;
  username?: unknown;
  nama?: unknown;
  role?: unknown;
  idCabang?: unknown;
  cabangAkses?: unknown;
  active?: unknown;
  password?: unknown;
}): Record<string, unknown> {
  const peran = String(bentuk?.role ?? '');
  const id = Number(bentuk?.id);
  const sandi = String(bentuk?.password ?? '').trim();
  const kiriman: Record<string, unknown> = {
    username: String(bentuk?.username ?? '').trim(),
    nama: String(bentuk?.nama ?? '').trim(),
    role: peran,
    idCabang: wajibCabang(peran) || peran === 'picker' ? String(bentuk?.idCabang ?? '') : '',
    cabangAkses: wajibCabangAkses(peran)
      ? (Array.isArray(bentuk?.cabangAkses) ? bentuk.cabangAkses : [])
          .map((c) => String(c ?? '').trim())
          .filter((c) => c !== '')
      : [],
    active: bentuk?.active !== false,
  };
  if (Number.isFinite(id) && id > 0) kiriman.id = id;
  // Sandi kosong berarti "jangan ubah". Mengirim string kosong membuat server
  // menyimpan hash dari string kosong, dan user itu tidak bisa login.
  if (sandi) kiriman.password = sandi;
  return kiriman;
}

/**
 * Apakah tombol simpan harus dimatikan.
 *
 * Hanya penanda proses yang dipakai - BUKAN validitas formulir. Tombol yang mati
 * karena formulir belum lengkap membuat admin tidak pernah tahu APA yang kurang;
 * pesan galatnya baru muncul setelah ia menekan tombol. Karena itu tombol tetap
 * aktif dan pesannya muncul saat ditekan.
 */
export function tombolSimpanMati(sedangMenyimpan: boolean): boolean {
  return sedangMenyimpan === true;
}
