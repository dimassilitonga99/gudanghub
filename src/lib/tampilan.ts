// Mode tampilan daftar, pengelompokan, penyusunan tombol aksi.
//
// MURNI: tanpa React, tanpa JSX, tanpa jaringan, tanpa `window`. Semua fungsi
// di sini bisa diuji di Node lewat `loadTsModule`.
//
// Kenapa dipisah dari halaman: keputusan "baris ini masuk kelompok mana",
// "urutannya bagaimana", dan "tombol mana yang boleh disembunyikan" dulu akan
// tinggal di dalam JSX. Keputusan bercabang di JSX tidak bisa diuji tanpa
// merender halaman, dan di proyek ini pola itu sudah berkali-kali menghasilkan
// tes yang hijau karena tidak menguji apa pun.

export type ModeTampil = 'runtut' | 'per-tanggal' | 'per-nota' | 'per-item' | 'per-bulan';

export interface PilihanMode {
  readonly id: ModeTampil;
  readonly label: string;
  readonly keterangan: string;
}

/**
 * SATU definisi mode tampilan. Menambah mode berarti menambah satu entri di
 * sini; server menolak id di luar daftar ini (bukan menebaknya).
 */
export const MODE_TAMPIL: readonly PilihanMode[] = [
  { id: 'runtut', label: 'Runtut', keterangan: 'Satu kali ke bawah, urut waktu' },
  { id: 'per-tanggal', label: 'Per Tanggal', keterangan: 'Dikelompokkan per hari' },
  { id: 'per-nota', label: 'Per No Nota', keterangan: 'Satu kartu per order' },
  { id: 'per-item', label: 'Per Item', keterangan: 'Setiap baris barang tampil sendiri' },
  { id: 'per-bulan', label: 'Per Bulan', keterangan: 'Dikelompokkan per bulan' },
];

/** Id mode yang sah. Dipakai server DAN klien - satu sumber. */
export const ID_MODE_TAMPIL: readonly string[] = MODE_TAMPIL.map((m) => m.id);

export function modeSah(nilai: unknown): ModeTampil | null {
  const s = typeof nilai === 'string' ? nilai : '';
  const ketemu = MODE_TAMPIL.find((m) => m.id === s);
  return ketemu ? ketemu.id : null;
}

// ---------------------------------------------------------------------------
// Pengelompokan
// ---------------------------------------------------------------------------

export interface KelompokTampil<T> {
  /** Id stabil untuk React key. Tidak boleh berubah antar render. */
  readonly kunci: string;
  /** "08 Des 2026", "SJ-20261208-CB004", "Kursi Lipat". */
  readonly judul: string;
  /** "4 nota - 26 item". Opsional. */
  readonly ringkas?: string;
  readonly baris: T[];
}

export interface AksesBaris<T> {
  readonly tanggal: (b: T) => string;
  readonly nota: (b: T) => string;
  readonly item: (b: T) => string;
}

const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/**
 * Kunci `YYYY-MM-DD` dari string tanggal, atau '' bila bentuknya tidak sah.
 *
 * DUA bentuk diterima, dan keduanya nyata di aplikasi ini:
 *
 * 1. `YYYY-MM-DD` (ISO, dengan atau tanpa jam) - bentuk `getPengiriman`.
 * 2. `DD-MM-YYYY` (dengan atau tanpa jam) - bentuk `getOrders`, yang dipakai
 *    halaman Laporan. Kolom `orders.tanggal` dikembalikan apa adanya dari
 *    database, dan isinya memang `08-12-2026 08:39:48`.
 *
 * Bentuk kedua ditambahkan setelah cacat nyata: halaman Laporan memakai
 * `urutkan()` bersama, dan sebelum ini SETIAP barisnya menghasilkan kunci
 * kosong. Akibatnya tombol Naik/Turun tidak berefek sama sekali di produksi -
 * tetapi tesnya hijau, karena fixture tes memakai ISO sementara data aslinya
 * tidak. Fixture yang tidak menyerupai data nyata adalah cacat tersendiri.
 *
 * `Date.parse` tetap TIDAK dipakai: ia menerima "2026", "December 8", dan
 * berbagai bentuk lain yang akan lolos sebagai tanggal sah. Dua pola di bawah
 * sempit dengan sengaja, dan rentang bulan/hari tetap diperiksa.
 */
