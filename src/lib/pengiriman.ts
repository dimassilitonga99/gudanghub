// Status rantai pengiriman, label, warna, ikon, dan pengelompokan tab.
//
// Berkas ini sengaja TANPA ketergantungan React atau jaringan: seluruh isinya
// fungsi murni dan konstanta. Dengan begitu aturan yang paling mudah salah -
// "setiap status harus punya label", "setiap status masuk tepat satu tab" -
// bisa diuji tanpa membuka peramban.
//
// Daftar status di sini WAJIB sama dengan `STATUS_SAH` di API. Kalau berbeda,
// order dengan status yang tidak dikenal akan hilang dari semua tab tanpa pesan
// apa pun - kesalahan yang tidak terlihat sampai ada yang bertanya "order saya
// ke mana".

/** Status sah sepanjang rantai, urut sesuai perjalanan order. */
export const STATUS_PENGIRIMAN = [
  'PENDING',
  'PICKED',
  'STOCK_CHECK',
  'REVIEW',
  'APPROVED',
  'PREPARED',
  'ISSUED',
  'CHECKED',
  'REVISI_DOKUMEN',
  'SHIPPED',
  'RECEIVED',
  'RECEIVED_ISSUE',
  'COMPLETED',
  'PROBLEM',
  'REJECTED',
] as const;

export type StatusPengiriman = (typeof STATUS_PENGIRIMAN)[number];

/**
 * Aksi yang hasilnya bisa ditambal optimistis, beserta status hasilnya.
 *
 * Kenapa tabel ini ada, padahal tiap halaman sudah menulis status tujuannya
 * sendiri-sendiri: pasangan aksi-ke-status itu ditulis TANGAN di lima belas
 * tempat (`tambalStatusOrder('PREPARED')`, `tambalDaftarStatus(lama, id,
 * 'APPROVED')`, ...). Setiap salinan adalah tebakan yang berdiri sendiri, dan
 * tebakan yang salah tidak menimbulkan galat - ia hanya memindahkan baris ke
 * tab yang salah selama satu perjalanan jaringan, lalu berkedip kembali. Tidak
 * ada tes yang bisa menangkapnya selama nilainya ditulis ulang di tiap tempat.
 *
 * `hasil` adalah SATU-SATUNYA status yang mungkin, bukan daftar. Aksi yang
 * hasilnya bergantung pada temuan pemeriksaan (`periksa` bisa berakhir CHECKED
 * atau REVISI_DOKUMEN) sengaja TIDAK ADA di tabel ini: menebak di sana berarti
 * menampilkan "lolos" padahal ada temuan, dan barang bisa berangkat atas dasar
 * tampilan yang salah. Aksi seperti itu disegarkan, bukan ditambal.
 *
 * `dari` mendaftar status "sebelum" yang sah. Dipakai untuk memastikan tambalan
 * hanya dipasang saat tombolnya memang muncul di status itu - kalau tidak,
 * `tambalOptimistis()` mengembalikan `null` dan halaman tidak menambal apa pun
 * (penyegaran biasa yang mengisi hasil sebenarnya).
 */
interface AturanOptimistis {
  readonly dari: readonly StatusPengiriman[];
  readonly hasil: StatusPengiriman;
}

export const TRANSISI_OPTIMIS: Readonly<Record<string, AturanOptimistis>> = {
  // Kunci = nama rute API yang sebenarnya (`POST /:orderId/<kunci>`), bukan
  // singkatan karangan sendiri. Dengan begitu tabel ini bisa dicocokkan
  // otomatis dengan `AKSI_SAH` (yang memakai id yang sama) dan dengan rantai
  // status server - dua pencocokan yang mustahil dilakukan kalau kuncinya
  // `setujui`/`batal` sementara rutenya `setujui-revisi`/`batal-dokumen`.
  siapkan: { dari: ['APPROVED'], hasil: 'PREPARED' },
  'setujui-revisi': { dari: ['REVIEW'], hasil: 'APPROVED' },
  'batal-dokumen': { dari: ['ISSUED'], hasil: 'PREPARED' },
  'mulai-stok': { dari: ['PENDING'], hasil: 'STOCK_CHECK' },
  review: { dari: ['STOCK_CHECK'], hasil: 'REVIEW' },
};

/**
 * Status hasil sebuah aksi optimistis, atau `null` bila aksi itu tidak boleh
 * ditambal dari status sekarang.
 *
 * `null` bukan kegagalan: artinya halaman tidak menebak, dan hasil sebenarnya
 * datang dari penyegaran. Pemanggil WAJIB memeriksa `null` sebelum menambal -
 * memakai nilai cadangan (mis. status tujuan pertama di tabel) akan
 * mengembalikan baris ke tab yang tidak pernah ia tinggali.
 */
