// Meja kerja rantai pengiriman.
//
// Satu halaman untuk seluruh rantai: tab per tahap, angka merah pada tab
// "Perlu Tindakan", dan tombol tindakan yang HANYA muncul untuk peran yang
// memang berhak. Tombol yang tidak berhak disembunyikan, bukan ditampilkan lalu
// ditolak server - tombol yang selalu gagal membuat petugas kehilangan
// kepercayaan pada seluruh layar.
//
// Daftar dibaca lewat `useResource` dan setiap tindakan dijalankan lewat
// `jalankanAksi`. Dua aturan yang mengikat halaman ini:
//
// 1. Daftar yang sudah tampil TIDAK PERNAH dikosongkan hanya karena ada
//    penyegaran. Skeleton hanya untuk keadaan benar-benar belum ada data; layar
//    yang berkedip membuat pengguna kehilangan posisi gulir dan isian yang
//    sedang diketik, persis seperti menekan F5.
// 2. Aksi yang status hasilnya tunggal menambal status LEBIH DULU, sehingga
//    barisnya berpindah tab di milidetik yang sama dengan klik, lalu server
//    memverifikasi. Bila server menolak, tampilan dikembalikan. Nomor dokumen
//    tidak pernah ditebak: nilainya hanya diambil dari respons server.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { pengiriman as apiPengiriman, tampilan as apiTampilan } from '@/lib/api';
import { useCabangMap, cabangById } from '@/lib/cabang-store';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import {
  TAHAP_TAB,
  tambalDokumen,
  tambalStatus,
  statusOptimistis,
  statusSebelumOptimistis,
  type DokumenServer,
  type StatusPengiriman,
} from '@/lib/pengiriman';
import {
  BATAS_TAMPIL_AWAL,
  BILAH_BAWAAN,
  TAMBAH_TAMPIL,
  aksiTersedia,
  barisUntukTampilan,
  bilahDariPreferensi,
  kelompokkan,
  normalDaftar,
  potongTampil,
  preferensiAksiDari,
  preferensiDariBilah,
  saringBarisTampil,
  susunAksi,
  urutkan,
  type BarisTampil,
  type DaftarLengkap,
  type KelompokTampil,
  type NilaiBilah,
  type PengirimanRingkas,
  type PreferensiTampilanServer,
} from '@/lib/tampilan';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { useDialog } from '@/lib/dialog';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BilahTampilan } from '@/components/tampilan/bilah-tampilan';
import { PengaturanAksi } from '@/components/tampilan/pengaturan-aksi';
import { DaftarKelompok } from '@/components/tampilan/kelompok';
import { KartuPengiriman } from '@/components/pengiriman/kartu-pengiriman';

const DAFTAR_KOSONG: DaftarLengkap = { pengiriman: [], items: [] };

/**
 * Satu kertas surat jalan sebagaimana dikirim API sesudah penerbitan.
 *
 * Hanya tiga field yang dipakai layar ini; sisanya (item, QR, pemeriksaan)
 * hidup di halaman detail. Tipenya sengaja sempit: kartu daftar tidak boleh
 * mulai membaca isi kertas, karena itu berarti memuat seluruh isi surat jalan
 * ke daftar yang panjangnya sampai 300 order.
 */
interface LembarTerbit {
  nomorSj?: string;
  revisiKe?: number;
}

/**
 * Tambal status satu order di dalam bentuk KANONIK `DaftarLengkap`.
 *
 * `tambalStatus` di `lib/pengiriman.ts` bekerja pada LARIK. Sejak halaman ini
 * memakai `bentuk=lengkap`, bentuk yang disimpan adalah objek, jadi memanggil
 * `tambalStatus(lama ?? [], ...)` akan menganggapnya bukan larik dan
 * mengembalikan daftar KOSONG - seluruh layar lenyap tepat setelah satu klik.
 * Pembungkus ini menjaga bentuknya.
 */
function tambalDaftarStatus(
  lama: DaftarLengkap | undefined,
  id: string,
  status: string,
): DaftarLengkap {
  const dasar = lama ?? DAFTAR_KOSONG;
  return {
    pengiriman: tambalStatus(dasar.pengiriman, id, status),
    items: dasar.items,
  };
}

