// Halaman picker: verifikasi stok barang sebelum pesanan diproses admin.
//
// Dua hal yang membuat halaman ini berbeda dari tiga halaman sebelumnya:
//
// 1. Sumber datanya aksi Worker `getOrders`, yang memakai bentuk kunci HURUF
//    BESAR (`ORDER_ID`, `ID_CABANG`, `STATUS`, `TANGGAL_ORDER`, `DETAIL`,
//    `STOK_PICKER`). Itu BUKAN bentuk `getPengiriman` (`id`, `cabangId`,
//    `status`) yang dipakai `Pengiriman.tsx`, jadi daftar di sini memakai kunci
//    cache TERSENDIRI (`KUNCI.pickerDaftar`). Berbagi kunci dengan halaman
//    pengiriman berarti salah satu halaman membaca bentuk milik halaman lain.
// 2. Isian laporan stok (`pickerData`, `pickerNote`) sudah disimpan di
//    `localStorage` lewat `loadPickerData`/`savePickerData` dan bertahan lintas
//    muat ulang. Mekanisme itu TIDAK diubah di sini: isian picker sudah aman
//    sebelum halaman ini memakai cache.
//
// Yang diperbaiki di sini adalah POLANYA: daftar dibaca lewat `useResource`
// sehingga penyegaran tidak pernah mengosongkan layar, laporan dikirim lewat
// `jalankanAksi` sehingga klik ganda tertahan di satu tempat, dan aturan yang
// mudah salah (penyaringan, pengurutan, kelengkapan laporan, tampilan status)
// dipindah ke `src/lib/picker.ts` supaya bisa diuji tanpa peramban.
import { Icon } from '../components/ui/icon';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { toastError, toastSuccess } from '@/lib/toast';

import { orders as ordersApi, callApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useCabangMap, cabangById } from '@/lib/cabang-store';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import { type Order } from '@/lib/config';
import {
  angkaStatistikSiap,
  bolehEditStok,
  bolehUbahBaris,
  catatanPicker,
  detailOrder,
  gerbangLapor,
  hitungBarisPicker,
  hitungPerToko,
  hitungStatistik,
  keadaanDaftarPicker,
  kunciAksiLapor,
  kunciItemPicker,
  laporanSudahAda,
  perluSegarkanCabang,
  persenTerisi,
  pesanKosong,
  petakanHasilPicker,
  rencanaSinkron,
  rentangCepat,
  saringCabang,
  saringDaftar,
  statusOrder,
  susunPermintaanLaporan,
  tampilanStatus,
  tentukanCabangIzin,
  tombolLaporTerkunci,
  urutkanTerbaru,
  warnaProgres,
  type PickerItemData,
  type RiwayatPicker,
} from '@/lib/picker';
import { cn, formatWita, displayKode } from '@/lib/utils';
import { useDialog } from '@/lib/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

const PICKER_DATA_KEY = 'gudanghub_picker_data';

