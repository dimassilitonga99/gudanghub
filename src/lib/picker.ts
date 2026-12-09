/**
 * Aturan tampilan dan isian halaman picker (`/picker`).
 *
 * Dipisah dari komponennya karena hampir semua keputusan di halaman itu
 * bertipe "salahnya tidak menimbulkan galat": order yang hilang dari daftar
 * karena filter, angka statistik yang meleset, nilai stok dari server yang
 * menimpa ketikan picker, atau laporan yang terkirim dengan sebagian baris
 * kosong. Semuanya tetap berjalan tanpa satu pun error, jadi hanya bisa
 * ditangkap kalau aturannya diuji sebagai fungsi murni.
 *
 * Berkas ini TIDAK mengimpor React dan tidak menyentuh jaringan maupun
 * `localStorage`. Mekanisme penyimpanan isian (`loadPickerData`/
 * `savePickerData`) tetap tinggal di halaman dan tidak diubah di sini.
 */
import { parseAnyDate, witaDayRange } from './utils';
import type { DetailItem, Order } from './config';

/** Satu baris riwayat perubahan isian stok. */
export interface RiwayatPicker {
  value: string;
  time: string;
  action: string;
}

/**
 * Isian satu barang, sebagaimana disimpan di `localStorage`.
 *
 * `touched` berarti picker pernah mengetik di kolom ini. Nilai kosong
 * sesudahnya berarti "sedang dikosongkan", bukan "belum diisi" - jadi isian
 * itu tidak boleh disinkronkan ulang dari server dan tidak boleh dikunci
 * otomatis. Aturan itu dipakai `hitungBarisPicker` di bawah.
 */
export interface PickerItemData {
  value: string;
  locked: boolean;
  history: RiwayatPicker[];
  touched?: boolean;
}

/** Status yang boleh diisi/diperbaiki picker. Sama dengan aturan `canEdit` halaman. */
export const STATUS_EDIT_STOK = ['PENDING', 'STOCK_CHECK', 'PICKED'] as const;

/**
 * Status order dalam bentuk yang dipakai perbandingan: dipangkas dan huruf besar.
 *
 * TIDAK ada cadangan "PENDING" untuk status kosong atau tidak terbaca. Order
 * yang statusnya tidak dikenal versi klien ini harus berhenti sebagai "tidak
 * bisa diedit", bukan dilipat menjadi status yang paling menguntungkan
 * (`PENDING` = boleh lapor). Sebelumnya halaman memakai `STATUS || 'PENDING'`,
 * sehingga baris yang rusak tampil seolah order baru dan tombol lapor hidup.
 */
export function statusOrder(order: Pick<Order, 'STATUS'> | null | undefined): string {
  const mentah = order?.STATUS;
  if (typeof mentah !== 'string') return '';
  return mentah.trim().toUpperCase();
}

/** Apakah status ini boleh diisi/diperbaiki picker. */
export function bolehEditStok(status: string): boolean {
  return (STATUS_EDIT_STOK as readonly string[]).includes(status);
}

/**
 * Apakah laporan untuk status ini adalah PEMBARUAN, bukan pengiriman pertama.
 *
 * Hanya `STOCK_CHECK` dan `PICKED` yang berarti laporan sudah pernah masuk
 * (keduanya juga satu-satunya status non-`PENDING` yang boleh diedit). Nilai
 * asing sengaja menghasilkan `false`: halaman tidak boleh mengklaim "laporan
 * diperbarui" untuk status yang tidak ia kenal.
 */
export function laporanSudahAda(status: string): boolean {
  return status === 'STOCK_CHECK' || status === 'PICKED';
}

/** Kelas Tailwind badge per kelompok status. */
export const KELAS_WARNING = 'border-warning/40 bg-warning/15 text-warning';
export const KELAS_INFO = 'border-info/40 bg-info/15 text-info';
export const KELAS_SUCCESS = 'border-success/40 bg-success/15 text-success';
export const KELAS_DANGER = 'border-danger/40 bg-danger/15 text-danger';