/**
 * Pasangan `tambal`/`gulungBalik` untuk satu aksi pada satu baris, diambil dari
 * tabel murni `TRANSISI_OPTIMIS`.
 *
 * Status "sebelum" dibaca dari baris yang SEDANG ditampilkan, bukan dari tabel:
 * gulung balik yang dikarang dari tabel akan mengembalikan baris ke status yang
 * tidak pernah ia tinggali. Bila aksi itu tidak boleh ditambal dari status
 * sekarang, TIDAK ada tambalan - halaman menunggu penyegaran.
 */
function tambalanBaris(
  ubah: (fn: (lama: DaftarLengkap | undefined) => DaftarLengkap | undefined) => void,
  id: string,
  statusSekarang: string | null | undefined,
  aksi: string,
) {
  const hasil = statusOptimistis(aksi, statusSekarang);
  const sebelum = statusSebelumOptimistis(aksi, statusSekarang);
  if (!hasil || !sebelum) return {};
  return {
    tambal: () => ubah((lama) => tambalDaftarStatus(lama, id, hasil)),
    gulungBalik: () => ubah((lama) => tambalDaftarStatus(lama, id, sebelum)),
  };
}

/** Seperti `tambalDaftarStatus`, tetapi sekaligus menempelkan nomor dokumen. */
function tambalDaftarDokumen(  lama: DaftarLengkap | undefined,
  id: string,
  dokumen: DokumenServer,
): DaftarLengkap {
  const dasar = lama ?? DAFTAR_KOSONG;
  // `tambalDokumen` menuntut baris yang SUDAH punya field dokumen (walau
  // opsional di `PengirimanRingkas`), karena ia mengganti nilainya. Cast di
  // sini aman: fungsinya hanya menyalin baris dan menimpa tiga field itu.
  const denganDokumen = tambalDokumen(
    dasar.pengiriman as (PengirimanRingkas & DokumenServer)[],
    id,
    dokumen,
  );
  return {
    pengiriman: tambalStatus(denganDokumen, id, 'ISSUED'),
    items: dasar.items,
  };
}

