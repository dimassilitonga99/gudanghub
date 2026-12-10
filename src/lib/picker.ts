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
/**
 * Daftar cabang yang boleh dilihat pengguna ini.
 *
 * Kenapa tidak memakai `cabangMilikSaya` langsung: fungsi itu mengembalikan
 * larik KOSONG untuk dua keadaan yang sangat berbeda - admin/checker (memang
 * tanpa batasan) dan picker yang `idCabang`-nya kosong (TIDAK berhak melihat
 * apa pun). Halaman lalu memperlakukan keduanya sama: "kosong berarti semua
 * cabang". Akibatnya picker tanpa cabang melihat order SELURUH cabang tanpa
 * satu pun galat muncul.
 *
 * Di sini peran diperiksa lebih dulu, sehingga "tanpa batasan" hanya berlaku
 * bagi peran yang memang tanpa batasan. Nilai asing (peran tak dikenal, sesi
 * kosong) TIDAK jatuh ke "semua cabang": ia jatuh ke daftar kosong.
 */
export function tentukanCabangIzin(
  sesi: { idCabang?: string | null; role?: string; peran?: string } | null | undefined,
  daftarCabang: readonly string[] | null | undefined,
): string[] {
  if (!sesi || typeof sesi !== 'object') return [];
  const peran = String(sesi.role || sesi.peran || '')
    .trim()
    .toLowerCase();
  const normal = (nilai: readonly string[] | null | undefined) =>
    Array.from(
      new Set(
        (Array.isArray(nilai) ? nilai : [])
          .map((c) => String(c).trim().toUpperCase())
          .filter(Boolean),
      ),
    );
  if (peran === 'admin' || peran === 'checker') return normal(daftarCabang);
  return normal(String(sesi.idCabang || '').split(','));
}

/**
 * Saring order ke cabang yang diizinkan.
 *
 * BATAS KEAMANAN, bukan kosmetik: daftar izin kosong menghasilkan daftar
 * kosong, bukan seluruh order. `ID_CABANG` yang kosong pada order juga tidak
 * pernah lolos - tanpa penjagaan itu, order tanpa cabang akan tampil bagi
 * setiap pengguna.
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
    // `locked` WAJIB boolean sungguhan. Nilai asing dari localStorage yang rusak
    // (mis. string `'false'`) tidak boleh dianggap terkunci: `Boolean('false')`
    // bernilai true, dan baris yang belum dikunci akan lolos `periksaSiapLapor`
    // seolah sudah dikunci. Arah yang salah di sini MENGUNGGULKAN pengiriman.
    locked: isian?.locked === true,
    touched: isian?.touched === true,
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

/**
 * Keadaan tampilan daftar, diputuskan di satu tempat.
 *
 * Sebelumnya keputusan ini tersebar sebagai tiga cabang JSX bertingkat
 * (`kosongDanMemuat ? skeleton : galat && kosong ? galat : kosong ? pesan :
 * daftar`). Cabang bertingkat seperti itu tidak bisa diuji tanpa peramban, dan
 * urutannya mudah tertukar tanpa satu pun galat muncul. Di Task 8, tujuh belas
 * mutan pada halaman lolos karena keputusan ini tidak punya penjaga perilaku.
 *
 * Urutan yang mengikat:
 *
 * 1. `memuat` tanpa data: skeleton. Ini keadaan pertama, sebelum apa pun tiba.
 * 2. `galat` tanpa data: kartu galat. Daftar kosong TIDAK boleh tampil sebagai
 *    "tidak ada order" - itu akan memberi tahu picker bahwa tidak ada pekerjaan
 *    padahal server tidak pernah menjawab. Ini kelas cacat "angka 0 saat data
 *    belum siap".
 * 3. Daftar kosong: pesan kosong yang menjelaskan filternya.
 * 4. Selain itu: daftar.
 *
 * `galat` saat data SUDAH ada sengaja tidak menggantikan daftar; pesannya
 * tampil sebagai bilah di atasnya, dan isian picker tetap di tempatnya.
 */
export type KeadaanDaftarPicker = 'memuat' | 'galat' | 'kosong' | 'daftar';

export function keadaanDaftarPicker(keadaan: {
  memuat: boolean;
  galat: string;
  jumlahTampil: number;
  jumlahSemua: number;
}): KeadaanDaftarPicker {
  const memuat = Boolean(keadaan?.memuat);
  const galat = typeof keadaan?.galat === 'string' ? keadaan.galat : '';
  const tampil = angkaInt(keadaan?.jumlahTampil);
  const semua = angkaInt(keadaan?.jumlahSemua);
  if (tampilkanSkeleton(memuat, semua)) return 'memuat';
  if (galat && semua === 0) return 'galat';
  if (tampil === 0) return 'kosong';
  return 'daftar';
}

