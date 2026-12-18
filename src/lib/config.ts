export const API_URL = 'https://gudanghub-api-proxy.silitongadimas.workers.dev';

export const APP = {
  name: 'GudangHub',
  version: '3.0.0',
  company: 'PT Central Perabot Utama',
  location: 'NTT',
  timezone: 'WITA',
  timezoneOffset: 8,
  email: 'silitongadimas@gmail.com',
};

export const SESSION = {
  key: 'gudanghub_session',
  lastUserKey: 'gudanghub_lastuser',
  themeKey: 'gudanghub_theme',
  durationHours: 8,
};

export interface CabangInfo {
  id: string;
  nama: string;
  pic: string;
  icon: string;
  color: string;
  telepon: string;
  alamat: string;
}

export const CABANG: Record<string, CabangInfo> = {
  CB001: {
    id: 'CB001',
    nama: 'Toko Nasional Eltari',
    pic: 'Arfa',
    icon: 'shop',
    color: '#ff6b00',
    telepon: '081234567001',
    alamat: 'Jl. Eltari, Kupang',
  },
  CB002: {
    id: 'CB002',
    nama: 'Toko Perabot Mama Oesapa',
    pic: 'Akmal',
    icon: 'shop',
    color: '#22c55e',
    telepon: '081234567002',
    alamat: 'Jl. Oesapa, Kupang',
  },
  CB003: {
    id: 'CB003',
    nama: 'Toko Perabot Mama TDM',
    pic: 'Shally',
    icon: 'shop',
    color: '#3b82f6',
    telepon: '081234567003',
    alamat: 'Jl. TDM, Kupang',
  },
  CB004: {
    id: 'CB004',
    nama: 'Toko Perabot Mama Kefamenanu',
    pic: 'Fajar',
    icon: 'shop',
    color: '#f59e0b',
    telepon: '081234567004',
    alamat: 'Jl. Utama, Kefamenanu',
  },
};

export const CABANG_LIST = Object.values(CABANG);
export const CABANG_IDS = Object.keys(CABANG);

export const SATUAN_OPTIONS = ['PCS', 'DUS', 'KRG', 'SET', 'PACK', 'IKAT', 'GROSS'];

export const KATEGORI_MANUAL = [
  '-',
  'PLASTIK',
  'ELEKTRONIK',
  'ALUMUNIUM',
  'STAINLESS',
  'KACA',
  'BATU',
  'KAYU',
  'BESI',
  'KAIN',
  'KERAMIK',
  'LAINNYA',
];

export const KATEGORI_MARQUEE: { name: string; iconName: string }[] = [
  { name: 'Kursi', iconName: 'chair' },
  { name: 'Kasur', iconName: 'bed' },
  { name: 'Meja', iconName: 'table' },
  { name: 'Elektronik', iconName: 'plug' },
  { name: 'Peralatan Dapur', iconName: 'utensils' },
  { name: 'Peralatan Makan', iconName: 'spoon' },
  { name: 'Peralatan Mandi', iconName: 'sparkles' },
  { name: 'Lemari', iconName: 'boxes' },
  { name: 'Loker', iconName: 'boxes' },
  { name: 'Sofa', iconName: 'sofa' },
  { name: 'Rak Buku', iconName: 'boxes' },
  { name: 'Dekorasi', iconName: 'palette' },
];

/**
 * Pemetaan kategori -> nama ikon uicons (satu-satunya sumber ikon kategori).
 *
 * Pemetaan ini menutup kategori yang benar-benar ada di tabel `barang`
 * (material: PLASTIK, STAINLESS STEEL, ALUMUNIUM, KACA, BATU, ELEKTRONIK, ...)
 * sekaligus nama furnitur lama, sehingga chip kategori tidak jatuh ke ikon
 * default semua.
 *
 * PENTING: hanya nama yang benar-benar terdaftar di `all.rounded.css` yang
 * boleh dipakai. Nama yang tidak ada akan tampil sebagai kotak kosong.
 */