export default function Pengiriman() {
  const { session } = useAuth();
  const { prompt, dialog } = useDialog();
  const cabangMap = useCabangMap();
  const navigate = useNavigate();

  const { data, memuat, menyegarkan, galat, segarkan, ubah } = useResource<DaftarLengkap>(
    KUNCI.pengirimanDaftar,
    // `bentuk: 'lengkap'` meminta baris barang datar dalam panggilan yang sama.
    // Mode "Per Item" butuh baris lintas order; memanggil detail sekali per
    // order akan menjadi N+1 panggilan untuk satu layar.
    async () => {
      const r = await apiPengiriman.daftar(undefined, 'lengkap');
      // Bentuk apa pun yang datang (larik lama / objek baru) dinormalkan di
      // SATU tempat, sehingga seluruh halaman hanya tahu satu bentuk.
      if (r.status === 'ok') return { ...r, data: normalDaftar(r.data) };
      return r as unknown as { status: string; data?: DaftarLengkap; message?: string };
    },
    // TIDAK memakai `awal`. `awal` menulis data kosong ke cache di efek
    // pertama, sehingga `memuat` (yang benar hanya saat `data === undefined`)
    // TIDAK PERNAH menyala - dan selama permintaan berjalan layar menampilkan
    // "Tidak ada order di tahap ini". Itu pernyataan definitif yang salah:
    // pengguna mengira memang tidak ada pekerjaan padahal datanya belum tiba.
    // Tanpa `awal`, skeleton tampil sampai jawaban pertama datang, dan daftar
    // yang SUDAH tampil tetap dipertahankan saat penyegaran berikutnya.
  );
  const { pengiriman: daftar, items } = data ?? DAFTAR_KOSONG;

  const [tab, setTab] = useState('perlu-tindakan');
  const [bilah, setBilah] = useState<NilaiBilah>(BILAH_BAWAAN);
  // Preferensi aksi (tombol mana yang tampil dan urutannya) dibaca dari server.
  // Disimpan di state, bukan `localStorage`: yang diatur adalah tombol yang
  // bisa mematikan alur, dan server wajib bisa menolak nilai berbahaya.
  const [prefAksi, setPrefAksi] = useState<PreferensiTampilanServer>({});

  /**
   * Apakah pengguna SUDAH mengubah bilah sendiri.
   *
   * Preferensi dibaca lewat jaringan, jadi jawabannya bisa tiba SESUDAH
   * pengguna sudah memilih mode lain. Tanpa penanda ini, memilih "Per Tanggal"
   * lalu menunggu satu detik akan mengembalikan tampilan ke mode tersimpan -
   * pilihan pengguna dibatalkan oleh jawaban atas pertanyaan yang ia ajukan
   * sebelum memilih. Itu tidak bisa direproduksi di tes yang selalu menunggu
   * data lebih dulu.
   */
  const bilahDisentuhRef = useRef(false);
  const [bukaAturAksi, setBukaAturAksi] = useState(false);
  const [sedangSimpanPref, setSedangSimpanPref] = useState(false);

  /**
   * Terapkan preferensi server ke state halaman.
   *
   * `cari` dipertahankan dari nilai lama: kata kunci sesaat tidak pernah datang
   * dari server, dan menimpanya dengan '' akan menghapus ketikan pengguna
   * setiap kali preferensi selesai dimuat.
   *
   * @param paksa `true` untuk pemuatan AWAL. Pemanggilan berikutnya (sesudah
   *   menyimpan) selalu boleh menimpa, karena nilai itulah yang baru saja
   *   disetujui pengguna. Pemuatan awal TIDAK boleh menimpa bila pengguna sudah
   *   mengubah bilah lebih dulu.
   */
  const terapkanPreferensi = useCallback(
    (isi: PreferensiTampilanServer, paksa: boolean) => {
      setPrefAksi(isi);
      if (!paksa && bilahDisentuhRef.current) return;
      const cabangSah = Array.isArray(isi.cabangSah)
        ? (isi.cabangSah as unknown[]).map((x) => String(x ?? ''))
        : undefined;
      setBilah((lama) => ({ ...bilahDariPreferensi(isi, cabangSah), cari: lama.cari }));
    },
    [],
  );

  // Preferensi tampilan dibaca SEKALI saat halaman dibuka. Kegagalan membaca
  // preferensi TIDAK boleh menjatuhkan halaman: pengguna tetap mendapat tampilan
  // bawaan yang berfungsi penuh. Karena itu galatnya ditelan diam-diam - yang
  // gagal hanya "ingatan pilihan", bukan datanya.
  useEffect(() => {
    let masihBerlaku = true;
    void (async () => {
      const r = await apiTampilan.preferensi();
      if (!masihBerlaku || r.status !== 'ok') return;
      terapkanPreferensi((r.data ?? {}) as PreferensiTampilanServer, false);
    })();
    return () => {
      masihBerlaku = false;
    };
  }, [terapkanPreferensi]);

  /**
   * Satu-satunya jalur simpan preferensi tampilan.
   *
   * Seluruh medan dikirim SEKALIGUS pada setiap penyimpanan, bukan hanya yang
   * berubah. Alasannya: PATCH menimpa objek utuh, jadi penyimpanan yang hanya
   * membawa sebagian medan akan mengosongkan medan lain. Itu bukan teori -
   * `simpanBilah` dan panel tombol aksi menyentuh medan yang berbeda, dan dua
   * jalur terpisah akan saling menghapus suntingan satu sama lain.
   *
   * Respons server dipakai sebagai sumber kebenaran, karena nilai yang
   * tersimpan bisa berbeda dari yang dikirim (server mengosongkan filter cabang
   * untuk peran terbatas, misalnya).
   */
  const simpanPreferensi = useCallback(
    async (perubahan: {
      bilah?: NilaiBilah;
      aksiTersembunyi?: string[];
      aksiUrutan?: string[];
    }) => {
      const bilahBaru = perubahan.bilah ?? bilah;
      const aksi = preferensiAksiDari(prefAksi);
      setSedangSimpanPref(true);
      try {
        const r = await apiTampilan.simpanPreferensi({
          ...preferensiDariBilah(bilahBaru),
          // Medan yang TIDAK diubah memakai nilai yang tersimpan. PATCH menimpa
          // objek utuh, jadi `?? []` di sini akan menghapus suntingan pengguna
          // pada medan lain setiap kali ia mengubah satu hal.
          aksiTersembunyi: perubahan.aksiTersembunyi ?? aksi.aksiTersembunyi ?? [],
          aksiUrutan: perubahan.aksiUrutan ?? aksi.aksiUrutan ?? [],
        });
        if (r.status !== 'ok') {
          // Pilihan yang terlihat tetapi tidak tersimpan akan hilang saat
          // halaman dibuka lagi, dan pengguna mengira aplikasinya rusak.
          toastError(r.message || 'Preferensi tampilan gagal disimpan.');
          return;
        }
        terapkanPreferensi((r.data ?? {}) as PreferensiTampilanServer, true);
      } catch (e) {
        // Jaringan putus BUKAN penolakan server. Tanpa cabang ini, kegagalannya
        // hilang tanpa jejak dan pengguna mengira sudah tersimpan.
        toastError(e instanceof Error ? e.message : 'Preferensi tampilan gagal disimpan.');
      } finally {
        setSedangSimpanPref(false);
      }
    },
    [bilah, prefAksi, terapkanPreferensi],
  );

  const simpanBilah = useCallback(
    (baru: NilaiBilah) => simpanPreferensi({ bilah: baru }),
    [simpanPreferensi],
  );

  const simpanAksi = useCallback(
    (nilai: { aksiTersembunyi: string[]; aksiUrutan: string[] }) =>
      simpanPreferensi({ aksiTersembunyi: nilai.aksiTersembunyi, aksiUrutan: nilai.aksiUrutan }),
    [simpanPreferensi],
  );
  // Jumlah baris yang diminta tampil. Bertambah 200 per klik "Tampilkan lagi";
  // tidak ada paginasi server, jadi daftar tetap satu sumber dan pengelompokan
  // tidak berubah saat berpindah halaman.
  const [batas, setBatas] = useState(BATAS_TAMPIL_AWAL);
  // Kunci aksi yang sedang berjalan, sebagai HIMPUNAN bukan satu nilai.
  //
  // Satu slot dulu dipakai di sini, dan itu salah: kalau dua aksi berjalan
  // bersamaan, aksi pertama yang selesai akan mengosongkan slot dan menyalakan
  // kembali tombol aksi kedua yang permintaannya MASIH berjalan. Himpunan membuat
  // setiap aksi menutup penandanya sendiri tanpa menyentuh penanda aksi lain.
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());

  // Form data truk untuk menerbitkan dokumen. Ditampilkan sebagai panel di
  // dalam kartu order, bukan dialog terpisah: datanya dibaca sambil melihat
  // baris order yang akan dicetak di surat jalan.
  const [terbitUntuk, setTerbitUntuk] = useState('');
  const [formTruk, setFormTruk] = useState({ truk: '', plat: '', supir: '', jumlahKoli: '' });
  // Dokumen yang baru saja terbit. Ditampilkan langsung di kartu supaya admin
  // bisa mencetak tanpa mencari ordernya lagi - nomor dokumen hanya bisa
  // dicocokkan checker kalau kertasnya sudah tercetak.
  //
  // Tipenya `DokumenServer` supaya sama persis dengan yang dibaca dari respons
  // server; `revisiKe` boleh null karena respons yang cacat bentuk tidak boleh
  // dipaksa menjadi angka palsu.
  const [dokumenBaru, setDokumenBaru] = useState<Record<string, DokumenServer>>({});

  const peran = session?.role || 'cabang';
  const bolehTerbitkan = peran === 'admin';

  // `efek` disimpan di `useMemo` dengan dependensi kosong supaya identitasnya
  // stabil. `jalankanAksi` tidak memakainya sebagai dependensi, tetapi objek
  // baru setiap render membuat pembacaan kode berikutnya membingungkan.
  const efek = useMemo<EfekAksi>(
    () => ({
      proses: (kunci, aktif) =>
        setSedangProses((lama) => {
          const baru = new Set(lama);
          if (aktif) baru.add(kunci);
          else baru.delete(kunci);
          return baru;
        }),
      galat: (pesan) => toastError(pesan),
      sukses: (pesan) => toastSuccess(pesan),
    }),
    [],
  );

  // Satu daftar, banyak cara melihat.
  //
  // Urutan kerja di sini mengikat: saring cabang -> susun baris tampil ->
  // cari -> urutkan -> kelompokkan.
  //
  // Pencarian HARUS sesudah `barisUntukTampilan`, bukan sebelum: di mode Per
  // Item yang dicari adalah NAMA BARANG, dan nama barang tidak ada di baris
  // pengiriman. Menyaring pengiriman lebih dulu membuat pencarian "kursi"
  // selalu kosong - pengguna menyimpulkan barangnya tidak ada padahal ada.
  //
  // Mengelompokkan SEBELUM menyaring akan menyisakan kelompok kosong.
  const perTab = useMemo(() => {
    const hasil: Record<string, KelompokTampil<BarisTampil>[]> = {};
    const q = bilah.cari.trim().toLowerCase();

    for (const t of TAHAP_TAB) {
      let baris = daftar.filter((d) => t.status.includes(d.status as StatusPengiriman));

      // Penyaring cabang. `semua` berarti tidak menyaring; nilai lain harus
      // cocok PERSIS. Server sudah menyaring untuk pengguna cabang, jadi
      // penyaring ini hanya mempersempit - tidak pernah meluaskan.
      if (bilah.cabang !== 'semua') {
        baris = baris.filter(
          (d) => String(d.cabangId).toUpperCase() === bilah.cabang.toUpperCase(),
        );
      }

      const urut = urutkan(baris, bilah.kunciUrut, bilah.arah, {
        tanggal: (d) => d.tanggal,
        nota: (d) => d.nomor,
        cabang: (d) => d.cabangId,
      });

      const tampil = saringBarisTampil(barisUntukTampilan(urut, items, bilah.mode), q);

      hasil[t.kunci] = kelompokkan(tampil, bilah.mode, {
        tanggal: (b) => b.induk.tanggal,
        nota: (b) => b.induk.nomor,
        item: (b) => b.namaItem,
      });
    }
    return hasil;
  }, [daftar, items, bilah]);

  /** Jumlah baris (bukan kelompok) di satu tab - angka di kepala tab. */
  const jumlahTab = useCallback(
    (kunci: string) => (perTab[kunci] || []).reduce((n, k) => n + k.baris.length, 0),
    [perTab],
  );

  /**
   * Pilihan cabang untuk bilah tampilan.
   *
   * Diambil dari cabang yang BENAR-BENAR muncul di daftar, bukan dari seluruh
   * master cabang: pilihan yang tidak menghasilkan satu baris pun hanya
   * menuntun pengguna ke layar kosong. Untuk pengguna cabang, server sudah
   * membatasi daftar sehingga pilihannya otomatis hanya cabangnya sendiri.
   */
  const opsiCabang = useMemo(() => {
    const terlihat = new Set(daftar.map((d) => String(d.cabangId || '').toUpperCase()));
    return Object.values(cabangMap)
      .filter((c) => c && terlihat.has(String(c.id).toUpperCase()))
      .map((c) => ({ id: c.id, nama: c.nama || c.id }))
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }, [daftar, cabangMap]);

  // Setiap aksi lewat `jalankanAksi` supaya urutannya sama: tambal tampilan lebih
  // dulu (pengguna melihat hasilnya di milidetik yang sama), server diverifikasi,
  // lalu gulung balik bila server menolak.
  //
  // Status "sebelum" untuk gulung balik diambil dari JSX tombolnya, bukan dari
  // rantai status di server: yang menentukan status mana yang benar-benar tampil
  // saat tombol itu dirender adalah syarat render di bawah. Ketiga tombol di
  // halaman ini masing-masing hanya muncul pada SATU status, jadi menambal status
  // aman untuk ketiganya. Tombol yang bisa muncul di lebih dari satu status tidak
  // boleh ditambal - status "sebelum" yang salah akan mengembalikan baris ke tab
  // yang tidak pernah ia tinggali.
  const aksiSiapkan = async (id: string) => {
    const baris = data?.pengiriman.find((p) => p.id === id);
    await jalankanAksi(
      'siapkan-' + id,
      () => apiPengiriman.siapkan(id),
      {
        ...tambalanBaris(ubah, id, baris?.status, 'siapkan'),
        sukses: 'Barang ditandai siap di gudang.',
      },
      efek,
    );
  };

  const aksiSetujui = async (id: string) => {
    const baris = data?.pengiriman.find((p) => p.id === id);
    await jalankanAksi(
      'setujui-' + id,
      () => apiPengiriman.setujuiRevisi(id),
      {
        ...tambalanBaris(ubah, id, baris?.status, 'setujui-revisi'),
        sukses: 'Revisi disetujui. Order lanjut disiapkan.',
      },
      efek,
    );
  };

  const aksiTerbitkan = async (id: string) => {
    const koli = Number(formTruk.jumlahKoli);
    if (!formTruk.truk.trim() || !formTruk.plat.trim() || !formTruk.supir.trim() || !(koli >= 1)) {
      toastError('Lengkapi nama truk, plat, supir, dan jumlah koli sebelum menerbitkan.');
      return;
    }
    // Status TIDAK ditambal lebih dulu di sini, dan itu disengaja: nomor dokumen
    // hanya diketahui server. Menebak nomor berarti mencetak nomor yang tidak ada
    // di database. Tambalan dilakukan dari respons sesudah sukses.
    const r = await jalankanAksi(
      'terbit-' + id,
      () =>
        apiPengiriman.terbitkan(id, {
          truk: formTruk.truk.trim(),
          plat: formTruk.plat.trim(),
          supir: formTruk.supir.trim(),
          jumlahKoli: koli,
        }),
      { sukses: 'Dokumen terbit. Cetak lalu serahkan ke checker.' },
      efek,
    );
    if (!r) return;
    // Bentuk respons `terbitkanDokumen` (diverifikasi di ketiga repo):
    //
    // - API (`src/routes/pengiriman.js`, rute POST `/:orderId/terbitkan`)
    //   menjawab `{ data, lembar, menggantikan }`. `data` adalah LEMBAR PERTAMA
    //   (dipakai klien lama), dan `lembar` adalah SEMUA kertas yang terbit.
    //   `orders` TIDAK menyimpan nomor dokumen sama sekali - nomor itu hidup di
    //   `pengiriman_surat_jalan`.
    // - Worker proxy meneruskan seluruh payload apa adanya (`teruskanPayload`),
    //   jadi `r.lembar` sampai ke browser.
    //
    // Nomor yang dipakai kartu adalah kertas PERTAMA; jumlah kertasnya ikut
    // ditampilkan supaya admin tidak mengira cuma ada satu lembar.
    const daftarLembar = Array.isArray(r.lembar) ? (r.lembar as LembarTerbit[]) : [];
    const pertama = daftarLembar[0] ?? (r.data as LembarTerbit | null | undefined) ?? null;
    const nomorSj = typeof pertama?.nomorSj === 'string' ? pertama.nomorSj.trim() : '';
    const dok: DokumenServer | null = nomorSj
      ? {
          nomorSj,
          // Revisi yang tidak terbaca sebagai angka disimpan null, bukan 0:
          // "revisi 0" tidak pernah ada.
          revisiKe:
            typeof pertama?.revisiKe === 'number' && Number.isFinite(pertama.revisiKe)
              ? pertama.revisiKe
              : null,
          // Jumlah lembar dihitung dari larik yang benar-benar dikirim server.
          // Kalau lariknya tidak ada (klien lama / respons cacat), 1 adalah
          // tebakan yang jujur: satu nomor berarti satu kertas.
          jumlahLembar: daftarLembar.length > 0 ? daftarLembar.length : 1,
        }
      : null;
    if (dok) {
      // Nomor dokumen disimpan per order supaya kartu bisa langsung menawarkan
      // cetak. Tanpa ini admin harus membuka detail hanya untuk tahu nomornya.
      setDokumenBaru((s) => ({ ...s, [id]: dok }));
      // Status baru dan nomor dokumen diambil dari respons server, bukan ditebak.
      ubah((lama) => tambalDaftarDokumen(lama, id, dok));
    } else {
      // Server tidak mengembalikan dokumen: jangan menebak apa pun, ambil ulang
      // diam-diam. `segarkan` tidak mengosongkan daftar, jadi layar tetap terisi
      // selama permintaan berjalan.
      await segarkan(true);
    }
    setTerbitUntuk('');
    setFormTruk({ truk: '', plat: '', supir: '', jumlahKoli: '' });
  };

  const aksiBatalDokumen = async (id: string) => {
    // Alasan ditanyakan lewat dialog aplikasi, bukan `window.prompt`: dialog
    // bawaan peramban tidak bisa menjelaskan akibatnya dan tidak bisa
    // memvalidasi panjang alasan sebelum dikirim.
    const teks = await prompt({
      title: 'Batalkan dokumen',
      message:
        'Dokumen yang sudah dicetak tidak dihapus, hanya ditandai batal beserta alasannya. ' +
        'Tuliskan alasan yang jelas - alasan ini dibaca orang lain di kemudian hari.',
      placeholder: 'Contoh: Salah cabang tujuan, harus ke Cabang B',
      required: true,
      okText: 'Batalkan dokumen',
      okVariant: 'destructive',
      icon: 'triangle-warning',
    });
    if (teks === null) return;
    const isi = typeof teks === 'string' ? teks.trim() : '';
    if (isi.length < 10) {
      toastError('Alasan pembatalan minimal 10 karakter.');
      return;
    }
    const baris = data?.pengiriman.find((p) => p.id === id);
    await jalankanAksi(
      'batal-' + id,
      () => apiPengiriman.batalDokumen(id, isi),
      {
        ...tambalanBaris(ubah, id, baris?.status, 'batal-dokumen'),
        sukses: 'Dokumen dibatalkan. Order kembali ke tahap disiapkan.',
      },
      efek,
    );
    // Nomor dokumen dibersihkan dari kartu SESUDAH sukses, lewat penyegaran
    // diam-diam: server menandai revisi aktif menjadi BATAL dan query daftar
    // hanya menyertakan revisi AKTIF, sehingga nomor lama tidak boleh terus
    // tampil. Respons `batal-dokumen` hanya berisi baris order (tanpa nomor),
    // jadi klien tidak punya cara lain mengetahuinya. Penyegaran tidak
    // mengosongkan daftar, jadi layar tetap terisi selama permintaan berjalan.
    await segarkan(true);
    setDokumenBaru((s) => {
      const salinan = { ...s };
      delete salinan[id];
      return salinan;
    });
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Pengiriman</h1>
          <p className="text-sm text-muted-foreground">
            Seluruh rantai dari order masuk sampai diterima cabang.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void segarkan()}
            disabled={menyegarkan}
          >
            {/* Penanda penyegaran yang tidak mengganggu: ikon berputar dan
                tombol mati selama permintaan berjalan. Daftar TIDAK dikosongkan
                dan tidak ada skeleton - layar yang berkedip membuat pengguna
                kehilangan posisi gulir dan isian yang sedang diketik. */}
            <Icon
              name="refresh"
              size={14}
              className={cn('mr-1.5', menyegarkan && 'animate-spin')}
            />
            Muat ulang
          </Button>
        </div>
      </div>

      {galat && (
        <Card className="border-danger/40 bg-danger/5">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-danger">
            <Icon name="triangle-warning" size={16} />
            {galat}
          </CardContent>
        </Card>
      )}

      {/* Satu bilah untuk seluruh tab: mode tampilan, urutan, arah, pencarian,
          dan penyaring cabang. Diletakkan DI ATAS tab karena pilihan ini
          berlaku untuk semua tahap, bukan untuk satu tab saja. */}
      <BilahTampilan
        nilai={bilah}
        onUbah={(perubahan) => {
          const baru = { ...bilah, ...perubahan };
          setBilah(baru);
          bilahDisentuhRef.current = true;
          // Setiap perubahan penyaring mengembalikan batas tampil ke awal:
          // mempertahankan batas 1000 dari pencarian sebelumnya membuat daftar
          // baru tampil seluruhnya sekaligus dan menghapus gunanya bertahap.
          setBatas(BATAS_TAMPIL_AWAL);
          // `cari` TIDAK disimpan: ia kata kunci sesaat. Menyimpannya berarti
          // membuka halaman besok dengan daftar tersaring oleh pencarian kemarin.
          const hanyaCari =
            Object.keys(perubahan).length === 1 && perubahan.cari !== undefined;
          if (!hanyaCari) void simpanBilah(baru);
        }}
        cabang={opsiCabang}
        placeholderCari="Cari order, cabang, surat jalan, supir, barang"
      />

      {/* Tombol pengaturan aksi. Diletakkan tepat di bawah bilah karena ia
          mengatur hal yang sama jenisnya: cara daftar ini dilihat. Tanpa
          tombol ini, preferensi tombol hanya bisa diubah lewat API langsung -
          fitur yang hanya bisa dipakai lewat curl bukan fitur. */}
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setBukaAturAksi((lama) => !lama)}
          aria-expanded={bukaAturAksi}
        >
          <Icon name="settings" size={14} className="mr-1.5" />
          {bukaAturAksi ? 'Tutup pengaturan tombol' : 'Atur tombol aksi'}
        </Button>
      </div>

      {bukaAturAksi ? (
        <Card>
          <CardContent className="pt-4">
            <PengaturanAksi
              preferensi={prefAksi}
              menyimpan={sedangSimpanPref}
              onTutup={() => setBukaAturAksi(false)}
              onSimpan={(nilai) => {
                void simpanAksi(nilai);
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Skeleton HANYA bila memang belum ada data. Selama penyegaran di atas
          daftar yang sudah tampil, tab dan daftar tetap dirender - lihat
          komentar di atas berkas. */}
      {memuat && daftar.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
            {TAHAP_TAB.map((t) => {
              const jumlah = jumlahTab(t.kunci);
              // Tab Perlu Tindakan memakai angka merah: inilah satu-satunya tab
              // yang kalau diabaikan membuat barang berhenti bergerak.
              const merah = t.kunci === 'perlu-tindakan' && jumlah > 0;
              return (
                <TabsTrigger
                  key={t.kunci}
                  value={t.kunci}
                  className="gap-1.5 border border-border data-[state=active]:border-brand/40"
                >
                  {t.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-xs font-semibold',
                      merah
                        ? 'bg-danger text-white'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {jumlah}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {TAHAP_TAB.map((t) => {
            const { tampil, sisa, total } = potongTampil(perTab[t.kunci] || [], batas);
            return (
              <TabsContent key={t.kunci} value={t.kunci} className="mt-3 space-y-2">
                {total === 0 ? (
                  <Card>
                    <CardContent className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
                      <Icon name="box-open" size={28} />
                      Tidak ada order di tahap ini.
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    <DaftarKelompok
                      kelompok={tampil}
                      kunciBaris={(b) => b.kunciBaris}
                      renderBaris={(b) => (
                        <KartuPengiriman
                          key={b.kunciBaris}
                          baris={b}
                          namaCabang={
                            cabangById(cabangMap, b.induk.cabangId)?.nama ||
                            b.induk.cabangId ||
                            ''
                          }
                          peran={peran}
                          bolehTerbitkan={bolehTerbitkan}
                          sedangProses={sedangProses}
                          dokumenBaru={dokumenBaru[b.induk.id]}
                          bukaTerbit={terbitUntuk === b.induk.id}
                          formTruk={formTruk}
                          aksiTampil={susunAksi(
                            aksiTersedia(b.induk.status, peran),
                            preferensiAksiDari(prefAksi),
                          )}
                          onUbahTruk={(perubahan) =>
                            setFormTruk((f) => ({ ...f, ...perubahan }))
                          }
                          onBuka={(id) =>
                            navigate('/pengiriman/' + encodeURIComponent(id))
                          }
                          onSiapkan={(id) => void aksiSiapkan(id)}
                          onSetujui={(id) => void aksiSetujui(id)}
                          onToggleTerbit={(id) => {
                            setTerbitUntuk(terbitUntuk === id ? '' : id);
                            setFormTruk({
                              truk: '',
                              plat: '',
                              supir: '',
                              jumlahKoli: '',
                            });
                          }}
                          onTerbitkan={(id) => void aksiTerbitkan(id)}
                          onBatalDokumen={(id) => void aksiBatalDokumen(id)}
                        />
                      )}
                    />
                    {sisa > 0 && (
                      <div className="flex flex-col items-center gap-1 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setBatas((b) => b + TAMBAH_TAMPIL)}
                        >
                          <Icon name="angle-small-down" size={14} className="mr-1.5" />
                          Tampilkan {Math.min(sisa, TAMBAH_TAMPIL)} lagi
                        </Button>
                        <p className="text-xs text-muted-foreground">
                          Menampilkan {total - sisa} dari {total} baris
                        </p>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      )}

      {dialog}
    </div>
  );
}