export function kunciTanggal(nilai: unknown): string {
  const s = typeof nilai === 'string' ? nilai.trim() : '';
  if (!s) return '';

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const th = Number(iso[1]);
    const bl = Number(iso[2]);
    const hr = Number(iso[3]);
    if (!Number.isFinite(th) || !Number.isFinite(bl) || !Number.isFinite(hr)) return '';
    if (bl < 1 || bl > 12 || hr < 1 || hr > 31) return '';
    return iso[1] + '-' + iso[2] + '-' + iso[3];
  }

  // `DD-MM-YYYY` - bentuk `orders.tanggal` dari `getOrders`. Hanya diterima
  // bila pemisahnya tanda hubung DAN tahunnya empat digit, supaya
  // "08/12/2026" (yang arti hari/bulannya ambigu) tidak ikut ditebak.
  const dmy = /^(\d{1,2})-(\d{1,2})-(\d{4})(?!\d)/.exec(s);
  if (dmy) {
    const hr = Number(dmy[1]);
    const bl = Number(dmy[2]);
    const th = Number(dmy[3]);
    if (!Number.isFinite(th) || !Number.isFinite(bl) || !Number.isFinite(hr)) return '';
    if (bl < 1 || bl > 12 || hr < 1 || hr > 31) return '';
    return (
      String(th).padStart(4, '0') + '-' + String(bl).padStart(2, '0') + '-' + String(hr).padStart(2, '0')
    );
  }

  return '';
}

function judulTanggal(kunci: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(kunci);
  if (!m) return 'Tanggal tidak diketahui';
  const bl = Number(m[2]);
  const hr = Number(m[3]);
  const nama = BULAN_PENDEK[bl - 1];
  if (!nama) return 'Tanggal tidak diketahui';
  return String(hr).padStart(2, '0') + ' ' + nama + ' ' + m[1];
}

function judulBulan(kunci: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(kunci);
  if (!m) return 'Bulan tidak diketahui';
  const bl = Number(m[2]);
  const nama = BULAN_PANJANG[bl - 1];
  if (!nama) return 'Bulan tidak diketahui';
  return nama + ' ' + m[1];
}

const KUNCI_TANPA_TANGGAL = 'tanpa-tanggal';
const JUDUL_TANPA_TANGGAL = 'Tanggal tidak diketahui';

/**
 * Kelompokkan baris menurut mode.
 *
 * Aturan yang mengikat:
 *
 * - `runtut` mengembalikan TEPAT SATU kelompok berisi semua baris, urut
 *   tanggal menurun.
 * - Baris bertanggal tidak sah TIDAK DIBUANG. Ia masuk kelompok
 *   `tanpa-tanggal`. Membuangnya membuat baris hilang dari layar tanpa jejak,
 *   dan pengguna mengira datanya tidak ada.
 * - Kelompok kosong tidak pernah dikembalikan.
 * - Baris di dalam kelompok mempertahankan urutan masuknya; pengurutan adalah
 *   tanggung jawab `urutkan()`.
 */
export function kelompokkan<T>(
  baris: readonly T[],
  mode: ModeTampil,
  akses: AksesBaris<T>,
): KelompokTampil<T>[] {
  const semua = Array.isArray(baris) ? baris : [];
  if (semua.length === 0) return [];

  if (mode === 'runtut') {
    return [{ kunci: 'runtut', judul: 'Semua', baris: semua.slice() }];
  }

  const peta = new Map<string, T[]>();

  for (const b of semua) {
    let kunci: string;
    if (mode === 'per-tanggal') {
      kunci = kunciTanggal(akses.tanggal(b)) || KUNCI_TANPA_TANGGAL;
    } else if (mode === 'per-bulan') {
      const t = kunciTanggal(akses.tanggal(b));
      kunci = t ? t.slice(0, 7) : KUNCI_TANPA_TANGGAL;
    } else if (mode === 'per-nota') {
      const n = String(akses.nota(b) ?? '').trim();
      kunci = n || KUNCI_TANPA_TANGGAL;
    } else if (mode === 'per-item') {
      const n = String(akses.item(b) ?? '').trim();
      kunci = n || 'tanpa-nama';
    } else {
      // Mode tak dikenal: jangan menebak. Semua baris tetap tampil dalam satu
      // kelompok, bukan lenyap.
      kunci = 'runtut';
    }
    const daftar = peta.get(kunci);
    if (daftar) daftar.push(b);
    else peta.set(kunci, [b]);
  }

  // Urutan kelompok mengikat: terbaru dulu, dan `tanpa-tanggal` SELALU di
  // akhir. Menaruhnya di tengah membuat baris yang justru perlu diperiksa
  // tenggelam di antara tanggal yang sah.
  const kunciUrut = [...peta.keys()].sort((a, b) => {
    const aKosong = a === KUNCI_TANPA_TANGGAL || a === 'tanpa-nama';
    const bKosong = b === KUNCI_TANPA_TANGGAL || b === 'tanpa-nama';
    if (aKosong && bKosong) return 0;
    if (aKosong) return 1;
    if (bKosong) return -1;
    if (mode === 'per-item') return a.localeCompare(b);
    return a < b ? 1 : a > b ? -1 : 0;
  });

  return kunciUrut.map((kunci) => {
    const isi = peta.get(kunci) || [];
    let judul: string;
    if (mode === 'per-tanggal') judul = kunci === KUNCI_TANPA_TANGGAL ? JUDUL_TANPA_TANGGAL : judulTanggal(kunci);
    else if (mode === 'per-bulan')
      judul = kunci === KUNCI_TANPA_TANGGAL ? JUDUL_TANPA_TANGGAL : judulBulan(kunci);
    else if (mode === 'per-nota')
      judul = kunci === KUNCI_TANPA_TANGGAL ? 'Tanpa nomor nota' : kunci;
    else judul = kunci === 'tanpa-nama' ? 'Tanpa nama barang' : kunci;

    const kelompok: KelompokTampil<T> = { kunci, judul, baris: isi };
    if (mode === 'per-nota') {
      // "26 item" - jumlah baris di dalam nota ini.
      return { ...kelompok, ringkas: isi.length + ' item' };
    }
    if (mode === 'per-tanggal' || mode === 'per-bulan') {
      return { ...kelompok, ringkas: isi.length + ' baris' };
    }
    return kelompok;
  });
}