/**
 * Apakah angka statistik boleh ditampilkan.
 *
 * Angka 0 hanya boleh tampil bila server benar-benar sudah menjawab. Selama
 * muat pertama atau sesudah galat tanpa data, kartu statistik menampilkan "-":
 * nol yang tampil sebelum data tiba membuat picker mengira tidak ada order.
 */
export function angkaStatistikSiap(keadaan: {
  memuat: boolean;
  galat: string;
  jumlahSemua: number;
}): boolean {
  const galat = typeof keadaan?.galat === 'string' ? keadaan.galat.trim() : '';
  const semua = angkaInt(keadaan?.jumlahSemua);
  // Galat tanpa data berarti server TIDAK PERNAH menjawab. Menampilkan 0 di
  // empat kartu statistik membuat picker menyimpulkan tidak ada pekerjaan -
  // kelas cacat "angka 0 saat data belum siap". Karena halaman memakai
  // `awal: []`, `memuat` sudah false sesudah efek pertama, jadi tanpa cabang
  // ini "-" hanya sempat tampil satu render.
  if (galat && semua === 0) return false;
  return !tampilkanSkeleton(Boolean(keadaan?.memuat), semua);
}

/**
 * Apakah tombol lapor satu order harus terkunci.
 *
 * Terkunci bila aksi untuk order ITU sedang berjalan. Kuncinya per order, bukan
 * satu penanda global: setiap kartu punya tombol sendiri, dan dua laporan boleh
 * berjalan bersamaan.
 */
export function tombolLaporTerkunci(
  sedangProses: ReadonlySet<string> | null | undefined,
  orderId: string,
): boolean {
  if (!sedangProses || typeof sedangProses.has !== 'function') return false;
  return sedangProses.has(kunciAksiLapor(orderId));
}

/**
 * Apakah picker boleh menyunting baris ini.
 *
 * Dua syarat, keduanya wajib: status order mengizinkan, DAN baris itu tidak
 * sedang dikirim. Tanpa syarat kedua, picker bisa mengubah nilai di tengah
 * pengiriman laporan, dan yang terkirim adalah campuran dua keadaan.
 */
export function bolehUbahBaris(
  status: string,
  sedangProses: ReadonlySet<string> | null | undefined,
  orderId: string,
): boolean {
  if (tombolLaporTerkunci(sedangProses, orderId)) return false;
  return bolehEditStok(status);
}

/**
 * Salinan isian yang harus ditulis ke penyimpanan lokal dari hasil hitung baris.
 *
 * Mengembalikan HANYA baris yang `sinkron`-nya terisi, dan menggabungkannya ke
 * isian yang sudah ada - bukan menggantinya. Mengganti seluruh peta akan
 * menghapus setiap ketikan yang belum dikirim begitu satu baris disalin dari
 * server.
 */
export function gabungSinkronPicker(
  lama: Record<string, PickerItemData> | null | undefined,
  hasil: Record<string, Array<{ sinkron: { value: string; history: RiwayatPicker[] } | null }>> | null | undefined,
): Record<string, PickerItemData> {
  const dasar = lama && typeof lama === 'object' && !Array.isArray(lama) ? lama : {};
  const peta = hasil && typeof hasil === 'object' && !Array.isArray(hasil) ? hasil : {};
  const tambahan: Record<string, PickerItemData> = {};
  for (const orderId of Object.keys(peta)) {
    const baris = Array.isArray(peta[orderId]) ? peta[orderId] : [];
    baris.forEach((row, idx) => {
      if (!row || !row.sinkron) return;
      // `history` disalin lewat pemeriksa bentuk, bukan apa adanya: entri asing
      // dari server akan tersimpan permanen di localStorage dan baru dikoersi
      // saat dibaca, sehingga kolom riwayat bisa kosong/rusak tanpa galat.
      const riwayat = Array.isArray(row.sinkron.history) ? row.sinkron.history : [];
      tambahan[kunciItemPicker(orderId, idx)] = {
        value: typeof row.sinkron.value === 'string' ? row.sinkron.value : '',
        locked: true,
        history: riwayat.filter(
          (h) => h && typeof h === 'object' && typeof h.time === 'string' && typeof h.action === 'string',
        ),
      };
    });
  }
  if (Object.keys(tambahan).length === 0) return dasar;
  return { ...dasar, ...tambahan };
}

