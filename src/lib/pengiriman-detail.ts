/**
 * Aturan pengisian isian pemeriksaan di halaman detail pengiriman.
 *
 * Dipisahkan dari `PengirimanDetail.tsx` karena inilah bagian yang paling mahal
 * kalau salah: isian pemeriksaan yang belum disimpan adalah pekerjaan petugas di
 * gudang, dan menimpanya di tengah pengetikan berarti memaksa dia mengulang
 * seluruh baris. Berkas ini murni - tanpa React, tanpa jaringan - supaya aturannya
 * bisa diuji langsung.
 *
 * Dua aturan yang mengikat:
 *
 * 1. Isian diisi SEKALI per kunci revisi. Penyegaran latar (tab kembali terlihat,
 *    unggahan foto, aksi lain) tidak mengubah kunci itu, sehingga ketikan yang
 *    belum dikirim tidak pernah hilang. Yang mengubah kunci hanyalah dokumen
 *    revisi AKTIF yang berganti - dan itu memang harus mengisi ulang, karena
 *    checker memeriksa terhadap kertas yang berbeda.
 *
 * 2. `formTruk` memakai aturan tambahan: ia HANYA diisi bila pengguna belum
 *    menyentuhnya. Admin bisa sedang mengetik nama supir ketika penyegaran latar
 *    datang; menimpa isian itu akan menghapus ketikannya di depan matanya.
 */

/** Satu baris pemeriksaan sebagaimana dikirim server (`pemeriksaan` per revisi). */
export interface BarisCekServer {
  orderItemId: number;
  hasil: string;
  qtyNyata: number | null;
  catatan: string;
  fotoKey: string;
}

/** Satu revisi dokumen. Hanya `id`, `status`, dan `pemeriksaan` yang dibaca di sini. */
export interface RevisiServer {
  id: number;
  status: string;
  pemeriksaan: BarisCekServer[];
}

/** Satu baris laporan picker. */
export interface LaporanServer {
  orderItemId: number;
  stokTersedia: number | null;
  bisaDisiapkan: number | null;
  catatan: string;
  keputusan: string;
  qtyBaru: number | null;
  alasanKeputusan: string;
}

/** Bagian data detail yang dibutuhkan untuk mengisi isian. */
export interface SumberIsian {
  item: { id: number }[];
  revisi: RevisiServer[];
  laporan: LaporanServer[];
  pengiriman: { truk: string; plat: string; supir: string; jumlahKoli: number | null } | null;
}

export interface IsianCek {
  hasil: string;
  qtyNyata: string;
  catatan: string;
  fotoKey: string;
}

export interface IsianLaporan {
  stokTersedia: string;
  bisaDisiapkan: string;
  catatan: string;
}

export interface IsianReview {
  aksi: string;
  qtyBaru: string;
  alasan: string;
}

export interface IsianTruk {
  truk: string;
  plat: string;
  supir: string;
  jumlahKoli: string;
}

/**
 * Penanda "belum ada dokumen terbit". Dipakai sebagai pengganti id revisi supaya
 * kunci tetap berbentuk sama di semua keadaan, tanpa cabang khusus di pemanggil.
 */
export const KUNCI_TANPA_REVISI = 'tanpa-revisi';

/** Bawaan hasil pemeriksaan: checker hanya perlu mengubah baris yang bermasalah. */
export const HASIL_BAWAAN = 'SESUAI';

/**
 * Bawaan keputusan admin. `SETUJUI_QTY` adalah keputusan paling umum, jadi admin
 * hanya perlu mengubah baris yang memang bermasalah.
 */
export const AKSI_BAWAAN = 'SETUJUI_QTY';

/**
 * Angka dari server menjadi isian teks. `null` dan `undefined` menjadi string
 * KOSONG, bukan "null": kolom kosong adalah keadaan yang benar untuk "belum
 * dilaporkan", sedangkan teks "null" akan dikirim balik sebagai angka 0 dan
 * mengubah stok tanpa ada yang bermaksud.
 *
 * Nol tetap menjadi "0". Ia angka yang sah dan berbeda artinya dari "belum
 * diisi".
 */
function keTeks(nilai: number | null | undefined): string {
  if (nilai === null || nilai === undefined) return '';
  return String(nilai);
}

/**
 * Kunci revisi: satu-satunya keadaan yang boleh mengisi ulang isian pengguna.
 *
 * `id` revisi dipakai, BUKAN `revisiKe`. `revisiKe` hanya urutan tampilan dan
 * bisa berulang antar dokumen yang berbeda (mis. setelah data diimpor ulang),
 * sedangkan `id` adalah kunci baris `pengiriman_revisi` yang dijamin unik oleh
 * database. Memakai `revisiKe` berarti dua dokumen berbeda bisa dianggap dokumen
 * yang sama, dan isian pemeriksaan untuk kertas lama dipakai memeriksa kertas
 * baru - persis kesalahan yang aturan ini dicegah.
 *
 * `orderId` selalu ikut disertakan supaya kunci satu order tidak pernah cocok
 * dengan kunci order lain. Tanpa itu, berpindah dari order A ke order B yang
 * sama-sama belum punya dokumen akan menghasilkan kunci yang sama, dan isian
 * order A tertinggal di layar order B.
 */