// ---------------------------------------------------------------------------
// Pengurutan
// ---------------------------------------------------------------------------

export type KunciUrut = 'tanggal' | 'nota' | 'cabang';
export type ArahUrut = 'naik' | 'turun';

export const KUNCI_URUT_SAH: readonly string[] = ['tanggal', 'nota', 'cabang'];
export const ARAH_URUT_SAH: readonly string[] = ['naik', 'turun'];

export interface AksesUrut<T> {
  readonly tanggal: (b: T) => string;
  readonly nota: (b: T) => string;
  readonly cabang: (b: T) => string;
}

/**
 * Urutkan baris menurut kunci dan arah.
 *
 * Kunci atau arah yang tidak dikenal TIDAK dijatuhkan ke nilai bawaan secara
 * diam-diam: baris dikembalikan pada urutan aslinya. Menebak berarti layar
 * menampilkan urutan yang tidak pernah diminta pengguna, dan pengguna tidak
 * punya cara tahu bahwa urutannya salah.
 *
 * Pengurutan STABIL: baris dengan nilai sama mempertahankan urutan masuk.
 */
export function urutkan<T>(
  baris: readonly T[],
  kunci: KunciUrut | string,
  arah: ArahUrut | string,
  akses: AksesUrut<T>,
): T[] {
  const asli = Array.isArray(baris) ? baris.slice() : [];
  if (!KUNCI_URUT_SAH.includes(kunci)) return asli;
  if (!ARAH_URUT_SAH.includes(arah)) return asli;

  const ambil = (b: T): string => {
    if (kunci === 'tanggal') return kunciTanggal(akses.tanggal(b));
    if (kunci === 'nota') return String(akses.nota(b) ?? '');
    return String(akses.cabang(b) ?? '');
  };

  const faktor = arah === 'naik' ? 1 : -1;
  return asli
    .map((b, i) => ({ b, i, v: ambil(b) }))
    .sort((x, y) => {
      // Nilai kosong selalu di akhir, apa pun arahnya: baris tanpa tanggal
      // bukan "tanggal paling awal" - ia tidak diketahui.
      const xKosong = x.v === '';
      const yKosong = y.v === '';
      if (xKosong && !yKosong) return 1;
      if (!xKosong && yKosong) return -1;
      if (x.v !== y.v) return x.v < y.v ? -faktor : faktor;
      return x.i - y.i;
    })
    .map((x) => x.b);
}

// ---------------------------------------------------------------------------
// Tampilan bertahap
// ---------------------------------------------------------------------------

export const BATAS_TAMPIL_AWAL = 200;
export const TAMBAH_TAMPIL = 200;

/**
 * Potong daftar kelompok sesuai batas baris yang sudah diminta pengguna.
 *
 * Yang dihitung adalah BARIS, bukan kelompok. Kelompok yang belum tersentuh
 * sama sekali tidak dikembalikan - kalau dikembalikan dengan `baris: []`,
 * layar menampilkan judul kelompok tanpa isi.
 *
 * `batas` yang tidak masuk akal (0, negatif, NaN, bukan angka) jatuh ke
 * `BATAS_TAMPIL_AWAL`. TIDAK ADA jalur yang membuat seluruh daftar lenyap
 * karena nilai batas yang rusak: daftar kosong di layar berarti "tidak ada
 * data", dan itu pernyataan yang salah.
 */
export function potongTampil<T>(
  kelompok: readonly KelompokTampil<T>[],
  batas: number,
): { tampil: KelompokTampil<T>[]; sisa: number; total: number } {
  const daftar = Array.isArray(kelompok) ? kelompok : [];
  const total = daftar.reduce((n, k) => n + (Array.isArray(k.baris) ? k.baris.length : 0), 0);

  const batasAman =
    typeof batas === 'number' && Number.isFinite(batas) && batas > 0
      ? Math.floor(batas)
      : BATAS_TAMPIL_AWAL;

  if (total <= batasAman) {
    return { tampil: daftar.slice(), sisa: 0, total };
  }

  const tampil: KelompokTampil<T>[] = [];
  let sisaKuota = batasAman;
  for (const k of daftar) {
    if (sisaKuota <= 0) break;
    const isi = Array.isArray(k.baris) ? k.baris : [];
    if (isi.length <= sisaKuota) {
      tampil.push(k);
      sisaKuota -= isi.length;
    } else {
      // Kelompok yang sebagian terlihat TETAP dikembalikan, dengan baris yang
      // sudah dipotong - bukan dibuang seluruhnya.
      tampil.push({ ...k, baris: isi.slice(0, sisaKuota) });
      sisaKuota = 0;
    }
  }

  // `total > batasAman` dijamin oleh cabang di atas, jadi `total - batasAman`
  // selalu positif. Tidak ada `Math.max(0, ...)` di sini: penjaga yang tidak
  // pernah tercapai tidak bisa diuji, dan mutan yang menghapusnya akan LOLOS.
  return { tampil, sisa: total - batasAman, total };
}

