/**
 * Aturan tampilan dan pengisian halaman penerimaan cabang (`/terima/:token`).
 *
 * Dipisah dari komponennya supaya bisa diuji tanpa peramban. Kesalahan di sini
 * tidak pernah menimbulkan error: halaman tetap tampil, isian tetap bisa
 * diketik, dan hasil akhirnya benar - yang hilang hanya ketikan pengguna atau
 * layar yang salah pilih. Itu persis jenis cacat yang tidak tertangkap tes klik
 * biasa, jadi aturannya diuji sebagai fungsi murni.
 *
 * Bentuk data di bawah mengikuti respons `GET /pengiriman/terima/:token`
 * (`C:\Users\kassa\Documents\gudanghub-api\src\routes\pengiriman.js` baris
 * 2232-2282).
 */

export type HasilTerima = 'SESUAI' | 'KURANG_LEBIH' | 'SALAH_BARANG';

export interface BarisSuratTerima {
  orderItemId: number;
  kodeBarang: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
}

/** Baris `pengiriman_cek` tahap PENERIMA yang sudah tersimpan di server. */
export interface CekServerTerima {
  orderItemId: number;
  hasil: string;
  qtySurat: number;
  qtyNyata: number | null;
  selisih: number;
  catatan: string;
  fotoKey: string;
}

/**
 * Baris `pengiriman_ttd` yang sudah tersimpan di server.
 *
 * `ditandatanganiAt` opsional karena tambalan cache lokal sesudah unggah tanda
 * tangan tidak mengetahuinya: rute unggah hanya mengembalikan `peran`, `nama`,
 * dan `ttdKey` (`pengiriman.js` baris 2370), tanpa waktu penandatanganan.
 * Halaman tidak pernah menampilkan field itu, jadi menebaknya dengan jam
 * perangkat hanya akan menulis nilai yang bukan berasal dari server.
 */
export interface TtdServerTerima {
  peran: string;
  nama: string;
  ttdKey?: string;
  ditandatanganiAt?: string;
}

export interface DataTerima {
  order: {
    id: string;
    nomor: string;
    cabangId: string;
    tanggal: string;
    catatan: string;
    status: string;
  };
  pengiriman: {
    id: number;
    truk: string;
    plat: string;
    supir: string;
    jumlahKoli: number | null;
    berangkatAt: string | null;
  };
  /**
   * Lembar surat jalan yang dipindai QR-nya. `null` hanya untuk data lama
   * sebelum fase lembar; server sekarang SELALU mengirim lembar karena token
   * terikat pada satu kertas.
   *
   * Bentuknya objek tunggal, bukan larik: satu QR membuka satu kertas, dan
   * halaman ini hanya boleh menerima barang yang tercetak di kertas itu.
   */
  lembar: {
    id: number;
    urutan: number;
    /** Basis 0: kertas pertama = 0, jadi label "Revisi 1" baru muncul saat >= 1. */
    revisiKe: number;
    nomorSj: string;
    nomorTransaksi: string;
    kodeToko: string;
    tanggal: string;
  } | null;
  baris: BarisSuratTerima[];
  ttd: TtdServerTerima[];
  cek: CekServerTerima[];
  token: { expiresAt: string };
}

/** Isian pemeriksaan satu baris, sebagaimana dipakai halaman (state lokal). */
export interface IsianCekTerima {
  orderItemId: number;
  /**
   * `null` berarti BELUM ADA KEPUTUSAN yang sah untuk baris ini: server
   * mengirim nilai `hasil` yang tidak dikenal halaman ini.
   *
   * Nilai asing sengaja tidak dilipat menjadi `SESUAI`. Melipatnya berarti
   * menampilkan baris sebagai "Sesuai" dan mengirim `SESUAI` balik ke server,
   * yang lalu MENGHAPUS temuan asli pada baris `pengiriman_cek` tahap PENERIMA
   * (rute terima menulis ulang seluruh baris). Temuan lapangan tidak boleh
   * hilang karena versi klien tidak mengenal satu nilai baru.
   */
  hasil: HasilTerima | null;
  qtyNyata: string;
  catatan: string;
  fotoKey: string;
}

/** Keadaan tanda tangan satu peran, sebagaimana dipakai halaman (state lokal). */
export interface TtdLokalTerima {
  nama: string;
  dataUrl: string | null;
  terkirim: boolean;
}

