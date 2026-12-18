// Definisi menu navigasi: SATU daftar, dikelompokkan menurut alur kerja.
//
// Kenapa dipisah dari `AppShell.tsx`: dulu menu adalah satu daftar datar 12 item
// yang ditulis langsung di JSX. Urutannya tidak mencerminkan alur kerja nyata
// (Dashboard dan Item Management di atas, Padahal alur kerjanya Order -> Pengiriman
// -> Picker -> Label -> Laporan -> Rekap), dan karena ditulis di dalam komponen,
// tidak ada satu pun tes yang bisa memeriksa kelengkapannya per peran.
//
// Berkas ini MURNI: tanpa React, tanpa JSX, tanpa sentuhan `window`. Ikon
// dinyatakan sebagai NAMA (string), bukan elemen. Itu membuat
// `test/menu-lib.mjs` bisa memuatnya di Node dan memeriksa setiap nama ikon
// ada di font.
//
// Rute diambil dari `ROUTES` (lib/config.ts), BUKAN ditulis ulang sebagai
// literal. Menulis ulang '/pengiriman' di sini akan menjadi sumber kebenaran
// kedua: mengubah rute di config.ts akan meninggalkan menu yang menunjuk ke
// alamat lama, dan kliknya hanya menghasilkan halaman kosong.

import { ROUTES } from './config';
//
// Nama ikon yang dipakai di sini WAJIB ada di font (dijaga `test/ikon-teks.mjs`
// lewat pemindaian `src/`). Nama ikon di luar font hanya tampil sebagai kotak
// kosong - tidak ada error, dan tidak ada yang menyadarinya.

export interface ItemMenu {
  /** Rute tujuan. Wajib unik di seluruh kelompok. */
  readonly to: string;
  readonly label: string;
  /** NAMA ikon, bukan elemen. Diperiksa ada di font oleh tes. */
  readonly ikon: string;
  readonly roles: readonly string[];
}

export interface KelompokMenu {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ItemMenu[];
}

/**
 * Urutan kelompok dan item mengikuti ALUR KERJA, bukan abjad dan bukan
 * kepentingan pengembang:
 *
 *   1. Alur Kerja    - apa yang dikerjakan sehari-hari, urut dari order masuk
 *                      sampai rekap dibuat.
 *   2. Pemantauan    - melihat keadaan, bukan mengerjakan.
 *   3. Data dan Akun - pengaturan yang jarang disentuh.
 *
 * `roles` diambil dari perilaku yang SUDAH berlaku sebelumnya, bukan dikarang:
 * daftar lama di AppShell.tsx dipakai apa adanya supaya perubahan ini tidak
 * diam-diam mencabut akses menu siapa pun.
 */
export const KELOMPOK_MENU: readonly KelompokMenu[] = [
  {
    id: 'alur-kerja',
    label: 'Alur Kerja',
    items: [
      {
        to: ROUTES.order,
        label: 'Order',
        ikon: 'shopping-cart',
        roles: ['cabang', 'admin'],
      },
      {
        to: ROUTES.pengiriman,
        label: 'Pengiriman',
        ikon: 'route',
        roles: ['admin', 'cabang', 'picker', 'checker'],
      },
      {
        to: ROUTES.picker,
        label: 'Picker',
        ikon: 'clipboard-check',
        roles: ['picker'],
      },
      {
        to: ROUTES.label,
        label: 'Label Barcode',
        ikon: 'box',
        roles: ['admin', 'picker'],
      },
      {
        to: ROUTES.laporan,
        label: 'Laporan',
        ikon: 'file',
        roles: ['admin', 'cabang'],
      },
      {
        to: ROUTES.rekap,
        label: 'Rekap',
        ikon: 'file',
        roles: ['admin'],
      },
    ],
  },
  {
    id: 'pemantauan',
    label: 'Pemantauan',
    items: [
      {
        to: ROUTES.dashboard,
        label: 'Dashboard',
        ikon: 'dashboard',
        roles: ['admin'],
      },
      {
        to: ROUTES.katalogIpos,
        label: 'Katalog iPos',
        ikon: 'boxes',
        roles: ['admin', 'cabang'],
      },
      {
        to: ROUTES.notifikasi,
        label: 'Notifikasi',
        ikon: 'bell',
        roles: ['admin', 'cabang', 'picker', 'checker'],
      },
    ],
  },
  {
    id: 'data-akun',
    label: 'Data dan Akun',
    items: [
      {
        to: ROUTES.itemManagement,
        label: 'Item Management',
        ikon: 'boxes',
        roles: ['admin'],
      },
      {
        to: ROUTES.users,
        label: 'Kelola User',
        ikon: 'users',
        roles: ['admin'],
      },
      {
        to: ROUTES.profil,
        label: 'Profil',
        ikon: 'user',
        roles: ['admin', 'cabang', 'picker', 'checker'],
      },
      {
        to: ROUTES.settings,
        label: 'Pengaturan',
        ikon: 'settings',
        roles: ['admin', 'cabang', 'picker', 'checker'],
      },
    ],
  },
];

/**
 * Saring kelompok untuk satu peran.
 *
 * Dipisah dari `menuUntukPeran` supaya aturannya bisa diuji dengan masukan
 * SINTETIS. Dengan menu yang ada sekarang, keempat peran kebetulan punya item
 * di ketiga kelompok - sehingga penjaga "kelompok kosong dibuang" tidak bisa
 * dibuktikan lewat data nyata (mutan yang menghapusnya LOLOS). Fungsi ini
 * menerima daftar kelompok apa pun, jadi tes bisa menyusun kelompok yang
 * memang kosong untuk satu peran.
 *
 * Peran TIDAK di-trim dan TIDAK diubah hurufnya: `'admin '` bukan `'admin'`.
 * `getHomeRoute` di config.ts juga membandingkan persis; melonggarkan di sini
 * akan membuat dua tempat itu menyimpang.
 */
export function saringKelompok(
  kelompok: readonly KelompokMenu[],
  peran: string | null | undefined,
): KelompokMenu[] {
  const r = typeof peran === 'string' ? peran : '';
  if (!r) return [];
  const hasil: KelompokMenu[] = [];
  for (const k of kelompok) {
    const items = k.items.filter((i) => i.roles.includes(r));
    if (items.length === 0) continue;
    hasil.push({ id: k.id, label: k.label, items });
  }
  return hasil;
}

/**
 * Kelompok yang terlihat untuk satu peran.
 *
 * Dua aturan yang mengikat:
 *
 * 1. Kelompok yang tidak punya SATU PUN item untuk peran itu TIDAK
 *    dikembalikan. Mengembalikan kelompok kosong membuat sidebar menampilkan
 *    judul tanpa isi - terlihat seperti menu yang gagal dimuat.
 *
 * 2. Peran yang tidak dikenal (atau kosong) menghasilkan daftar KOSONG, bukan
 *    daftar lengkap. Nilai asing tidak boleh jatuh ke "melihat semuanya":
 *    itu kebocoran hak akses yang tidak menimbulkan error apa pun.
 */
export function menuUntukPeran(peran: string | null | undefined): KelompokMenu[] {
  return saringKelompok(KELOMPOK_MENU, peran);
}

/** Semua item yang terlihat untuk satu peran, sudah berurutan. */
export function itemMenuUntukPeran(peran: string | null | undefined): ItemMenu[] {
  return menuUntukPeran(peran).flatMap((k) => k.items);
}