// ---------------------------------------------------------------------------
// Tombol aksi: visibilitas dan urutan
// ---------------------------------------------------------------------------

export interface DefinisiAksi {
  readonly id: string;
  readonly label: string;
  /** Status tempat tombol ini muncul. */
  readonly status: readonly string[];
  readonly roles: readonly string[];
  /** Tombol wajib TIDAK bisa disembunyikan. */
  readonly wajib: boolean;
}

/**
 * SATU daftar id aksi yang sah. Server menolak id di luar daftar ini.
 *
 * `putuskan` dan `periksa` WAJIB: keduanya adalah satu-satunya jalan agar
 * barang terus bergerak (memutuskan selisih yang memblokir, dan memeriksa
 * fisik sebelum truk berangkat). Kalau bisa disembunyikan, barang berhenti
 * bergerak tanpa ada yang menyadarinya - sama alasannya dengan tab
 * `perlu-tindakan` di Dashboard yang tidak boleh disembunyikan.
 */
export const AKSI_SAH: readonly DefinisiAksi[] = [
  { id: 'lapor-stok', label: 'Lapor Stok', status: ['PENDING', 'STOCK_CHECK'], roles: ['picker', 'admin'], wajib: false },
  { id: 'putuskan', label: 'Putuskan Selisih', status: ['STOCK_CHECK'], roles: ['admin'], wajib: true },
  { id: 'setujui-revisi', label: 'Setujui Revisi', status: ['REVIEW'], roles: ['cabang'], wajib: false },
  // `picker` ikut, bukan hanya admin: rute API `POST /:orderId/siapkan` membuka
  // untuk `['picker','admin']`, dan picker-lah yang berada di gudang. Daftar
  // peran di sini WAJIB mencerminkan rute yang sebenarnya - kalau lebih sempit,
  // tombol yang sah hilang dari layar tanpa pesan apa pun.
  { id: 'siapkan', label: 'Siapkan Barang', status: ['APPROVED'], roles: ['admin', 'picker'], wajib: false },
  { id: 'terbitkan', label: 'Terbitkan Dokumen', status: ['PREPARED'], roles: ['admin'], wajib: false },
  { id: 'batal-dokumen', label: 'Batalkan Dokumen', status: ['ISSUED'], roles: ['admin'], wajib: false },
  { id: 'periksa', label: 'Periksa Fisik', status: ['ISSUED'], roles: ['checker', 'admin'], wajib: true },
  { id: 'berangkat', label: 'Catat Berangkat', status: ['CHECKED'], roles: ['admin'], wajib: false },
  { id: 'pulihkan-qr', label: 'Pulihkan QR', status: ['SHIPPED'], roles: ['admin'], wajib: false },
  { id: 'buka-kembali', label: 'Buka Kembali', status: ['COMPLETED'], roles: ['cabang'], wajib: false },
];

export const ID_AKSI_SAH: readonly string[] = AKSI_SAH.map((a) => a.id);
export const ID_AKSI_WAJIB: readonly string[] = AKSI_SAH.filter((a) => a.wajib).map((a) => a.id);

/**
 * Apakah sebuah aksi boleh disembunyikan pengguna.
 *
 * Dipakai untuk DUA hal sekaligus: mematikan tombolnya, dan menolak
 * perubahannya. Dua pemeriksaan terpisah untuk satu aturan adalah cacat yang
 * berulang di proyek ini - yang satu bisa berubah tanpa yang lain, dan penjaga
 * yang tidak terjangkau (tombolnya sudah mati) tidak pernah bisa dibuktikan.
 *
 * Fungsi murni supaya bisa diuji dengan masukan sintetis: peramban tidak bisa
 * mengklik tombol yang mati, jadi penjaga di dalam pengendali klik tidak akan
 * pernah tereksekusi lewat UI.
 */
export function bolehSembunyikanAksi(id: string): boolean {
  return !ID_AKSI_WAJIB.includes(id);
}

// ---------------------------------------------------------------------------
// Bilah tampilan: nilai, bawaan, dan pemetaan dari preferensi server
// ---------------------------------------------------------------------------