function loadPickerData(): Record<string, PickerItemData> {
  try {
    const raw = localStorage.getItem(PICKER_DATA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PickerItemData>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

function padZ(n: number): string {
  return String(n).padStart(2, '0');
}

export default function Picker() {
  const { session } = useAuth();
  const { confirm, dialog } = useDialog();
  const cabangMap = useCabangMap();

  const [filter, setFilter] = useState('ALL');
  const [filterToko, setFilterToko] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterQuick, setFilterQuick] = useState('month');
  const [pickerData, setPickerData] = useState<Record<string, PickerItemData>>(() => loadPickerData());
  const [pickerNote, setPickerNote] = useState<Record<string, string>>({});
  // Penanda aksi yang sedang berjalan, sebagai HIMPUNAN bukan satu nilai.
  //
  // Satu slot dulu dipakai di sini, dan itu salah: setiap kartu punya tombol
  // lapor sendiri, jadi dua laporan bisa berjalan bersamaan. Dengan satu slot,
  // laporan pertama yang selesai mengosongkan slot dan menyalakan kembali
  // tombol laporan kedua yang permintaannya MASIH berjalan - klik berikutnya
  // lalu ditolak 409 oleh server.
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());
  const pickerDataRef = useRef(pickerData);
  pickerDataRef.current = pickerData;

  // Daftar cabang izin diputuskan `tentukanCabangIzin` (fungsi murni, teruji).
  // Sebelumnya "kosong berarti semua cabang", sehingga picker yang `idCabang`-nya
  // kosong melihat order SELURUH cabang tanpa satu pun galat muncul.
  const assignedCabang = useMemo(
    () => tentukanCabangIzin(session, Object.keys(cabangMap)),
    [session, cabangMap],
  );

  const savePickerData = useCallback((data: Record<string, PickerItemData>) => {
    setPickerData(data);
    try {
      localStorage.setItem(PICKER_DATA_KEY, JSON.stringify(data));
    } catch {
      /* storage penuh */
    }
  }, []);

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

  // Daftar order picker. Kunci cache-nya TERPISAH dari daftar pengiriman -
  // bentuk data kedua aksi Worker itu berbeda (lihat kepala berkas).
  //
  // Penyaringan cabang dan penanganan galat diputuskan `petakanHasilPicker`
  // (fungsi murni, teruji). Penyaringan itu BATAS KEAMANAN: daftar izin kosong
  // harus menghasilkan daftar kosong, bukan seluruh order - dan mutan yang
  // melewatinya dulu lolos semua tes karena tesnya hanya mencari teks.
  const { data: semuaOrder, memuat, menyegarkan, galat, segarkan } = useResource<Order[]>(
    KUNCI.pickerDaftar,
    async () => {
      const r = await ordersApi.getAll({ cache: false });
      return petakanHasilPicker(r, assignedCabang);
    },
    { awal: [] },
  );

  // `assignedCabang` berasal dari sesi (`session`, stabil selama halaman hidup -
  // ia hanya berubah saat login/logout, dan logout memuat ulang halaman) dan
  // dari `cabangMap`, yang bisa berubah SEKALI setelah `getCabang` menjawab:
  // nilai awalnya konstanta `CABANG`, lalu ditimpa hasil API. Karena `ambil`
  // disimpan di ref oleh `useResource`, perubahan itu TIDAK memicu muat ulang
  // dengan sendirinya. Efek di bawah menutup celah itu: saat daftar cabang
  // berubah, daftar order diambil ulang supaya cabang yang baru muncul tidak
  // hilang dari layar admin.
  const kunciCabang = assignedCabang.join(',');
  const kunciCabangRef = useRef(kunciCabang);
  useEffect(() => {
    if (!perluSegarkanCabang(kunciCabangRef.current, kunciCabang)) return;
    kunciCabangRef.current = kunciCabang;
    void segarkan(true);
  }, [kunciCabang, segarkan]);

  // Penyaringan cabang diterapkan DUA kali dengan sengaja: sekali di `ambil`
  // (supaya cache berisi data yang sudah tersaring) dan sekali di sini. Yang
  // kedua bukan kemubaziran - ia membuat batas keamanan ini tidak bergantung
  // pada efek yang sudah berjalan. Data cache bisa berasal dari kunjungan
  // sebelumnya, dari halaman lain, atau dari `awal`; tanpa penyaringan saat
  // render, satu cache berisi order cabang lain akan tampil utuh.
  const allOrders = useMemo(
    () => urutkanTerbaru(saringCabang(semuaOrder ?? [], assignedCabang)),
    [semuaOrder, assignedCabang],
  );

  const applyQuickDate = useCallback((jenis: string) => {
    const { dari, sampai } = rentangCepat(jenis);
    setFilterDateFrom(dari);
    setFilterDateTo(sampai);
    setFilterQuick(jenis);
  }, []);

  useEffect(() => {
    applyQuickDate(filterQuick || 'month');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(
    () =>
      saringDaftar(allOrders, {
        status: filter,
        toko: filterToko,
        dari: filterDateFrom,
        sampai: filterDateTo,
      }),
    [allOrders, filter, filterToko, filterDateFrom, filterDateTo],
  );

  const stats = useMemo(() => hitungStatistik(filtered), [filtered]);
  const tokoCounts = useMemo(() => hitungPerToko(allOrders), [allOrders]);

  // Hitungan per baris barang, dihitung SEKALI per render untuk seluruh daftar.
  // Dipakai bersama oleh tampilan dan oleh penyalinan nilai server, sehingga
  // keduanya tidak mungkin memakai aturan yang berbeda.
  const barisTampil = useMemo(() => {
    const peta: Record<string, ReturnType<typeof hitungBarisPicker>[]> = {};
    for (const order of filtered) {
      const orderId = String(order.ORDER_ID);
      peta[orderId] = detailOrder(order).map((item, idx) =>
        hitungBarisPicker(item, pickerData[kunciItemPicker(orderId, idx)]),
      );
    }
    return peta;
  }, [filtered, pickerData]);

  // Salin nilai `STOK_PICKER` dari server ke penyimpanan lokal SEKALI, untuk
  // baris yang belum pernah disentuh picker. Dulu penulisan ini terjadi di
  // tengah render; sekarang di efek supaya render tetap murni. Penjagaan
  // "hanya bila belum disentuh dan lokalnya masih kosong" ada di
  // `hitungBarisPicker`, jadi efek ini tidak pernah menimpa ketikan.
  //
  // Penggabungannya lewat `rencanaSinkron` (fungsi murni, teruji), yang di
  // dalamnya memanggil `gabungSinkronPicker`: isian yang SUDAH ADA digabung,
  // bukan diganti. Mengganti seluruh peta akan menghapus setiap ketikan yang
  // belum dikirim begitu satu baris disalin.
  useEffect(() => {
    const hasil: Record<string, ReturnType<typeof hitungBarisPicker>[]> = {};
    for (const order of filtered) {
      hasil[String(order.ORDER_ID)] = barisTampil[String(order.ORDER_ID)] || [];
    }
    const rencana = rencanaSinkron(pickerDataRef.current, hasil);
    if (!rencana.perluTulis) return;
    savePickerData(rencana.data);
  }, [filtered, barisTampil, savePickerData]);

  const setItemValue = useCallback(
    (orderId: string, idx: number, value: string) => {
      const key = kunciItemPicker(orderId, idx);
      const data = pickerDataRef.current[key] || { value: '', locked: false, history: [] };
      const now = new Date();
      const timeStr = `${padZ(now.getHours())}:${padZ(now.getMinutes())}:${padZ(now.getSeconds())}`;
      const dateStr = `${padZ(now.getDate())}/${padZ(now.getMonth() + 1)}`;
      const action = data.history.length === 0 ? 'Diisi pertama' : `Diedit ke-${data.history.length}`;
      const next = {
        ...pickerDataRef.current,
        [key]: {
          value,
          locked: true,
          touched: true,
          history: [...data.history, { value, time: `${dateStr} ${timeStr}`, action }],
        },
      };
      savePickerData(next);
    },
    [savePickerData],
  );

  const unlockItem = useCallback(
    (orderId: string, idx: number) => {
      const key = kunciItemPicker(orderId, idx);
      const data = pickerDataRef.current[key];
      if (!data) return;
      savePickerData({ ...pickerDataRef.current, [key]: { ...data, locked: false } });
    },
    [savePickerData],
  );

  // Isi kolom saat picker mengetik. Entri dibuat di sini bila belum ada:
  // versi sebelumnya mengandalkan pembuatan entri saat render, sehingga
  // ketikan pertama pada barang yang belum pernah diisi bisa hilang tanpa
  // jejak apa pun.
  const ubahNilai = useCallback(
    (orderId: string, idx: number, value: string) => {
      const key = kunciItemPicker(orderId, idx);
      const data = pickerDataRef.current[key] || { value: '', locked: false, history: [] };
      savePickerData({
        ...pickerDataRef.current,
        [key]: { ...data, value, touched: true },
      });
    },
    [savePickerData],
  );

  const getPickerNote = useCallback((order: Order): string => catatanPicker(detailOrder(order)), []);

  const submitPicked = async (order: Order) => {
    const orderId = String(order.ORDER_ID);
    const details = detailOrder(order);
    // Gerbang tunggal: `gerbangLapor` membungkus `periksaSiapLapor`, sehingga
    // laporan parsial tidak bisa lolos lewat jalur lain di halaman ini.
    const gerbang = gerbangLapor(orderId, details, pickerDataRef.current);

    if (!gerbang.bolehKirim) {
      toast.warning(gerbang.pesan, { duration: 5000 });
      return;
    }

    const status = statusOrder(order);
    const isResubmit = laporanSudahAda(status);
    const pickerNoteText = pickerNote[orderId] ?? getPickerNote(order);
    // Bentuk permintaan dirakit fungsi murni supaya mutan yang mengirim
    // `stokData` kosong atau menukar nama pengguna tertangkap tes.
    const permintaan = susunPermintaanLaporan(
      orderId,
      details,
      pickerDataRef.current,
      session,
      pickerNoteText,
    );

    const ok = await confirm({
      icon: isResubmit ? 'refresh' : 'clipboard-list',
      title: isResubmit ? 'Perbarui Laporan Stok?' : 'Kirim Laporan Stok?',
      message: `Order ${orderId}\n\n${gerbang.filledCount} dari ${gerbang.total} item sudah diisi.\n\n${
        isResubmit
          ? 'Laporan akan diperbarui dan tetap menunggu review Admin.'
          : 'Status akan berubah menjadi STOCK_CHECK dan Admin akan meninjau.'
      }`,
      okText: isResubmit ? 'Ya, Perbarui' : 'Ya, Kirim',
    });
    if (!ok) return;

    // SATU jalur dengan layar admin: `pickerVerify` meneruskan ke
    // laporan_picker. Dulu layar ini menulis status PICKED yang tidak pernah
    // dibaca layar admin, dan status itu tidak boleh ditulis lagi.
    //
    // Status TIDAK ditambal: `pickerVerify` menulis lewat jalur laporan picker
    // dan status yang dihasilkan bergantung pada keadaan order di server.
    // Menebak STOCK_CHECK di sini berarti menampilkan status yang mungkin sudah
    // berbeda. Penyegaran sesudah sukses mengisi status sebenarnya tanpa
    // mengosongkan daftar.
    const r = await jalankanAksi(
      kunciAksiLapor(orderId),
      async () => {
        // Objek permintaan dikirim UTUH, bukan disalin field per field. Salinan
        // per field adalah kelas cacat yang sudah pernah terjadi: satu field
        // yang tertukar atau dikosongkan tidak menimbulkan galat apa pun, dan
        // server tetap menerimanya sebagai laporan sah.
        const hasil = await callApi(
          'pickerVerify',
          { ...permintaan },
          { dedupe: false, timeout: 30000 },
        );
        return { ...hasil, status: hasil.status === 'ok' ? ('ok' as const) : ('error' as const) };
      },
      {
        sukses: isResubmit ? 'Laporan stok diperbarui!' : 'Laporan stok terkirim ke Admin!',
      },
      efek,
    );
    if (!r) return;
    await segarkan(true);
  };

  const emptyMsg = useMemo(() => {
    const tokoInfo = filterToko ? cabangById(cabangMap, filterToko) : undefined;
    return pesanKosong({
      status: filter,
      tokoNama: tokoInfo ? tokoInfo.nama : filterToko,
      adaTanggal: Boolean(filterDateFrom || filterDateTo),
    });
  }, [filter, filterToko, filterDateFrom, filterDateTo, cabangMap]);

  // Seluruh keputusan "apa yang tampil" diambil dari satu fungsi murni di
  // `src/lib/picker.ts`. Cabang bertingkat di JSX tidak bisa diuji tanpa
  // peramban, dan urutannya mudah tertukar tanpa satu pun galat muncul.
  const keadaanDaftar = keadaanDaftarPicker({
    memuat,
    galat,
    jumlahTampil: filtered.length,
    jumlahSemua: allOrders.length,
  });
  const angkaSiap = angkaStatistikSiap({ memuat, galat, jumlahSemua: allOrders.length });

  const kosongDanMemuat = !angkaSiap;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Picker</h1>
          <p className="text-sm text-muted-foreground">
            {session?.nama || session?.username} · Verifikasi stok barang sebelum pesanan diproses admin.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void segarkan()} disabled={menyegarkan}>
          <Icon name="refresh" size={16} className={cn('mr-1.5', menyegarkan && 'animate-spin')} />
          Muat Ulang
        </Button>
      </div>

      {/* Galat saat data SUDAH tampil. Isian picker tetap di layar: satu
          permintaan gagal bukan alasan membuang laporan yang belum dikirim. */}
      {galat && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
          <Icon name="triangle-warning" size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">{galat}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={menyegarkan}
            onClick={() => void segarkan(true)}
          >
            <Icon name="refresh" size={14} className={cn('mr-1.5', menyegarkan && 'animate-spin')} />
            Coba Lagi
          </Button>
        </div>
      )}

      {/* STATS */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['Menunggu', stats.pending, 'text-warning', 'clock'],
            ['Sudah Dicek', stats.picked, 'text-info', 'check-double'],
            ['Disetujui', stats.approved, 'text-success', 'check-circle'],
            ['Total', stats.total, 'text-foreground', 'package'],
          ] as const
        ).map(([label, value, color, name]) => (
          <Card key={label}>
            <CardContent className="p-3">
              <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Icon name={name} size={12} /> {label}
              </div>
              <div className={cn('mt-1 text-2xl font-bold', color)}>
                {kosongDanMemuat ? '-' : value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* FILTER TOKO */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs font-semibold">
          <Icon name="shop" size={14} /> Toko:
        </span>
        <select
          value={filterToko}
          onChange={(e) => setFilterToko(e.target.value)}
          className="h-9 min-w-52 flex-1 rounded-md border border-input bg-background px-3 text-sm sm:flex-none"
        >
          <option value="">
            Semua Toko ({assignedCabang.length} cabang, {allOrders.length} order)
          </option>
          {assignedCabang.map((cabangId) => {
            const info = cabangById(cabangMap, cabangId) || { nama: cabangId };
            return (
              <option key={cabangId} value={cabangId}>
                {cabangId} — {info.nama} ({tokoCounts[cabangId] || 0} order)
              </option>
            );
          })}
        </select>
      </div>

      {/* FILTER TANGGAL */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex w-full items-center gap-1 text-xs font-semibold sm:w-auto">
          <Icon name="calendar" size={14} /> Tanggal:
        </span>
        <Input
          type="date"
          value={filterDateFrom}
          onChange={(e) => {
            setFilterDateFrom(e.target.value);
            setFilterQuick('');
          }}
          className="h-8 w-36 flex-1 text-xs dark:[color-scheme:dark] sm:flex-none"
          title="Dari"
        />
        <span className="text-xs text-muted-foreground">s/d</span>
        <Input
          type="date"
          value={filterDateTo}
          onChange={(e) => {
            setFilterDateTo(e.target.value);
            setFilterQuick('');
          }}
          className="h-8 w-36 flex-1 text-xs dark:[color-scheme:dark] sm:flex-none"
          title="Sampai"
        />
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['month', 'Bulan Ini'],
              ['week', '7 Hari'],
              ['today', 'Hari Ini'],
              ['all', 'Semua'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => applyQuickDate(value)}
              className={cn(
                'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                filterQuick === value ? 'border-brand bg-brand/10 text-brand' : 'border-border text-muted-foreground',
              )}
            >
              <Icon name="calendar" size={12} /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* FILTER STATUS */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['ALL', 'Semua', 'list'],
            ['PENDING', 'Menunggu', 'clock'],
            ['STOCK_CHECK', 'Sudah Dilapor', 'check-double'],
            ['REVIEW', 'Ditinjau', 'hourglass'],
            ['APPROVED', 'Disetujui', 'check-circle'],
          ] as const
        ).map(([value, label, name]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={cn(
              'flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold',
              filter === value ? 'border-brand bg-brand/10 text-brand' : 'border-border text-muted-foreground',
            )}
          >
            <Icon name={name} size={14} /> {label}
          </button>
        ))}
      </div>

      {/* ORDER LIST. Cabangnya diputuskan `keadaanDaftarPicker`, bukan di sini. */}
      {keadaanDaftar === 'memuat' ? (
        <div className="space-y-2">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : keadaanDaftar === 'galat' ? (
        <Card>
          <CardContent className="py-10 text-center">
            <Icon name="triangle-warning" size={40} className="mx-auto mb-2 text-danger" />
            <p className="text-sm text-muted-foreground">Gagal memuat order. Periksa koneksi Anda.</p>
            <Button
              size="sm"
              className="mt-4"
              disabled={menyegarkan}
              onClick={() => void segarkan(true)}
            >
              <Icon name="refresh" size={14} className={cn('mr-1.5', menyegarkan && 'animate-spin')} />
              Coba Lagi
            </Button>
          </CardContent>
        </Card>
      ) : keadaanDaftar === 'kosong' ? (
        <Card>
          <CardContent className="py-10 text-center">
            <Icon name="package" size={40} className="mx-auto mb-2 text-muted" />
            <p className="text-sm text-muted-foreground">{emptyMsg}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
            <Icon name="package" size={12} />
            {filtered.length} order{filterToko || filterDateFrom || filterDateTo || filter !== 'ALL' ? ' (difilter)' : ''}
          </div>
          {filtered.map((order) => {
            const orderId = String(order.ORDER_ID);
            const status = statusOrder(order);
            const tampil = tampilanStatus(status);
            const branch = cabangById(cabangMap, order.ID_CABANG) || { nama: '-', pic: '-' };
            const details = detailOrder(order);
            const baris = barisTampil[orderId] || [];
            // Picker boleh mengisi/memperbaiki laporan selama order belum
            // ditinjau admin DAN laporan order itu tidak sedang dikirim.
            // PICKED adalah status lama: masih bisa diperbaiki supaya order
            // yang terdampar tidak terkunci tanpa jalan keluar.
            const canEdit = bolehUbahBaris(status, sedangProses, orderId);
            // Panel catatan + tombol kirim TIDAK ikut `canEdit`: kalau ikut,
            // panelnya unmount begitu tombol ditekan (karena `sedangProses`
            // memuat kunci order itu), sehingga tombol tiba-tiba lenyap alih-alih
            // menampilkan "Mengirim..." dan area catatan berkedip hilang-muncul.
            // Yang menentukan panel tampil hanyalah STATUS order.
            const panelLaporan = bolehEditStok(status);

            const filledItems = baris.filter((row) => row.isFilled).length;
            const progressPct = persenTerisi(filledItems, details.length);
            const progressColor = warnaProgres(progressPct);
            const sedangLapor = tombolLaporTerkunci(sedangProses, orderId);

            return (
              <Card key={orderId}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold">{order.ORDER_ID}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Icon name="shop" size={12} /> {branch.nama || order.ID_CABANG}
                        </span>
                        <span>· PIC: {branch.pic || '-'}</span>
                        <span className="flex items-center gap-1">
                          <Icon name="calendar-clock" size={12} /> {formatWita(order.TANGGAL_ORDER)}
                        </span>
                        <span>· {details.length} item</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn('h-full rounded-full transition-all', progressColor)}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className={cn('mt-1 text-[11px] font-semibold', progressPct === 100 ? 'text-success' : progressPct > 0 ? 'text-info' : 'text-muted-foreground')}>
                        {filledItems}/{details.length} diisi ({progressPct}%)
                      </div>
                    </div>
                    <Badge variant="outline" className={cn('gap-1', tampil.kelas)}>
                      <Icon name={tampil.ikon} size={12} />
                      {tampil.label}
                    </Badge>
                  </div>

                  {/* lebar kolom FIXED (bukan auto) supaya header dan baris selalu sejajar; di mobile header disembunyikan, label dipindah ke dalam baris */}
                  <div className="hidden grid-cols-[1.25rem_1fr_2.5rem_7.5rem_3.5rem] items-center gap-2 rounded-lg border border-transparent bg-muted/40 px-3 py-1.5 text-[10px] font-bold tracking-wide text-muted-foreground md:grid">
                    <div />
                    <div>BARANG</div>
                    <div className="text-center">ORDER</div>
                    <div className="text-center">DISIAPKAN</div>
                    <div className="text-center">RIWAYAT</div>
                  </div>

                  <div className="space-y-1.5">
                    {details.map((item, idx) => {
                      const row = baris[idx] || hitungBarisPicker(item, undefined);
                      const isLocked = row.isLocked;
                      const isFilled = row.isFilled;
                      return (
                        <div
                          key={`${String(item.KODE_BARANG)}-${idx}`}
                          className={cn(
                            'grid grid-cols-[1.25rem_1fr_3.5rem] items-center gap-x-2 gap-y-2 rounded-lg border border-border bg-card px-3 py-2 md:grid-cols-[1.25rem_1fr_2.5rem_7.5rem_3.5rem] md:gap-y-0',
                            isLocked && 'border-success/30 bg-success/5',
                            isFilled && !isLocked && 'border-warning/30 bg-warning/5',
                          )}
                        >
                          <div className="col-start-1 row-start-1 flex items-center md:col-start-1">
                            {isFilled && isLocked ? (
                              <span title="Terkunci">
                                <Icon name="check-circle" size={16} className="text-success" />
                              </span>
                            ) : isFilled && !isLocked ? (
                              <span title="Sedang diedit">
                                <Icon name="edit" size={16} className="text-warning" />
                              </span>
                            ) : (
                              <span title="Belum diisi">
                                <Icon name="circle" size={16} className="text-muted-foreground/50" />
                              </span>
                            )}
                          </div>

                          <div className="col-start-2 row-start-1 min-w-0 md:col-start-2">
                            <div className="line-clamp-2 text-sm font-semibold leading-snug">
                              {item.NAMA_BARANG || '-'}
                              {item.CATATAN_ITEM && (
                                <span className="text-xs font-bold italic text-danger"> ({item.CATATAN_ITEM})</span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[11px] font-bold tracking-wide text-brand">
                              {displayKode(item.KODE_BARANG)}
                              <span className="font-sans font-normal text-muted-foreground"> · {item.SATUAN || 'PCS'}</span>
                            </div>
                          </div>

                          <div className="col-span-3 col-start-1 row-start-2 flex items-center justify-between gap-2 md:contents">
                            <div className="flex items-center gap-1 md:col-start-3 md:w-10 md:justify-center md:gap-0">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground md:hidden">
                                Order
                              </span>
                              <span className={cn('text-sm font-bold', row.qtyColor)}>{row.qtyOrder}</span>
                            </div>

                            <div className="flex items-center gap-1 md:col-start-4">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground md:hidden">
                                Disiapkan
                              </span>
                              <Input
                                type="number"
                                min={0}
                                placeholder="0"
                                value={row.currentValue}
                                readOnly={isLocked && canEdit}
                                disabled={!canEdit}
                                onChange={(e) => ubahNilai(orderId, idx, e.target.value)}
                                onBlur={(e) => {
                                  if (isLocked || !canEdit) return;
                                  const v = e.target.value.trim();
                                  if (v !== '') {
                                    setItemValue(orderId, idx, v);
                                    toastSuccess('Item dikunci.', { duration: 1000 });
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                className={cn('h-8 w-20 px-1 text-center text-sm font-bold', isFilled && 'text-success')}
                              />
                              {isLocked && canEdit && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  title="Edit kembali"
                                  onClick={() => {
                                    void (async () => {
                                      const data = pickerDataRef.current[kunciItemPicker(orderId, idx)];
                                      const ok = await confirm({
                                        icon: 'unlock',
                                        title: 'Edit Kembali?',
                                        message: `Item ini sudah dikunci dengan nilai: ${data?.value ?? ''}\n\nRiwayat edit: ${data?.history.length ?? 0} kali\n\nApakah Anda yakin ingin mengedit kembali?`,
                                        okText: 'Ya, Edit',
                                      });
                                      if (ok) {
                                        unlockItem(orderId, idx);
                                        toast.info('Input terbuka — silakan edit.', { duration: 2000 });
                                      }
                                    })();
                                  }}
                                >
                                  <Icon name="lock" size={14} className="text-muted-foreground" />
                                </Button>
                              )}
                              {!isLocked && canEdit && isFilled && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  title="Kunci"
                                  onClick={() => {
                                    const data = pickerDataRef.current[kunciItemPicker(orderId, idx)];
                                    if (data?.locked) return;
                                    if (data && data.value.trim() !== '') {
                                      setItemValue(orderId, idx, data.value.trim());
                                      toastSuccess('Item dikunci.', { duration: 1000 });
                                    }
                                  }}
                                >
                                  <Icon name="check" size={14} className="text-success" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="col-start-3 row-start-1 w-14 text-center md:col-start-5">
                            {row.editCount > 0 && row.lastEntry ? (
                              <div
                                className="mx-auto inline-block rounded-lg bg-info/15 px-1.5 py-0.5 text-[10px] font-bold text-info"
                                title={(pickerDataRef.current[kunciItemPicker(orderId, idx)]?.history || [])
                                  .map(
                                    (h: RiwayatPicker, i: number) =>
                                      `${i + 1}. ${h.action}: ${h.value} (${h.time})`,
                                  )
                                  .join('\n')}
                              >
                                {row.editCount === 1 ? '1x' : `${row.editCount}x`}
                                <br />
                                <span className="text-[9px] font-normal opacity-80">{row.lastEntry.time}</span>
                              </div>
                            ) : (
                              <div className="text-[10px] text-muted-foreground/50">-</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {panelLaporan && (
                    <>
                      <div>
                        <div className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          <Icon name="message-text" size={12} /> Catatan Picker
                        </div>
                        <Textarea
                          value={pickerNote[orderId] ?? getPickerNote(order)}
                          onChange={(e) =>
                            setPickerNote((prev) => ({ ...prev, [orderId]: e.target.value }))
                          }
                          disabled={sedangLapor}
                          rows={2}
                          placeholder="Tulis catatan untuk admin..."
                        />
                      </div>
                      <Button
                        className="w-full"
                        disabled={sedangLapor}
                        onClick={() => void submitPicked(order)}
                      >
                        {status === 'PENDING' ? <Icon name="paper-plane" size={16} /> : <Icon name="refresh" size={16} />}
                        {sedangLapor
                          ? 'Mengirim...'
                          : status === 'PENDING'
                            ? 'Kirim Laporan Stok ke Admin'
                            : 'Perbarui Laporan Stok'}
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {dialog}
    </div>
  );
}