/** Sumber isian: cukup bagian yang dibaca, supaya tes tidak perlu data penuh. */
export interface SumberIsianTerima {
  baris?: BarisSuratTerima[];
  cek?: CekServerTerima[];
}

/** Status akhir yang mungkin dicatat halaman ini. */
export type StatusAkhirTerima = 'RECEIVED' | 'RECEIVED_ISSUE';

/**
 * Peran tanda tangan yang dikenal halaman ini.
 *
 * Sama dengan `PERAN_TTD` di server (`pengiriman.js` baris 665): peran di luar
 * daftar itu ditolak rute unggah tanda tangan, jadi halaman tidak perlu membuat
 * slot untuknya.
 */
export const PERAN_TTD_TERIMA = ['SUPIR', 'PENERIMA'] as const;

/**
 * Kunci pengisian ulang isian pemeriksaan dan tanda tangan.
 *
 * Isinya `token` ditambah jumlah baris surat. Token ikut karena komponen ini
 * dipakai ulang saat rute berpindah dari satu QR ke QR lain tanpa di-unmount:
 * tanpa token, isian pengiriman lama akan tertinggal di layar pengiriman baru.
 * Jumlah baris ikut karena ia berubah bila yang dibuka benar-benar pengiriman
 * lain (susunan barangnya berbeda).
 *
 * Kenapa BUKAN field lain di `DataTerima`:
 *
 * - `order.status` selalu `SHIPPED` selama halaman ini bisa dipakai; rute buka
 *   menolak token bila status bukan `SHIPPED`, dan satu-satunya perubahan
 *   berikutnya adalah penerimaan final yang langsung mengganti layar dengan
 *   "selesai".
 * - `lembar.revisiKe` berubah saat admin menerbitkan ulang kertas itu, tetapi
 *   pemeriksaan penerimaan TIDAK terikat pada revisi: baris `pengiriman_cek`
 *   tahap PENERIMA disimpan dengan `lembar_id` kertas yang dipegang, bukan
 *   `revisi_ke`. Memakai nomor revisi sebagai kunci berarti menerbitkan kertas
 *   baru menghapus hasil periksa barang yang sudah diketik cabang, padahal
 *   barang fisiknya tidak berubah.
 * - `cek` hanya ditulis saat penerimaan final, yaitu tepat sebelum halaman
 *   berganti ke layar "selesai".
 * - `baris` hanya berubah bila susunan barangnya berubah, dan itulah satu-satunya
 *   perubahan bentuk yang memang menuntut isian baru.
 *
 * Karena itu penyegaran biasa (tab kembali terlihat, unggah foto, unggah tanda
 * tangan) TIDAK mengubah kunci ini, dan ketikan yang belum dikirim tidak pernah
 * tertimpa.
 */
export function kunciIsiTerima(
  token: string,
  baris?: BarisSuratTerima[] | null,
): string {
  const jumlah = Array.isArray(baris) ? baris.length : 0;
  return token + ':' + jumlah;
}

/** Angka dari server menjadi teks isian. Nol tetap "0", bukan string kosong. */
function keTeksAngka(nilai: number | null | undefined): string {
  if (nilai === null || nilai === undefined) return '';
  if (typeof nilai !== 'number' || !Number.isFinite(nilai)) return '';
  return String(nilai);
}

/**
 * Hasil pemeriksaan dari server, dipetakan ke nilai yang dikenal halaman.
 *
 * Dua keadaan yang berbeda dan tidak boleh digabung:
 *
 * - `undefined`/`null`/`''`: baris ini belum pernah diperiksa, jadi bawaan
 *   layar `SESUAI` dipakai - sama seperti perilaku sebelum halaman memakai
 *   cache.
 * - nilai LAIN yang tidak dikenal: server punya temuan yang tidak dikenal versi
 *   klien ini, dan hasilnya `null` - "belum diputuskan".
 *
 * Kenapa nilai asing tidak boleh jatuh ke `SESUAI`: rute terima MENGHAPUS lalu
 * MENULIS ULANG seluruh baris `pengiriman_cek` tahap PENERIMA dari isian yang
 * dikirim balik. Kalau server (repo terpisah, bisa ter-deploy lebih dulu)
 * menambah nilai `hasil` keempat, klien lama akan menampilkannya "Sesuai" dan
 * mengirim `SESUAI` balik - temuan asli hilang dari database, tercatat sebagai
 * sesuai padahal ada masalah. Arah salah yang "menguntungkan" inilah yang paling
 * berbahaya karena tidak menimbulkan galat apa pun.
 *
 * Dengan `null`, baris itu tampil sebagai belum diputuskan, dihitung kurang oleh
 * `ringkasKurang`, dan tombol terima tertahan sampai cabang memilih ulang.
 */