/**
 * Nilai bilah tampilan seperti yang dipakai halaman.
 *
 * `cari` sengaja TIDAK disimpan di server: ia kata kunci sesaat, bukan
 * preferensi. Menyimpannya berarti pengguna membuka halaman dan mendapati
 * daftar tersaring oleh pencarian yang ia ketik kemarin, tanpa cara tahu
 * mengapa barisnya hilang.
 */
export interface NilaiBilah {
  readonly mode: ModeTampil;
  readonly kunciUrut: KunciUrut;
  readonly arah: ArahUrut;
  readonly cari: string;
  readonly cabang: string;
}

export const BILAH_BAWAAN: NilaiBilah = Object.freeze({
  mode: 'runtut',
  kunciUrut: 'tanggal',
  arah: 'turun',
  cari: '',
  cabang: 'semua',
});

/** Bentuk preferensi tampilan yang dikirim server (`GET /tampilan/preferensi`). */
export interface PreferensiTampilanServer {
  readonly mode?: unknown;
  readonly urut?: unknown;
  readonly arah?: unknown;
  readonly aksiTersembunyi?: unknown;
  readonly aksiUrutan?: unknown;
  readonly filterCabang?: unknown;
  /** Id cabang yang ada di master. Hanya dikirim untuk admin. */
  readonly cabangSah?: unknown;
  /** Cabang yang berlaku bagi peran terbatas. */
  readonly cabangBerlaku?: unknown;
  /** Daftar pilihan sah - dipakai bilah supaya klien tidak menyimpan salinan. */
  readonly semuaMode?: unknown;
  readonly aksiSah?: unknown;
  readonly aksiWajib?: unknown;
}

/**
 * Terjemahkan preferensi server menjadi nilai bilah.
 *
 * Nilai yang TIDAK DIKENAL jatuh ke bawaan SATU PER SATU, bukan seluruh objek
 * dibuang. Alasannya: server yang lebih baru boleh menambah mode yang belum
 * dikenal klien ini, dan pengguna tetap layak mendapat urutan serta filternya.
 *
 * `filterCabang` berisi lebih dari satu cabang tidak bisa diwakili satu
 * pemilih. Dalam kasus itu bilah memakai cabang PERTAMA yang sah dan sisanya
 * diabaikan - menampilkan "semua" akan menampilkan lebih banyak baris daripada
 * yang dipilih pengguna, dan itu pelanggaran izin baca yang diingat.
 */
export function bilahDariPreferensi(
  pref: PreferensiTampilanServer | null | undefined,
  cabangSah?: readonly string[],
): NilaiBilah {
  const p = pref && typeof pref === 'object' ? pref : {};

  const mode = modeSah(p.mode) ?? BILAH_BAWAAN.mode;

  const urutMentah = typeof p.urut === 'string' ? p.urut.trim() : '';
  const kunciUrut: KunciUrut = KUNCI_URUT_SAH.includes(urutMentah)
    ? (urutMentah as KunciUrut)
    : BILAH_BAWAAN.kunciUrut;

  const arahMentah = typeof p.arah === 'string' ? p.arah.trim() : '';
  const arah: ArahUrut = ARAH_URUT_SAH.includes(arahMentah)
    ? (arahMentah as ArahUrut)
    : BILAH_BAWAAN.arah;

  const filter = Array.isArray(p.filterCabang)
    ? p.filterCabang.map((x) => String(x ?? '').trim().toUpperCase()).filter(Boolean)
    : [];
  const sah = Array.isArray(cabangSah)
    ? new Set(cabangSah.map((x) => String(x ?? '').trim().toUpperCase()))
    : null;
  const cabang =
    filter.find((id) => (sah ? sah.has(id) : true)) ?? BILAH_BAWAAN.cabang;

  return { ...BILAH_BAWAAN, mode, kunciUrut, arah, cabang };
}

/** Kebalikan dari `bilahDariPreferensi`: nilai bilah -> muatan PATCH. */
export function preferensiDariBilah(bilah: NilaiBilah): {
  mode: string;
  urut: string;
  arah: string;
  filterCabang: string[];
} {
  const b = bilah && typeof bilah === 'object' ? bilah : BILAH_BAWAAN;
  return {
    mode: modeSah(b.mode) ?? BILAH_BAWAAN.mode,
    urut: KUNCI_URUT_SAH.includes(String(b.kunciUrut)) ? b.kunciUrut : BILAH_BAWAAN.kunciUrut,
    arah: ARAH_URUT_SAH.includes(String(b.arah)) ? b.arah : BILAH_BAWAAN.arah,
    filterCabang:
      typeof b.cabang === 'string' && b.cabang !== 'semua' ? [b.cabang.toUpperCase()] : [],
  };
}

/**
 * Id aksi yang BENAR-BENAR tersedia untuk satu baris.
 *
 * Hanya id yang lolos ketiga syarat: status baris ada di daftar status aksi itu,
 * peran pengguna ada di daftar perannya, dan aksinya dikenal. `susunAksi` lalu
 * menyaring lagi dengan preferensi pengguna.
 *
 * Dihitung di sini, bukan di dalam JSX, karena keputusan bercabang yang tinggal
 * di JSX tidak bisa diuji tanpa merender halaman.
 */