export function kunciRevisi(orderId: string, revisi: RevisiServer[]): string {
  const aktif = (Array.isArray(revisi) ? revisi : []).find((r) => r?.status === 'AKTIF');
  return orderId + ':' + (aktif ? aktif.id : KUNCI_TANPA_REVISI);
}

/**
 * Apakah isian perlu diisi ulang?
 *
 * Hanya bila kuncinya BERUBAH. Kunci kosong berarti belum pernah diisi, jadi
 * isian pertama selalu terjadi. Kunci yang sama berarti data yang datang hanya
 * penyegaran biasa - isian pengguna harus dibiarkan apa adanya.
 */
export function perluIsiUlang(kunciTerisi: string, kunciSekarang: string): boolean {
  return kunciTerisi !== kunciSekarang;
}

/** Isian awal form pemeriksaan checker, per `orderItemId`. */
export function isiCekBaris(sumber: SumberIsian): Record<number, IsianCek> {
  const revisi = Array.isArray(sumber?.revisi) ? sumber.revisi : [];
  const item = Array.isArray(sumber?.item) ? sumber.item : [];
  const aktif = revisi.find((r) => r?.status === 'AKTIF');
  const hasil: Record<number, IsianCek> = {};
  for (const it of item) {
    const lama = (aktif?.pemeriksaan || []).find((c) => c?.orderItemId === it.id);
    hasil[it.id] = {
      hasil: lama?.hasil || HASIL_BAWAAN,
      qtyNyata: keTeks(lama?.qtyNyata),
      catatan: lama?.catatan || '',
      fotoKey: lama?.fotoKey || '',
    };
  }
  return hasil;
}

/** Isian awal laporan stok picker, per `orderItemId`. */
export function isiLaporanBaris(sumber: SumberIsian): Record<number, IsianLaporan> {
  const laporan = Array.isArray(sumber?.laporan) ? sumber.laporan : [];
  const item = Array.isArray(sumber?.item) ? sumber.item : [];
  const hasil: Record<number, IsianLaporan> = {};
  for (const it of item) {
    const lama = laporan.find((l) => l?.orderItemId === it.id);
    hasil[it.id] = {
      stokTersedia: keTeks(lama?.stokTersedia),
      bisaDisiapkan: keTeks(lama?.bisaDisiapkan),
      catatan: lama?.catatan || '',
    };
  }
  return hasil;
}

/** Isian awal keputusan admin, per `orderItemId`. */
export function isiReviewBaris(sumber: SumberIsian): Record<number, IsianReview> {
  const laporan = Array.isArray(sumber?.laporan) ? sumber.laporan : [];
  const item = Array.isArray(sumber?.item) ? sumber.item : [];
  const hasil: Record<number, IsianReview> = {};
  for (const it of item) {
    const lama = laporan.find((l) => l?.orderItemId === it.id);
    hasil[it.id] = {
      aksi: lama?.keputusan || AKSI_BAWAAN,
      qtyBaru: keTeks(lama?.qtyBaru),
      alasan: lama?.alasanKeputusan || '',
    };
  }
  return hasil;
}

/**
 * Isian form truk yang kosong seluruhnya.
 *
 * Dipakai saat berpindah ke dokumen lain yang BELUM punya baris `pengiriman`:
 * `isiFormTruk` mengembalikan `null` di keadaan itu (supaya isian yang sedang
 * diketik tidak ditimpa), dan pemanggil memakai konstanta ini untuk mengosongkan
 * form. Tanpa pengosongan, form truk order sebelumnya tertinggal di layar order
 * baru - dan admin bisa menerbitkan dokumen dengan nama supir serta plat truk
 * yang bukan untuk order itu.
 */
export const FORM_TRUK_KOSONG: IsianTruk = Object.freeze({
  truk: '',
  plat: '',
  supir: '',
  jumlahKoli: '',
});

/**
 * Isian awal form truk, atau `null` bila memang tidak ada data pengiriman.
 *
 * `null` (bukan objek berisi string kosong) supaya pemanggil bisa membedakan
 * "order ini belum punya data truk" dari "data truknya kosong". Pemanggil yang
 * sedang berpindah dokumen memakai `FORM_TRUK_KOSONG` untuk keadaan itu.
 */
export function isiFormTruk(sumber: SumberIsian): IsianTruk | null {
  const p = sumber?.pengiriman;
  if (!p) return null;
  return {
    truk: p.truk || '',
    plat: p.plat || '',
    supir: p.supir || '',
    jumlahKoli: keTeks(p.jumlahKoli),
  };
}

/**
 * Apakah form truk boleh diisi dari server?
 *
 * `disentuhPada` adalah kunci revisi tempat pengguna TERAKHIR mengetik di form
 * truk. Form hanya boleh diisi bila kunci itu BUKAN kunci yang sedang tampil.
 *
 * Kenapa bukan boolean "sudah pernah disentuh": komponen ini dipakai ulang saat
 * pengguna berpindah dari satu order ke order lain pada rute yang sama. Boolean
 * akan tetap bernilai benar, sehingga form truk order baru tidak pernah terisi -
 * admin melihat isian kosong padahal data truknya sudah ada di server, lalu
 * mengetik ulang atau menekan terbit dengan data yang salah. Dengan kunci,
 * aturannya menjadi "jangan timpa ketikan pada dokumen yang sedang diisi", yang
 * memang yang dimaksud.
 */
export function bolehIsiFormTruk(disentuhPada: string, kunciSekarang: string): boolean {
  return disentuhPada !== kunciSekarang;
}