/** Label, warna, dan ikon badge status. */
export interface TampilanStatusPicker {
  label: string;
  kelas: string;
  ikon: string;
}

/**
 * Tampilan badge untuk satu status.
 *
 * Status di luar daftar ditampilkan apa adanya dengan warna bahaya, bukan
 * dilipat menjadi status yang dikenal. Melipatnya akan menyamarkan status baru
 * dari server sebagai status lama - dan picker mengira ordernya masih di tahap
 * yang salah.
 */
export function tampilanStatus(status: string): TampilanStatusPicker {
  switch (status) {
    case 'PENDING':
      return { label: 'Menunggu', kelas: KELAS_WARNING, ikon: 'clock' };
    case 'STOCK_CHECK':
      return { label: 'Sudah Dilapor', kelas: KELAS_INFO, ikon: 'check-double' };
    case 'PICKED':
      return { label: 'Sudah Diverifikasi', kelas: KELAS_INFO, ikon: 'check-double' };
    case 'REVIEW':
      return { label: 'Ditinjau Admin', kelas: KELAS_INFO, ikon: 'hourglass' };
    case 'APPROVED':
      return { label: 'Disetujui', kelas: KELAS_SUCCESS, ikon: 'check-circle' };
    case 'PREPARED':
      return { label: 'Disiapkan', kelas: KELAS_SUCCESS, ikon: 'check-circle' };
    case 'REJECTED':
      return { label: 'Ditolak', kelas: KELAS_DANGER, ikon: 'circle-xmark' };
    default:
      return {
        label: status || 'Status tidak dikenal',
        kelas: KELAS_DANGER,
        ikon: 'circle-xmark',
      };
  }
}

/** Angka bulat dari nilai server. Nilai yang tidak terbaca menjadi 0. */
export function angkaInt(nilai: unknown): number {
  const n = parseInt(String(nilai), 10);
  return isNaN(n) ? 0 : n;
}

/**
 * Nilai `STOK_PICKER` dari server sebagai teks isian.
 *
 * Hanya angka berhingga dan teks yang diterima. Nilai lain - `null`,
 * `undefined`, `NaN`, boolean, objek - menjadi string kosong.
 *
 * Kenapa ketat: versi sebelumnya hanya memeriksa `!== undefined && !== ''`,
 * sehingga `STOK_PICKER: null` berubah menjadi teks `"null"`. Teks itu lalu
 * dihitung sebagai "sudah diisi", dikunci otomatis, dan dikirim balik ke
 * server sebagai stok. Arah salah yang "menguntungkan" - baris tampak selesai
 * padahal server tidak punya angkanya.
 */
export function keTeksStokPicker(nilai: unknown): string {
  if (nilai === null || nilai === undefined) return '';
  if (typeof nilai === 'number') return Number.isFinite(nilai) ? String(nilai) : '';
  if (typeof nilai === 'string') return nilai.trim();
  return '';
}

/** Kunci isian satu barang: `orderId_idx`. Indeks harus sejajar dengan `DETAIL`. */
export function kunciItemPicker(orderId: string, idx: number): string {
  return orderId + '_' + idx;
}

/** Kunci aksi laporan satu order. Dipakai bersama oleh tombol dan pemanggil aksi. */
export function kunciAksiLapor(orderId: string): string {
  return 'lapor-' + orderId;
}

/** Daftar barang satu order. Bentuk yang tidak terduga menjadi daftar kosong. */
export function detailOrder(order: Pick<Order, 'DETAIL'> | null | undefined): DetailItem[] {
  const detail = order?.DETAIL;
  return Array.isArray(detail) ? detail : [];
}