function keHasil(nilai: unknown): HasilTerima | null {
  if (nilai === 'SESUAI') return 'SESUAI';
  if (nilai === 'KURANG_LEBIH') return 'KURANG_LEBIH';
  if (nilai === 'SALAH_BARANG') return 'SALAH_BARANG';
  // Tidak ada baris pemeriksaan tersimpan: baris ini memang belum pernah
  // diperiksa, dan bawaan layar adalah "Sesuai" - sama seperti sebelum halaman
  // ini memakai cache. Membedakan "belum ada" dari "nilai asing" penting:
  // keduanya `undefined` bila digabung, padahal yang kedua berarti server punya
  // temuan yang tidak dikenal klien.
  if (nilai === undefined || nilai === null || nilai === '') return 'SESUAI';
  return null;
}

/**
 * Isian awal pemeriksaan per baris surat.
 *
 * Satu entri dibuat untuk SETIAP baris surat, termasuk yang belum punya
 * pemeriksaan tersimpan: baris tanpa entri akan dihitung "belum diperiksa" oleh
 * ringkasan kelengkapan dan tombol terima tidak pernah bisa ditekan.
 */
export function isiCekAwal(sumber: SumberIsianTerima = {}): Record<number, IsianCekTerima> {
  const baris = Array.isArray(sumber.baris) ? sumber.baris : [];
  const cek = Array.isArray(sumber.cek) ? sumber.cek : [];
  const hasil: Record<number, IsianCekTerima> = {};
  for (const b of baris) {
    const lama = cek.find((c) => c?.orderItemId === b.orderItemId);
    hasil[b.orderItemId] = {
      orderItemId: b.orderItemId,
      hasil: keHasil(lama?.hasil),
      qtyNyata: keTeksAngka(lama?.qtyNyata),
      catatan: lama?.catatan || '',
      fotoKey: lama?.fotoKey || '',
    };
  }
  return hasil;
}

/**
 * Isian awal tanda tangan untuk kedua peran.
 *
 * Tanda tangan yang sudah ada di server ditandai `terkirim` dan namanya
 * dipakai; yang belum ada dibiarkan kosong. `dataUrl` selalu null karena
 * gambarnya tidak pernah dikirim balik oleh server - goresan hanya hidup di
 * perangkat yang menggambarnya, dan goresan lama tidak boleh dipakai ulang
 * seolah-olah tanda tangan baru.
 *
 * Fungsi ini TIDAK menerima keadaan lokal, dan itu disengaja. Pemanggilnya
 * hanya menjalankannya ketika kunci pengisian berubah - yaitu saat pertama
 * kali data tiba atau saat rute berpindah ke token lain. Menerima keadaan lokal
 * di titik itu justru berbahaya: tanda tangan yang sudah terkirim untuk token
 * LAMA akan ikut terbawa ke token BARU, dan cabang melihat "Tersimpan" padahal
 * pengiriman itu belum ditandatangani siapa pun. Penyegaran biasa tidak
 * menjalankan fungsi ini sama sekali, jadi status `terkirim` di layar tetap
 * utuh tanpa perlu dipulihkan dari sini.
 */
export function isiTtdAwal(server?: TtdServerTerima[] | null): Record<string, TtdLokalTerima> {
  const daftar = Array.isArray(server) ? server : [];
  const hasil: Record<string, TtdLokalTerima> = {};
  for (const peran of PERAN_TTD_TERIMA) {
    const ada = daftar.find((t) => t?.peran === peran);
    hasil[peran] = ada
      ? { nama: ada.nama || '', dataUrl: null, terkirim: true }
      : { nama: '', dataUrl: null, terkirim: false };
  }
  return hasil;
}