export function aksiTersedia(
  status: string,
  peran: string,
  tambahan?: readonly string[],
): string[] {
  const hasil = AKSI_SAH.filter(
    (a) => a.status.includes(status) && a.roles.includes(peran),
  ).map((a) => a.id);
  // Aksi di luar tabel status/peran (mis. tombol yang hanya boleh muncul untuk
  // admin pada satu status khusus) tetap bisa ditambahkan pemanggil.
  for (const id of Array.isArray(tambahan) ? tambahan : []) {
    if (ID_AKSI_SAH.includes(id) && !hasil.includes(id)) hasil.push(id);
  }
  return hasil;
}


export interface PreferensiAksi {
  readonly aksiTersembunyi?: readonly string[];
  readonly aksiUrutan?: readonly string[];
}

/**
 * Ambil bagian preferensi yang mengatur tombol aksi, dengan tipe yang aman.
 *
 * Hasilnya larik BIASA (bukan `readonly`): nilai ini dipakai sebagai muatan
 * PATCH, dan `readonly string[]` tidak bisa dipakai membangun badan permintaan
 * tanpa pemaksaan tipe di setiap pemanggil.
 */
export function preferensiAksiDari(pref: PreferensiTampilanServer | null | undefined): {
  aksiTersembunyi: string[];
  aksiUrutan: string[];
} {
  const p = pref && typeof pref === 'object' ? pref : {};
  const teks = (nilai: unknown): string[] =>
    Array.isArray(nilai) ? nilai.filter((x): x is string => typeof x === 'string') : [];
  return {
    aksiTersembunyi: teks(p.aksiTersembunyi),
    aksiUrutan: teks(p.aksiUrutan),
  };
}

/**
 * Seluruh id aksi dalam urutan yang berlaku, TERMASUK yang disembunyikan.
 *
 * Dipakai panel pengaturan, yang harus menampilkan aksi tersembunyi supaya bisa
 * ditampilkan kembali. `susunAksi()` tidak bisa dipakai untuk itu: ia membuang
 * yang tersembunyi, sehingga aksi yang pernah disembunyikan hilang dari panel
 * dan tidak akan pernah bisa dipulihkan lewat layar.
 */
export function urutanAksiLengkap(
  pref: PreferensiTampilanServer | PreferensiAksi | null | undefined,
): string[] {
  const { aksiUrutan } = preferensiAksiDari(pref as PreferensiTampilanServer);
  const diminta = (aksiUrutan ?? []).filter((id) => ID_AKSI_SAH.includes(id));
  return [...new Set([...diminta, ...ID_AKSI_SAH])];
}

/**
 * Susun tombol aksi yang tampil, sudah terurut, dan sudah disaring.
 *
 * Aturan yang mengikat:
 *
 * 1. Tombol WAJIB selalu ada, walau diminta disembunyikan. Ditegakkan di sini
 *    DAN di server - klien yang lupa tidak boleh bisa mematikan alur.
 * 2. Id tak dikenal diabaikan. Id asing di `aksiUrutan` tidak menggeser apa pun.
 * 3. Urutan: id yang disebut di `aksiUrutan` lebih dulu (sesuai urutan itu),
 *    sisanya mengikuti urutan `AKSI_SAH`. Tombol yang tidak disebut TIDAK
 *    hilang - hanya bergeser ke belakang.
 * 4. `aksiUrutan` yang bukan larik diabaikan seluruhnya.
 */
export function susunAksi(
  tersedia: readonly string[],
  pref: PreferensiAksi | null | undefined,
): string[] {
  const ada = (Array.isArray(tersedia) ? tersedia : []).filter((id) =>
    ID_AKSI_SAH.includes(id),
  );
  const himpunan = new Set(ada);

  const sembunyi = new Set(
    (Array.isArray(pref?.aksiTersembunyi) ? pref.aksiTersembunyi : []).filter((id) =>
      typeof id === 'string',
    ),
  );

  const tampil = ada.filter((id) => ID_AKSI_WAJIB.includes(id) || !sembunyi.has(id));

  const urutanDiminta = (Array.isArray(pref?.aksiUrutan) ? pref.aksiUrutan : []).filter(
    (id): id is string => typeof id === 'string' && himpunan.has(id),
  );

  // Urutan dasar mengikuti AKSI_SAH, bukan urutan `tersedia` - supaya urutan
  // tombol tidak berubah-ubah mengikuti urutan data.
  const dasar = ID_AKSI_SAH.filter((id) => tampil.includes(id));
  const depan = urutanDiminta.filter((id) => tampil.includes(id));
  const belakang = dasar.filter((id) => !depan.includes(id));
  return [...depan, ...belakang];
}

// ---------------------------------------------------------------------------
// Baris untuk ditampilkan
// ---------------------------------------------------------------------------