export function statusOptimistis(
  aksi: string,
  dari: string | null | undefined,
): StatusPengiriman | null {
  const aturan = TRANSISI_OPTIMIS[aksi];
  if (!aturan) return null;
  if (typeof dari !== 'string') return null;
  return aturan.dari.includes(dari as StatusPengiriman) ? aturan.hasil : null;
}

/**
 * Status "sebelum" untuk gulung balik, atau `null` bila aksi itu tidak boleh
 * ditambal dari status sekarang.
 *
 * Gulung balik memakai status AWAL yang benar-benar sedang ditampilkan, bukan
 * status "sebelum" pertama di tabel. Aksi yang sah dari dua status (`batal`:
 * ISSUED dan CHECKED) akan mengembalikan baris ke status yang salah kalau
 * gulung baliknya dikarang dari tabel - dan baris itu tampak seperti tidak
 * pernah berpindah.
 */
export function statusSebelumOptimistis(
  aksi: string,
  dari: string | null | undefined,
): StatusPengiriman | null {
  const aturan = TRANSISI_OPTIMIS[aksi];
  if (!aturan) return null;
  if (typeof dari !== 'string') return null;
  return aturan.dari.includes(dari as StatusPengiriman) ? (dari as StatusPengiriman) : null;
}

/** Label yang dibaca petugas. Ditulis sebagai frasa kerja, bukan nama kolom. */
export const LABEL_STATUS: Record<StatusPengiriman, string> = {
  PENDING: 'Baru Masuk',
  PICKED: 'Diambil Picker',
  STOCK_CHECK: 'Diperiksa Stok',
  // `REVIEW` = keputusan admin SUDAH tersimpan, sekarang menunggu CABANG
  // menyetujui revisi qty. Dulu berlabel "Menunggu Review Admin" - aktor yang
  // salah: admin sudah selesai, dan justru cabang yang harus menekan "Setujui
  // Revisi" (lihat Pengiriman.tsx). Label yang menyebut pihak yang tidak punya
  // tombol membuat pekerjaan itu tidak pernah dikerjakan.
  REVIEW: 'Menunggu Persetujuan Cabang',
  APPROVED: 'Disetujui Cabang',
  PREPARED: 'Disiapkan di Gudang',
  ISSUED: 'Dokumen Terbit',
  CHECKED: 'Lolos Pemeriksaan',
  REVISI_DOKUMEN: 'Perlu Revisi Dokumen',
  SHIPPED: 'Dalam Perjalanan',
  RECEIVED: 'Diterima Cabang',
  RECEIVED_ISSUE: 'Diterima dengan Selisih',
  COMPLETED: 'Selesai',
  PROBLEM: 'Bermasalah',
  REJECTED: 'Ditolak',
};

/** Warna badge. `danger` dipakai untuk yang benar-benar menuntut tindakan. */
export const WARNA_STATUS: Record<
  StatusPengiriman,
  'success' | 'warning' | 'danger' | 'info' | 'muted'
> = {
  PENDING: 'muted',
  PICKED: 'info',
  STOCK_CHECK: 'info',
  REVIEW: 'warning',
  APPROVED: 'info',
  PREPARED: 'info',
  ISSUED: 'info',
  CHECKED: 'success',
  REVISI_DOKUMEN: 'danger',
  SHIPPED: 'info',
  RECEIVED: 'success',
  RECEIVED_ISSUE: 'warning',
  COMPLETED: 'success',
  PROBLEM: 'danger',
  REJECTED: 'muted',
};

/**
 * Nama ikon uicons. Setiap nama di sini sudah diverifikasi ada di
 * `@flaticon/flaticon-uicons/css/all/all.rounded.css`; nama yang tidak ada akan
 * tampil sebagai kotak kosong tanpa error, jadi kesalahannya tidak kelihatan.
 */
export const IKON_STATUS: Record<StatusPengiriman, string> = {
  PENDING: 'hourglass',
  PICKED: 'pencil',
  STOCK_CHECK: 'hourglass',
  REVIEW: 'list-check',
  APPROVED: 'check-circle',
  PREPARED: 'box',
  ISSUED: 'file',
  CHECKED: 'clipboard-check',
  REVISI_DOKUMEN: 'triangle-warning',
  SHIPPED: 'truck-side',
  RECEIVED: 'box-open',
  RECEIVED_ISSUE: 'triangle-warning',
  COMPLETED: 'check-double',
  PROBLEM: 'circle-xmark',
  REJECTED: 'circle-xmark',
};