/**
 * Hasil `ambil` untuk daftar picker: saring cabang, dan JANGAN telan galat.
 *
 * Penyaringan cabang adalah BATAS KEAMANAN, bukan kosmetik: daftar izin kosong
 * harus menghasilkan daftar kosong, bukan seluruh order. Sebelumnya keputusan
 * ini hidup di dalam `ambil` di halaman, dan mutan yang melewatinya lolos
 * seluruh tes karena tesnya hanya mencari teks `saringCabang(...)`.
 *
 * Galat TIDAK boleh diubah menjadi `status: 'ok'` dengan data kosong: itu
 * membuat halaman menampilkan "tidak ada order" padahal server tidak pernah
 * menjawab - kelas cacat "angka 0 saat data belum siap".
 */
export function petakanHasilPicker(
  hasil: { status: string; data?: unknown; message?: string; code?: string },
  assignedCabang: readonly string[] | null | undefined,
): { status: string; data: Order[]; message?: string; code?: string } {
  // Pesan dan kode galat DITERUSKAN, tidak dibuang. Membuangnya membuat picker
  // melihat "Gagal memuat data. Silakan coba lagi." untuk galat permanen
  // (sesi habis, tidak punya akses cabang) dan mengulang terus tanpa tahu
  // sebabnya. Versi sebelum refaktor meneruskan `r` apa adanya.
  if (!hasil || hasil.status !== 'ok') {
    return {
      status: 'error',
      data: [],
      ...(typeof hasil?.message === 'string' ? { message: hasil.message } : {}),
      ...(typeof hasil?.code === 'string' ? { code: hasil.code } : {}),
    };
  }
  const semua = Array.isArray(hasil.data) ? (hasil.data as Order[]) : [];
  return { status: 'ok', data: saringCabang(semua, assignedCabang) };
}

/**
 * Apakah daftar order perlu diambil ulang karena daftar cabang berubah.
 *
 * `useResource` menyimpan `ambil` di ref, jadi perubahan daftar cabang TIDAK
 * memicu muat ulang dengan sendirinya. Tanpa pemeriksaan ini, cabang yang baru
 * muncul setelah `getCabang` menjawab tidak pernah masuk daftar.
 *
 * Penjagaan "hanya bila berubah" penting: tanpa itu efek akan menyegarkan pada
 * setiap render dan berputar tanpa henti.
 */
export function perluSegarkanCabang(kunciLama: string, kunciBaru: string): boolean {
  return kunciLama !== kunciBaru;
}

/** Rencana penulisan isian hasil salinan server. */
export interface RencanaSinkron {
  perluTulis: boolean;
  data: Record<string, PickerItemData>;
}

/**
 * Putuskan apakah hasil salinan server perlu ditulis ke penyimpanan lokal.
 *
 * `perluTulis` memakai IDENTITAS objek, bukan perbandingan dalam: halaman
 * memakainya untuk menghindari penulisan `localStorage` setiap render.
 */