/** Satu baris barang di dalam satu pengiriman, seperti yang dikirim API. */
export interface ItemPengiriman {
  readonly orderId: string;
  readonly orderItemId: number | string;
  readonly nomor: string;
  readonly cabangId: string;
  readonly tanggal: string;
  readonly status: string;
  readonly namaBarang: string;
  readonly kodeBarang: string;
  readonly qty: number | null;
  readonly satuan: string;
  readonly stokPicker: number | null;
}

/** Satu pengiriman seperti yang dikirim API. */
export interface PengirimanRingkas {
  readonly id: string;
  readonly nomor: string;
  readonly cabangId: string;
  readonly tanggal: string;
  readonly status: string;
  readonly jumlahItem?: number;
  readonly totalQty?: number;
  readonly truk?: string;
  readonly plat?: string;
  readonly supir?: string;
  readonly jumlahKoli?: number | null;
  readonly nomorSj?: string;
  /**
   * SEMUA nomor surat jalan yang berlaku untuk pengiriman ini.
   *
   * Satu order bisa dipecah menjadi beberapa kertas, dan tiap kertas punya
   * nomornya sendiri. Pencarian wajib mencocokkan semuanya: supir dan cabang
   * menyebut kertas yang mereka pegang, dan kertas kedua jarang sekali
   * bernomor sama dengan yang pertama.
   */
  readonly nomorSjSemua?: readonly string[];
  readonly revisiKe?: number | null;
  /** Jumlah lembar AKTIF. Dipakai kartu untuk menulis "+N lembar". */
  readonly jumlahLembar?: number;
  readonly temuanChecker?: number;
}

/**
 * Satu baris yang siap dirender. Bentuknya SAMA untuk semua mode, sehingga
 * komponen kartu tidak perlu tahu mode mana yang sedang aktif.
 *
 * `barang` kosong berarti baris ini adalah pengiriman utuh (mode selain
 * `per-item`). Mode `per-item` mengisi `barang` dan menambah `kunciBaris`
 * yang unik per barang.
 */
export interface BarisTampil {
  readonly kunciBaris: string;
  readonly induk: PengirimanRingkas;
  readonly barang: ItemPengiriman | null;
  /** Teks yang dipakai pengelompokan per-item; '' untuk mode lain. */
  readonly namaItem: string;
}

/**
 * Susun baris tampil dari pengiriman dan (opsional) baris barangnya.
 *
 * Aturan yang mengikat:
 *
 * 1. Mode selain `per-item` mengembalikan SATU baris per pengiriman, dengan
 *    urutan MASUK dipertahankan. Tidak ada penyaringan di sini: penyaringan
 *    adalah tanggung jawab pemanggil, dan baris yang hilang di sini tidak akan
 *    pernah terlihat siapa pun.
 * 2. Mode `per-item` mengembalikan satu baris per BARANG. Pengiriman yang
 *    belum punya baris barang (mis. `items` tidak diminta) TETAP muncul
 *    sebagai satu baris tanpa barang - kalau dibuang, order itu lenyap dari
 *    layar dan pengguna mengira datanya tidak ada.
 * 3. `items` yang bukan larik diperlakukan sebagai kosong (aturan 2 berlaku).
 * 4. Baris barang yatim (orderId tidak ada di daftar pengiriman) DIBUANG di
 *    sini karena ia tidak punya induk untuk ditampilkan. Ini berbeda dari
 *    aturan 2: di sana induknya ada, hanya barangnya belum dimuat.
 */
export function barisUntukTampilan(
  pengiriman: readonly PengirimanRingkas[] | null | undefined,
  items: readonly ItemPengiriman[] | null | undefined,
  mode: ModeTampil | string,
): BarisTampil[] {
  const daftar = Array.isArray(pengiriman) ? pengiriman : [];

  if (mode !== 'per-item') {
    return daftar.map((p) => ({
      kunciBaris: String(p.id),
      induk: p,
      barang: null,
      namaItem: '',
    }));
  }

  const barangPer = new Map<string, ItemPengiriman[]>();
  if (Array.isArray(items)) {
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const id = String(it.orderId ?? '');
      const isi = barangPer.get(id);
      if (isi) isi.push(it);
      else barangPer.set(id, [it]);
    }
  }

  // Baris yatim (orderId tidak ada di daftar) TIDAK PERLU disaring di sini:
  // peta di atas hanya dibaca lewat `barangPer.get(p.id)` untuk `p` dari
  // `daftar` sendiri, jadi baris dengan induk asing tidak akan pernah dikutip.
  // Penjaga `idSah` yang dulu ada di sini tidak pernah tercapai - mutan yang
  // menghapusnya LOLOS, dan penjaga yang tidak bisa dibuktikan tidak layak
  // dipertahankan.

  const hasil: BarisTampil[] = [];
  for (const p of daftar) {
    const isi = barangPer.get(String(p.id));
    if (!isi || isi.length === 0) {
      // Pengiriman tanpa baris barang tetap tampil, supaya tidak lenyap.
      hasil.push({
        kunciBaris: String(p.id) + ':tanpa-barang',
        induk: p,
        barang: null,
        namaItem: '',
      });
      continue;
    }
    for (const b of isi) {
      hasil.push({
        kunciBaris: String(p.id) + ':' + String(b.orderItemId),
        induk: p,
        barang: b,
        namaItem: String(b.namaBarang ?? '').trim(),
      });
    }
  }
  return hasil;
}
/**
 * Bentuk KANONIK daftar pengiriman di klien: selalu objek, tidak pernah larik.
 *
 * `normalDaftar` menerima bentuk apa pun yang mungkin datang - larik (bentuk
 * lama, dari cache yang ditulis sebelum perubahan ini atau dari server yang
 * belum diperbarui), objek `{ pengiriman, items }`, atau sampah - dan
 * mengembalikan bentuk kanonik. Halaman hanya perlu tahu SATU bentuk.
 *
 * Nilai yang tidak terbaca menjadi daftar KOSONG, bukan ditebak. Yang penting:
 * bentuk asing tidak boleh membuat halaman menampilkan "tidak ada data" padahal
 * datanya ada di bentuk lain - karena itu larik dan objek sama-sama dikenali.
 */