export type KunciTab =
  | 'perlu-tindakan'
  | 'diproses'
  | 'siap-kirim'
  | 'perjalanan'
  | 'selesai'
  | 'bermasalah';

/**
 * Tab layar pengiriman.
 *
 * `REVISI_DOKUMEN` sengaja masuk `perlu-tindakan`, bukan `diproses`: inilah
 * antrean kerja admin/kasir, dan barang TIDAK bergerak selama order ada di sini.
 * Kalau ia tercampur ke tab lain, order yang macet bisa tidak terlihat.
 */
export const TAHAP_TAB: { kunci: KunciTab; label: string; status: StatusPengiriman[] }[] = [
  {
    kunci: 'perlu-tindakan',
    label: 'Perlu Tindakan',
    status: ['REVIEW', 'REVISI_DOKUMEN', 'RECEIVED_ISSUE', 'PROBLEM'],
  },
  {
    kunci: 'diproses',
    label: 'Sedang Diproses',
    status: ['PENDING', 'PICKED', 'STOCK_CHECK', 'APPROVED', 'PREPARED'],
  },
  {
    kunci: 'siap-kirim',
    label: 'Siap Kirim',
    status: ['ISSUED', 'CHECKED'],
  },
  {
    kunci: 'perjalanan',
    label: 'Dalam Perjalanan',
    status: ['SHIPPED'],
  },
  {
    kunci: 'selesai',
    label: 'Selesai',
    status: ['RECEIVED', 'COMPLETED'],
  },
  {
    kunci: 'bermasalah',
    label: 'Bermasalah',
    status: ['REJECTED'],
  },
];

/**
 * Hitung jumlah order per tab.
 *
 * Status yang tidak dikenal TIDAK dibuang diam-diam: ia dihitung ke
 * `tidakDikenal` supaya layar bisa menampilkan peringatan. Order yang hilang
 * tanpa jejak lebih berbahaya daripada angka yang janggal.
 */
export function kelompokkanPerTab(
  daftar: { status: string }[],
): Record<string, number> & { tidakDikenal: number } {
  const hasil: Record<string, number> & { tidakDikenal: number } = {
    tidakDikenal: 0,
  };
  for (const t of TAHAP_TAB) hasil[t.kunci] = 0;

  const dikenal = new Set<string>(STATUS_PENGIRIMAN);
  for (const d of Array.isArray(daftar) ? daftar : []) {
    const status = String(d?.status ?? '');
    if (!dikenal.has(status)) {
      hasil.tidakDikenal++;
      continue;
    }
    const tab = TAHAP_TAB.find((t) => t.status.includes(status as StatusPengiriman));
    if (tab) hasil[tab.kunci]++;
    else hasil.tidakDikenal++;
  }
  return hasil;
}

/**
 * Format selisih qty untuk dibaca cepat: `+3`, `-2`, `0`.
 *
 * Tanda plus ditulis eksplisit. Tanpa itu, "3" dan "-3" bisa tertukar saat
 * dibaca sekilas di layar ponsel, dan arah selisihnya justru hal terpenting.
 */
export function formatSelisih(n: number | string | null | undefined): string {
  const angka = Number(n ?? 0);
  if (!Number.isFinite(angka)) return '0';
  if (angka > 0) return '+' + angka;
  return String(angka);
}

/**
 * Ringkas laporan picker: berapa baris yang kurang dan total kekurangannya.
 * Hanya baris dengan `kurang > 0` yang dihitung.
 */
export function ringkasKurang(
  laporan: { kurang: number | string | null | undefined }[],
): { barisKurang: number; totalKurang: number } {
  let barisKurang = 0;
  let totalKurang = 0;
  for (const l of Array.isArray(laporan) ? laporan : []) {
    const k = Number(l?.kurang ?? 0);
    if (Number.isFinite(k) && k > 0) {
      barisKurang++;
      totalKurang += k;
    }
  }
  return { barisKurang, totalKurang };
}

/** Apakah status ini menuntut tindakan admin sekarang. */
export function perluTindakan(status: string): boolean {
  const tab = TAHAP_TAB.find((t) => t.kunci === 'perlu-tindakan');
  return Boolean(tab && tab.status.includes(status as StatusPengiriman));
}

