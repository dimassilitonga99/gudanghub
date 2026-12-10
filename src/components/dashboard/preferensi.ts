// Aturan tab dashboard: nama, urutan, dan tab mana yang boleh disembunyikan.
//
// Berkas ini sengaja TANPA React dan tanpa jaringan: seluruhnya fungsi murni.
// Alasannya sama dengan `lib/pengiriman.ts` - aturan yang paling mudah salah di
// sini tidak menimbulkan error, hanya tab yang hilang tanpa pesan. Dengan
// dipisah, aturan itu bisa diuji tanpa membuka peramban.
//
// Server juga menegakkan aturan ini (lihat `src/routes/dashboard.js` di API).
// Dua lapis itu disengaja: server menolak permintaan yang menyembunyikan tab
// wajib, sedangkan lapisan ini memastikan preferensi LAMA - yang mungkin
// tersimpan sebelum aturan itu ada - tetap tidak menghilangkan tab wajib dari
// layar.

/** Enam tab dashboard, urut bawaan. `perlu-tindakan` selalu pertama. */
export const TAB_DASHBOARD = [
  { id: 'perlu-tindakan', label: 'Perlu Tindakan', wajib: true, ikon: 'triangle-warning' },
  { id: 'hari-ini', label: 'Hari Ini', wajib: false, ikon: 'list-check' },
  { id: 'pengiriman', label: 'Pengiriman', wajib: false, ikon: 'truck-side' },
  { id: 'selisih', label: 'Selisih', wajib: false, ikon: 'triangle-warning' },
  { id: 'stok', label: 'Stok', wajib: false, ikon: 'box' },
  { id: 'performa', label: 'Performa', wajib: false, ikon: 'clock' },
] as const;

export type IdTab = (typeof TAB_DASHBOARD)[number]['id'];

/** Tab pembuka saat preferensi kosong. */
export const TAB_PEMBUKA_BAWAAN: IdTab = 'hari-ini';

export interface PreferensiDashboard {
  tabPembuka?: string;
  urutanTab?: string[];
  tabTersembunyi?: string[];
}

export interface TabTampil {
  id: string;
  label: string;
  /** true = disembunyikan oleh preferensi (tidak dirender). */
  tersembunyi: boolean;
  /** true = tab wajib; tidak pernah bisa disembunyikan. */
  wajib: boolean;
}

function daftarSah(nilai: unknown): string[] {
  if (!Array.isArray(nilai)) return [];
  return nilai.map((x) => String(x ?? '').trim()).filter(Boolean);
}

/**
 * Susun daftar tab yang ditampilkan, sesuai urutan preferensi.
 *
 * Aturan yang ditegakkan:
 *   - tab wajib (`perlu-tindakan`) SELALU muncul, walau ada di `tabTersembunyi`;
 *   - `urutanTab` dipakai lebih dulu, lalu tab yang belum disebut ditambahkan
 *     mengikuti urutan bawaan;
 *   - nama tab yang tidak dikenal diabaikan (bisa berasal dari versi lama).
 *
 * @param preferensi
 * @param semuaTab daftar tab yang dikenal; bawaannya TAB_DASHBOARD
 */
export function susunTab(
  preferensi: PreferensiDashboard | null | undefined,
  semuaTab: ReadonlyArray<{ id: string; label: string; wajib?: boolean }> = TAB_DASHBOARD,
): TabTampil[] {
  const p = preferensi && typeof preferensi === 'object' ? preferensi : {};
  const urutan = daftarSah(p.urutanTab);
  const tersembunyi = new Set(daftarSah(p.tabTersembunyi));

  const kenal = new Map(semuaTab.map((t) => [t.id, t]));
  const hasil: TabTampil[] = [];
  const sudah = new Set<string>();

  const tambah = (id: string) => {
    if (sudah.has(id)) return;
    const t = kenal.get(id);
    if (!t) return;
    const wajib = Boolean(t.wajib);
    const sembunyi = tersembunyi.has(id) && !wajib;
    // Tab yang disembunyikan tidak dimasukkan ke daftar tampil sama sekali,
    // tetapi tetap ditandai di sini supaya pemanggil bisa membedakan
    // "disembunyikan" dari "tidak dikenal".
    sudah.add(id);
    if (sembunyi) return;
    hasil.push({ id, label: t.label, tersembunyi: false, wajib });
  };

  for (const id of urutan) tambah(id);
  for (const t of semuaTab) tambah(t.id);

  return hasil;
}