/**
 * Daftar order milik cabang yang boleh dilihat sesi ini.
 *
 * Daftar izin KOSONG menghasilkan daftar kosong, bukan seluruh order: sesi yang
 * tidak punya cabang tidak boleh melihat data siapa pun. Ini arah yang aman.
 */
export function saringCabang(
  daftar: Order[] | null | undefined,
  assignedCabang: readonly string[] | null | undefined,
): Order[] {
  const sumber = Array.isArray(daftar) ? daftar : [];
  const izin = new Set(
    (Array.isArray(assignedCabang) ? assignedCabang : []).map((c) =>
      String(c).trim().toUpperCase(),
    ),
  );
  return sumber.filter((o) =>
    izin.has(String(o?.ID_CABANG ?? '').trim().toUpperCase()),
  );
}

/**
 * Urutkan order dari yang terbaru.
 *
 * Tanggal yang tidak terbaca menjadi `0` sehingga barisnya jatuh ke bawah,
 * bukan ke atas: order tanpa tanggal tidak boleh mendahului order hari ini.
 */
export function urutkanTerbaru(daftar: Order[] | null | undefined): Order[] {
  const sumber = Array.isArray(daftar) ? daftar : [];
  return [...sumber].sort((a, b) => {
    const da = parseAnyDate(String(a?.TANGGAL_ORDER || ''));
    const db = parseAnyDate(String(b?.TANGGAL_ORDER || ''));
    return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
  });
}

/** Keadaan filter halaman. */
export interface FilterPicker {
  status: string;
  toko: string;
  dari: string;
  sampai: string;
}

/**
 * Terapkan filter status, toko, dan rentang tanggal.
 *
 * Batas tanggal memakai hari WITA (+08:00), bukan tengah malam zona perangkat.
 * Order tanpa tanggal yang terbaca DIBUANG saat filter tanggal aktif: order
 * yang tanggalnya tidak diketahui tidak bisa dibuktikan masuk periode yang
 * diminta, dan menampilkannya membuat filter berbohong.
 */
export function saringDaftar(
  daftar: Order[] | null | undefined,
  filter: Partial<FilterPicker> | null | undefined,
): Order[] {
  let hasil = Array.isArray(daftar) ? daftar : [];
  const f = filter || {};
  const status = typeof f.status === 'string' ? f.status : '';
  const toko = typeof f.toko === 'string' ? f.toko : '';
  const dari = typeof f.dari === 'string' ? f.dari : '';
  const sampai = typeof f.sampai === 'string' ? f.sampai : '';

  if (status && status !== 'ALL') {
    hasil = hasil.filter((o) => statusOrder(o) === status);
  }
  if (toko) {
    hasil = hasil.filter(
      (o) => String(o?.ID_CABANG || '').trim().toUpperCase() === toko.trim().toUpperCase(),
    );
  }
  if (dari || sampai) {
    const fromMs = dari ? witaDayRange(dari)?.from.getTime() : undefined;
    const toMs = sampai ? witaDayRange(sampai)?.to.getTime() : undefined;
    hasil = hasil.filter((o) => {
      const orderDate = parseAnyDate(String(o?.TANGGAL_ORDER || ''));
      if (!orderDate || orderDate.getTime() === 0) return false;
      const t = orderDate.getTime();
      if (fromMs !== undefined && t < fromMs) return false;
      if (toMs !== undefined && t > toMs) return false;
      return true;
    });
  }
  return hasil;
}

/** Angka ringkasan di atas daftar. */
export interface StatistikPicker {
  pending: number;
  picked: number;
  approved: number;
  rejected: number;
  total: number;
}

/**
 * Hitung angka ringkasan.
 *
 * `STOCK_CHECK` dan `PICKED` sama-sama dihitung "Sudah Dicek" karena keduanya
 * berarti laporan picker sudah masuk. `APPROVED` dan `PREPARED` sama-sama
 * "Disetujui". Status lain hanya menambah `total` - sengaja: menaruhnya di
 * keranjang yang salah membuat angka di layar menjanjikan pekerjaan yang sudah
 * beres padahal belum.
 */