/**
 * Status yang boleh menerbitkan dokumen, beserta rute API yang dipakai.
 *
 * Dua rute BERBEDA, dan memilih yang salah bukan sekadar galat tampilan:
 *
 *  - `terbitkan` memindahkan status ke ISSUED. Pada order PROBLEM itu berarti
 *    memaksa seluruh rantai diulang - checker memeriksa ulang, truk "berangkat"
 *    lagi - untuk barang yang sudah ada di cabang.
 *  - `terbitkanRevisi` hanya mengganti dokumennya; status TETAP PROBLEM.
 *
 * Keputusan ini ditaruh di sini, bukan di dalam JSX, karena ia menentukan rute
 * jaringan yang dipanggil: salah cabang berarti dokumen salah terbit, dan
 * tidak ada galat yang memberi tahu.
 */
export function ruteTerbitkan(status: string): 'terbitkan' | 'terbitkan-revisi' | null {
  if (status === 'PROBLEM') return 'terbitkan-revisi';
  if (status === 'PREPARED' || status === 'REVISI_DOKUMEN') return 'terbitkan';
  return null;
}

/**
 * Status yang boleh menampilkan tombol "Selesaikan Pengiriman".
 *
 * PROBLEM ikut: order yang dibuka kembali harus bisa ditutup lagi SETELAH
 * dokumen penggantinya terbit. Tanpa ini, order yang sudah dibuka kembali tidak
 * punya jalan keluar sama sekali dari layar.
 *
 * Ini hanya menentukan tombolnya MUNCUL. Boleh-tidaknya ditentukan gembok
 * server, yang akan menolak dengan pesan yang menyebut revisi belum terbit.
 */
export function bolehSelesaikan(status: string): boolean {
  return status === 'RECEIVED' || status === 'RECEIVED_ISSUE' || status === 'PROBLEM';
}

/**
 * Salin daftar order dengan status satu baris diganti.
 *
 * Dipakai untuk "tambal tampilan" sebelum server menjawab: pengguna melihat
 * barisnya berpindah tab seketika, bukan setelah menunggu jaringan. Karena hasil
 * server belum ada, daftar ASLI tidak boleh disentuh - daftar itu yang dipakai
 * untuk gulung balik bila server menolak.
 *
 * Hanya boleh dipakai untuk aksi yang punya SATU kemungkinan status hasil. Aksi
 * yang hasilnya bergantung pada temuan pemeriksaan (mis. `cekChecker`, yang bisa
 * berakhir `CHECKED` atau `REVISI_DOKUMEN`) TIDAK boleh menambal status: menebak
 * di sana berarti menampilkan hasil yang mungkin salah, dan pengguna melihat
 * barang "lolos" padahal ada temuan.
 *
 * Baris yang tidak berubah dipertahankan sebagai objek yang SAMA, bukan dibuat
 * ulang. Dengan begitu React hanya merender ulang satu baris; kalau seluruh
 * daftar dibuat baru, setiap baris dianggap berubah dan animasi baris berkedip
 * padahal hanya satu status yang bergeser.
 *
 * Status kosong atau hanya spasi diabaikan dan daftar dikembalikan setara:
 * status kosong tidak dikenal `TAHAP_TAB`, sehingga barisnya akan hilang dari
 * semua tab tanpa pesan apa pun.
 *
 * Larik hasil SELALU larik baru, termasuk saat tidak ada yang berubah. Pemanggil
 * boleh membandingkan identitas larik untuk memutuskan apakah pelanggan perlu
 * diberi tahu; mengembalikan larik asli pada cabang "tidak ada perubahan" membuat
 * perbandingan itu menyamarkan perubahan yang sebenarnya terjadi.
 *
 * Status TIDAK dinormalisasi huruf besar. Normalisasi diam-diam akan menyamarkan
 * nilai yang salah ketik menjadi status yang sah, sehingga bug di pemanggil tidak
 * pernah terlihat sampai server menolak transisinya.
 */
export function tambalStatus<T extends { id: string; status: string }>(
  daftar: T[],
  id: string,
  status: string,
): T[] {
  // Nilai dari API bisa berupa null/objek saat terjadi galat bentuk. Melempar di
  // sini akan menjatuhkan seluruh halaman, jadi masukan bukan larik diperlakukan
  // sebagai daftar kosong.
  const asli: T[] = Array.isArray(daftar) ? daftar : [];
  // Status dari API/konstanta bisa membawa spasi tak sengaja. Tanpa pemangkasan,
  // `'ISSUED '` lolos pemeriksaan kosong tapi tidak dikenal `TAHAP_TAB`, jadi
  // barisnya hilang dari layar.
  const statusBaru = typeof status === 'string' ? status.trim() : '';

  if (!statusBaru) return asli.slice();

  return asli.map((baris) => {
    // API bisa mengembalikan elemen kosong. Satu elemen null tidak boleh
    // menjatuhkan seluruh daftar, dan elemen itu dipertahankan apa adanya.
    if (!baris || typeof baris !== 'object') return baris;
    return baris.id === id ? { ...baris, status: statusBaru } : baris;
  });
}