/**
 * Tab pembuka yang benar-benar bisa dibuka.
 *
 * Aturan:
 *   - kalau `tabPembuka` sah dan tampil, pakai itu;
 *   - kalau kosong, pakai tab pembuka BAWAAN (`hari-ini`) - bukan tab pertama,
 *     karena `perlu-tindakan` ada di urutan pertama dan membuka dashboard pada
 *     daftar pekerjaan setiap pagi membuat ringkasan hari itu terlewat;
 *   - kalau pilihan itu tersembunyi atau tidak dikenal, pakai tab pertama yang
 *     tampil. Mengembalikan tab tersembunyi akan membuat dashboard terbuka
 *     pada layar kosong - dan admin mengira datanya hilang.
 */
export function tabPembukaValid(
  preferensi: PreferensiDashboard | null | undefined,
  semuaTab: ReadonlyArray<{ id: string; label: string; wajib?: boolean }> = TAB_DASHBOARD,
): string {
  const p = preferensi && typeof preferensi === 'object' ? preferensi : {};
  const tampil = susunTab(p, semuaTab);
  const diminta = String(p.tabPembuka ?? '').trim();
  if (diminta && tampil.some((t) => t.id === diminta)) return diminta;
  if (!diminta && tampil.some((t) => t.id === TAB_PEMBUKA_BAWAAN)) {
    return TAB_PEMBUKA_BAWAAN;
  }
  if (tampil.length) return tampil[0].id;
  // Tidak ada tab sama sekali: hanya mungkin kalau pemanggil memberi daftar
  // tab kosong. Kembalikan bawaan supaya layar tidak jatuh ke undefined.
  return TAB_PEMBUKA_BAWAAN;
}

/**
 * Susun preferensi yang aman dikirim ke server.
 *
 * Dipakai saat menyimpan: mengubah tab wajib menjadi tidak tersembunyi dan
 * memastikan tab pembuka sah, sehingga layar tidak perlu menampilkan pesan
 * penolakan untuk pilihan yang sebenarnya bisa dirapikan sendiri.
 */
export function rapikanPreferensiKlien(
  preferensi: PreferensiDashboard | null | undefined,
): Required<PreferensiDashboard> {
  const p = preferensi && typeof preferensi === 'object' ? preferensi : {};
  const wajib = new Set<string>(TAB_DASHBOARD.filter((t) => t.wajib).map((t) => t.id));
  const urutanTab = daftarSah(p.urutanTab).filter(
    (id, idx, arr) => TAB_DASHBOARD.some((t) => t.id === id) && arr.indexOf(id) === idx,
  );
  const tabTersembunyi = daftarSah(p.tabTersembunyi).filter(
    (id, idx, arr) =>
      TAB_DASHBOARD.some((t) => t.id === id) && !wajib.has(id) && arr.indexOf(id) === idx,
  );
  const bersih = { tabPembuka: '', urutanTab, tabTersembunyi };
  const pembuka = tabPembukaValid(
    { tabPembuka: p.tabPembuka, urutanTab, tabTersembunyi },
    TAB_DASHBOARD,
  );
  bersih.tabPembuka = pembuka;
  return bersih as Required<PreferensiDashboard>;
}

/** Label tab untuk id tertentu; jatuh ke id itu sendiri bila tidak dikenal. */
export function labelTab(id: string): string {
  const t = TAB_DASHBOARD.find((x) => x.id === id);
  return t ? t.label : id;
}
