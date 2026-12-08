/**
 * Jembatan tunggal antara cache data (`data-cache.ts`) dan React.
 *
 * Seluruh halaman membaca data lewat hook ini. Satu janji yang dijaga di sini:
 * data yang sudah pernah tampil TIDAK PERNAH hilang dari layar hanya karena ada
 * penyegaran. Dulu tiap halaman memegang state sendiri, mengosongkannya sebelum
 * memuat, lalu memasang skeleton; akibatnya layar berkedip, posisi gulir hilang,
 * dan isian pengguna yang belum dikirim ikut terhapus setiap kali tab kembali
 * aktif.
 *
 * Tiga keputusan yang mengikat berkas ini:
 *
 * 1. `getSnapshot` mengembalikan IDENTITAS OBJEK entri dari `baca(kunci)`,
 *    BUKAN `versi`. `catatGalat` dan `tandaiSegar` sengaja tidak menaikkan
 *    `versi` (kegagalan penyegaran bukan perubahan data), jadi snapshot berbasis
 *    `versi` membuat pesan galat dan penanda "menyegarkan" tidak pernah sampai
 *    ke layar. Objek entri diganti pada SETIAP perubahan dan stabil di antara
 *    perubahan, sehingga ia snapshot yang benar sekaligus aman bagi
 *    `useSyncExternalStore` (yang membandingkan dengan `Object.is`).
 *
 * 2. `memuat` hanya benar saat data benar-benar BELUM ADA, bukan saat sedang
 *    menyegarkan. Skeleton yang muncul di atas data yang sudah tampil membuat
 *    pengguna kehilangan posisi gulir dan isian yang sedang diketik, persis
 *    seperti menekan F5. Penyegaran di atas data yang sudah ada cukup ditandai
 *    `menyegarkan` (indikator kecil di sudut), bukan dengan mengosongkan layar.
 *
 * 3. `ambil` disimpan di ref dan TIDAK menjadi dependensi efek. Pemanggil
 *    biasanya mengirim arrow function baru pada setiap render; memasukkannya ke
 *    dependensi membuat efek berjalan terus dan memicu permintaan tanpa henti.
 *
 * Berkas ini memakai React sehingga tidak diuji di Node; kebenarannya dijaga
 * `tsc`, `vite build`, dan uji asap.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { ApiResult } from '@/lib/api';
import { baca, catatGalat, langgan, tandaiSegar, tambal, tulis, type Entri } from '@/lib/data-cache';

/**
 * Bentuk minimal hasil yang dibutuhkan hook dari sebuah pengambilan data.
 *
 * `status` sengaja bertipe `string`, bukan `'ok' | 'error'`, agar pemanggil boleh
 * menyalurkan `ApiResult` apa adanya maupun objek buatan sendiri tanpa cast.
 * Perbandingannya tetap satu arah: HANYA `'ok'` yang dianggap sukses, sehingga
 * status tak dikenal jatuh ke cabang galat - bukan lolos sebagai sukses.
 */
export type HasilAmbil = Pick<ApiResult, 'data' | 'message'> & { status: string };

export interface OpsiResource<T> {
  /** Nilai awal yang ditulis ke cache bila data belum ada, supaya layar tidak kosong. */
  awal?: T;
  /** `false` mematikan penyegaran otomatis saat tab kembali terlihat. Bawaan: aktif. */
  autoSegar?: boolean;
}

export interface Resource<T> {
  data: T | undefined;
  /** Benar HANYA saat belum ada data sama sekali dan belum ada galat. */
  memuat: boolean;
  /** Benar saat permintaan berjalan di atas data yang sudah tampil. */
  menyegarkan: boolean;
  galat: string;
  segarkan: () => Promise<void>;
  /** Ubah data di cache secara sinkron (dipakai untuk tambal tampilan). */
  ubah: (fn: (lama: T | undefined) => T | undefined) => void;
}

/**
 * Pesan galat cadangan. Server bisa menjawab `status: 'error'` tanpa `message`;
 * menampilkan string kosong membuat pengguna melihat layar diam tanpa tahu ada
 * yang gagal.
 */
const PESAN_GALAT_BAWAAN = 'Gagal memuat data. Silakan coba lagi.';

/** Ambil pesan dari nilai apa pun yang dilempar, dengan cadangan bila kosong. */
function pesanDariLemparan(galat: unknown): string {
  if (typeof galat === 'string' && galat.trim()) return galat.trim();
  if (typeof galat === 'object' && galat !== null && 'message' in galat) {
    const pesan = (galat as { message?: unknown }).message;
    if (typeof pesan === 'string' && pesan.trim()) return pesan.trim();
  }
  return PESAN_GALAT_BAWAAN;
}

/**
 * Baca satu potong data dari cache dan jaga agar tetap reaktif.
 *
 * `kunci` boleh berubah antar-render (mis. halaman detail pindah order). Saat itu
 * terjadi, `useSyncExternalStore` langsung membaca entri kunci baru, dan efek di
 * bawah memuat datanya bila belum ada.
 */