export const KATEGORI_ICON_NAMES: Record<string, string> = {
  // Material (kategori nyata di DB)
  PLASTIK: 'box',
  ALUMUNIUM: 'utensils',
  ALUMINIUM: 'utensils',
  'STAINLESS STEEL': 'utensils',
  STAINLESS: 'utensils',
  KACA: 'glass',
  BATU: 'mountain',
  KERAMIK: 'plate',
  KAIN: 'palette',
  BESI: 'tools',
  KAYU: 'tree',
  ELEKTRONIK: 'plug',
  ACCESORIES: 'tags',
  ACCESSORIES: 'tags',
  // Furnitur & perlengkapan
  KURSI: 'chair',
  Kursi: 'chair',
  MEJA: 'table',
  Meja: 'table',
  LEMARI: 'boxes',
  Lemari: 'boxes',
  SOFA: 'sofa',
  Sofa: 'sofa',
  KASUR: 'bed',
  Kasur: 'bed',
  BANTAL: 'bed',
  Bantal: 'bed',
  RAK: 'boxes',
  Rak: 'boxes',
  'Rak Buku': 'boxes',
  BUFET: 'boxes',
  Bufet: 'boxes',
  LOKER: 'boxes',
  Loker: 'boxes',
  DAPUR: 'utensils',
  Dapur: 'utensils',
  'Peralatan Dapur': 'utensils',
  'PERALATAN DAPUR': 'utensils',
  'Peralatan Makan': 'spoon',
  'PERALATAN MAKAN': 'spoon',
  'Peralatan Mandi': 'sparkles',
  'PERALATAN MANDI': 'sparkles',
  DEKORASI: 'palette',
  Dekorasi: 'palette',
  'VASE BUNGA': 'flower',
  Vase: 'flower',
  PIRING: 'plate',
  Piring: 'plate',
  SUTIL: 'spoon',
  Sutil: 'spoon',
  PISAU: 'knife',
  Pisau: 'knife',
  NAMPAN: 'plate',
  Nampan: 'plate',
  KOMPOR: 'pot',
  Kompor: 'pot',
  DISPENSER: 'bottle',
  Dispenser: 'bottle',
  JUICER: 'blender',
  Juicer: 'blender',
  POLIBOX: 'box',
  Polibox: 'box',
  'KANTONG SAMPAH': 'trash',
  'Kantong Sampah': 'trash',
  'PAINTING SET': 'palette',
  'Painting Set': 'palette',
  LAINNYA: 'package',
  default: 'package',
};