export function hitungStatistik(daftar: Order[] | null | undefined): StatistikPicker {
  const sumber = Array.isArray(daftar) ? daftar : [];
  let pending = 0;
  let picked = 0;
  let approved = 0;
  let rejected = 0;
  for (const o of sumber) {
    const s = statusOrder(o);
    if (s === 'PENDING') pending++;
    else if (s === 'STOCK_CHECK' || s === 'PICKED') picked++;
    else if (s === 'APPROVED' || s === 'PREPARED') approved++;
    else if (s === 'REJECTED') rejected++;
  }
  return { pending, picked, approved, rejected, total: sumber.length };
}

/** Jumlah order per cabang, untuk label pilihan toko. */
export function hitungPerToko(daftar: Order[] | null | undefined): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const o of Array.isArray(daftar) ? daftar : []) {
    const id = String(o?.ID_CABANG || '').toUpperCase();
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

/**
 * Catatan picker yang sudah tersimpan di server, dibaca dari `REASON` barang.
 *
 * Dicari pada SEMUA baris dan yang pertama ditemukan dipakai. Menggabungkan
 * beberapa catatan akan menghasilkan teks yang tidak pernah dikirim siapa pun.
 */
export function catatanPicker(details: DetailItem[] | null | undefined): string {
  for (const d of Array.isArray(details) ? details : []) {
    const alasan = String(d?.REASON || '');
    const cocok = alasan.match(/\[PICKER\]\s*(.*)/);
    if (cocok) return cocok[1].trim();
  }
  return '';
}

/** Isian satu barang dalam bentuk yang selalu aman dipakai. */
interface IsianAman {
  value: string;
  locked: boolean;
  touched: boolean;
  history: RiwayatPicker[];
}

function isianAman(isian: PickerItemData | undefined): IsianAman {
  return {
    value: typeof isian?.value === 'string' ? isian.value : '',
    locked: Boolean(isian?.locked),
    touched: Boolean(isian?.touched),
    history: Array.isArray(isian?.history) ? isian.history : [],
  };
}

/** Hasil perhitungan satu baris barang. */
export interface HasilBarisPicker {
  currentValue: string;
  isLocked: boolean;
  isFilled: boolean;
  editCount: number;
  lastEntry: RiwayatPicker | undefined;
  qtyOrder: number;
  qtyColor: string;
  /**
   * Isian yang harus DITULIS ke penyimpanan lokal karena baru disalin dari
   * server, atau `null` bila tidak ada yang perlu disalin. Halaman yang
   * menulisnya - fungsi ini tetap murni.
   */
  sinkron: { value: string; history: RiwayatPicker[] } | null;
}

/**
 * Nilai tampil, status gembok, dan riwayat satu baris barang.
 *
 * Aturan yang paling mudah salah ada di sini: isian lokal yang sudah pernah
 * disentuh picker TIDAK PERNAH ditimpa nilai server. Nilai server hanya
 * disalin bila baris itu belum disentuh DAN isian lokalnya masih kosong.
 * Tanpa penjagaan itu, satu penyegaran menghapus ketikan yang sedang
 * berlangsung - persis seperti menekan F5.
 */
export function hitungBarisPicker(
  item: DetailItem | null | undefined,
  isian: PickerItemData | undefined,
): HasilBarisPicker {
  const data = isianAman(isian);
  const qtyOrder = angkaInt(item?.QTY);
  const serverPicker = keTeksStokPicker(item?.STOK_PICKER);
  const bolehSinkron = !data.touched;
  const perluSinkron = bolehSinkron && data.value === '' && serverPicker !== '';

  const currentValue = data.value !== '' ? data.value : bolehSinkron ? serverPicker : '';
  const isLocked = data.locked || perluSinkron;
  const isFilled = currentValue !== '';
  const editCount = data.history.length;
  const pickerInt = angkaInt(currentValue);
  const qtyColor =
    isFilled && pickerInt < qtyOrder
      ? 'text-danger'
      : isFilled
        ? 'text-success'
        : 'text-brand';
  const lastEntry = data.history[data.history.length - 1];

  return {
    currentValue,
    isLocked,
    isFilled,
    editCount,
    lastEntry,
    qtyOrder,
    qtyColor,
    sinkron: perluSinkron
      ? {
          value: serverPicker,
          history:
            data.history.length === 0
              ? [{ value: serverPicker, time: 'dari server', action: 'Sinkron' }]
              : data.history,
        }
      : null,
  };
}

/** Persentase barang terisi, dibulatkan. Daftar kosong berarti 0, bukan 100. */
export function persenTerisi(terisi: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const t = Number.isFinite(terisi) ? terisi : 0;
  return Math.round((t / total) * 100);
}

/** Warna bilah kemajuan. 100 persen hanya bila benar-benar penuh. */
export function warnaProgres(persen: number): string {
  if (persen === 100) return 'bg-success';
  return persen > 0 ? 'bg-info' : 'bg-muted';
}

/**
 * Apakah skeleton pemuatan ditampilkan.
 *
 * HANYA saat data belum pernah ada. Setelah data pertama tiba, penyegaran
 * berikutnya (tab kembali terlihat, tombol Muat Ulang, penyegaran pasca-aksi)
 * tidak boleh mengganti daftar dengan skeleton: pengguna kehilangan posisi
 * gulir dan laporan yang sedang diketik, persis seperti menekan F5.
 *
 * `memuat` saja tidak cukup sebagai syarat. Dengan `awal: []` nilainya memang
 * hampir selalu salah, tetapi memakai `memuat` sendirian membuat halaman
 * kembali rentan begitu `awal` dihapus suatu saat.
 */
export function tampilkanSkeleton(memuat: boolean, jumlahData: number): boolean {
  return memuat && jumlahData === 0;
}

/** Satu baris laporan yang dikirim ke `pickerVerify`. */
export interface BarisLaporanPicker {
  index: number;
  kode: string;
  stokPicker: string;
  editCount: number;
  lastEdit: string;
}

/**
 * Susun isi laporan dari isian lokal.
 *
 * Indeks diambil dari URUTAN `DETAIL`, bukan dari urutan isian: server
 * mencocokkan laporan per indeks barang, jadi satu barang yang terlewat akan
 * menggeser seluruh nilai sesudahnya kalau indeks dihitung dari isian.
 */
export function susunBarisLaporan(
  orderId: string,
  details: DetailItem[] | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
): BarisLaporanPicker[] {
  const daftar = Array.isArray(details) ? details : [];
  const peta = isian || {};
  return daftar.map((item, idx) => {
    const data = isianAman(peta[kunciItemPicker(orderId, idx)]);
    return {
      index: idx,
      kode: String(item?.KODE_BARANG || '').toUpperCase(),
      stokPicker: data.value,
      editCount: data.history.length,
      lastEdit: data.history.length > 0 ? data.history[data.history.length - 1].time : '',
    };
  });
}

/** Hasil pemeriksaan kelengkapan sebelum laporan dikirim. */
export interface SiapLapor {
  boleh: boolean;
  alasan: string;
  filledCount: number;
  total: number;
}

/**
 * Apakah laporan boleh dikirim sekarang, dan bila tidak, kenapa.
 *
 * Tiga sebab, berurutan sesuai pesan yang selama ini dilihat picker: belum ada
 * satu pun barang diisi, masih ada barang kosong, atau ada nilai yang belum
 * dikunci. Laporan parsial ditolak karena gembok REVIEW di server menuntut
 * jumlah laporan sama dengan jumlah barang: mengirim sebagian hanya
 * memindahkan masalah ke admin, dan order tertahan di `STOCK_CHECK` tanpa
 * pesan yang menjelaskan sebabnya.
 */
export function periksaSiapLapor(
  orderId: string,
  details: DetailItem[] | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
): SiapLapor {
  const daftar = Array.isArray(details) ? details : [];
  const peta = isian || {};
  let filledCount = 0;
  let belumDikunci = 0;

  daftar.forEach((_item, idx) => {
    const data = isianAman(peta[kunciItemPicker(orderId, idx)]);
    if (data.value === '') return;
    filledCount++;
    if (!data.locked) belumDikunci++;
  });

  const total = daftar.length;
  if (filledCount === 0) {
    return { boleh: false, alasan: 'Isi minimal 1 stok barang.', filledCount, total };
  }
  if (filledCount < total) {
    return {
      boleh: false,
      alasan:
        'Masih ada ' +
        (total - filledCount) +
        ' barang belum diisi. Semua barang wajib dilaporkan.',
      filledCount,
      total,
    };
  }
  if (belumDikunci > 0) {
    return {
      boleh: false,
      alasan: belumDikunci + ' item belum dikunci. Kunci semua sebelum submit.',
      filledCount,
      total,
    };
  }
  return { boleh: true, alasan: '', filledCount, total };
}

/** Pesan keadaan kosong pada daftar. */
export function pesanKosong(keadaan: {
  status?: string;
  tokoNama?: string;
  adaTanggal?: boolean;
}): string {
  const k = keadaan || {};
  let pesan = 'Tidak ada order';
  if (k.status && k.status !== 'ALL') pesan += ' status "' + k.status + '"';
  if (k.tokoNama) pesan += ' dari ' + k.tokoNama;
  if (k.adaTanggal) pesan += ' pada periode terpilih';
  return pesan + '.';
}

function padZ(n: number): string {
  return String(n).padStart(2, '0');
}

/** Tengah malam WITA hari ini, disimpan sebagai UTC. */
function witaTodayBase(sekarang: Date): Date {
  const w = new Date(sekarang.getTime() + 8 * 3600 * 1000);
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()));
}