/**
 * Tambal satu tanda tangan ke daftar `ttd` di cache, tanpa menunggu penyegaran.
 *
 * Kunci berkas hanya diketahui dari respons unggah, jadi menebaknya tidak
 * mungkin. `ttdKey` yang kosong (server tidak mengirimkannya) tetap dicatat
 * sebagai tanda tangan yang sah - yang penting bagi halaman adalah peran dan
 * namanya, dan baris `pengiriman_ttd` di server sudah ada.
 *
 * Entri peran yang sama DIGANTI, bukan ditambah: server menyimpan satu tanda
 * tangan per peran (`pengiriman.js` baris 2352-2357 menghapus yang lama lebih
 * dulu), jadi dua entri untuk satu peran hanya akan membuat halaman bingung
 * mana yang sah.
 */
export function tambalTtd(
  daftar: TtdServerTerima[] | undefined,
  peran: string,
  nama: string,
  ttdKey: string,
): TtdServerTerima[] {
  const lama = Array.isArray(daftar) ? daftar : [];
  const tanpaPeran = lama.filter((t) => t?.peran !== peran);
  const baru: TtdServerTerima = { peran, nama };
  if (ttdKey) baru.ttdKey = ttdKey;
  return [...tanpaPeran, baru];
}

/**
 * Kode galat yang boleh dipakai untuk memilih layar galat.
 *
 * `useResource` hanya menyimpan PESAN galat, bukan kodenya, jadi halaman
 * menyimpan kode di ref terpisah. Pemisahan itu membuka dua celah yang
 * keduanya nyata:
 *
 * 1. Dua permintaan bisa berjalan bersamaan dan yang lebih dulu dimulai belum
 *    tentu yang lebih dulu selesai, sehingga kode dari satu respons bisa
 *    menempel pada pesan dari respons lain.
 * 2. Komponen dipakai ulang saat rute berpindah dari satu token ke token lain,
 *    sehingga ref masih berisi kode token SEBELUMNYA saat token baru mulai
 *    dimuat.
 *
 * Karena itu kode hanya dipakai bila TOKEN dan PESANNYA sama persis dengan
 * yang sedang tampil.
 *
 * Pesan kosong berarti server tidak memberi alasan; `useResource` lalu memakai
 * pesan cadangannya sendiri. Pesan cadangan itu sengaja tidak ditiru di sini -
 * lebih baik layar galat umum daripada menebak kode dari pesan yang tidak
 * dicatat.
 *
 * Tidak ada penjagaan khusus untuk kode kosong: nilai baliknya memang
 * `simpanan.kode` itu sendiri, jadi kode kosong sudah otomatis berarti "tanpa
 * kode" tanpa cabang tambahan yang tidak bisa dibedakan hasilnya.
 */
export function kodeGalatTampil(
  simpanan: { token: string; kode: string; pesan: string } | undefined,
  galat: string,
  token: string,
): string {
  if (!simpanan) return '';
  if (!simpanan.pesan) return '';
  if (simpanan.token !== token) return '';
  return simpanan.pesan === galat ? simpanan.kode : '';
}

/**
 * Status akhir dari data yang tersimpan, bila ada.
 *
 * Dipakai supaya membuka ulang token yang SUDAH diterima di perangkat ini
 * langsung menampilkan layar "selesai" - bukan formulir yang sudah tidak bisa
 * dikirim, karena tokennya sudah habis dan server akan menjawab 410.
 */
export function statusAkhirTerima(status: string | undefined): StatusAkhirTerima | null {
  if (status === 'RECEIVED') return 'RECEIVED';
  if (status === 'RECEIVED_ISSUE') return 'RECEIVED_ISSUE';
  return null;
}

/** Keputusan layar mana yang dirender. */
export type LayarTerima =
  | { jenis: 'selesai'; status: StatusAkhirTerima }
  | { jenis: 'memuat' }
  | { jenis: 'galat' }
  | { jenis: 'siap' };

