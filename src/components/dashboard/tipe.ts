// Bentuk data ringkasan dashboard, satu tempat.
//
// Didefinisikan di sini, bukan di dalam komponen, karena dipakai oleh enam tab
// sekaligus. Kalau tiap tab menuliskan bentuknya sendiri, satu perubahan nama
// field di API akan lolos typecheck di lima tab dan hanya gagal di satu - dan
// yang gagal itu tampil sebagai angka kosong, bukan error.

export interface RincianTindakan {
  menungguReview: number;
  menungguPersetujuanCabang: number;
  menungguDokumenRevisi: number;
  selisihBelumDiputuskan: number;
  koreksiStokMenunggu: number;
  bukaKembaliMenunggu: number;
}

export interface RingkasanHariIni {
  orderMasuk: number;
  masihProses: number;
  siapKirim: number;
  diJalan: number;
  selesai: number;
  bermasalah: number;
  trukDiJalan: number;
}

export interface BarisPengiriman {
  id: string;
  nomor: string;
  status: string;
  cabang_id: string;
  cabang_nama: string;
  truk: string;
  plat: string;
  supir: string;
  berangkat_at: string | null;
  sampai_at: string | null;
  /** Jumlah LEMBAR surat jalan yang berlaku. Satu order bisa dipecah beberapa kertas. */
  jumlah_lembar?: number;
  /**
   * Revisi tertinggi di antara lembar aktif, BASIS 0 (kertas pertama = 0).
   * `null` berarti belum ada lembar aktif sama sekali - bukan "revisi 0".
   */
  revisi_maks?: number | null;
}

export interface BarisSelisih {
  id: number;
  order_id: string;
  nomor: string;
  cabang_id: string;
  cabang_nama: string;
  kode_barang: string;
  nama_barang: string;
  tahap: string;
  hasil: string;
  qty_surat: number | null;
  qty_nyata: number | null;
  selisih: number | null;
  catatan: string;
  keputusan: string;
  keputusan_alasan: string;
  diputuskan_oleh: string;
  diputuskan_at: string | null;
}

export interface BarisKoreksi {
  id: number;
  order_id: string;
  nomor: string;
  kode_barang: string;
  stok_sebelum: number;
  selisih: number;
  stok_sesudah: number;
  alasan: string;
  status: string;
  diajukan_oleh: string;
  created_at: string;
}

export interface BarangMenipis {
  kode: string;
  nama: string;
  stok: number;
  satuan: string;
}

export interface TabInfo {
  semua: string[];
  wajib: string[];
  tampil: string[];
  pembuka: string;
  tersembunyi: string[];
  urutan: string[];
}

export interface RingkasanDashboard {
  hariIni: string;
  terbatas: boolean;
  cabang: string[] | null;
  perluTindakan: { total: number; rincian: RincianTindakan };
  ringkasanHariIni: RingkasanHariIni;
  pengiriman: BarisPengiriman[];
  selisih: { terbuka: number; baris: BarisSelisih[] };
  stok: { koreksiMenunggu: number; koreksi: BarisKoreksi[]; menipis: BarangMenipis[] };
  performa: { orderSelesai: number; rataJam: number; denganMasalah: number };
  tab: TabInfo;
}

export const RINCIAN_KOSONG: RincianTindakan = {
  menungguReview: 0,
  menungguPersetujuanCabang: 0,
  menungguDokumenRevisi: 0,
  selisihBelumDiputuskan: 0,
  koreksiStokMenunggu: 0,
  bukaKembaliMenunggu: 0,
};