/** Normalisasi nama kategori: rapikan spasi, jangan ubah besar-kecil huruf. */
function normalisasiKategori(kategori: string): string {
  return String(kategori || '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Nama ikon untuk sebuah kategori. Selalu mengembalikan nama ikon yang valid,
 * termasuk untuk nilai kosong atau kategori yang belum dipetakan.
 */
export function getKategoriIconName(kategori: string): string {
  const key = normalisasiKategori(kategori);
  if (!key) return KATEGORI_ICON_NAMES.default;

  const langsung = KATEGORI_ICON_NAMES[key];
  if (langsung) return langsung;

  const upper = KATEGORI_ICON_NAMES[key.toUpperCase()];
  if (upper) return upper;

  // Pencocokan kata kunci, mis. "STAINLESS STEEL 18/10" -> "STAINLESS STEEL".
  const upperKey = key.toUpperCase();
  for (const [nama, ikon] of Object.entries(KATEGORI_ICON_NAMES)) {
    if (nama === 'default') continue;
    const namaUpper = nama.toUpperCase();
    if (namaUpper.length >= 4 && upperKey.includes(namaUpper)) return ikon;
  }

  return KATEGORI_ICON_NAMES.default;
}

// Status order untuk layar cabang/picker (Order, Laporan, Notifikasi).
//
// SATU SUMBER KEBENARAN: label, warna, dan ikon diambil dari `lib/pengiriman.ts`,
// bukan ditulis ulang di sini. Sebelumnya berkas ini punya daftar sendiri yang
// hanya mengenal PENDING/PICKED/APPROVED/REJECTED, sehingga SEBELAS status rantai
// (STOCK_CHECK, REVIEW, PREPARED, ISSUED, CHECKED, REVISI_DOKUMEN, SHIPPED,
// RECEIVED, RECEIVED_ISSUE, COMPLETED, PROBLEM) tampil sebagai "Tertunda" abu-abu
// di layar cabang - termasuk order yang sedang dalam perjalanan. Dua daftar untuk
// satu hal yang sama selalu berakhir menyimpang.
import {
  LABEL_STATUS,
  WARNA_STATUS,
  IKON_STATUS,
  STATUS_PENGIRIMAN,
  type StatusPengiriman,
} from './pengiriman';

export type OrderStatus = StatusPengiriman;

export interface StatusInfo {
  label: string;
  iconName: string;
  color: 'warning' | 'info' | 'success' | 'danger' | 'muted';
  badge: string;
}

const BADGE_BY_WARNA: Record<StatusInfo['color'], string> = {
  success: 'badge-success',
  warning: 'badge-warning',
  danger: 'badge-danger',
  info: 'badge-info',
  muted: 'badge-muted',
};

/** Kelas Tailwind badge per warna. Dipakai layar yang tidak memakai `badge-*`. */
export const KELAS_BADGE: Record<StatusInfo['color'], string> = {
  success: 'border-success/40 bg-success/15 text-success',
  warning: 'border-warning/40 bg-warning/15 text-warning',
  danger: 'border-danger/40 bg-danger/15 text-danger',
  info: 'border-info/40 bg-info/15 text-info',
  muted: 'border-border bg-muted text-muted-foreground',
};

export const STATUS = Object.fromEntries(
  STATUS_PENGIRIMAN.map((s) => [
    s,
    {
      label: LABEL_STATUS[s],
      iconName: IKON_STATUS[s],
      color: WARNA_STATUS[s],
      badge: BADGE_BY_WARNA[WARNA_STATUS[s]],
    } satisfies StatusInfo,
  ]),
) as Record<OrderStatus, StatusInfo>;

/**
 * Info tampilan sebuah status.
 *
 * Status yang tidak dikenal TIDAK dilempar ke "Tertunda": menampilkan status
 * tak dikenal sebagai "Tertunda" menyembunyikan kesalahan dan membuat order
 * tampak belum diproses padahal sudah jauh di rantai. Yang tidak dikenal
 * ditampilkan apa adanya dengan warna netral, supaya kelihatan bahwa ada yang
 * tidak cocok antara API dan layar.
 */
export function getStatusInfo(status: string): StatusInfo {
  const key = String(status || 'PENDING').toUpperCase();
  const dikenal = STATUS[key as OrderStatus];
  if (dikenal) return dikenal;
  return {
    label: key || 'Tidak diketahui',
    iconName: 'triangle-warning',
    color: 'muted',
    badge: BADGE_BY_WARNA.muted,
  };
}

export const ITEM_STATUS: Record<string, { label: string; iconName: string; color: string }> = {
  APPROVED: { label: 'Disetujui', iconName: 'check-circle', color: 'success' },
  REJECTED: { label: 'Ditolak', iconName: 'ban', color: 'warning' },
  DELETED: { label: 'Dihapus', iconName: 'trash', color: 'danger' },
  EDITED: { label: 'Diedit', iconName: 'edit', color: 'info' },
};

export const ROUTES = {
  landing: '/',
  login: '/login',
  dashboard: '/dashboard',
  order: '/order',
  itemManagement: '/item-management',
  katalogIpos: '/katalog-ipos',
  gantiPassword: '/ganti-password',
  laporan: '/laporan',
  profil: '/profil',
  notifikasi: '/notifikasi',
  settings: '/settings',
  picker: '/picker',
  users: '/users',
  pengiriman: '/pengiriman',
  pengirimanDetail: '/pengiriman/:orderId',
  terima: '/terima/:token',
  label: '/label',
  rekap: '/rekap',
} as const;

export type Role = 'admin' | 'cabang' | 'picker' | 'checker';

/**
 * Halaman pertama setelah login, per peran.
 *
 * PENTING: hasilnya HARUS rute yang benar-benar mengizinkan peran itu (lihat
 * `roles` tiap rute di App.tsx). Kalau tidak, pengguna akan terlempar ke rute
 * yang menolaknya, dan penolakan itu mengarah balik ke sini — loop tanpa henti.
 * `test/peran-web.mjs` menjaga aturan ini untuk semua peran.
 *
 * `checker` diarahkan ke halaman Pengiriman: itulah meja kerjanya. Pemeriksaan
 * fisik terjadi di titik muat, jadi halaman itu harus menjadi halaman pertama
 * yang ia lihat setelah login.
 */
export function getHomeRoute(role: string): string {
  if (role === 'picker') return ROUTES.picker;
  if (role === 'checker') return ROUTES.pengiriman;
  return role === 'admin' ? ROUTES.dashboard : ROUTES.order;
}

export function getOrderUrl(idCabang = ''): string {
  return `${ROUTES.order}?cabang=${encodeURIComponent(idCabang)}`;
}

export const SETTINGS = {
  itemsPerPage: 40,
  maxOrderItems: 100,
  apiTimeout: 30000,
  autoRefreshMs: 30000,
  throttleMs: 3000,
  toastDuration: 3000,
  toastDurationError: 5000,
  debounceMs: 200,
  notifPollingMs: 30000,
  cacheEnabled: true,
  cacheDuration: 60000,
};

export const FEATURES = {
  darkMode: true,
  pwa: true,
  offline: true,
  notifications: true,
  printLaporan: true,
  exportPdf: false,
  exportExcel: false,
};

export interface Barang {
  KODE_BARANG: string;
  NAMA_BARANG: string;
  KATEGORI?: string;
  SATUAN?: string;
  HARGA?: number | string;
  STOK?: number | string;
  STOK_GUDANG?: number | string;
  STOK_TOKO?: number | string;
  STOK_SISTEM?: number | string;
  [key: string]: unknown;
}

export interface DetailItem {
  KODE_BARANG?: string;
  NAMA_BARANG?: string;
  KATEGORI?: string;
  QTY?: number | string;
  ORIGINAL_QTY?: number | string;
  SATUAN?: string;
  HARGA_SATUAN?: number | string | null;
  SUMBER_KATALOG?: 'toko' | 'cp' | null;
  ITEM_STATUS?: string;
  REASON?: string;
  STOK_GUDANG?: number | string;
  STOK_TOKO?: number | string;
  STOK_SISTEM?: number | string;
  STOK_PICKER?: number | string;
  CATATAN_ITEM?: string;
  [key: string]: unknown;
}

export interface Order {
  ORDER_ID: string;
  NOMOR_ORDER?: string;
  TANGGAL_ORDER?: string;
  ID_CABANG?: string;
  STATUS?: string;
  CATATAN?: string;
  CATATAN_ADMIN?: string;
  DIPROSES_OLEH?: string;
  TOTAL_BAYAR?: number | string;
  DETAIL?: DetailItem[];
  [key: string]: unknown;
}

export interface StoreTakeItem {
  KODE_BARANG: string;
  NAMA_BARANG: string;
  SATUAN?: string;
  QTY: number | string;
  STOK_TOKO?: number | string;
}

export interface StoreTake {
  BATCH_ID: string;
  ID_CABANG: string;
  NAMA_CABANG?: string;
  PIC?: string;
  PENGAMBIL: string;
  TUJUAN?: string;
  DIBUAT_OLEH?: string;
  TANGGAL?: string;
  HARI?: string;
  JAM?: string;
  WAKTU?: string;
  CREATED_AT?: string;
  TOTAL_QTY?: number;
  TOTAL_ITEM?: number;
  ITEMS?: StoreTakeItem[];
  [key: string]: unknown;
}