export interface DaftarLengkap {
  readonly pengiriman: PengirimanRingkas[];
  readonly items: ItemPengiriman[];
}

export function normalDaftar(data: unknown): DaftarLengkap {
  if (Array.isArray(data)) {
    return {
      pengiriman: data.filter((x) => x && typeof x === 'object') as PengirimanRingkas[],
      items: [],
    };
  }
  if (data && typeof data === 'object') {
    const o = data as { pengiriman?: unknown; items?: unknown };
    return {
      pengiriman: Array.isArray(o.pengiriman)
        ? (o.pengiriman.filter((x) => x && typeof x === 'object') as PengirimanRingkas[])
        : [],
      items: Array.isArray(o.items)
        ? (o.items.filter((x) => x && typeof x === 'object') as ItemPengiriman[])
        : [],
    };
  }
  return { pengiriman: [], items: [] };
}
/**
 * Saring baris tampil dengan kata pencarian.
 *
 * Satu fungsi untuk SEMUA mode, bukan cabang `if (mode === 'per-item')` di
 * dalam halaman. Dua alasan:
 *
 * 1. Keputusan bercabang di JSX tidak bisa diuji. Versi pertama fitur ini
 *    menyaring ORDER lebih dulu, lalu menyaring nama barang - dan pencarian
 *    "kursi" di mode Per Item SELALU kosong karena order yang memuat kata itu
 *    sudah dibuang sebelum nama barangnya pernah dilihat.
 * 2. Kata kosong berarti TIDAK menyaring. Mengembalikan daftar kosong untuk
 *    kata kosong akan mengosongkan layar setiap kali kotak pencarian dibuka.
 *
 * Yang dicocokkan: nomor/id/cabang/surat jalan/supir dari induk, DAN
 * nama/kode barang bila baris itu membawa barang. Pencocokan tanpa beda huruf
 * besar-kecil.
 */
export function saringBarisTampil(
  baris: readonly BarisTampil[] | null | undefined,
  cari: string | null | undefined,
): BarisTampil[] {
  const daftar = Array.isArray(baris) ? baris : [];
  const q = typeof cari === 'string' ? cari.trim().toLowerCase() : '';
  if (!q) return daftar.slice();

  return daftar.filter((b) => {
    if (!b || typeof b !== 'object') return false;
    const induk = b.induk;
    if (induk && typeof induk === 'object') {
      // SEMUA nomor kertas ikut dicocokkan, bukan hanya yang pertama: supir dan
      // cabang menyebut kertas yang mereka pegang, dan kertas kedua jarang
      // sekali bernomor sama dengan yang pertama. Tanpa ini, mencari nomor
      // kertas kedua tidak menemukan ordernya sama sekali.
      const daftarNomor = induk.nomorSjSemua as unknown;
      const semuaNomor: string[] = Array.isArray(daftarNomor)
        ? daftarNomor.map((n) => String(n ?? '').toLowerCase())
        : [];
      const indukCocok =
        String(induk.id ?? '').toLowerCase().includes(q) ||
        String(induk.nomor ?? '').toLowerCase().includes(q) ||
        String(induk.cabangId ?? '').toLowerCase().includes(q) ||
        String(induk.nomorSj ?? '').toLowerCase().includes(q) ||
        semuaNomor.some((n) => n.includes(q)) ||
        String(induk.supir ?? '').toLowerCase().includes(q);
      if (indukCocok) return true;
    }
    const barang = b.barang;
    if (barang && typeof barang === 'object') {
      return (
        String(barang.namaBarang ?? '').toLowerCase().includes(q) ||
        String(barang.kodeBarang ?? '').toLowerCase().includes(q)
      );
    }
    return false;
  });
}