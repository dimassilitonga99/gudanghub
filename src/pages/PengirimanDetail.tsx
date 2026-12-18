// Detail satu pengiriman: seluruh bukti rantai dalam satu layar.
//
// Inti halaman ini adalah TRANSPARANSI. Setiap VERSI surat jalan ditampilkan
// lengkap dengan nomornya, alasannya dibatalkan, dan temuan pada kertas itu,
// sehingga "kertas awal vs kertas sebelumnya vs temuan lapangan" bisa dibaca
// berdampingan tanpa membuka layar lain. Kertas yang sudah batal TIDAK
// disembunyikan - justru dialah yang menjelaskan mengapa kertas berikutnya ada.
//
// Sejak satu lembar berdiri sendiri (Opsi A), pemeriksaan, tanda tangan, dan QR
// terikat pada LEMBAR, bukan pada order. Karena itu panel pemeriksaan selalu
// menyebut kertas mana yang sedang diperiksa, dan tombol terbitkan ulang hanya
// mengganti kertas itu saja (Opsi A2).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { pengiriman as apiPengiriman } from '@/lib/api';
import { useCabangMap, cabangById } from '@/lib/cabang-store';
import { KUNCI, baca } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import {
  LABEL_STATUS,
  WARNA_STATUS,
  IKON_STATUS,
  LABEL_STATUS_KOREKSI,
  WARNA_STATUS_KOREKSI,
  formatSelisih,
  statusOptimistis,
  statusSebelumOptimistis,
  ruteTerbitkan,
  bolehSelesaikan,
  bolehTerbitkanLembar,
  labelRevisi,
  ringkasLembar,
  type StatusPengiriman,
} from '@/lib/pengiriman';
import {
  bolehIsiFormTruk,
  FORM_TRUK_KOSONG,
  isiCekBaris,
  isiFormTruk,
  isiLaporanBaris,
  isiReviewBaris,
  kunciRevisi,
  lembarAktif,
  lembarUntukDiperiksa,
  perluIsiUlang,
} from '@/lib/pengiriman-detail';
import { cn, formatWita, formatHargaOrder } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { useDialog } from '@/lib/dialog';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TombolCetak, type LembarCetak } from '@/components/pengiriman/cetak-dokumen';
import { bacaSebagaiDataUrl, kompresGambar } from '@/lib/kompres-foto';

interface BarisCek {
  id: number;
  /** Lembar yang diperiksa. `null` hanya untuk data lama sebelum fase lembar. */
  lembarId: number | null;
  orderItemId: number;
  nama: string;
  tahap: string;
  hasil: string;
  qtySurat: number | null;
  qtyNyata: number | null;
  selisih: number | null;
  catatan: string;
  fotoKey: string;
  diperiksaOleh: string;
  // Keputusan admin atas temuan ini. String kosong berarti belum diputuskan;
  // server memakai DEFAULT '' (bukan null) karena itu jangan diuji dengan
  // `=== null`.
  keputusan: string;
  keputusanAlasan: string;
  diputuskanOleh: string;
  diputuskanAt: string | null;
  createdAt: string;
}

/**
 * Satu VERSI surat jalan. `urutan` adalah identitas kertas (kertas 1, kertas 2),
 * sedangkan `revisiKe` adalah berapa kali kertas ITU terbit ulang (basis 0).
 * Keduanya terpisah: kertas 2 revisi 1 tetap kertas 2.
 */
interface LembarDokumen {
  id: number;
  urutan: number;
  revisiKe: number;
  kodeToko: string;
  nomorSj: string;
  nomorTransaksi: string;
  periode: string;
  status: string;
  alasanBatal: string;
  dibatalkanOleh: string;
  dibatalkanAt: string | null;
  diterbitkanOleh: string;
  createdAt: string;
  item: { orderItemId: number; urutanBaris: number }[];
  qr: { token: string; expiresAt: string; cabangTujuan: string } | null;
  cekChecker: BarisCek[];
  cekPenerima: BarisCek[];
  ttd: { id: number; peran: string; nama: string; ttdKey: string }[];
  lengkapDiperiksa: boolean;
  diterima: boolean;
  ttdLengkap: boolean;
}

interface Kejadian {
  id: number;
  jenis: string;
  dariStatus: string;
  keStatus: string;
  ringkas: string;
  detail: Record<string, unknown>;
  oleh: string;
  peran: string;
  createdAt: string;
}

interface BarisKoreksi {
  id: number;
  orderItemId: number | null;
  kodeBarang: string;
  nama: string;
  stokSebelum: number | null;
  selisih: number | null;
  stokSesudah: number | null;
  alasan: string;
  status: string;
  diajukanOleh: string;
  diputuskanOleh: string;
  diputuskanAt: string | null;
  createdAt: string;
}

interface BarisBukaKembali {
  id: number;
  alasan: string;
  fotoKey: string;
  diajukanOleh: string;
  status: string;
  diputuskanOleh: string;
  catatanKeputusan: string;
  diputuskanAt: string | null;
  createdAt: string;
}

interface DetailPengiriman {
  order: {
    id: string;
    nomor: string;
    cabangId: string;
    /** Nama yang TERCETAK di surat jalan (`cabang.nama_pelanggan`). */
    namaPelanggan: string;
    /** Alamat yang TERCETAK di surat jalan. */
    alamatCabang: string;
    tanggal: string;
    catatan: string;
    status: string;
    diprosesOleh: string;
  };
  item: {
    id: number;
    kodeBarang: string;
    nama: string;
    qty: number;
    satuan: string;
    harga: number | null;
    subtotal: number | null;
    sumberKatalog?: 'toko' | 'cp' | null;
    originalQty: number | null;
    reason: string;
    catatan: string;
  }[];
  laporan: {
    orderItemId: number;
    stokTersedia: number | null;
    bisaDisiapkan: number | null;
    kurang: number | null;
    catatan: string;
    dilaporOleh: string;
    keputusan: string;
    qtyBaru: number | null;
    alasanKeputusan: string;
    diputuskanOleh: string;
  }[];
  pengiriman: {
    id: number;
    truk: string;
    plat: string;
    supir: string;
    jumlahKoli: number | null;
    checker: string;
    penerima: string;
    catatan: string;
  } | null;
  /** SELURUH versi surat jalan, termasuk yang BATAL dan HILANG. */
  lembar: LembarDokumen[];
  /**
   * Ringkasan lembar AKTIF. `null` berarti belum ada kertas terbit - BUKAN
   * terbitan pertama. `revisiMaks` mentah (basis 0).
   */
  lembarAktif: { jumlah: number; terbitTerakhir: string | null; revisiMaks: number } | null;
  cekChecker: BarisCek[];
  cekPenerima: BarisCek[];
  koreksiStok: BarisKoreksi[];
  bukaKembali: BarisBukaKembali[];
  // Syarat gembok dihitung SERVER. Panel buka gembok darurat memakainya untuk
  // menunjukkan apa yang akan dilewati, sebelum admin menekan tombol.
  gembok: { berikutnya: string[]; syaratKurang: string[] };
  foto: { id: number; jenis: string; r2Key: string; diambilOleh: string }[];
  ttd: { id: number; peran: string; nama: string; ttdKey: string }[];
  timeline: Kejadian[];
}

const WARNA_BADGE: Record<string, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  info: 'border-info/30 bg-info/10 text-info',
  muted: 'border-border bg-muted text-muted-foreground',
};

function BadgeStatus({ status }: { status: string }) {
  const label = LABEL_STATUS[status as StatusPengiriman] || status;
  const warna = WARNA_STATUS[status as StatusPengiriman] || 'muted';
  const ikon = IKON_STATUS[status as StatusPengiriman] || 'circle-info';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        WARNA_BADGE[warna],
      )}
    >
      <Icon name={ikon} size={12} />
      {label}
    </span>
  );
}

const LABEL_HASIL: Record<string, string> = {
  SESUAI: 'Sesuai',
  KURANG_LEBIH: 'Kurang / Lebih',
  SALAH_BARANG: 'Salah Barang',
};

// Keputusan admin atas temuan penerimaan. Nilainya dipatok server
// (KEPUTUSAN_SELISIH), jadi label di sini hanya untuk dibaca petugas.
const LABEL_KEPUTUSAN_SELISIH: Record<string, string> = {
  TAGIH: 'Ditagihkan',
  GANTI: 'Diganti',
  RETUR: 'Diretur',
};

// `LABEL_STATUS_KOREKSI`/`WARNA_STATUS_KOREKSI` diimpor dari lib/pengiriman.ts -
// dulu ada salinan persis di sini DAN di components/dashboard/tab-stok.tsx.