/**
 * Layar mana yang dirender.
 *
 * Urutannya mengikat:
 *
 * 1. `selesai` paling atas. Penerimaan sudah tercatat dan tokennya sudah habis,
 *    jadi tidak ada galat penyegaran yang boleh menggantikan layar itu - layar
 *    "selesai" memang final untuk cabang.
 * 2. Tanpa data dan tanpa galat berarti permintaan pertama masih berjalan:
 *    spinner. Ini pengganti pola lama yang memakai satu boolean pemuatan
 *    sehingga SELURUH halaman bergantung padanya.
 * 3. Tanpa data tetapi ada galat: layar galat penuh, karena tidak ada isian
 *    yang bisa dipertahankan.
 * 4. Data sudah ada: formulir tetap dirender walau ada galat. Galat jaringan
 *    saat penyegaran latar bukan alasan membuang isian yang belum dikirim;
 *    pesannya ditampilkan sebagai bilah di atas formulir.
 * 5. Pengecualian untuk `GONE` dan `NOT_FOUND`: token yang sudah habis atau
 *    tidak dikenal membuat formulir tidak ada gunanya, jadi layar galat penuh
 *    menang walau data lama masih tersimpan di cache.
 */
export function pilihLayar(keadaan: {
  adaData: boolean;
  galat: string;
  statusAkhir: StatusAkhirTerima | null;
  kodeGalat: string;
}): LayarTerima {
  if (keadaan.statusAkhir) return { jenis: 'selesai', status: keadaan.statusAkhir };
  if (!keadaan.adaData && !keadaan.galat) return { jenis: 'memuat' };
  if (!keadaan.adaData) return { jenis: 'galat' };
  if (keadaan.kodeGalat === 'GONE' || keadaan.kodeGalat === 'NOT_FOUND') {
    return { jenis: 'galat' };
  }
  return { jenis: 'siap' };
}

/**
 * Apakah isian pemeriksaan perlu diisi ulang dari server?
 *
 * Hanya bila kuncinya BERUBAH. Kunci kosong berarti belum pernah diisi, jadi
 * isian pertama selalu terjadi. Kunci yang sama berarti data yang datang hanya
 * penyegaran biasa - isian pengguna harus dibiarkan apa adanya.
 *
 * Dipisahkan dari halaman supaya aturannya bisa diuji tanpa peramban: mutan
 * `Math.random()` atau "selalu true" pada pemeriksaan ini lolos dari tes yang
 * hanya mencari substring, padahal akibatnya isian cabang terhapus setiap
 * render - persis cacat yang halaman ini perbaiki.
 */
export function apakahPerluIsiUlang(kunciTerisi: string, kunciSekarang: string): boolean {
  return kunciTerisi !== kunciSekarang;
}

/** Satu hal yang masih kurang sebelum penerimaan boleh dikirim. */
export type KekuranganTerima = string;

/**
 * Daftar hal yang masih kurang sebelum penerimaan boleh dikirim.
 *
 * Dihitung di klien HANYA untuk memberi tahu cabang lebih awal; server tetap
 * memutuskan sendiri. Yang penting di sini: baris dengan hasil `null` (nilai
 * server yang tidak dikenal) dihitung KURANG, sehingga tombol terima tertahan
 * dan cabang dipaksa memilih ulang - bukan diam-diam dianggap sesuai.
 */
export function ringkasKurang(
  sumber: { baris?: BarisSuratTerima[] } | null | undefined,
  cek: Record<number, IsianCekTerima>,
  ttd: Record<string, TtdLokalTerima>,
  labelTtd: ReadonlyArray<{ peran: string; label: string }>,
): KekuranganTerima[] {
  if (!sumber || !Array.isArray(sumber.baris)) return [];
  const daftar: KekuranganTerima[] = [];
  for (const b of sumber.baris) {
    const c = cek[b.orderItemId];
    if (!c) {
      daftar.push(b.nama + ' belum diperiksa');
      continue;
    }
    if (c.hasil === null) {
      daftar.push(b.nama + ' hasil pemeriksaannya tidak dikenal, pilih ulang');
      continue;
    }
    if (c.hasil === 'KURANG_LEBIH' && !String(c.qtyNyata).trim()) {
      daftar.push(b.nama + ' belum diisi qty nyata');
    }
    if (c.hasil === 'SALAH_BARANG') {
      if (!c.catatan.trim()) daftar.push(b.nama + ' belum diberi catatan barang');
      if (!c.fotoKey) daftar.push(b.nama + ' belum difoto');
    }
  }
  for (const p of labelTtd) {
    if (!ttd[p.peran]?.terkirim) daftar.push('Tanda tangan ' + p.label.toLowerCase() + ' belum ada');
  }
  return daftar;
}