/** Nomor dokumen satu order, sebagaimana dilaporkan server. */
export interface DokumenServer {
  nomorSj: string;
  nomorFaktur: string;
  revisiKe: number | null;
}

/**
 * Salin daftar order dengan nomor dokumen satu baris diganti.
 *
 * Nomor dokumen TIDAK PERNAH ditebak klien. Nilainya selalu berasal dari respons
 * server, karena hanya server yang tahu nomor urut berikutnya dan revisi ke
 * berapa. Menebak di klien berarti mencetak nomor yang tidak ada di database.
 * Karena itu fungsi ini menerima nomor yang SUDAH jadi dan tidak pernah menyusun
 * sendiri nomor dari tanggal, cabang, atau revisi.
 *
 * Dipakai bersama `tambalStatus` sesudah `terbitkan` berhasil: baris order harus
 * langsung memperlihatkan surat jalan yang baru supaya admin bisa mencetaknya
 * tanpa mencari ordernya lagi. Tanpa tambalan ini nomor baru baru terlihat
 * setelah satu perjalanan jaringan tambahan, dan admin yang terburu-buru
 * mencetak kertas lama.
 *
 * Daftar ASLI tidak disentuh. Larik hasil selalu larik baru, dan baris yang tidak
 * berubah dipertahankan sebagai objek yang SAMA - dengan begitu React hanya
 * merender ulang satu baris, bukan seluruh daftar.
 *
 * Nomor dipangkas spasi di ujungnya: nomor ini dicetak di surat jalan dan
 * dicocokkan checker dengan kertas di tangannya, jadi satu spasi tak terlihat
 * membuat nomor yang sama terlihat berbeda.
 */
export function tambalDokumen<T extends DokumenServer & { id: string }>(
  daftar: T[],
  id: string,
  dokumen: DokumenServer,
): T[] {
  // Nilai dari API bisa berupa null/objek saat terjadi galat bentuk. Melempar di
  // sini akan menjatuhkan seluruh halaman, jadi masukan bukan larik diperlakukan
  // sebagai daftar kosong.
  const asli: T[] = Array.isArray(daftar) ? daftar : [];

  const nomorSj = typeof dokumen?.nomorSj === 'string' ? dokumen.nomorSj.trim() : '';
  const nomorFaktur =
    typeof dokumen?.nomorFaktur === 'string' ? dokumen.nomorFaktur.trim() : '';
  // Revisi yang tidak terbaca sebagai angka disimpan sebagai null, bukan 0:
  // "revisi 0" tidak pernah ada, dan angka palsu di layar lebih menyesatkan
  // daripada tanda "-" yang jujur.
  const revisiKe =
    typeof dokumen?.revisiKe === 'number' && Number.isFinite(dokumen.revisiKe)
      ? dokumen.revisiKe
      : null;

  return asli.map((baris) => {
    // API bisa mengembalikan elemen kosong. Satu elemen null tidak boleh
    // menjatuhkan seluruh daftar, dan elemen itu dipertahankan apa adanya.
    if (!baris || typeof baris !== 'object') return baris;
    return baris.id === id ? { ...baris, nomorSj, nomorFaktur, revisiKe } : baris;
  });
}

/**
 * Label dan warna status PENGAJUAN KOREKSI STOK.
 *
 * Disatukan di sini karena dulu ada DUA salinan persis: satu di
 * `components/dashboard/tab-stok.tsx` dan satu di `pages/PengirimanDetail.tsx`.
 * Dua salinan berarti status baru (atau perubahan istilah) menuntut dua
 * suntingan, dan yang terlewat menampilkan KODE DATABASE MENTAH seperti
 * "MENUNGGU" kepada petugas - tanpa error apa pun.
 *
 * Ini bukan `LABEL_STATUS` di atas: koreksi stok adalah usulan PIC yang
 * menunggu keputusan admin, sedangkan `LABEL_STATUS` adalah tahap pengiriman.
 */
export const LABEL_STATUS_KOREKSI: Record<string, string> = {
  MENUNGGU: 'Menunggu keputusan',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
};

export const WARNA_STATUS_KOREKSI: Record<string, string> = {
  MENUNGGU: 'warning',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
};