export default function PengirimanDetail() {
  const { orderId = '' } = useParams();
  const { session } = useAuth();
  const { prompt, confirm, dialog } = useDialog();
  const cabangMap = useCabangMap();
  const navigate = useNavigate();

  // Seluruh data halaman dibaca lewat cache bersama. `segarkan()` TIDAK PERNAH
  // mengosongkan `data`, jadi penyegaran berjalan di latar dan isian pengguna
  // tetap di tempatnya. `awal` sengaja tidak diberikan: halaman detail tidak
  // punya bentuk kosong yang bermakna, skeleton sampai data pertama tiba memang
  // benar.
  //
  // `memuat` sengaja TIDAK diambil dari hook: nilainya persis `!data && !galat`,
  // dan kedua cabang itu sudah ditangani langsung di JSX (`if (!data)` lalu
  // `if (galat)`). Mengambilnya tanpa memakainya akan melanggar
  // `noUnusedLocals`, dan memakainya sebagai syarat render akan mengembalikan
  // pola "matikan layar saat memuat" yang justru dihapus task ini.
  const { data, menyegarkan, galat, segarkan, ubah } = useResource<DetailPengiriman>(
    KUNCI.pengirimanDetail(orderId),
    () => apiPengiriman.detail(orderId),
  );

  // Kunci aksi yang sedang berjalan, sebagai HIMPUNAN bukan satu nilai.
  //
  // Dengan satu slot, aksi pertama yang selesai akan mengosongkan slot dan
  // menyalakan kembali tombol aksi kedua yang permintaannya MASIH berjalan.
  // Himpunan membuat setiap aksi menutup penandanya sendiri tanpa menyentuh
  // penanda aksi lain.
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());
  const [formTruk, setFormTruk] = useState({ truk: '', plat: '', supir: '', jumlahKoli: '' });
  const [bukaTerbit, setBukaTerbit] = useState(false);

  // Panel buka gembok darurat. Syarat yang ditampilkan berasal dari server
  // (`data.gembok`), bukan dihitung ulang di layar: kalau layar menghitung
  // sendiri, ia bisa menampilkan "tidak ada yang kurang" sementara server tetap
  // menolak - dan admin membuka gembok tanpa tahu apa yang ia lewati.
  const [bukaGembok, setBukaGembok] = useState(false);
  const [formGembok, setFormGembok] = useState({ ke: '', alasan: '' });

  // Baris pemeriksaan checker yang sedang diisi. Kuncinya orderItemId supaya
  // hasil per baris tidak bisa tertukar saat daftar dimuat ulang.
  const [cekBaris, setCekBaris] = useState<
    Record<number, { hasil: string; qtyNyata: string; catatan: string; fotoKey: string }>
  >({});

  // Laporan stok picker (tahap STOCK_CHECK). Dipisah dari form checker karena
  // pertanyaannya berbeda: picker melaporkan apa yang ADA di gudang, checker
  // membandingkan apa yang SUDAH dimuat dengan kertas.
  const [laporanBaris, setLaporanBaris] = useState<
    Record<number, { stokTersedia: string; bisaDisiapkan: string; catatan: string }>
  >({});

  // Keputusan admin (tahap REVIEW). Setiap baris wajib diputuskan; qty baru
  // hanya dipakai untuk REVISI_QTY.
  const [reviewBaris, setReviewBaris] = useState<
    Record<number, { aksi: string; qtyBaru: string; alasan: string }>
  >({});

  // Keputusan admin atas temuan PENERIMAAN (cekId -> keputusan + alasan).
  // Dipisah dari reviewBaris karena kuncinya cekId, bukan orderItemId: satu
  // baris order bisa punya lebih dari satu baris pemeriksaan.
  const [selisihBaris, setSelisihBaris] = useState<
    Record<number, { keputusan: string; alasan: string }>
  >({});

  // Pengajuan koreksi stok oleh cabang (orderItemId -> angka + alasan).
  const [koreksiBaris, setKoreksiBaris] = useState<
    Record<number, { stokSesudah: string; alasan: string }>
  >({});

  const peran = session?.role || 'cabang';
  const bolehTerbitkan = peran === 'admin';
  const bolehCek = peran === 'checker' || peran === 'admin';
  const bolehLapor = peran === 'picker' || peran === 'admin';
  const bolehReview = peran === 'admin';
  // Foto bukti truk boleh diunggah admin dan picker - mereka yang ada di gudang
  // saat barang dimuat. Checker memeriksa fisik, bukan memuat.
  const bolehFotoTruk = peran === 'admin' || peran === 'picker';
  // Keberangkatan HANYA admin: dialah yang menanggung barang keluar gudang.
  const bolehBerangkat = peran === 'admin';

  // Kunci revisi: satu-satunya keadaan yang BOLEH mengisi ulang isian pengguna.
  //
  // Yang menentukan kunci ini adalah KUMPULAN lembar AKTIF, bukan isi data
  // secara umum: kertas baru berarti checker memeriksa terhadap kertas yang
  // berbeda, jadi isian lama memang tidak berlaku lagi. Penyegaran biasa (aksi
  // lain, tab kembali terlihat, unggahan foto) tidak mengubah kunci ini,
  // sehingga ketikan yang belum disimpan tidak pernah tertimpa.
  //
  // Seluruh lembar aktif ikut (bukan hanya yang pertama) karena Opsi A2: satu
  // kertas bisa terbit ulang sementara yang lain tetap.
  const kunciRevisiSekarang = useMemo(
    () => kunciRevisi(orderId, data?.lembar || []),
    [orderId, data],
  );
  const kunciTerisiRef = useRef<string>('');
  // Admin bisa sedang mengetik nama supir ketika penyegaran latar datang.
  // `formTruk` karena itu HANYA diisi bila pengguna belum menyentuhnya PADA
  // DOKUMEN YANG SEDANG TAMPIL. Penandanya menyimpan kunci revisi, bukan boolean:
  // komponen ini dipakai ulang saat pengguna berpindah order pada rute yang sama,
  // dan boolean akan membuat form truk order baru tidak pernah terisi.
  const formTrukDisentuhRef = useRef<string>('');

  // Lembar yang sedang diperiksa checker. Disimpan sebagai state supaya checker
  // bisa memilih kertas lain tanpa menunggu server, dan supaya isian tidak
  // berpindah sendiri saat penyegaran latar datang.
  const [lembarDipilih, setLembarDipilih] = useState<number | null>(null);

  // Isi keempat isian SEKALI per kunci revisi. Aturan bawaan tiap isian tinggal
  // di `lib/pengiriman-detail.ts` supaya bisa diuji tanpa peramban; efek ini
  // hanya memutuskan KAPAN aturan itu dijalankan.
  useEffect(() => {
    if (!data) return;
    if (!perluIsiUlang(kunciTerisiRef.current, kunciRevisiSekarang)) return;

    const truk = isiFormTruk(data);
    // `null` berarti order/dokumen ini belum punya baris pengiriman. Form tetap
    // dikosongkan - kalau dibiarkan, data truk order sebelumnya tertinggal dan
    // admin bisa menerbitkan dokumen dengan plat serta supir yang salah.
    if (bolehIsiFormTruk(formTrukDisentuhRef.current, kunciRevisiSekarang)) {
      setFormTruk(truk || FORM_TRUK_KOSONG);
    }
    setLaporanBaris(isiLaporanBaris(data));
    setReviewBaris(isiReviewBaris(data));

    kunciTerisiRef.current = kunciRevisiSekarang;
  }, [data, kunciRevisiSekarang]);

  // Lembar yang diperiksa: pilihan pengguna bila masih sah, kalau tidak lembar
  // aktif pertama yang belum lengkap.
  const lembarPeriksa = useMemo(() => {
    const aktif = lembarAktif(data?.lembar);
    if (lembarDipilih !== null) {
      const dipilih = aktif.find((l) => l.id === lembarDipilih);
      if (dipilih) return dipilih;
    }
    return lembarUntukDiperiksa(data?.lembar);
  }, [data, lembarDipilih]);

  // Isian pemeriksaan terikat pada LEMBAR yang dipilih. Dijalankan terpisah dari
  // efek di atas karena checker bisa berpindah kertas tanpa dokumen baru terbit.
  const kunciCekRef = useRef<string>('');
  useEffect(() => {
    if (!data) return;
    const kunci = kunciRevisiSekarang + '|' + String(lembarPeriksa ? lembarPeriksa.id : '');
    if (kunciCekRef.current === kunci) return;
    kunciCekRef.current = kunci;
    setCekBaris(isiCekBaris(data, lembarPeriksa ? lembarPeriksa.id : null));
  }, [data, kunciRevisiSekarang, lembarPeriksa]);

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

  // Menambal status order di dalam data detail. Dibuat lokal karena bentuknya
  // bersarang (`data.order.status`), berbeda dari daftar datar yang dilayani
  // `tambalStatus`.
  //
  // `lama` yang kosong mengembalikan `undefined` supaya `tambal` tidak menulis
  // apa pun: menambal di atas data yang belum pernah ada akan membuat halaman
  // menampilkan kerangka palsu tanpa item, laporan, atau garis waktu.
  const tambalStatusOrder = useCallback(
    (status: string) =>
      ubah((lama) => (lama ? { ...lama, order: { ...lama.order, status } } : undefined)),
    [ubah],
  );

  /**
   * Pasangan `tambal`/`gulungBalik` untuk satu aksi, diambil dari tabel murni
   * `TRANSISI_OPTIMIS`.
   *
   * Status "sebelum" dibaca dari status yang SEDANG ditampilkan, bukan dari
   * tabel: aksi yang sah dari dua status (`batal`: ISSUED dan CHECKED) akan
   * mengembalikan baris ke status yang salah kalau gulung baliknya dikarang dari
   * tabel, dan baris itu tampak seperti tidak pernah berpindah.
   *
   * Bila aksi itu tidak boleh ditambal dari status sekarang (`statusOptimistis`
   * mengembalikan null), TIDAK ada tambalan sama sekali: halaman menunggu
   * penyegaran. Menambal dengan tebakan cadangan justru menampilkan hasil yang
   * mungkin salah.
   */
  const tambalanOptimistis = useCallback(
    (aksi: string) => {
      const sekarang = data?.order?.status ?? null;
      const hasil = statusOptimistis(aksi, sekarang);
      const sebelum = statusSebelumOptimistis(aksi, sekarang);
      if (!hasil || !sebelum) return {};
      return {
        tambal: () => tambalStatusOrder(hasil),
        gulungBalik: () => tambalStatusOrder(sebelum),
      };
    },
    [data, tambalStatusOrder],
  );

  // Tombol "Muat ulang isian": satu-satunya jalan sah membuang isian yang belum
  // disimpan, dan hanya lewat persetujuan eksplisit pengguna. Penyegaran biasa
  // di kepala halaman TIDAK menyentuh isian.
  const muatUlangIsian = async () => {
    const ya = await confirm({
      title: 'Muat ulang isian',
      message:
        'Isian yang belum disimpan akan diganti dengan data terakhir dari server. Lanjutkan?',
      okText: 'Muat ulang isian',
      icon: 'refresh',
    });
    if (!ya) return;
    // Penanda dikosongkan lebih dulu supaya efek pengisian mau berjalan, tetapi
    // NILAI LAMANYA diingat. Kalau penyegaran gagal, data tidak berubah sehingga
    // efek pengisian tidak pernah berjalan - penanda yang tertinggal kosong akan
    // membuat penyegaran berikutnya yang berhasil (mis. saat tab kembali
    // terlihat) mengisi ulang isian TANPA konfirmasi dan menghapus ketikan
    // pengguna. Itu persis cacat yang halaman ini perbaiki, hanya berpindah
    // pemicu.
    const kunciLama = kunciTerisiRef.current;
    const trukLama = formTrukDisentuhRef.current;
    kunciTerisiRef.current = '';
    formTrukDisentuhRef.current = '';
    await segarkan(true);
    if (baca(KUNCI.pengirimanDetail(orderId)).galat) {
      kunciTerisiRef.current = kunciLama;
      formTrukDisentuhRef.current = trukLama;
    }
  };

  // Tombol "Terbitkan Dokumen" dirender pada TIGA status: PREPARED,
  // REVISI_DOKUMEN, dan PROBLEM (lihat JSX). Status "sebelum" karena itu tidak
  // tunggal, sehingga status TIDAK ditambal: gulung balik yang salah akan
  // mengembalikan order ke tahap yang tidak pernah ia tinggali. Selain itu
  // nomor surat jalan dan QR hanya diketahui server, jadi tambalan optimistis
  // tetap tidak lengkap. Penyegaran paksa sesudah sukses mengisi keduanya
  // sekaligus tanpa mengosongkan layar.
  const aksiTerbitkan = async () => {
    const koli = Number(formTruk.jumlahKoli);
    if (!formTruk.truk.trim() || !formTruk.plat.trim() || !formTruk.supir.trim() || !(koli >= 1)) {
      toastError('Lengkapi nama truk, plat, supir, dan jumlah koli sebelum menerbitkan.');
      return;
    }
    // DUA rute berbeda, dan memilih yang salah bukan sekadar galat tampilan:
    // `terbitkan` memindahkan status ke ISSUED, yang pada order PROBLEM berarti
    // memaksa seluruh rantai diulang (checker, truk berangkat) untuk barang yang
    // sudah ada di cabang. `terbitkanRevisi` hanya mengganti dokumennya.
    //
    // Keputusan rutenya ada di fungsi murni `ruteTerbitkan`, bukan di sini:
    // salah cabang berarti dokumen salah terbit, dan tidak ada galat yang
    // memberi tahu.
    const rute = ruteTerbitkan(data?.order.status || '');
    const r = await jalankanAksi(
      'terbit',
      () =>
        rute === 'terbitkan-revisi'
          ? apiPengiriman.terbitkanRevisi(orderId, {
              truk: formTruk.truk.trim(),
              plat: formTruk.plat.trim(),
              supir: formTruk.supir.trim(),
              jumlahKoli: koli,
            })
          : apiPengiriman.terbitkan(orderId, {
              truk: formTruk.truk.trim(),
              plat: formTruk.plat.trim(),
              supir: formTruk.supir.trim(),
              jumlahKoli: koli,
            }),
      {
        sukses:
          rute === 'terbitkan-revisi'
            ? 'Dokumen revisi pengganti terbit. Dokumen lama ditandai batal.'
            : 'Dokumen terbit. Cetak lalu periksa fisik barang terhadap kertas itu.',
      },
      efek,
    );
    if (!r) return;
    // Nomor surat jalan dan QR TIDAK ADA di respons terbit; keduanya dibaca
    // layar dari `data.lembar` setelah penyegaran - bukan ditebak dari respons.
    // Menebaknya berarti kertas tercetak dengan nomor yang belum tentu sama
    // dengan yang tercatat server.
    await segarkan(true);
    setBukaTerbit(false);
  };

  const aksiBatalDokumen = async () => {
    const teks = await prompt({
      title: 'Batalkan dokumen',
      message:
        'Dokumen tidak dihapus, hanya ditandai batal beserta alasannya. ' +
        'Alasan ini dibaca orang lain di kemudian hari.',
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
    const ok = await jalankanAksi(
      'batal',
      () => apiPengiriman.batalDokumen(orderId, isi),
      {
        // Status tujuan dan status gulung balik diambil dari tabel murni
        // `TRANSISI_OPTIMIS` (lib/pengiriman.ts), bukan ditulis ulang di sini.
        // Sebelumnya kelima handler di halaman ini masing-masing menulis
        // pasangannya sendiri, dan salinan yang salah tidak menimbulkan galat -
        // baris hanya berpindah tab lalu berkedip kembali.
        ...tambalanOptimistis('batal-dokumen'),
        sukses: 'Dokumen dibatalkan.',
      },
      efek,
    );
    if (!ok) return;
    // Lembar AKTIF ditandai BATAL di server, sehingga nomor surat jalan yang
    // tampil di "Riwayat Dokumen" harus ikut berubah. Respons rute ini hanya
    // `{ data: hasil.data }` (baris order, tanpa nomor), jadi klien tidak punya
    // cara lain mengetahuinya. QR lembar itu juga ikut mati: server mematikan
    // tokennya, dan `lembar[].qr` hanya diperbarui oleh penyegaran.
    await segarkan(true);
  };

  // Unggah foto bukti untuk SATU baris pemeriksaan. Berkas dikecilkan dulu di
  // perangkat: foto kamera ponsel 3-5 MB, sedangkan Worker menolak di atas
  // 400 KB. Tanpa kompresi, unggahan selalu gagal dan pesannya membingungkan.
  //
  // Rute ini SENGAJA tidak menulis ke database: yang mencatat foto adalah
  // `cekChecker` saat hasilnya disimpan (pengiriman.js baris 1987-1988). Karena
  // itu tidak ada yang perlu ditambal ke cache - `fotoKey` disimpan di isian
  // `cekBaris`, yang memang tempatnya.
  const unggahFotoBaris = async (orderItemId: number, berkas: File) => {
    try {
      const mentah = await bacaSebagaiDataUrl(berkas);
      const kecil = await kompresGambar(mentah, { namaBerkas: berkas.name });
      const r = await apiPengiriman.unggahFotoBaris(orderId, orderItemId, kecil.dataUrl);
      if (r.status !== 'ok') {
        toastError(String(r.message || 'Foto gagal diunggah.'));
        return;
      }
      const key = String(
        (r.data as { fotoKey?: string } | undefined)?.fotoKey || r.fotoKey || '',
      );
      if (!key) {
        toastError('Server tidak mengembalikan kunci foto. Coba lagi.');
        return;
      }
      setCekBaris((s) => ({
        ...s,
        [orderItemId]: {
          ...(s[orderItemId] || { hasil: 'SALAH_BARANG', qtyNyata: '', catatan: '', fotoKey: '' }),
          fotoKey: key,
        },
      }));
      toastSuccess('Foto barang tersimpan.');
    } catch (e) {
      toastError(String(e instanceof Error ? e.message : e));
    }
  };

  // Unggah satu foto bukti truk. `jenis` harus salah satu JENIS_FOTO yang
  // diakui server; mengunggah ulang jenis yang sama MENGGANTI foto lama,
  // karena gembok SHIPPED menghitung jenis unik.
  //
  // Penyegaran di latar, bukan `muat()`: mengosongkan layar akan menghapus
  // isian pemeriksaan yang sedang diketik hanya karena satu foto selesai naik.
  // Respons server hanya `{ data: { jenis, r2Key } }` (pengiriman.js baris
  // 1904/1913) tanpa `id` baris `pengiriman_foto`, jadi tidak ada bentuk yang
  // bisa ditambal tanpa menebak id - cukup `segarkan()`.
  const unggahFotoTruk = async (jenis: string, berkas: File) => {
    try {
      const mentah = await bacaSebagaiDataUrl(berkas);
      const kecil = await kompresGambar(mentah, { namaBerkas: berkas.name });
      const r = await apiPengiriman.unggahFoto(orderId, jenis, kecil.dataUrl);
      if (r.status !== 'ok') {
        toastError(String(r.message || 'Foto gagal diunggah.'));
        return;
      }
      toastSuccess('Foto ' + jenis + ' tersimpan.');
      await segarkan(true);
    } catch (e) {
      toastError(String(e instanceof Error ? e.message : e));
    }
  };

  const aksiBerangkat = async () => {
    const koli = Number(formTruk.jumlahKoli);
    if (!formTruk.truk.trim() || !formTruk.plat.trim() || !formTruk.supir.trim()) {
      toastError('Nama truk, nomor plat, dan nama supir wajib diisi.');
      return;
    }
    if (!Number.isInteger(koli) || koli < 1) {
      toastError('Jumlah koli harus bilangan bulat minimal 1.');
      return;
    }
    // Status TIDAK ditambal, meskipun hasilnya tunggal (SHIPPED).
    //
    // Tombol "Catat Keberangkatan" hidup di dalam satu blok yang dirender untuk
    // EMPAT status: PREPARED, ISSUED, REVISI_DOKUMEN, dan CHECKED (lihat JSX
    // `(status === 'PREPARED' || status === 'ISSUED' || status ===
    // 'REVISI_DOKUMEN' || status === 'CHECKED')`). Dari keempatnya hanya CHECKED
    // yang boleh ke SHIPPED (`status.js` baris 76), jadi gulung balik ke CHECKED
    // akan mengembalikan order yang tadinya PREPARED ke tahap yang tidak pernah
    // ia tinggali - dan admin melihat barang "sudah diperiksa" padahal belum.
    // Penyegaran di latar mengisi status sebenarnya tanpa mengosongkan layar.
    const r = await jalankanAksi(
      'berangkat',
      () =>
        apiPengiriman.berangkat(orderId, {
          truk: formTruk.truk.trim(),
          plat: formTruk.plat.trim(),
          supir: formTruk.supir.trim(),
          jumlahKoli: koli,
        }),
      { sukses: 'Truk dicatat berangkat. Barang sedang di jalan.' },
      efek,
    );
    if (!r) return;
    // `berangkatAt` baru ditulis di server, dan QR tiap lembar hanya dibaca
    // halaman dari `lembar[].qr`. Ambil ulang diam-diam - tidak ada yang perlu
    // ditebak dari respons.
    await segarkan(true);
  };

  const aksiCek = async () => {
    if (!data) return;
    if (!lembarPeriksa) {
      toastError('Tidak ada lembar surat jalan yang perlu diperiksa.');
      return;
    }
    // Baris yang dikirim HANYA barang yang tercetak di kertas ini. Mengirim
    // seluruh baris order ditolak server (400): pemeriksaan terikat pada satu
    // lembar, dan kertas lain belum tentu sudah di tangan checker.
    const baris = lembarPeriksa.item.map((li) => {
      const it = data.item.find((x) => x.id === li.orderItemId);
      const c = cekBaris[li.orderItemId] || {
        hasil: 'SESUAI',
        qtyNyata: '',
        catatan: '',
        fotoKey: '',
      };
      return {
        orderItemId: li.orderItemId,
        nama: it?.nama || String(li.orderItemId),
        hasil: c.hasil,
        qtyNyata: c.qtyNyata === '' ? undefined : Number(c.qtyNyata),
        catatan: c.catatan,
        fotoKey: c.fotoKey || undefined,
      };
    });

    // Ditolak di klien SEBELUM dikirim supaya checker tidak menunggu perjalanan
    // bolak-balik hanya untuk diberi tahu hal yang sudah kelihatan di layar.
    for (const b of baris) {
      if (b.hasil === 'KURANG_LEBIH' && !(Number(b.qtyNyata) >= 0)) {
        toastError('Baris "' + b.nama + '": isi jumlah nyata untuk kurang/lebih.');
        return;
      }
      if (b.hasil === 'SALAH_BARANG' && (!b.catatan.trim() || !b.fotoKey)) {
        toastError('Baris "' + b.nama + '": salah barang wajib catatan dan foto.');
        return;
      }
    }

    // Status TIDAK ditambal. Tujuannya ditentukan server dari temuan:
    // semua SESUAI -> CHECKED, ada temuan -> REVISI_DOKUMEN.
    // Menebak `CHECKED` berarti menampilkan "lolos" padahal ada temuan, dan
    // barang bisa berangkat dengan dokumen yang salah.
    const r = await jalankanAksi(
      'cek',
      () => apiPengiriman.cekChecker(orderId, lembarPeriksa.id, baris),
      {},
      efek,
    );
    if (!r) return;
    await segarkan(true);
    const adaTemuan = baris.some((b) => b.hasil !== 'SESUAI');
    toastSuccess(
      adaTemuan
        ? 'Temuan pada lembar ' + lembarPeriksa.urutan + ' tercatat. Admin akan menerbitkan ulang lembar itu.'
        : 'Semua baris lembar ' + lembarPeriksa.urutan + ' sesuai. Barang boleh berangkat.',
    );
  };

  /**
   * Terbitkan ulang SATU lembar.
   *
   * Hanya kertas yang bermasalah yang diganti (Opsi A2): kertas lain tetap
   * berlaku dan tetap bisa dipakai menerima barang. Data truk TIDAK dikirim -
   * rute ini tidak menyentuh baris `pengiriman` sama sekali, dan mengirimnya
   * akan memaksa admin mengisi ulang data yang sudah ada.
   */
  const aksiTerbitkanLembar = async (lembarId: number) => {
    const l = data?.lembar.find((x) => x.id === lembarId);
    const ok = await jalankanAksi(
      'terbitkan-lembar-' + lembarId,
      () => apiPengiriman.terbitkanLembar(orderId, { lembarId }),
      { sukses: 'Lembar ' + (l ? l.urutan : '') + ' diterbitkan ulang. Cetak kertas baru.' },
      efek,
    );
    // Nomor, QR, dan daftar versi hanya diketahui server. Penyegaran paksa
    // mengisi semuanya tanpa mengosongkan layar.
    if (ok) await segarkan(true);
  };

  /**
   * Tandai satu lembar HILANG sesudah truk berangkat.
   *
   * Barangnya tidak pernah sampai, jadi pemeriksaannya ditulis server sebagai
   * temuan agar order tidak bisa ditutup sebelum admin memutuskan. Alasan wajib:
   * kertas yang hilang adalah satu-satunya bukti barang keluar gudang.
   */
  const aksiTandaiLembarHilang = async (lembarId: number) => {
    const l = data?.lembar.find((x) => x.id === lembarId);
    const teks = await prompt({
      title: 'Tandai lembar ' + (l ? l.urutan : '') + ' hilang',
      message:
        'Lembar ini tidak dihapus, hanya ditandai hilang beserta alasannya. ' +
        'QR-nya dimatikan dan barangnya dicatat sebagai temuan agar order tidak bisa ditutup.',
      placeholder: 'Contoh: Kertas tertinggal di truk yang sudah kembali ke gudang',
      required: true,
      okText: 'Tandai hilang',
      okVariant: 'destructive',
      icon: 'triangle-warning',
    });
    if (teks === null) return;
    const isi = typeof teks === 'string' ? teks.trim() : '';
    if (isi.length < 10) {
      toastError('Alasan minimal 10 karakter - jelaskan apa yang terjadi pada kertas ini.');
      return;
    }
    const ok = await jalankanAksi(
      'lembar-hilang-' + lembarId,
      () => apiPengiriman.tandaiLembarHilang(orderId, lembarId, isi),
      { sukses: 'Lembar ditandai hilang. Barangnya tercatat sebagai temuan.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiSiapkan = async () => {
    const ok = await jalankanAksi(
      'siapkan',
      () => apiPengiriman.siapkan(orderId),
      {
        ...tambalanOptimistis('siapkan'),
        sukses: 'Barang ditandai siap di gudang.',
      },
      efek,
    );
    // `data.gembok` dan `data.timeline` dihitung server dari status. Tambalan di
    // atas hanya memperbarui `order.status`, jadi tanpa penyegaran panel "buka
    // gembok" masih menampilkan syarat status lama - dan admin bisa membuka
    // gembok berdasarkan syarat yang sudah tidak berlaku.
    if (ok) await segarkan(true);
  };

  // Memulihkan QR untuk lembar yang kertasnya hilang atau QR-nya kedaluwarsa
  // (72 jam): tanpa ini cabang tidak punya apa pun untuk dipindai dan order
  // menggantung di SHIPPED.
  const aksiPulihkanQr = async (lembarId?: number) => {
    // Status TIDAK ditambal: rute ini memang tidak mengubah status order.
    const r = await jalankanAksi(
      'pulihkan-qr',
      () => apiPengiriman.pulihkanQr(orderId, lembarId),
      {},
      efek,
    );
    if (!r) return;
    // Token QR hidup dibaca halaman dari `lembar[].qr`, dan itu hanya diperbarui
    // oleh penyegaran.
    await segarkan(true);
    toastSuccess('QR penerimaan diterbitkan ulang. Cetak ulang surat jalan sebelum truk tiba.');
  };

  const aksiMulaiStok = async () => {
    const ok = await jalankanAksi(
      'mulai-stok',
      () => apiPengiriman.mulaiStok(orderId),
      {
        ...tambalanOptimistis('mulai-stok'),
        sukses: 'Pemeriksaan stok dimulai. Isi laporan tiap baris.',
      },
      efek,
    );
    // `gembok.syaratKurang`, `gembok.berikutnya`, dan `timeline` dihitung
    // server untuk status baru; tambalan hanya memperbarui `order.status`.
    if (ok) await segarkan(true);
  };

  // Buka gembok DARURAT. Ini hanya melewati syarat gembok, BUKAN urutan rantai:
  // server tetap menolak lompatan status. Alasannya dicatat permanen, jadi
  // layar wajib menyebutkan syarat apa yang sedang dilewati - admin tidak boleh
  // menekan tombol ini tanpa tahu akibatnya.
  const aksiBukaGembok = async () => {
    if (!data) return;
    const ke = formGembok.ke || data.gembok.berikutnya[0] || '';
    if (!ke) {
      toastError('Tidak ada status tujuan yang bisa dituju dari status sekarang.');
      return;
    }
    if (formGembok.alasan.trim().length < 20) {
      toastError('Alasan buka gembok minimal 20 karakter - jelaskan mengapa syarat dilewati.');
      return;
    }
    // Status TIDAK ditambal: tujuan gembok dipilih admin dan bisa berupa status
    // apa pun yang sah dari status sekarang (`data.gembok.berikutnya`), jadi
    // tidak ada satu status hasil yang bisa ditebak.
    const ok = await jalankanAksi(
      'buka-gembok',
      () => apiPengiriman.bukaGembok(orderId, ke, formGembok.alasan.trim()),
      {},
      efek,
    );
    if (!ok) return;
    toastSuccess('Gembok dibuka. Alasannya tercatat permanen di garis waktu.');
    // `gembok.syaratKurang` dan `gembok.berikutnya` dihitung server untuk
    // status yang BARU. Tanpa penyegaran, panel masih menampilkan syarat status
    // lama dan admin mengira gembok masih tertutup.
    //
    // Penyegaran HARUS selesai SEBELUM panel ditutup. Urutan sebaliknya
    // (menutup lalu menyegarkan) membuat panel sudah hilang saat penyegaran
    // gagal: admin melihat toast sukses, layar menampilkan status lama, dan
    // tidak ada satu pun tempat untuk memperbaiki atau mengulang. `aksiTerbitkan`
    // di atas memakai urutan yang benar ini.
    await segarkan(true);
    setBukaGembok(false);
    setFormGembok({ ke: '', alasan: '' });
  };

  const aksiSimpanLaporan = async () => {
    if (!data) return;
    const baris = data.item.map((it) => {
      const l = laporanBaris[it.id] || { stokTersedia: '', bisaDisiapkan: '', catatan: '' };
      return {
        orderItemId: it.id,
        stokTersedia: l.stokTersedia === '' ? undefined : Number(l.stokTersedia),
        bisaDisiapkan: l.bisaDisiapkan === '' ? undefined : Number(l.bisaDisiapkan),
        catatan: l.catatan,
      };
    });

    // Ditolak di klien lebih dulu: pesan server untuk kasus ini menyebut id
    // baris, yang tidak berarti apa pun bagi picker di gudang.
    for (let i = 0; i < baris.length; i++) {
      const b = baris[i];
      if (!Number.isFinite(Number(b.stokTersedia)) || b.stokTersedia === undefined) {
        toastError('Baris "' + data.item[i].nama + '": isi stok tersedia.');
        return;
      }
      if (!Number.isFinite(Number(b.bisaDisiapkan)) || b.bisaDisiapkan === undefined) {
        toastError('Baris "' + data.item[i].nama + '": isi jumlah bisa disiapkan.');
        return;
      }
    }

    // Status TIDAK ditambal: rute laporan-picker menulis laporan tanpa
    // mengubah status order (pengiriman.js baris 1229-1258, hanya
    // `simpanLaporanPicker`). Yang berubah adalah `data.laporan`, dan bentuk
    // turunannya (`kurang`) dihitung server.
    const ok = await jalankanAksi(
      'lapor',
      () => apiPengiriman.simpanLaporan(orderId, baris),
      { sukses: 'Laporan stok tersimpan. Admin akan meninjau.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiReview = async () => {
    if (!data) return;
    const keputusan = data.item.map((it) => {
      const r = reviewBaris[it.id] || { aksi: 'SETUJUI_QTY', qtyBaru: '', alasan: '' };
      return {
        orderItemId: it.id,
        aksi: r.aksi,
        qtyBaru: r.aksi === 'REVISI_QTY' ? Number(r.qtyBaru) : undefined,
        alasan: r.alasan,
      };
    });

    for (let i = 0; i < keputusan.length; i++) {
      const k = keputusan[i];
      if (k.aksi === 'REVISI_QTY' && !(Number(k.qtyBaru) > 0)) {
        toastError('Baris "' + data.item[i].nama + '": isi qty baru lebih dari nol.');
        return;
      }
      if (k.aksi === 'HAPUS' && !k.alasan.trim()) {
        toastError('Baris "' + data.item[i].nama + '": penghapusan wajib beralasan.');
        return;
      }
    }

    const ok = await jalankanAksi(
      'review',
      () => apiPengiriman.review(orderId, keputusan),
      {
        ...tambalanOptimistis('review'),
        sukses: 'Keputusan tersimpan. Order menunggu persetujuan cabang.',
      },
      efek,
    );
    // Keputusan mengubah qty order, menghapus baris, dan menulis laporan.
    // Hanya server yang tahu bentuk akhirnya, jadi isi cache diambil ulang.
    if (ok) await segarkan(true);
  };

  const aksiSetujui = async () => {
    const ok = await jalankanAksi(
      'setujui',
      () => apiPengiriman.setujuiRevisi(orderId),
      {
        ...tambalanOptimistis('setujui-revisi'),
        sukses: 'Revisi disetujui.',
      },
      efek,
    );
    // `gembok` dan `timeline` dihitung server dari status; tambalan di atas
    // hanya memperbarui `order.status`.
    if (ok) await segarkan(true);
  };

  // ── fase 5: keputusan selisih, koreksi stok, selesaikan, buka kembali ──
  //
  // Tiga alasan handler ini terpisah dari handler di atas: (1) sebagian memakai
  // `prompt` untuk alasan yang wajib panjang, (2) sebagian mengubah stok
  // sehingga butuh konfirmasi eksplisit, dan (3) pesan penolakan server untuk
  // kasus ini (gembok COMPLETED, stok negatif) sudah menjelaskan sebabnya dan
  // harus diteruskan apa adanya - bukan diganti "Tindakan gagal".

  const aksiPutuskanSelisih = async (cekId: number) => {
    const isi = selisihBaris[cekId] || { keputusan: 'TAGIH', alasan: '' };
    if (!isi.alasan.trim()) {
      toastError('Alasan keputusan wajib diisi minimal 10 karakter.');
      return;
    }
    if (isi.alasan.trim().length < 10) {
      toastError('Alasan keputusan minimal 10 karakter - dibaca orang lain di kemudian hari.');
      return;
    }
    // Status TIDAK ditambal: rute ini hanya menulis keputusan pada baris
    // pemeriksaan, tidak mengubah status order (pengiriman.js baris
    // 2589-2695). Yang berubah adalah `data.cekPenerima[].keputusan`, dan
    // tombolnya dirender dari `selisihTerbuka` yang dihitung dari data itu.
    const ok = await jalankanAksi(
      'selisih-' + cekId,
      () => apiPengiriman.putuskanSelisih(orderId, cekId, isi.keputusan, isi.alasan.trim()),
      { sukses: 'Keputusan selisih tersimpan.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiAjukanKoreksi = async () => {
    if (!data) return;
    const baris = data.item
      .map((it) => {
        if (it.sumberKatalog) return null;
        const k = koreksiBaris[it.id];
        if (!k) return null;
        if (k.stokSesudah === '' || !Number.isFinite(Number(k.stokSesudah))) return null;
        return {
          orderItemId: it.id,
          stokSesudah: Number(k.stokSesudah),
          alasan: k.alasan.trim(),
        };
      })
      .filter((b): b is { orderItemId: number; stokSesudah: number; alasan: string } => b !== null);

    if (baris.length === 0) {
      toastError('Isi angka stok sesudah pada baris yang perlu dikoreksi.');
      return;
    }
    // Ditolak di klien lebih dulu supaya cabang tidak menunggu perjalanan
    // bolak-balik hanya untuk diberi tahu hal yang sudah tampak di layar.
    for (const b of baris) {
      if (b.stokSesudah < 0) {
        toastError('Stok sesudah tidak boleh negatif.');
        return;
      }
      if (b.alasan.length < 5) {
        toastError('Alasan koreksi minimal 5 karakter.');
        return;
      }
    }

    // Status TIDAK ditambal: pengajuan koreksi tidak mengubah status order,
    // hanya menambah baris MENUNGGU di `data.koreksiStok`.
    const ok = await jalankanAksi(
      'koreksi',
      () => apiPengiriman.koreksiStok(orderId, baris),
      { sukses: 'Koreksi stok diajukan. Stok BELUM berubah sampai admin menyetujui.' },
      efek,
    );
    if (!ok) return;
    setKoreksiBaris({});
    await segarkan(true);
  };

  const aksiPutuskanKoreksi = async (koreksiId: number, setuju: boolean) => {
    const catatan = await prompt({
      title: setuju ? 'Setujui koreksi stok' : 'Tolak koreksi stok',
      message: setuju
        ? 'Stok akan berubah sebesar selisih yang diajukan, dihitung dari stok TERKINI - bukan ' +
          'angka saat pengajuan. Perubahan ini tercatat permanen.'
        : 'Tuliskan alasan penolakan. Cabang akan membacanya.',
      placeholder: setuju ? 'Catatan (opsional)' : 'Alasan penolakan (wajib, minimal 5 karakter)',
      required: !setuju,
      okText: setuju ? 'Setujui' : 'Tolak',
      okVariant: setuju ? 'default' : 'destructive',
      icon: setuju ? 'check-circle' : 'circle-xmark',
    });
    if (catatan === null) return;
    const isi = typeof catatan === 'string' ? catatan.trim() : '';
    if (!setuju && isi.length < 5) {
      toastError('Penolakan wajib disertai catatan minimal 5 karakter.');
      return;
    }
    // Status TIDAK ditambal: satu tombol ini punya dua akibat berbeda
    // (disetujui mengubah stok, ditolak tidak), dan status order tidak berubah
    // sama sekali. Yang berubah adalah `data.koreksiStok[].status`.
    const ok = await jalankanAksi(
      'koreksi-' + koreksiId,
      () => apiPengiriman.putuskanKoreksiStok(orderId, koreksiId, setuju, isi),
      {
        sukses: setuju
          ? 'Koreksi stok disetujui dan stok diperbarui.'
          : 'Koreksi stok ditolak.',
      },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiSelesaikan = async () => {
    const ya = await confirm({
      title: 'Selesaikan pengiriman',
      message:
        'Order ditutup dan dinyatakan selesai. Setelah selesai, hanya cabang yang bisa ' +
        'mengajukan buka kembali, dan itu pun harus disetujui admin.',
      okText: 'Selesaikan',
      icon: 'check-double',
    });
    if (!ya) return;
    // Status TIDAK ditambal meskipun hasilnya tunggal (COMPLETED): tombolnya
    // dirender untuk DUA status "sebelum", RECEIVED dan RECEIVED_ISSUE
    // (`bisaSelesaikan`). Gulung balik ke salah satunya akan mengembalikan
    // order ke tahap yang tidak pernah ia tinggali, dan penerimaan berselisih
    // akan tampak sebagai penerimaan bersih.
    const ok = await jalankanAksi(
      'selesaikan',
      () => apiPengiriman.selesaikan(orderId),
      { sukses: 'Pengiriman selesai.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiAjukanBukaKembali = async () => {
    const teks = await prompt({
      title: 'Ajukan buka kembali',
      message:
        'Jelaskan apa yang salah sehingga order yang sudah selesai harus dibuka. ' +
        'Alasan minimal 20 karakter dan dibaca admin sebelum memutuskan.',
      placeholder: 'Contoh: Barang yang dikirim ternyata milik cabang lain, perlu ditukar ulang',
      required: true,
      okText: 'Ajukan',
      icon: 'refresh',
    });
    if (teks === null) return;
    const isi = typeof teks === 'string' ? teks.trim() : '';
    if (isi.length < 20) {
      toastError('Alasan buka kembali minimal 20 karakter.');
      return;
    }
    // Status TIDAK ditambal: pengajuan tidak mengubah status order, hanya
    // menambah baris MENUNGGU di `data.bukaKembali` (pengiriman.js baris
    // 2994-3033).
    const ok = await jalankanAksi(
      'buka-kembali',
      () => apiPengiriman.bukaKembali(orderId, isi),
      { sukses: 'Pengajuan buka kembali terkirim. Menunggu keputusan admin.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const aksiPutuskanBukaKembali = async (pengajuanId: number, setuju: boolean) => {
    const catatan = await prompt({
      title: setuju ? 'Setujui buka kembali' : 'Tolak buka kembali',
      message: setuju
        ? 'Order kembali ke status Bermasalah dan harus melewati rantai dokumen ulang ' +
          'sebagai revisi baru. Dokumen lama ditandai batal, tidak dihapus.'
        : 'Tuliskan alasan penolakan. Cabang akan membacanya.',
      placeholder: setuju ? 'Catatan (opsional)' : 'Alasan penolakan (wajib, minimal 5 karakter)',
      required: !setuju,
      okText: setuju ? 'Setujui' : 'Tolak',
      okVariant: setuju ? 'default' : 'destructive',
      icon: setuju ? 'refresh' : 'circle-xmark',
    });
    if (catatan === null) return;
    const isi = typeof catatan === 'string' ? catatan.trim() : '';
    if (!setuju && isi.length < 5) {
      toastError('Penolakan wajib disertai catatan minimal 5 karakter.');
      return;
    }
    // Status TIDAK ditambal: satu tombol ini punya dua akibat berbeda.
    // Menyetujui memindahkan COMPLETED -> PROBLEM, menolak tidak mengubah
    // status order sama sekali (pengiriman.js baris 3075-3103 vs 3109-3139).
    const ok = await jalankanAksi(
      'buka-kembali-' + pengajuanId,
      () => apiPengiriman.putuskanBukaKembali(orderId, pengajuanId, setuju, isi),
      { sukses: setuju ? 'Order dibuka kembali.' : 'Pengajuan buka kembali ditolak.' },
      efek,
    );
    if (ok) await segarkan(true);
  };

  const namaCabang = useMemo(
    () => cabangById(cabangMap, data?.order.cabangId)?.nama || data?.order.cabangId || '',
    [cabangMap, data],
  );

  // Data satu lembar siap cetak, dipetakan dari payload server.
  //
  // Pemetaan ada di sini, BUKAN di komponen cetak: komponen cetak tidak boleh
  // membaca API sendiri. Kalau ia memanggil API, ada saat di mana kertas
  // tercetak dengan data setengah jadi - dan kertas itu sudah dipegang supir.
  //
  // `nama_pelanggan` yang kosong TIDAK jatuh ke `cabang.nama`: kalau kosong,
  // `pelanggan` menjadi `CB001-` dan itu terlihat jelas sebagai data belum
  // lengkap - lebih jujur daripada mencetak nama yang memuat akhiran PIC.
  const buatLembarCetak = useCallback(
    (l: LembarDokumen): LembarCetak => {
      const namaPelanggan = String(data?.order.namaPelanggan || '')
        .trim()
        .toUpperCase();
      const itemLembar = l.item
        .map((li) => data?.item.find((x) => x.id === li.orderItemId))
        .filter((it): it is NonNullable<typeof it> => Boolean(it))
        .map((it) => ({
          kodeBarang: it.kodeBarang,
          nama: it.nama,
          qty: it.qty,
          satuan: it.satuan,
        }));
      return {
        urutan: l.urutan,
        revisiKe: l.revisiKe,
        // Hanya nomor surat jalan yang diteruskan. Nomor transaksi yang tercetak
        // di sebelahnya DITURUNKAN di komponen cetak (kode toko dibuang), jadi
        // tidak ada dua field yang bisa menyimpang.
        nomorSj: l.nomorSj,
        kodeToko: l.kodeToko,
        tanggal: l.createdAt,
        kasir: l.diterbitkanOleh,
        pelanggan: String(data?.order.cabangId || '') + '-' + namaPelanggan,
        alamat: data?.order.alamatCabang || '',
        catatan: data?.order.catatan || '',
        // QR hanya sah untuk lembar AKTIF. Versi BATAL tokennya sudah dimatikan
        // server, jadi jangan ikut dicetak: kertasnya akan tampak sah padahal
        // tidak bisa dipakai menerima barang.
        qrToken: l.status === 'AKTIF' && l.qr ? l.qr.token : undefined,
        item: itemLembar,
      };
    },
    [data],
  );

  // Lembar yang boleh dicetak: hanya yang masih AKTIF. Mencetak kertas BATAL
  // berbahaya - kertasnya tampak sah padahal sudah digantikan.
  const lembarBisaCetak = useMemo(
    () => lembarAktif(data?.lembar).map((l) => buatLembarCetak(l as LembarDokumen)),
    [data, buatLembarCetak],
  );

  const ringkasanLembar = useMemo(() => ringkasLembar(data?.lembar), [data]);

  // Versi-versi surat jalan dikelompokkan per `urutan` (identitas KERTAS), bukan
  // per `revisiKe`. Kertas 2 revisi 1 tetap kertas 2: kalau dikelompokkan per
  // revisiKe, kertas 1 dan kertas 2 yang sama-sama revisi 0 akan tergabung dan
  // riwayatnya tertukar.
  const kelompokLembar = useMemo(() => {
    const peta = new Map<number, LembarDokumen[]>();
    for (const l of data?.lembar || []) {
      if (!l || typeof l !== 'object') continue;
      const u = Number(l.urutan);
      if (!Number.isFinite(u)) continue;
      const isi = peta.get(u);
      if (isi) isi.push(l);
      else peta.set(u, [l]);
    }
    return [...peta.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([urutan, versi]) => ({
        urutan,
        // Versi terbaru lebih dulu: yang dibaca admin pertama adalah kertas yang
        // berlaku sekarang, bukan riwayat lamanya.
        versi: versi.slice().sort((a, b) => Number(b.revisiKe) - Number(a.revisiKe)),
      }));
  }, [data]);

  const totalTemuan = useMemo(
    () => (data?.cekChecker || []).filter((c) => c.hasil !== 'SESUAI').length,
    [data],
  );

  // Temuan PENERIMAAN yang masih menahan penyelesaian order. `keputusan`
  // berdefault '' di server, jadi yang dihitung adalah string kosong - bukan
  // null. Tanpa pemisahan ini admin melihat seluruh riwayat temuan dan tidak
  // tahu mana yang masih menggantung.
  const selisihTerbuka = useMemo(
    () =>
      (data?.cekPenerima || []).filter(
        (c) => c.hasil !== 'SESUAI' && !String(c.keputusan || '').trim(),
      ),
    [data],
  );
  const selisihSelesai = useMemo(
    () =>
      (data?.cekPenerima || []).filter(
        (c) => c.hasil !== 'SESUAI' && String(c.keputusan || '').trim(),
      ),
    [data],
  );
  const koreksiMenunggu = useMemo(
    () => (data?.koreksiStok || []).filter((k) => k.status === 'MENUNGGU'),
    [data],
  );
  const koreksiLain = useMemo(
    () => (data?.koreksiStok || []).filter((k) => k.status !== 'MENUNGGU'),
    [data],
  );
  const bukaKembaliMenunggu = useMemo(
    () => (data?.bukaKembali || []).filter((b) => b.status === 'MENUNGGU'),
    [data],
  );
  const bukaKembaliLain = useMemo(
    () => (data?.bukaKembali || []).filter((b) => b.status !== 'MENUNGGU'),
    [data],
  );
  // PROBLEM ikut: order yang dibuka kembali harus bisa ditutup lagi SETELAH
  // dokumen penggantinya terbit. Tanpa tombol ini, order yang sudah dibuka
  // kembali tidak punya jalan keluar sama sekali dari layar - dan gembok
  // COMPLETED akan menahannya selamanya.
  //
  // Gemboknya yang menentukan boleh-tidaknya, bukan layar ini: `Selesaikan`
  // akan ditolak server dengan pesan yang menyebut revisi belum terbit.
  const bisaSelesaikan = bolehSelesaikan(data?.order.status || '');

  // Koreksi stok baru masuk akal setelah barang sampai: sebelum itu stok gudang
  // belum tentu berkurang, dan koreksi hanya akan mengacaukan angka. Menampilkan
  // formulirnya sejak PENDING membuat cabang mengajukan koreksi untuk barang
  // yang belum tentu dikirim.
  const bolehKoreksiStok = [
    'SHIPPED',
    'RECEIVED',
    'RECEIVED_ISSUE',
    'COMPLETED',
    'PROBLEM',
  ].includes(data?.order.status || '');

  // Skeleton HANYA saat data belum pernah ada. Setelah data pertama tiba,
  // halaman tidak pernah di-unmount lagi: penyegaran berjalan di latar dan
  // isian pengguna tetap di tempatnya.
  if (!data) {
    if (galat) {
      // Galat tanpa data: layar tidak boleh kosong tanpa penjelasan. Tombol
      // "Coba lagi" memaksa penyegaran, bukan memuat ulang halaman - isian
      // tidak ada yang bisa hilang di titik ini karena halaman belum pernah
      // tampil.
      return (
        <div className="mx-auto w-full max-w-6xl p-4">
          <Card className="border-danger/40 bg-danger/5">
            <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
              <Icon name="triangle-warning" size={28} className="text-danger" />
              <p className="text-sm text-danger">{galat}</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => void segarkan(true)}>
                  <Icon name="refresh" size={14} className="mr-1.5" />
                  Coba lagi
                </Button>
                <Button variant="ghost" size="sm" onClick={() => navigate('/pengiriman')}>
                  Kembali ke daftar
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // Lembar yang sedang diperiksa (pilihan pengguna atau yang belum lengkap).
  // Panel pemeriksaan menyebut nomornya supaya checker tahu kertas mana yang
  // harus ada di tangannya.
  const nomorLembarPeriksa = lembarPeriksa ? lembarPeriksa.nomorSj : '';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate('/pengiriman')}>
              <Icon name="arrow-left" size={14} className="mr-1" />
              Kembali
            </Button>
            <h1 className="text-xl font-semibold tracking-tight">{data.order.nomor || data.order.id}</h1>
            <BadgeStatus status={data.order.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {namaCabang} - {formatWita(data.order.tanggal)}
            {data.order.catatan ? ' - ' + data.order.catatan : ''}
          </p>
        </div>
        {/* Penyegaran latar: data dan isian tetap di layar. Isian yang belum
            disimpan TIDAK dibuang di sini - satu-satunya jalan membuangnya
            adalah tombol "Muat ulang isian" di panel pemeriksaan. */}
        <Button variant="outline" size="sm" onClick={() => void segarkan()} disabled={menyegarkan}>
          <Icon
            name="refresh"
            size={14}
            className={cn('mr-1.5', menyegarkan && 'animate-spin')}
          />
          Muat ulang
        </Button>
      </div>

      {galat && (
        // Galat saat data SUDAH tampil. Tanpa ini, penyegaran yang gagal hanya
        // mematikan putaran ikon tanpa penjelasan, dan pengguna mengira datanya
        // mutakhir padahal tidak. Data lama sengaja tetap ditampilkan: isian dan
        // posisi gulir tidak boleh hilang hanya karena satu permintaan gagal.
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
          <Icon name="triangle-warning" size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">{galat}</span>
          <Button variant="outline" size="sm" onClick={() => void segarkan(true)}>
            <Icon name="refresh" size={14} className="mr-1.5" />
            Coba lagi
          </Button>
        </div>
      )}

      {totalTemuan > 0 && (
        <Card className="border-danger/40 bg-danger/5">
          <CardContent className="flex items-start gap-2 p-4 text-sm text-danger">
            <Icon name="triangle-warning" size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                Ada {totalTemuan} baris tidak sesuai. Barang tidak boleh keluar gudang.
              </p>
              <p className="text-danger/80">
                Admin harus menerbitkan revisi dokumen, lalu checker memeriksa ulang terhadap dokumen
                baru. Selama itu, order tertahan di tahap revisi dokumen.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Tindakan ───────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
          <CardTitle className="text-base">Tindakan</CardTitle>
          {/* Kepala panel pemeriksaan. Keempat isian (laporan picker, keputusan
              admin, pemeriksaan checker, data truk) hidup di dalam kartu ini,
              jadi satu tombol di sini menjangkau semuanya - termasuk saat
              pengguna berperan picker atau admin, bukan hanya checker.
              Ini SATU-SATUNYA jalan sah membuang isian yang belum disimpan,
              dan hanya setelah pengguna menyetujuinya. */}
          <Button
            variant="ghost"
            size="sm"
            disabled={menyegarkan}
            onClick={() => void muatUlangIsian()}
          >
            <Icon
              name="refresh"
              size={13}
              className={cn('mr-1.5', menyegarkan && 'animate-spin')}
            />
            Muat ulang isian
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {data.order.status === 'PENDING' && bolehLapor && (
              <Button
                size="sm"
                disabled={sedangProses.has('mulai-stok')}
                onClick={() => void aksiMulaiStok()}
              >
                <Icon name="hourglass" size={14} className="mr-1.5" />
                Mulai Periksa Stok
              </Button>
            )}

            {data.order.status === 'APPROVED' && (peran === 'picker' || bolehTerbitkan) && (
              <Button size="sm" disabled={sedangProses.has('siapkan')} onClick={() => void aksiSiapkan()}>
                <Icon name="box" size={14} className="mr-1.5" />
                Tandai Barang Siap
              </Button>
            )}

            {data.order.status === 'REVIEW' && peran === 'cabang' && (
              <Button size="sm" disabled={sedangProses.has('setujui')} onClick={() => void aksiSetujui()}>
                <Icon name="check-circle" size={14} className="mr-1.5" />
                Setujui Revisi
              </Button>
            )}

            {/* Hanya PREPARED dan PROBLEM yang punya rute terbit tingkat order.
                REVISI_DOKUMEN/ISSUED/CHECKED diganti PER LEMBAR lewat kartu
                "Surat Jalan" di bawah, jadi tidak ada label untuk status itu. */}
            {ruteTerbitkan(data.order.status) !== null && bolehTerbitkan && (
              <Button size="sm" onClick={() => setBukaTerbit((v) => !v)}>
                <Icon name="file" size={14} className="mr-1.5" />
                {data.order.status === 'PROBLEM'
                  ? 'Terbitkan Dokumen Revisi Pengganti'
                  : 'Terbitkan Dokumen'}
              </Button>
            )}

            {data.order.status === 'ISSUED' && bolehTerbitkan && (
              <Button
                variant="outline"
                size="sm"
                disabled={sedangProses.has('batal')}
                onClick={() => void aksiBatalDokumen()}
              >
                <Icon name="circle-xmark" size={14} className="mr-1.5" />
                Batalkan Dokumen
              </Button>
            )}

            {/* QR dipulihkan PER LEMBAR, di kartu "Surat Jalan" bawah: tiap
                kertas punya tokennya sendiri, dan memulihkan semuanya berarti
                mematikan QR kertas lain yang masih sah di tangan supir. */}

            {bisaSelesaikan && bolehTerbitkan && (
              <Button
                size="sm"
                disabled={sedangProses.has('selesaikan')}
                onClick={() => void aksiSelesaikan()}
              >
                <Icon name="check-double" size={14} className="mr-1.5" />
                Selesaikan Pengiriman
              </Button>
            )}

            {data.order.status === 'COMPLETED' && peran === 'cabang' && (
              <Button
                variant="outline"
                size="sm"
                disabled={sedangProses.has('buka-kembali')}
                onClick={() => void aksiAjukanBukaKembali()}
              >
                <Icon name="refresh" size={14} className="mr-1.5" />
                Ajukan Buka Kembali
              </Button>
            )}
          </div>

          {bukaTerbit && ruteTerbitkan(data.order.status) !== null && (
              <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-4">
                <Input
                  value={formTruk.truk}
                  onChange={(e) => {
                    // Ditandai disentuh SEBELUM setFormTruk: penyegaran latar
                    // yang datang di tengah pengetikan tidak boleh menimpa nama
                    // truk yang sedang diketik. Yang disimpan adalah KUNCI
                    // dokumen ini, bukan boolean - lihat `bolehIsiFormTruk`.
                    formTrukDisentuhRef.current = kunciRevisiSekarang;
                    setFormTruk((f) => ({ ...f, truk: e.target.value }));
                  }}
                  placeholder="Nama truk"
                  className="h-9"
                />
                <Input
                  value={formTruk.plat}
                  onChange={(e) => {
                    formTrukDisentuhRef.current = kunciRevisiSekarang;
                    setFormTruk((f) => ({ ...f, plat: e.target.value }));
                  }}
                  placeholder="Nomor plat"
                  className="h-9"
                />
                <Input
                  value={formTruk.supir}
                  onChange={(e) => {
                    formTrukDisentuhRef.current = kunciRevisiSekarang;
                    setFormTruk((f) => ({ ...f, supir: e.target.value }));
                  }}
                  placeholder="Nama supir"
                  className="h-9"
                />
                <div className="flex gap-2">
                  <Input
                    value={formTruk.jumlahKoli}
                    onChange={(e) => {
                      formTrukDisentuhRef.current = kunciRevisiSekarang;
                      setFormTruk((f) => ({ ...f, jumlahKoli: e.target.value }));
                    }}
                    placeholder="Jumlah koli"
                    inputMode="numeric"
                    className="h-9"
                  />
                  <Button size="sm" disabled={sedangProses.has('terbit')} onClick={() => void aksiTerbitkan()}>
                    Terbitkan
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-4">
                  {data.order.status === 'PROBLEM'
                    ? 'Data ini dicetak di surat jalan pengganti. Menerbitkan menandai dokumen lama batal dan membuat nomor revisi baru; status order tetap Bermasalah sampai Anda menutupnya.'
                    : 'Data ini dicetak di surat jalan. Menerbitkan ulang menandai dokumen lama batal dan membuat nomor revisi baru.'}
                </p>
              </div>
            )}

          {data.order.status === 'STOCK_CHECK' && bolehLapor && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="hourglass" size={16} />
                <p className="text-sm font-semibold">Laporan stok picker</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Laporkan stok yang benar-benar ada di gudang. Jumlah bisa disiapkan tidak boleh
                melebihi stok tersedia. Setiap baris wajib diisi sebelum admin meninjau.
              </p>

              <div className="space-y-2">
                {data.item.map((it) => {
                  const l = laporanBaris[it.id] || {
                    stokTersedia: '',
                    bisaDisiapkan: '',
                    catatan: '',
                  };
                  const ubah = (patch: Partial<typeof l>) =>
                    setLaporanBaris((s) => ({ ...s, [it.id]: { ...l, ...patch } }));
                  const kurang =
                    l.bisaDisiapkan !== '' && Number.isFinite(Number(l.bisaDisiapkan))
                      ? Math.max(0, it.qty - Number(l.bisaDisiapkan))
                      : null;
                  return (
                    <div key={it.id} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{it.nama}</p>
                          <p className="text-xs text-muted-foreground">
                            {it.kodeBarang} - diminta {it.qty} {it.satuan}
                          </p>
                        </div>
                        {kurang !== null && kurang > 0 && (
                          <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning">
                            kurang {kurang}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <Input
                          value={l.stokTersedia}
                          onChange={(e) => ubah({ stokTersedia: e.target.value })}
                          placeholder="Stok tersedia"
                          inputMode="decimal"
                          className="h-8"
                        />
                        <Input
                          value={l.bisaDisiapkan}
                          onChange={(e) => ubah({ bisaDisiapkan: e.target.value })}
                          placeholder="Bisa disiapkan"
                          inputMode="decimal"
                          className="h-8"
                        />
                        <Input
                          value={l.catatan}
                          onChange={(e) => ubah({ catatan: e.target.value })}
                          placeholder="Catatan (opsional)"
                          className="h-8"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <Button size="sm" disabled={sedangProses.has('lapor')} onClick={() => void aksiSimpanLaporan()}>
                <Icon name="clipboard-check" size={14} className="mr-1.5" />
                Simpan Laporan Stok
              </Button>
            </div>
          )}

          {data.order.status === 'STOCK_CHECK' && bolehReview && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="list-check" size={16} />
                <p className="text-sm font-semibold">Keputusan admin</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Putuskan SETIAP baris setelah laporan stok picker lengkap. Revisi qty tidak boleh
                melebihi jumlah yang bisa disiapkan picker. Setelah tersimpan, order masuk tahap
                review dan cabang harus menyetujui revisinya.
              </p>

              <div className="space-y-2">
                {data.item.map((it) => {
                  const l = data.laporan.find((x) => x.orderItemId === it.id);
                  const r = reviewBaris[it.id] || { aksi: 'SETUJUI_QTY', qtyBaru: '', alasan: '' };
                  const ubah = (patch: Partial<typeof r>) =>
                    setReviewBaris((s) => ({ ...s, [it.id]: { ...r, ...patch } }));
                  return (
                    <div key={it.id} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{it.nama}</p>
                          <p className="text-xs text-muted-foreground">
                            {it.kodeBarang} - diminta {it.qty} {it.satuan}
                            {l && l.bisaDisiapkan !== null ? ' - bisa disiapkan ' + l.bisaDisiapkan : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {(['SETUJUI_QTY', 'REVISI_QTY', 'HAPUS'] as const).map((a) => (
                            <Button
                              key={a}
                              size="sm"
                              variant={r.aksi === a ? 'default' : 'outline'}
                              onClick={() => ubah({ aksi: a })}
                            >
                              {a === 'SETUJUI_QTY' ? 'Setujui' : a === 'REVISI_QTY' ? 'Revisi Qty' : 'Hapus'}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {r.aksi !== 'SETUJUI_QTY' && (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {r.aksi === 'REVISI_QTY' && (
                            <Input
                              value={r.qtyBaru}
                              onChange={(e) => ubah({ qtyBaru: e.target.value })}
                              placeholder={'Qty baru (maks ' + (l?.bisaDisiapkan ?? '-') + ')'}
                              inputMode="decimal"
                              className="h-8"
                            />
                          )}
                          <Input
                            value={r.alasan}
                            onChange={(e) => ubah({ alasan: e.target.value })}
                            placeholder={r.aksi === 'HAPUS' ? 'Alasan penghapusan (wajib)' : 'Alasan revisi'}
                            className="h-8"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <Button size="sm" disabled={sedangProses.has('review')} onClick={() => void aksiReview()}>
                <Icon name="list-check" size={14} className="mr-1.5" />
                Simpan Keputusan
              </Button>
            </div>
          )}

          {data.order.status === 'ISSUED' && bolehCek && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="clipboard-check" size={16} />
                <p className="text-sm font-semibold">Pemeriksaan checker</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Bandingkan fisik barang dengan SURAT JALAN cetak
                {nomorLembarPeriksa ? ' (' + nomorLembarPeriksa + ')' : ''}. Setiap baris di kertas
                itu wajib diperiksa.
              </p>

              {/* Pemilih lembar: satu kertas diperiksa sekaligus. Tanpa pemilih,
                  checker tidak bisa kembali ke kertas yang tertinggal, dan
                  kertas yang belum diperiksa tidak pernah bisa diselesaikan. */}
              {lembarAktif(data.lembar).length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {lembarAktif(data.lembar).map((l) => (
                    <Button
                      key={l.id}
                      size="sm"
                      variant={lembarPeriksa && lembarPeriksa.id === l.id ? 'default' : 'outline'}
                      onClick={() => setLembarDipilih(l.id)}
                    >
                      Lembar {l.urutan}
                      {l.lengkapDiperiksa ? ' (selesai)' : ''}
                    </Button>
                  ))}
                </div>
              )}

              {!lembarPeriksa ? (
                <p className="rounded-lg border border-success/30 bg-success/5 p-2 text-xs text-success">
                  Semua lembar sudah diperiksa.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {lembarPeriksa.item.map((li) => {
                      const it = data.item.find((x) => x.id === li.orderItemId);
                      if (!it) return null;
                      const c = cekBaris[it.id] || {
                        hasil: 'SESUAI',
                        qtyNyata: '',
                        catatan: '',
                        fotoKey: '',
                      };
                      const ubah = (patch: Partial<typeof c>) =>
                        setCekBaris((s) => ({ ...s, [it.id]: { ...c, ...patch } }));
                      return (
                        <div key={it.id} className="rounded-lg border border-border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{it.nama}</p>
                              <p className="text-xs text-muted-foreground">
                                {it.kodeBarang} - surat {it.qty} {it.satuan}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(['SESUAI', 'KURANG_LEBIH', 'SALAH_BARANG'] as const).map((h) => (
                                <Button
                                  key={h}
                                  size="sm"
                                  variant={c.hasil === h ? 'default' : 'outline'}
                                  onClick={() => ubah({ hasil: h })}
                                >
                                  {LABEL_HASIL[h]}
                                </Button>
                              ))}
                            </div>
                          </div>

                          {c.hasil === 'KURANG_LEBIH' && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Input
                                value={c.qtyNyata}
                                onChange={(e) => ubah({ qtyNyata: e.target.value })}
                                placeholder="Jumlah nyata"
                                inputMode="decimal"
                                className="h-8 w-32"
                              />
                              {c.qtyNyata !== '' && Number.isFinite(Number(c.qtyNyata)) && (
                                <span className="text-xs text-muted-foreground">
                                  selisih {formatSelisih(Number(c.qtyNyata) - it.qty)}
                                </span>
                              )}
                            </div>
                          )}

                          {c.hasil === 'SALAH_BARANG' && (
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <Input
                                value={c.catatan}
                                onChange={(e) => ubah({ catatan: e.target.value })}
                                placeholder="Barang apa yang sebenarnya ada"
                                className="h-8"
                              />
                              {/*
                                Foto diambil lewat kamera, BUKAN diketik manual.
                                Sebelumnya kolom ini meminta petugas mengetik kunci
                                R2 dengan tangan - mustahil dilakukan di gudang, dan
                                salah ketik satu huruf membuat pemeriksaan ditolak
                                server tanpa penjelasan.
                              */}
                              <label
                                className={cn(
                                  'flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs',
                                  c.fotoKey
                                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600'
                                    : 'border-border text-muted-foreground hover:bg-muted',
                                )}
                              >
                                <Icon name={c.fotoKey ? 'check-circle' : 'camera'} size={13} />
                                {c.fotoKey ? 'Foto barang tersimpan' : 'Ambil foto barang'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void unggahFotoBaris(it.id, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <Button size="sm" disabled={sedangProses.has('cek')} onClick={() => void aksiCek()}>
                    <Icon name="clipboard-check" size={14} className="mr-1.5" />
                    Simpan Hasil Pemeriksaan Lembar {lembarPeriksa.urutan}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* ── Bukti muat + keberangkatan (CHECKED -> SHIPPED) ────────── */}
          {(data.order.status === 'PREPARED' ||
            data.order.status === 'ISSUED' ||
            data.order.status === 'REVISI_DOKUMEN' ||
            data.order.status === 'CHECKED') && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="truck-side" size={16} />
                <p className="text-sm font-semibold">Bukti muat dan keberangkatan</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Empat foto wajib diambil sebelum truk boleh berangkat: supir, kendaraan, isi
                sebelum bongkar, dan sesudah bongkar. Foto yang sama diambil ulang akan menggantikan
                yang lama.
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { jenis: 'SUPIR', label: 'Foto supir' },
                  { jenis: 'MOBIL', label: 'Foto kendaraan' },
                  { jenis: 'SEBELUM_BONGKAR', label: 'Sebelum bongkar' },
                  { jenis: 'SESUDAH_BONGKAR', label: 'Sesudah bongkar' },
                ].map((f) => {
                  const ada = data.foto.some((x) => x.jenis === f.jenis);
                  return (
                    <label
                      key={f.jenis}
                      className={cn(
                        'flex h-9 items-center justify-center gap-1.5 rounded-md border px-2 text-xs',
                        ada
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600'
                          : 'border-border text-muted-foreground',
                        bolehFotoTruk ? 'cursor-pointer hover:bg-muted' : 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <Icon name={ada ? 'check-circle' : 'camera'} size={13} />
                      {ada ? f.label + ' ada' : f.label}
                      {bolehFotoTruk && (
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const berkas = e.target.files?.[0];
                            if (berkas) void unggahFotoTruk(f.jenis, berkas);
                            e.target.value = '';
                          }}
                        />
                      )}
                    </label>
                  );
                })}
              </div>

              {bolehBerangkat && (
                <Button
                  size="sm"
                  disabled={sedangProses.has('berangkat')}
                  onClick={() => void aksiBerangkat()}
                >
                  <Icon name="ship" size={14} className="mr-1.5" />
                  Catat Keberangkatan
                </Button>
              )}
            </div>
          )}

          {/* ── Selisih penerimaan: keputusan admin ──────────────────── */}
          {data.cekPenerima.some((c) => c.hasil !== 'SESUAI') && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="triangle-warning" size={16} className="text-danger" />
                <p className="text-sm font-semibold">Selisih penerimaan cabang</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Barang sudah berpindah tangan, jadi selisihnya tidak bisa dibereskan dengan
                revisi dokumen. Admin memutuskan tiap temuan: ditagihkan ke ekspedisi, diganti,
                atau diretur. Order tidak bisa diselesaikan selama masih ada yang belum diputuskan.
              </p>

              {selisihTerbuka.length === 0 ? (
                <p className="rounded-lg border border-success/30 bg-success/5 p-2 text-xs text-success">
                  Semua selisih penerimaan sudah diputuskan.
                </p>
              ) : (
                <div className="space-y-2">
                  {selisihTerbuka.map((c) => {
                    const pilih = selisihBaris[c.id] || { keputusan: 'TAGIH', alasan: '' };
                    const ubah = (patch: Partial<typeof pilih>) =>
                      setSelisihBaris((s) => ({ ...s, [c.id]: { ...pilih, ...patch } }));
                    return (
                      <div key={c.id} className="rounded-lg border border-danger/30 bg-danger/5 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{c.nama}</p>
                            <p className="text-xs text-muted-foreground">
                              {LABEL_HASIL[c.hasil] || c.hasil} - surat {c.qtySurat ?? '-'} - nyata{' '}
                              {c.qtyNyata ?? '-'} - selisih {formatSelisih(c.selisih)}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(['TAGIH', 'GANTI', 'RETUR'] as const).map((k) => (
                              <Button
                                key={k}
                                size="sm"
                                variant={pilih.keputusan === k ? 'default' : 'outline'}
                                onClick={() => ubah({ keputusan: k })}
                              >
                                {LABEL_KEPUTUSAN_SELISIH[k]}
                              </Button>
                            ))}
                          </div>
                        </div>
                        {c.catatan && (
                          <p className="mt-2 rounded bg-background/60 px-2 py-1 text-xs">
                            Catatan cabang: {c.catatan}
                          </p>
                        )}
                        {bolehTerbitkan && (
                          <div className="mt-2 flex flex-wrap items-start gap-2">
                            <Input
                              value={pilih.alasan}
                              onChange={(e) => ubah({ alasan: e.target.value })}
                              placeholder="Alasan keputusan (wajib, minimal 10 karakter)"
                              className="h-8 flex-1"
                            />
                            <Button
                              size="sm"
                              disabled={sedangProses.has('selisih-' + c.id)}
                              onClick={() => void aksiPutuskanSelisih(c.id)}
                            >
                              <Icon name="check-circle" size={14} className="mr-1.5" />
                              Putuskan
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {selisihSelesai.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Sudah diputuskan ({selisihSelesai.length})
                  </p>
                  {selisihSelesai.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-2 text-xs"
                    >
                      <span className="min-w-0 truncate">
                        {c.nama} - {LABEL_HASIL[c.hasil] || c.hasil} - selisih{' '}
                        {formatSelisih(c.selisih)}
                      </span>
                      <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 font-semibold text-success">
                        {LABEL_KEPUTUSAN_SELISIH[c.keputusan] || c.keputusan}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Koreksi stok: cabang mengajukan, admin memutuskan ────── */}
          {(koreksiMenunggu.length > 0 ||
            koreksiLain.length > 0 ||
            (peran === 'cabang' && bolehKoreksiStok) ||
            bolehTerbitkan) && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="box" size={16} />
                <p className="text-sm font-semibold">Koreksi stok</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Stok adalah angka yang dipakai untuk membeli barang berikutnya. Karena itu koreksi
                TIDAK langsung mengubah stok: cabang mengajukan, admin memutuskan. Saat disetujui,
                yang diterapkan adalah SELISIH yang diajukan dihitung dari stok terkini.
              </p>

              {koreksiMenunggu.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-warning">
                    Menunggu keputusan ({koreksiMenunggu.length}) - stok BELUM berubah
                  </p>
                  {koreksiMenunggu.map((k) => (
                    <div key={k.id} className="rounded-lg border border-warning/30 bg-warning/5 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {k.kodeBarang} - {k.nama || 'tanpa nama'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Sebelum {k.stokSebelum ?? '-'} menjadi {k.stokSesudah ?? '-'} (selisih{' '}
                            {formatSelisih(k.selisih)}) - diajukan {k.diajukanOleh || '-'}
                          </p>
                        </div>
                        {bolehTerbitkan && (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              disabled={sedangProses.has('koreksi-' + k.id)}
                              onClick={() => void aksiPutuskanKoreksi(k.id, true)}
                            >
                              Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={sedangProses.has('koreksi-' + k.id)}
                              onClick={() => void aksiPutuskanKoreksi(k.id, false)}
                            >
                              Tolak
                            </Button>
                          </div>
                        )}
                      </div>
                      {k.alasan && (
                        <p className="mt-2 rounded bg-background/60 px-2 py-1 text-xs">
                          Alasan: {k.alasan}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {peran === 'cabang' && bolehKoreksiStok && (
                <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs font-semibold">Ajukan koreksi</p>
                  <p className="text-xs text-muted-foreground">
                    Isi angka stok yang SEHARUSNYA pada baris yang perlu dikoreksi. Baris yang
                    dibiarkan kosong tidak ikut diajukan.
                  </p>
                  {data.item.map((it) => {
                    if (it.sumberKatalog) return (
                      <p key={it.id} className="text-xs">{it.kodeBarang} - {it.nama}: koreksi stok di iPos {it.sumberKatalog === 'cp' ? 'Central Perabot' : 'toko'}.</p>
                    );
                    const k = koreksiBaris[it.id] || { stokSesudah: '', alasan: '' };
                    const ubah = (patch: Partial<typeof k>) =>
                      setKoreksiBaris((s) => ({ ...s, [it.id]: { ...k, ...patch } }));
                    return (
                      <div key={it.id} className="grid gap-2 sm:grid-cols-3">
                        <p className="self-center truncate text-xs">
                          {it.kodeBarang} - {it.nama}
                        </p>
                        <Input
                          value={k.stokSesudah}
                          onChange={(e) => ubah({ stokSesudah: e.target.value })}
                          placeholder="Stok sesudah"
                          inputMode="numeric"
                          className="h-8"
                        />
                        <Input
                          value={k.alasan}
                          onChange={(e) => ubah({ alasan: e.target.value })}
                          placeholder="Alasan (wajib bila diisi)"
                          className="h-8"
                        />
                      </div>
                    );
                  })}
                  {data.item.some(it => !it.sumberKatalog) && <Button
                    size="sm"
                    disabled={sedangProses.has('koreksi')}
                    onClick={() => void aksiAjukanKoreksi()}
                  >
                    <Icon name="pencil" size={14} className="mr-1.5" />
                    Ajukan Koreksi Stok
                  </Button>}
                </div>
              )}

              {koreksiLain.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Riwayat koreksi ({koreksiLain.length})
                  </p>
                  {koreksiLain.map((k) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-2 text-xs"
                    >
                      <span className="min-w-0 truncate">
                        {k.kodeBarang} - sebelum {k.stokSebelum ?? '-'} menjadi{' '}
                        {k.stokSesudah ?? '-'} (selisih {formatSelisih(k.selisih)})
                      </span>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 font-semibold',
                          WARNA_BADGE[WARNA_STATUS_KOREKSI[k.status] || 'muted'],
                        )}
                      >
                        {LABEL_STATUS_KOREKSI[k.status] || k.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Buka kembali: cabang mengajukan, admin memutuskan ────── */}
          {(bukaKembaliMenunggu.length > 0 || bukaKembaliLain.length > 0) && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <Icon name="refresh" size={16} />
                <p className="text-sm font-semibold">Buka kembali</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Order yang sudah selesai hanya bisa dibuka lewat pengajuan cabang yang disetujui
                admin. Dokumen lama tidak dihapus: ia ditandai batal dan digantikan revisi baru.
              </p>

              {bukaKembaliMenunggu.map((b) => (
                <div key={b.id} className="rounded-lg border border-warning/30 bg-warning/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Menunggu keputusan admin</p>
                      <p className="text-xs text-muted-foreground">
                        Diajukan {b.diajukanOleh || '-'}
                      </p>
                    </div>
                    {bolehTerbitkan && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          disabled={sedangProses.has('buka-kembali-' + b.id)}
                          onClick={() => void aksiPutuskanBukaKembali(b.id, true)}
                        >
                          Setujui
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sedangProses.has('buka-kembali-' + b.id)}
                          onClick={() => void aksiPutuskanBukaKembali(b.id, false)}
                        >
                          Tolak
                        </Button>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 rounded bg-background/60 px-2 py-1 text-xs">Alasan: {b.alasan}</p>
                </div>
              ))}

              {bukaKembaliLain.length > 0 && (
                <div className="space-y-1">
                  {bukaKembaliLain.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg border border-border bg-muted/30 p-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 truncate">{b.alasan}</span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 font-semibold',
                            b.status === 'DISETUJUI'
                              ? WARNA_BADGE.success
                              : WARNA_BADGE.danger,
                          )}
                        >
                          {b.status === 'DISETUJUI' ? 'Disetujui' : 'Ditolak'}
                        </span>
                      </div>
                      {b.catatanKeputusan && (
                        <p className="mt-1 text-muted-foreground">
                          Catatan admin: {b.catatanKeputusan}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Buka gembok darurat (admin) ─────────────────────────────────
          Syarat gembok dihitung SERVER (`data.gembok`). Panel ini hanya
          ditampilkan bila memang ada syarat yang belum terpenuhi - kalau
          semuanya sudah lolos, tidak ada yang perlu dibuka. Membuka gembok
          hanya melewati syaratnya, BUKAN urutan rantai, dan alasannya
          tercatat permanen. */}
      {bolehTerbitkan && data.gembok.syaratKurang.length > 0 && (
        <Card className="border-warning/40">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Icon name="lock" size={16} className="text-warning" />
              Buka gembok darurat
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Tahap berikutnya masih tertahan syarat di bawah ini. Buka gembok hanya untuk keadaan
              darurat: urutan rantai tetap tidak bisa dilompati, dan alasan Anda dicatat permanen di
              garis waktu serta tidak bisa dihapus.
            </p>

            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
              <p className="text-xs font-semibold text-warning">Syarat yang belum terpenuhi</p>
              <ul className="mt-1 list-inside list-disc space-y-1 text-xs text-muted-foreground">
                {data.gembok.syaratKurang.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>

            {!bukaGembok ? (
              <Button variant="outline" size="sm" onClick={() => setBukaGembok(true)}>
                <Icon name="lock" size={14} className="mr-1.5" />
                Buka gembok...
              </Button>
            ) : (
              <div className="space-y-2">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground">Tahap tujuan</span>
                    <select
                      value={formGembok.ke || data.gembok.berikutnya[0] || ''}
                      onChange={(e) => setFormGembok((f) => ({ ...f, ke: e.target.value }))}
                      className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
                    >
                      {data.gembok.berikutnya.map((s) => (
                        <option key={s} value={s}>
                          {LABEL_STATUS[s as StatusPengiriman] || s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground">Alasan (minimal 20 karakter)</span>
                    <Input
                      value={formGembok.alasan}
                      onChange={(e) => setFormGembok((f) => ({ ...f, alasan: e.target.value }))}
                      placeholder="Contoh: barang sudah dimuat, checker tidak tersedia"
                      className="h-8"
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={sedangProses.has('buka-gembok')}
                    onClick={() => void aksiBukaGembok()}
                  >
                    <Icon name="triangle-warning" size={14} className="mr-1.5" />
                    Ya, buka gembok
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setBukaGembok(false);
                      setFormGembok({ ke: '', alasan: '' });
                    }}
                  >
                    Batal
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-base">Surat Jalan</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {ringkasanLembar.jumlahAktif === 0
                ? 'Belum ada lembar yang berlaku.'
                : ringkasanLembar.jumlahAktif +
                  ' lembar berlaku' +
                  (ringkasanLembar.revisiMaks > 0
                    ? ' - ada kertas yang sudah terbit ulang'
                    : '')}
            </p>
          </div>
          {lembarBisaCetak.length > 0 && (
            <TombolCetak
              lembar={lembarBisaCetak}
              label={
                lembarBisaCetak.length > 1
                  ? 'Cetak ' + lembarBisaCetak.length + ' Surat Jalan'
                  : 'Cetak Surat Jalan'
              }
            />
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {kelompokLembar.length === 0 ? (
            <p className="text-sm text-muted-foreground">Dokumen belum pernah diterbitkan.</p>
          ) : (
            kelompokLembar.map((k) => {
              const aktif = k.versi.find((v) => v.status === 'AKTIF');
              const hilang = k.versi.find((v) => v.status === 'HILANG');
              const kepala = aktif || k.versi[0];
              return (
                <div
                  key={k.urutan}
                  className={cn(
                    'rounded-lg border p-3',
                    aktif ? 'border-brand/40 bg-brand/5' : 'border-border bg-muted/30',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">Lembar {k.urutan}</span>
                      {/* Label revisi HANYA muncul bila kertas ini benar-benar
                          terbit ulang. Kertas pertama bertuliskan "Revisi 0"
                          membuat cabang mengira ada dokumen lain yang dicari. */}
                      {labelRevisi(kepala.revisiKe) && (
                        <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning">
                          {labelRevisi(kepala.revisiKe)}
                        </span>
                      )}
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-xs font-semibold',
                          aktif
                            ? 'border-success/30 bg-success/10 text-success'
                            : 'border-border bg-muted text-muted-foreground',
                        )}
                      >
                        {aktif ? 'Berlaku' : kepala.status === 'HILANG' ? 'Hilang' : 'Batal'}
                      </span>
                      {aktif && aktif.cekChecker.some((c) => c.hasil !== 'SESUAI') && (
                        <span className="rounded-full border border-danger/30 bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                          {aktif.cekChecker.filter((c) => c.hasil !== 'SESUAI').length} temuan
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatWita(kepala.createdAt)} - {kepala.diterbitkanOleh || '-'}
                    </span>
                  </div>

                  <div className="mt-1 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                    <span>Nomor: {kepala.nomorSj || '-'}</span>
                    <span>
                      No transaksi: {kepala.nomorTransaksi || '-'} - {kepala.item.length} baris
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {/* Cetak hanya lembar yang BERLAKU. Mencetak kertas BATAL
                        berbahaya: kertasnya tampak sah padahal sudah digantikan,
                        dan checker bisa memeriksa terhadap nomor yang salah. */}
                    {aktif && <TombolCetak lembar={[buatLembarCetak(aktif)]} label="Cetak lembar ini" />}

                    {/* Terbitkan ulang HANYA kertas yang bermasalah (Opsi A2).
                        Kertas lain tetap berlaku dan tetap bisa dipakai menerima
                        barang, jadi tidak ada alasan mengganti semuanya. */}
                    {aktif &&
                      bolehTerbitkan &&
                      bolehTerbitkanLembar(data.order.status) &&
                      aktif.cekChecker.some((c) => c.hasil !== 'SESUAI') && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={sedangProses.has('terbitkan-lembar-' + aktif.id)}
                          onClick={() => void aksiTerbitkanLembar(aktif.id)}
                        >
                          <Icon name="refresh" size={14} className="mr-1.5" />
                          Terbitkan Ulang Lembar Ini
                        </Button>
                      )}

                    {/* QR hilang atau kedaluwarsa pada kertas ini. Tanpa tombol
                        ini, cabang tidak punya apa pun untuk dipindai. */}
                    {aktif &&
                      bolehTerbitkan &&
                      ['ISSUED', 'CHECKED', 'SHIPPED'].includes(data.order.status) &&
                      !aktif.qr && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={sedangProses.has('pulihkan-qr')}
                          onClick={() => void aksiPulihkanQr(aktif.id)}
                        >
                          <Icon name="refresh" size={14} className="mr-1.5" />
                          Pulihkan QR Lembar Ini
                        </Button>
                      )}

                    {/* Kertas hilang sesudah berangkat. Barangnya tidak pernah
                        sampai, jadi pemeriksaannya dicatat server sebagai temuan
                        agar order tidak bisa ditutup diam-diam. */}
                    {aktif &&
                      bolehTerbitkan &&
                      ['SHIPPED', 'RECEIVED', 'RECEIVED_ISSUE', 'COMPLETED'].includes(
                        data.order.status,
                      ) && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={sedangProses.has('lembar-hilang-' + aktif.id)}
                          onClick={() => void aksiTandaiLembarHilang(aktif.id)}
                        >
                          <Icon name="triangle-warning" size={14} className="mr-1.5" />
                          Tandai Lembar Hilang
                        </Button>
                      )}
                  </div>

                  {hilang && (
                    <p className="mt-2 rounded border border-danger/30 bg-danger/10 p-2 text-xs text-danger">
                      Lembar ini dinyatakan hilang. Barangnya tercatat sebagai temuan dan order tidak
                      bisa diselesaikan sebelum admin memutuskan.
                    </p>
                  )}

                  {/* Alasan batal juga tampil saat kertas ini TIDAK punya
                      pengganti (versi tunggal yang dibatalkan). Tanpa itu,
                      kartu hanya menulis "Batal" tanpa sebab - dan pertanyaan
                      "kenapa dokumen ini batal" tidak terjawab di layar mana pun. */}
                  {kepala.status === 'BATAL' && k.versi.length === 1 && (
                    <p className="mt-2 rounded border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
                      Dibatalkan {kepala.dibatalkanOleh ? 'oleh ' + kepala.dibatalkanOleh : ''}
                      {kepala.dibatalkanAt ? ' pada ' + formatWita(kepala.dibatalkanAt) : ''}:{' '}
                      {kepala.alasanBatal || 'tanpa alasan tercatat'}
                    </p>
                  )}

                  {/* Versi lama TIDAK disembunyikan: dialah yang menjelaskan
                      mengapa kertas berikutnya ada. */}
                  {k.versi.length > 1 && (
                    <ul className="mt-2 space-y-1 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                      {k.versi.map((v) => (
                        <li key={v.id} className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">{v.nomorSj || '-'}</span>
                          <span>
                            {labelRevisi(v.revisiKe) || 'Terbitan pertama'} - {v.status}
                          </span>
                          {v.status === 'BATAL' && (
                            <span className="text-warning">
                              dibatalkan
                              {v.dibatalkanOleh ? ' oleh ' + v.dibatalkanOleh : ''}
                              {v.dibatalkanAt ? ' pada ' + formatWita(v.dibatalkanAt) : ''}:{' '}
                              {v.alasanBatal || 'tanpa alasan tercatat'}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {aktif && aktif.cekChecker.length > 0 && (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-muted-foreground">
                            <th className="py-1 pr-2 font-medium">Barang</th>
                            <th className="py-1 pr-2 font-medium">Hasil</th>
                            <th className="py-1 pr-2 font-medium">Surat</th>
                            <th className="py-1 pr-2 font-medium">Nyata</th>
                            <th className="py-1 pr-2 font-medium">Selisih</th>
                            <th className="py-1 font-medium">Catatan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {aktif.cekChecker.map((c) => (
                            <tr key={c.id} className="border-t border-border/60">
                              <td className="py-1 pr-2">{c.nama}</td>
                              <td
                                className={cn(
                                  'py-1 pr-2 font-medium',
                                  c.hasil === 'SESUAI' ? 'text-success' : 'text-danger',
                                )}
                              >
                                {LABEL_HASIL[c.hasil] || c.hasil}
                              </td>
                              <td className="py-1 pr-2">{c.qtySurat ?? '-'}</td>
                              <td className="py-1 pr-2">{c.qtyNyata ?? '-'}</td>
                              <td className="py-1 pr-2">
                                {c.selisih === null ? '-' : formatSelisih(c.selisih)}
                              </td>
                              <td className="py-1">{c.catatan || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* ── Barang ─────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Barang ({data.item.length} baris)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2 font-medium">Kode</th>
                <th className="py-1 pr-2 font-medium">Nama</th>
                <th className="py-1 pr-2 font-medium">Qty</th>
                <th className="py-1 pr-2 font-medium">Harga</th>
                <th className="py-1 pr-2 font-medium">Subtotal</th>
                <th className="py-1 font-medium">Laporan Picker</th>
              </tr>
            </thead>
            <tbody>
              {data.item.map((it) => {
                const l = data.laporan.find((x) => x.orderItemId === it.id);
                return (
                  <tr key={it.id} className="border-t border-border/60">
                    <td className="py-1.5 pr-2 font-mono text-xs">{it.kodeBarang}</td>
                    <td className="py-1.5 pr-2">
                      {it.nama}
                      {it.originalQty !== null && it.originalQty !== it.qty && (
                        <span className="ml-1 text-xs text-warning">
                          (awal {it.originalQty}, direvisi)
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2">
                      {it.qty} {it.satuan}
                    </td>
                     <td className="py-1.5 pr-2">{formatHargaOrder(it.harga)}</td>
                     <td className="py-1.5 pr-2">{formatHargaOrder(it.subtotal)}</td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {l
                        ? [
                            l.bisaDisiapkan !== null ? 'siap ' + l.bisaDisiapkan : '',
                            l.kurang !== null && Number(l.kurang) > 0 ? 'kurang ' + l.kurang : '',
                            l.keputusan ? 'keputusan ' + l.keputusan : '',
                          ]
                            .filter(Boolean)
                            .join(' - ') || '-'
                        : 'belum dilapor'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* ── Data truk ──────────────────────────────────────────────── */}
      {data.pengiriman && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Data Truk</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Truk</p>
              <p>{data.pengiriman.truk || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Plat</p>
              <p>{data.pengiriman.plat || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Supir</p>
              <p>{data.pengiriman.supir || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Jumlah koli</p>
              <p>{data.pengiriman.jumlahKoli ?? '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Checker</p>
              <p>{data.pengiriman.checker || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Penerima</p>
              <p>{data.pengiriman.penerima || '-'}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Garis waktu ────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Garis Waktu</CardTitle>
        </CardHeader>
        <CardContent>
          {data.timeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada kejadian.</p>
          ) : (
            <ol className="space-y-2">
              {data.timeline.map((k) => (
                <li key={k.id} className="flex gap-3 border-l-2 border-border pl-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{k.ringkas || k.jenis}</span>
                      {k.jenis === 'GEMBOK_DIBUKA' && (
                        <span className="rounded-full border border-danger/30 bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                          Gembok dibuka darurat
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatWita(k.createdAt)} - {k.oleh || '-'}
                      {k.peran ? ' (' + k.peran + ')' : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {dialog}
    </div>
  );
}