export function useResource<T>(
  kunci: string,
  ambil: () => Promise<HasilAmbil>,
  opsi?: OpsiResource<T>,
): Resource<T> {
  /**
   * Snapshot WAJIB berupa entri apa adanya: stabil antar-perubahan, dan berubah
   * identitasnya pada setiap perubahan - termasuk galat dan penanda menyegarkan
   * yang tidak menaikkan `versi`. JANGAN membuat objek baru di sini: React akan
   * menganggap store terus berubah dan berputar tanpa henti.
   *
   * `baca` mengembalikan entri yang sama untuk kunci yang sama sampai ada
   * perubahan, jadi fungsi ini aman dipakai juga sebagai snapshot sisi server
   * (argumen ketiga `useSyncExternalStore`).
   */
  const dapatSnapshot = useCallback((): Entri<T> => baca<T>(kunci), [kunci]);
  const berlangganan = useCallback((cb: () => void) => langgan(kunci, cb), [kunci]);

  const entri = useSyncExternalStore(berlangganan, dapatSnapshot, dapatSnapshot);

  /**
   * `ambil` disimpan di ref supaya pemanggil bebas mengirim arrow function baru
   * setiap render tanpa memicu permintaan berulang. Ref diperbarui di efek,
   * bukan saat render: menulis ref di tengah render akan membuat render yang
   * dibatalkan React tetap mengubah nilai yang dibaca render lain.
   */
  const ambilRef = useRef(ambil);
  useEffect(() => {
    ambilRef.current = ambil;
  }, [ambil]);

  /**
   * `opsi` juga dibaca dari ref. `{ autoSegar: false }` yang ditulis inline
   * adalah objek baru pada setiap render; menjadikannya dependensi efek berarti
   * efek berjalan ulang terus.
   */
  const opsiRef = useRef(opsi);
  useEffect(() => {
    opsiRef.current = opsi;
  }, [opsi]);

  /**
   * Permintaan yang sedang berjalan, beserta kuncinya.
   *
   * React menjalankan efek dua kali saat pengembangan (StrictMode), dan satu
   * kunci bisa dipakai beberapa komponen sekaligus. Tanpa penjaga, satu kunci
   * mendapat dua permintaan identik yang berjalan bersamaan; endpoint
   * pengiriman memakai `dedupe: false`, jadi keduanya benar-benar dikirim.
   *
   * Yang dibagikan adalah PROMISE-nya, bukan sekadar ditolak: pemanggil yang
   * menunggu `segarkan()` tetap menunggu permintaan yang sungguh selesai,
   * bukan menerima janji kosong yang langsung selesai.
   *
   * Penjaganya per instance hook dan menyimpan kunci, sehingga saat `kunci`
   * berganti (halaman detail pindah order) permintaan untuk kunci BARU tetap
   * dijalankan. Penanda `menyegarkan` di cache sengaja TIDAK dipakai sebagai
   * penjaga: permintaan yang tidak pernah selesai akan menahannya menyala dan
   * membuat kunci itu tidak pernah dimuat lagi oleh siapa pun.
   */
  const terbangRef = useRef<{ kunci: string; janji: Promise<void> } | null>(null);

  /**
   * Penyegaran: nyalakan penanda, ambil, tulis hasil, tutup penanda.
   *
   * Tidak pernah memanggil `lupakan` dan tidak pernah mengosongkan data. Bila
   * gagal, `catatGalat` hanya menambah pesan sementara data lama tetap tampil -
   * itulah yang membuat layar tidak pernah kosong karena jaringan.
   *
   * `tulis` sendiri tidak mematikan penanda `menyegarkan` (lihat data-cache.ts),
   * jadi penutupnya wajib ada di `finally`. Tanpa itu indikator penyegaran
   * berputar selamanya setelah satu permintaan yang gagal.
   *
   * TENTANG UNMOUNT: hook ini tidak punya `setState` sama sekali. Satu-satunya
   * "state" adalah cache di `data-cache.ts`, dan React membacanya lewat
   * `useSyncExternalStore` hanya selama komponen masih berlangganan. Karena itu
   * tidak ada pembaruan state setelah unmount yang perlu dicegah, dan tidak ada
   * `AbortController` yang perlu dipasang: hasil `ambil()` yang datang terlambat
   * tetap ditulis ke cache karena datanya SAH dan kunci yang sama dipakai
   * bersama halaman lain - membuangnya hanya memaksa permintaan yang sama
   * diulang. Penanda `menyegarkan` juga tetap ditutup di `finally`, sehingga
   * kunci yang ditinggal tidak tertinggal dalam keadaan "selamanya menyegarkan".
   */
  const segarkan = useCallback((): Promise<void> => {
    const terbang = terbangRef.current;
    if (terbang && terbang.kunci === kunci) return terbang.janji;

    const jalan = async (): Promise<void> => {
      tandaiSegar(kunci, true);
      try {
        let hasil: HasilAmbil;
        try {
          hasil = await ambilRef.current();
        } catch (galat) {
          // Jaringan putus membuat `fetch` melempar, bukan mengembalikan status
          // error. Keduanya harus berakhir sebagai pesan galat di layar, bukan
          // promise yang ditolak tanpa penanganan.
          catatGalat(kunci, pesanDariLemparan(galat));
          return;
        }

        if (hasil && hasil.status === 'ok') {
          // Hasil sukses tanpa `data` bukan alasan mengosongkan layar; data lama
          // dipertahankan. Menulis `undefined` akan mengembalikan `memuat` ke
          // benar dan memunculkan skeleton di atas data yang tadinya tampil.
          if (hasil.data !== undefined) {
            tulis<T>(kunci, hasil.data as T);
          } else if (baca<T>(kunci).galat) {
            // Sukses tetap membatalkan pesan galat sebelumnya.
            catatGalat(kunci, '');
          }
          return;
        }

        const pesan =
          typeof hasil?.message === 'string' && hasil.message.trim()
            ? hasil.message
            : PESAN_GALAT_BAWAAN;
        catatGalat(kunci, pesan);
      } finally {
        // Selalu ditutup, termasuk bila `tulis`/`catatGalat` melempar.
        tandaiSegar(kunci, false);
      }
    };

    const janji = jalan();
    terbangRef.current = { kunci, janji };
    // `then` dengan dua penangan, bukan `finally`: `finally` meneruskan penolakan
    // ke promise turunan yang tidak ditunggu siapa pun, dan itu memunculkan
    // "unhandled rejection" di konsol peramban.
    const selesai = () => {
      // Hanya bersihkan bila entri ini yang masih tercatat; permintaan untuk
      // kunci lain yang sudah menggantikannya tidak boleh ikut dihapus.
      if (terbangRef.current?.janji === janji) terbangRef.current = null;
    };
    void janji.then(selesai, selesai);
    return janji;
  }, [kunci]);

  /**
   * Muat pertama: hanya bila data benar-benar belum ada, ATAU bila muatan
   * sebelumnya berakhir dengan galat.
   *
   * Cache yang sudah terisi (dari kunjungan sebelumnya atau dari halaman lain)
   * langsung tampil tanpa permintaan apa pun, jadi berpindah tab terasa instan.
   *
   * Syarat kedua (`galat !== ''`) penting: tanpa itu, satu kegagalan jaringan
   * membuat kunci itu menempel selamanya pada `awal` (atau pada galat kosong
   * data) dan tidak pernah dicoba lagi saat pengguna kembali ke halaman ini.
   * Mencoba ulang saat mount aman - ia hanya terjadi sekali per kunjungan,
   * bukan berulang selama komponen hidup.
   *
   * `awal` ditulis LEBIH DULU supaya render pertama sudah berisi, dan hanya
   * ketika memang belum ada data: menulisnya di atas data yang sudah tampil
   * akan menimpa hasil server dengan nilai contoh. Penulisan ini sinkron di
   * dalam efek, jadi tidak mungkin terjadi setelah komponen dilepas.
   */
  useEffect(() => {
    const kini = baca<T>(kunci);
    const perlu = kini.data === undefined || kini.galat !== '';
    if (!perlu) return;

    if (kini.data === undefined) {
      const awal = opsiRef.current?.awal;
      if (awal !== undefined) tulis<T>(kunci, awal);
    }
    void segarkan();
  }, [kunci, segarkan]);

  /**
   * Segarkan saat tab kembali terlihat. Tanpa ini, pengguna yang membuka aplikasi
   * pagi hari melihat data kemarin sampai ia menekan tombol segarkan sendiri.
   *
   * Pendengar dilepas saat unmount supaya kunci yang sudah tidak ditonton tidak
   * terus memicu permintaan.
   */
  useEffect(() => {
    if (opsiRef.current?.autoSegar === false) return;
    if (typeof document === 'undefined') return;

    const saatTerlihat = () => {
      if (document.visibilityState === 'visible') void segarkan();
    };
    document.addEventListener('visibilitychange', saatTerlihat);
    return () => {
      document.removeEventListener('visibilitychange', saatTerlihat);
    };
  }, [segarkan]);

  /** Tambal data di cache secara sinkron; `undefined` berarti tidak ada perubahan. */
  const ubah = useCallback(
    (fn: (lama: T | undefined) => T | undefined) => {
      tambal<T>(kunci, fn);
    },
    [kunci],
  );

  return {
    data: entri.data,
    // Hanya benar saat belum ada data DAN belum ada galat. Galat yang tampil
    // bersama skeleton kosong membuat pengguna melihat dua pesan yang
    // bertentangan sekaligus.
    memuat: entri.data === undefined && entri.galat === '',
    menyegarkan: entri.menyegarkan,
    galat: entri.galat,
    segarkan,
    ubah,
  };
}