function formatTanggalInput(d: Date): string {
  return `${d.getUTCFullYear()}-${padZ(d.getUTCMonth() + 1)}-${padZ(d.getUTCDate())}`;
}

function geserHari(base: Date, hari: number): Date {
  return new Date(base.getTime() - hari * 24 * 60 * 60 * 1000);
}

/**
 * Rentang tanggal untuk tombol cepat ("Bulan Ini", "7 Hari", dst).
 *
 * Semua batas dihitung di WITA (+08:00), bukan zona waktu perangkat: perangkat
 * yang disetel ke zona lain akan menampilkan filter yang meleset satu hari.
 * Jenis yang tidak dikenal memakai perilaku lama: tanpa batas awal, batas akhir
 * hari ini.
 */
export function rentangCepat(
  jenis: string,
  sekarang: Date = new Date(),
): { dari: string; sampai: string } {
  const hariIni = witaTodayBase(sekarang);
  let dari = '';
  let sampai = formatTanggalInput(hariIni);
  switch (jenis) {
    case 'today':
      dari = formatTanggalInput(hariIni);
      break;
    case 'yesterday': {
      const kemarin = geserHari(hariIni, 1);
      dari = formatTanggalInput(kemarin);
      sampai = formatTanggalInput(kemarin);
      break;
    }
    case 'week':
      dari = formatTanggalInput(geserHari(hariIni, 7));
      break;
    case 'month': {
      const awalBulan = new Date(Date.UTC(hariIni.getUTCFullYear(), hariIni.getUTCMonth(), 1));
      dari = formatTanggalInput(awalBulan);
      break;
    }
    case 'all':
      dari = '';
      sampai = '';
      break;
    default:
      break;
  }
  return { dari, sampai };
}