export function rencanaSinkron(
  lama: Record<string, PickerItemData> | null | undefined,
  hasil: Record<string, Array<{ sinkron: { value: string; history: RiwayatPicker[] } | null }>> | null | undefined,
): RencanaSinkron {
  const dasar = lama && typeof lama === 'object' && !Array.isArray(lama) ? lama : {};
  const baru = gabungSinkronPicker(dasar, hasil);
  // Perbandingan identitas: `gabungSinkronPicker` mengembalikan `dasar` itu
  // sendiri bila tidak ada yang disalin. `dasar` dipakai (bukan objek `{}` baru)
  // supaya masukan `null` pun tidak selalu dianggap berubah.
  return { perluTulis: baru !== dasar, data: baru };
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

/** Permintaan `pickerVerify` yang siap dikirim. */
export interface PermintaanLaporanPicker {
  orderId: string;
  pickerUsername: string;
  pickerNama: string;
  stokData: BarisLaporanPicker[];
  pickerNote: string;
}

/**
 * Susun isi permintaan laporan dari keadaan halaman.
 *
 * Dipisah supaya bentuk permintaan bisa diuji tanpa peramban. Kalau halaman
 * merakitnya sendiri, mutan yang mengirim `stokData: []` atau menukar nama
 * pengguna tidak terdeteksi tes mana pun - dan laporan kosong tetap diterima
 * server sebagai laporan sah.
 */
export function susunPermintaanLaporan(
  orderId: string,
  details: DetailItem[] | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
  pengguna: { username?: string; nama?: string } | null | undefined,
  catatan: string,
): PermintaanLaporanPicker {
  const namaPengguna = String(pengguna?.username || '');
  return {
    orderId,
    pickerUsername: namaPengguna,
    pickerNama: String(pengguna?.nama || namaPengguna),
    stokData: susunBarisLaporan(orderId, details, isian),
    pickerNote: String(catatan || ''),
  };
}

/**
 * Apakah laporan boleh dikirim, dan bila tidak, apa pesannya.
 *
 * Membungkus `periksaSiapLapor` menjadi satu gerbang yang dipakai halaman.
 * Sebelumnya halaman memanggil `if (!siap.boleh) { ...; return; }` sendiri, dan
 * mutan yang menghapus penjaga itu lolos seluruh tes.
 */
export function gerbangLapor(
  orderId: string,
  details: DetailItem[] | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
): { bolehKirim: boolean; pesan: string; filledCount: number; total: number } {
  const siap = periksaSiapLapor(orderId, details, isian);
  return {
    bolehKirim: siap.boleh,
    pesan: siap.alasan,
    filledCount: siap.filledCount,
    total: siap.total,
  };
}

/**
 * Apakah panel catatan + tombol kirim ditampilkan untuk order ini.
 *
 * HANYA bergantung pada STATUS, tidak pada penanda proses. Ini bukan detail:
 * kalau panel ikut penanda proses, panelnya UNMOUNT begitu tombol ditekan
 * (karena penanda itu menyala saat aksi berjalan), sehingga tombol lenyap
 * alih-alih menampilkan "Mengirim..." dan area catatan berkedip hilang-muncul.
 */
export function panelLaporanTampil(status: string): boolean {
  return bolehEditStok(status);
}

/**
 * Hitung nilai tampil untuk SETIAP baris dari seluruh order yang tersaring.
 *
 * Dipisah dari halaman supaya nilai yang diketik picker tidak bisa berhenti
 * dipakai tanpa ketahuan: di halaman, satu variabel bayangan bernama sama
 * (`pickerData`) membuat seluruh isian diabaikan, sementara halaman tetap
 * tampak normal. Di sini `isian` adalah parameter, jadi tidak ada yang bisa
 * membayanginya.
 */
export function susunBarisTampil(
  daftarOrder: Order[] | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
): Record<string, HasilBarisPicker[]> {
  const peta: Record<string, HasilBarisPicker[]> = {};
  const sumber = Array.isArray(daftarOrder) ? daftarOrder : [];
  const data = isian && typeof isian === 'object' && !Array.isArray(isian) ? isian : {};
  for (const order of sumber) {
    const orderId = String(order?.ORDER_ID ?? '');
    peta[orderId] = detailOrder(order).map((item, idx) =>
      hitungBarisPicker(item, data[kunciItemPicker(orderId, idx)]),
    );
  }
  return peta;
}

/** Rencana lengkap satu pengiriman laporan stok. */
export interface RencanaLapor {
  bolehKirim: boolean;
  pesanTolak: string;
  filledCount: number;
  total: number;
  isResubmit: boolean;
  judul: string;
  isiKonfirmasi: string;
  teksTombol: string;
  pesanSukses: string;
  permintaan: PermintaanLaporanPicker;
}

/**
 * Rakit SELURUH rencana pengiriman laporan dari keadaan halaman.
 *
 * Halaman tidak lagi memutuskan satu pun bagiannya sendiri. Sebelumnya setiap
 * potongan dirakit terpisah di JSX dan di dalam `submitPicked`, sehingga mutan
 * yang menukar label, mengosongkan catatan, atau membalik pesan sukses tidak
 * tertangkap tes mana pun - semuanya "halaman tetap tampak benar".
 */
export function rencanaLapor(
  order: Order | null | undefined,
  isian: Record<string, PickerItemData> | null | undefined,
  pengguna: { username?: string; nama?: string } | null | undefined,
  catatan: string,
): RencanaLapor {
  const orderId = String(order?.ORDER_ID ?? '');
  const details = detailOrder(order);
  const gerbang = gerbangLapor(orderId, details, isian);
  const status = statusOrder(order);
  const isResubmit = laporanSudahAda(status);
  return {
    bolehKirim: gerbang.bolehKirim,
    pesanTolak: gerbang.pesan,
    filledCount: gerbang.filledCount,
    total: gerbang.total,
    isResubmit,
    judul: isResubmit ? 'Perbarui Laporan Stok?' : 'Kirim Laporan Stok?',
    isiKonfirmasi: `Order ${orderId}\n\n${gerbang.filledCount} dari ${gerbang.total} item sudah diisi.\n\n${
      isResubmit
        ? 'Laporan akan diperbarui dan tetap menunggu review Admin.'
        : 'Status akan berubah menjadi STOCK_CHECK dan Admin akan meninjau.'
    }`,
    teksTombol: isResubmit ? 'Ya, Perbarui' : 'Ya, Kirim',
    pesanSukses: isResubmit ? 'Laporan stok diperbarui!' : 'Laporan stok terkirim ke Admin!',
    permintaan: susunPermintaanLaporan(orderId, details, isian, pengguna, catatan),
  };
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
