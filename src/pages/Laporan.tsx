import { Icon } from '../components/ui/icon';
import { useEffect, useMemo, useState } from 'react';

import { orders as ordersApi } from '@/lib/api';
import { useCabangMap, cabangById } from '@/lib/cabang-store';
import { SETTINGS, KELAS_BADGE, getStatusInfo, type Order } from '@/lib/config';
import { STATUS_PENGIRIMAN, LABEL_STATUS, TAHAP_TAB, perluTindakan, type StatusPengiriman } from '@/lib/pengiriman';
import { formatHargaOrder, totalItemBerharga, formatWita, parseAnyDate, cn, cabangMilikSaya, witaDayRange, todayWita } from '@/lib/utils';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { keadaanLaporan, headerSudahSiap, saringOrder } from '@/lib/laporan';
import { BILAH_BAWAAN, urutkan, type NilaiBilah } from '@/lib/tampilan';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { BilahTampilan } from '@/components/tampilan/bilah-tampilan';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface DetailItem {
  NAMA_BARANG?: string;
  KODE_BARANG?: string;
  QTY?: number | string;
  SATUAN?: string;
  HARGA_SATUAN?: number | string | null;
  ITEM_STATUS?: string;
  REASON?: string;
}

const PERIODS: Record<string, string> = {
  all: 'Semua Periode',
  today: 'Hari Ini',
  week: '7 Hari Terakhir',
  month: '30 Hari Terakhir',
  quarter: '3 Bulan Terakhir',
  year: '1 Tahun Terakhir',
  custom: 'Rentang Kustom',
};

/**
 * Kelompok status untuk laporan.
 *
 * Laporan ini dulu hanya menghitung PENDING/APPROVED/REJECTED. Setelah rantai
 * berjalan, order yang sudah melewati APPROVED (PREPARED, ISSUED, CHECKED,
 * SHIPPED, RECEIVED, COMPLETED) tidak masuk hitungan mana pun - sehingga cabang
 * yang barangnya sudah tiba tetap terbaca "0 disetujui, 0%". Angka yang salah
 * lebih berbahaya daripada tidak ada angka: orang mengambil keputusan darinya.
 *
 * Sekarang setiap status WAJIB masuk tepat satu kelompok, dan kelompoknya
 * diambil dari TAHAP_TAB yang juga dipakai layar Pengiriman - satu sumber.
 * Status yang tidak dikenal TIDAK ditebak menjadi "ditolak" (dulu cabang `else`
 * melakukan itu): ia dihitung terpisah sebagai `lain` agar kelihatan.
 */
type Kelompok = 'selesai' | 'ditolak' | 'perlu-tindakan' | 'berjalan' | 'lain';

function kelompokStatus(status: string): Kelompok {
  const s = String(status || '').toUpperCase();
  if (!(STATUS_PENGIRIMAN as readonly string[]).includes(s)) return 'lain';
  if (perluTindakan(s)) return 'perlu-tindakan';
  const tab = TAHAP_TAB.find((t) => t.status.includes(s as StatusPengiriman));
  if (!tab) return 'lain';
  if (tab.kunci === 'selesai') return 'selesai';
  if (tab.kunci === 'bermasalah') return 'ditolak';
  return 'berjalan';
}

/** Rekap satu kumpulan order ke dalam kelompok status. */
function rekapKelompok(orders: Order[]) {
  const hasil = { total: orders.length, selesai: 0, ditolak: 0, perluTindakan: 0, berjalan: 0, lain: 0 };
  for (const o of orders) {
    const k = kelompokStatus(String(o.STATUS || ''));
    if (k === 'selesai') hasil.selesai++;
    else if (k === 'ditolak') hasil.ditolak++;
    else if (k === 'perlu-tindakan') hasil.perluTindakan++;
    else if (k === 'berjalan') hasil.berjalan++;
    else hasil.lain++;
  }
  return hasil;
}

function calcTotal(order: Order) {
  const details = (order.DETAIL as DetailItem[] | undefined) || [];
  return totalItemBerharga(details
    .filter((d) => String(d.ITEM_STATUS || 'APPROVED').toUpperCase() === 'APPROVED')
    .map(d => ({ qty: d.QTY ?? 0, harga: d.HARGA_SATUAN })));
}

function formatDateOnly(value: string | undefined | null): string {
  return formatWita(value ?? '', false);
}

export default function Laporan() {
  const { session, isAdmin } = useAuth();
  const cabangMap = useCabangMap();
  // Satu bilah tampilan bersama (spec 4.9). `bilah.cabang` MENGGANTIKAN
  // `filterCabang` yang dulu berdiri sendiri: dua kontrol cabang untuk satu
  // daftar adalah dua sumber kebenaran, dan pengguna bisa melihat dua nilai
  // berbeda di layar yang sama.
  const [bilah, setBilah] = useState<NilaiBilah>(BILAH_BAWAAN);
  const [filterPeriod, setFilterPeriod] = useState('all');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [printedAt, setPrintedAt] = useState(() => new Date());
  // Tabel bisa berisi sampai 200 order; render semuanya sekaligus membuat
  // halaman berat di ponsel. Cetak tetap mencetak SEMUA baris (lihat `printed`).
  const [visibleRows, setVisibleRows] = useState(SETTINGS.itemsPerPage);

  // Daftar order dibaca lewat cache bersama. Tanpa `awal`, `dataOrder ===
  // undefined` berarti "belum pernah ada data dari server" - itulah satu-satunya
  // keadaan yang boleh menampilkan skeleton dan tulisan "memuat…" di header.
  // Memberi `awal: []` akan membuat daftar kosong dianggap data sah, sehingga
  // header menampilkan "0 order" padahal permintaan masih berjalan - persis
  // angka menyesatkan yang sudah diperbaiki sebelumnya.
  const { data: dataOrder, memuat, menyegarkan, galat, segarkan } = useResource<Order[]>(
    KUNCI.laporanDaftar,
    () => ordersApi.getAll({ cache: false }),
  );
  const ordersList = useMemo(() => dataOrder ?? [], [dataOrder]);

  const filtered = useMemo(() => {
    let list = ordersList;
    // Pertahanan berlapis: backend sudah membatasi lewat SCOPED_ROLES, tetapi
    // layar tetap tidak boleh menampilkan cabang di luar hak sesi (mis. cache
    // lama, atau akun multi-cabang "CB002,CB003,CB004").
    if (!isAdmin) {
      const milik = cabangMilikSaya(session);
      list = list.filter((o) => milik.includes(String(o.ID_CABANG || '').toUpperCase()));
    }
    // `semua` adalah nilai "tanpa saringan" di bilah bersama. Nilai itu BUKAN
    // kode cabang yang sah, jadi ia tidak boleh dibandingkan dengan id cabang.
    //
    // Kedua sisi di-uppercase, sama seperti di Pengiriman: kalau hanya satu
    // sisi, nilai yang tersimpan dengan huruf berbeda membuat daftar kosong
    // tanpa pesan apa pun - pengguna menyimpulkan datanya hilang.
    if (bilah.cabang && bilah.cabang !== 'semua') {
      const dicari = bilah.cabang.toUpperCase();
      list = list.filter((o) => String(o.ID_CABANG || '').toUpperCase() === dicari);
    }
    if (filterStatus) {
      list = list.filter((o) => String(o.STATUS || '').toUpperCase() === filterStatus);
    }
    if (filterPeriod !== 'all') {
      // Batas periode dihitung di WITA (+08:00), bukan zona waktu perangkat.
      // Dulu "Hari Ini" memakai tengah malam waktu lokal sehingga order pagi
      // WITA bisa hilang saat perangkat disetel ke zona lain.
      const nowMs = Date.now();
      const todayStart = witaDayRange(todayWita())?.from.getTime() ?? nowMs;
      const day = 24 * 60 * 60 * 1000;
      let cutoffMs = Number.NEGATIVE_INFINITY;
      switch (filterPeriod) {
        case 'today':
          cutoffMs = todayStart;
          break;
        case 'week':
          cutoffMs = nowMs - 7 * day;
          break;
        case 'month':
          cutoffMs = nowMs - 30 * day;
          break;
        case 'quarter':
          cutoffMs = nowMs - 91 * day;
          break;
        case 'year':
          cutoffMs = nowMs - 365 * day;
          break;
      }
      list = list.filter((o) => {
        const orderDate = parseAnyDate(o.TANGGAL_ORDER ?? '');
        return orderDate !== null && orderDate.getTime() >= cutoffMs;
      });
    }
    if (filterFrom || filterTo) {
      const fromMs = (filterFrom ? witaDayRange(filterFrom)?.from.getTime() : undefined) ?? Number.NEGATIVE_INFINITY;
      const toMs = (filterTo ? witaDayRange(filterTo)?.to.getTime() : undefined) ?? Number.POSITIVE_INFINITY;
      list = list.filter((o) => {
        const orderDate = parseAnyDate(o.TANGGAL_ORDER ?? '');
        if (!orderDate) return false;
        const t = orderDate.getTime();
        return t >= fromMs && t <= toMs;
      });
    }
    // Pencarian paling akhir: ia harus melihat baris yang SUDAH lolos saringan
    // lain, supaya jumlah yang ditampilkan cocok dengan yang terlihat.
    return saringOrder(list, bilah.cari);
  }, [
    ordersList,
    bilah.cabang,
    bilah.cari,
    filterStatus,
    filterPeriod,
    filterFrom,
    filterTo,
    isAdmin,
    session,
  ]);

  /**
   * Pilihan cabang untuk bilah: hanya cabang yang BENAR-BENAR muncul di daftar.
   * Pilihan yang tidak menghasilkan satu baris pun hanya menuntun pengguna ke
   * layar kosong. Untuk akun cabang, server sudah membatasi daftarnya.
   */
  const opsiCabang = useMemo(() => {
    const terlihat = new Set(ordersList.map((o) => String(o.ID_CABANG || '').toUpperCase()));
    return Object.entries(cabangMap)
      .filter(([id]) => terlihat.has(String(id).toUpperCase()))
      .map(([id, info]) => ({ id, nama: info?.nama || id }))
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }, [ordersList, cabangMap]);

  const setRange = (from: string, to: string) => {
    setFilterFrom(from);
    setFilterTo(to);
    setFilterPeriod(from || to ? 'custom' : 'all');
  };

  function fmtInputDate(value: string): string {
    if (!value) return '';
    const d = new Date(value + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  const periodLabel = useMemo(() => {
    if (filterPeriod === 'custom') {
      const f = filterFrom ? fmtInputDate(filterFrom) : 'awal';
      const t = filterTo ? fmtInputDate(filterTo) : 'sekarang';
      return `${f} — ${t}`;
    }
    return PERIODS[filterPeriod] || 'Semua Periode';
  }, [filterPeriod, filterFrom, filterTo]);

  const stats = useMemo(() => {
    const r = rekapKelompok(filtered);
    return {
      ...r,
      // "Selesai" = order yang benar-benar tuntas diterima/ditutup. Bukan lagi
      // "disetujui", yang dulu berhenti di APPROVED padahal barang belum jalan.
      persenSelesai: r.total > 0 ? Math.round((r.selesai / r.total) * 100) : 0,
    };
  }, [filtered]);

  const perCabang = useMemo(() => {
    let grand = { total: 0, selesai: 0, ditolak: 0, perluTindakan: 0, berjalan: 0, lain: 0 };
    // Admin melihat semua cabang; akun cabang/picker hanya cabangnya sendiri.
    const milik = cabangMilikSaya(session);
    const daftarCabang = Object.entries(cabangMap).filter(([id]) => isAdmin || milik.includes(id));
    const rows = daftarCabang.map(([id, info]) => {
      const branchOrders = filtered.filter((o) => String(o.ID_CABANG || '').toUpperCase() === id);
      const r = rekapKelompok(branchOrders);
      grand = {
        total: grand.total + r.total,
        selesai: grand.selesai + r.selesai,
        ditolak: grand.ditolak + r.ditolak,
        perluTindakan: grand.perluTindakan + r.perluTindakan,
        berjalan: grand.berjalan + r.berjalan,
        lain: grand.lain + r.lain,
      };
      return {
        id,
        info,
        ...r,
        persenSelesai: r.total > 0 ? Math.round((r.selesai / r.total) * 100) : 0,
      };
    });
    return {
      rows,
      grand,
      grandPersenSelesai: grand.total > 0 ? Math.round((grand.selesai / grand.total) * 100) : 0,
    };
  }, [filtered, isAdmin, session, cabangMap]);

  const sorted = useMemo(() => {
    // Urutan memakai `urutkan()` bersama: satu aturan untuk Pengiriman dan
    // Laporan. Sebelumnya halaman ini mengurutkan sendiri dengan `tb - ta`,
    // yang membuang order bertanggal rusak ke dasar tanpa jejak - aturan yang
    // berbeda dari halaman lain untuk pertanyaan yang sama.
    //
    // Kunci `nota` di sini memakai ORDER_ID, BUKAN NOMOR_ORDER. Di database,
    // `orders.nomor` hanyalah nomor urut harian per cabang - isinya "01",
    // "02", "03" dan berulang di tiap cabang, jadi bukan pengenal. Kolom yang
    // ditampilkan tabel ini adalah Order ID, dan mengurutkan berdasarkan medan
    // yang tidak terlihat menghasilkan urutan yang tidak bisa dijelaskan
    // pengguna: dua baris "01" bertukar tempat tanpa alasan yang tampak.
    return urutkan(filtered, bilah.kunciUrut, bilah.arah, {
      tanggal: (o: Order) => String(o.TANGGAL_ORDER ?? ''),
      nota: (o: Order) => String(o.ORDER_ID ?? ''),
      cabang: (o: Order) => String(o.ID_CABANG ?? ''),
    });
  }, [filtered, bilah.kunciUrut, bilah.arah]);

  const printReport = () => {
    setPrintedAt(new Date());
    // Saat dicetak, semua baris harus ikut — bukan hanya halaman yang terlihat.
    setVisibleRows(Number.POSITIVE_INFINITY);
    setTimeout(() => window.print(), 100);
  };

  // Reset jendela tampil setiap filter berubah, supaya pengguna selalu mulai
  // dari halaman pertama dan tidak melihat tabel kosong.
  useEffect(() => {
    setVisibleRows(SETTINGS.itemsPerPage);
  }, [bilah.cabang, bilah.cari, bilah.kunciUrut, bilah.arah, filterStatus, filterPeriod, filterFrom, filterTo]);

  const shownRows = useMemo(() => sorted.slice(0, visibleRows), [sorted, visibleRows]);

  const metaCreatedBy = session?.nama || session?.username || '-';
  const keadaan = keadaanLaporan(memuat, galat, ordersList.length);
  const siapHeader = headerSudahSiap(dataOrder !== undefined);

  return (
    <div className="space-y-4 print:space-y-2">
      {/* Header laporan */}
      <Card className="p-5 sm:p-6 print:border print:border-gray-300 print:bg-white">
        <h1 className="font-display flex items-center gap-2 text-xl font-bold sm:text-2xl print:text-black">
          <Icon name="chart-histogram" size={24} className="text-primary print:hidden" />
          Laporan Order — <span>{periodLabel}</span>
        </h1>
        <p className="mt-1 text-sm text-muted-foreground print:text-gray-600">
          PT Central Perabot Utama · Waktu WITA
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4 print:border-gray-300 print:pt-2">
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
              <Icon name="user" size={12} />
              Dibuat oleh
            </div>
            <div className="mt-0.5 font-bold">{metaCreatedBy}</div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
              <Icon name="clock" size={12} />
              Waktu cetak
            </div>
            <div className="mt-0.5 font-bold">{formatWita(printedAt)}</div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
              <Icon name="package" size={12} />
              Total order
            </div>
            {/* Saat data belum siap, `stats.total` masih 0. Menampilkan "0 order"
                membuat laporan terlihat kosong padahal sedang dimuat - jadi
                tampilkan penanda muat sampai angka sebenarnya tersedia. */}
            <div className="mt-0.5 font-bold">
              {siapHeader ? `${stats.total} order` : <span className="text-muted-foreground">memuat…</span>}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
              <Icon name="check-double" size={12} />
              Rate selesai
            </div>
            <div className="mt-0.5 font-bold">
              {siapHeader ? `${stats.persenSelesai}%` : <span className="text-muted-foreground">memuat…</span>}
            </div>
          </div>
        </div>
      </Card>

      {/* Bilah tampilan BERSAMA (spec 4.9), komponen yang sama dengan halaman
          Pengiriman. Yang dipakai di sini: cari, urutkan, arah, dan cabang.

          `tanpaMode`: halaman ini merender TABEL, bukan kelompok. Pemilih mode
          pengelompokan di sini hanya akan menawarkan sesuatu yang tidak bisa
          ditampilkan halaman ini - kontrol yang selalu tidak berefek. Cara
          melihat berkelompok sudah disediakan halaman Pengiriman.

          Kontrol Cabang yang dulu berdiri sendiri DIHAPUS, bukan dibiarkan
          berdampingan: dua kontrol cabang untuk satu daftar bisa menampilkan
          dua nilai berbeda di layar yang sama, dan pengguna tidak punya cara
          tahu mana yang berlaku. */}
      <div className="print:hidden">
        <BilahTampilan
          nilai={bilah}
          onUbah={(perubahan) => setBilah((lama) => ({ ...lama, ...perubahan }))}
          cabang={opsiCabang}
          tanpaMode
          placeholderCari="Cari order, cabang, status, atau barang"
        />
      </div>

      {/* Filter */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-4 print:hidden">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Icon name="clock" size={12} />
            Periode
          </label>
          <Select value={filterPeriod} onValueChange={setFilterPeriod}>
            <SelectTrigger>
              <SelectValue placeholder="Semua waktu" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PERIODS).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Icon name="list" size={12} />
            Status
          </label>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger>
              <SelectValue placeholder="Semua status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">Semua status</SelectItem>
              {/* Daftar status diambil dari rantai, bukan tiga status lama:
                  filter yang hanya menawarkan PENDING/APPROVED/REJECTED membuat
                  order yang sedang berjalan tidak bisa dicari sama sekali. */}
              {STATUS_PENGIRIMAN.map((s) => (
                <SelectItem key={s} value={s}>
                  {LABEL_STATUS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        </div>

        {/* Rentang tanggal kustom */}
        <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Icon name="clock" size={12} />
              Dari Tanggal
            </label>
            <input
              type="date"
              value={filterFrom}
              onChange={(e) => setRange(e.target.value, filterTo)}
              title="Mulai rentang"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm dark:[color-scheme:dark]"
            />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Icon name="clock" size={12} />
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={filterTo}
              onChange={(e) => setRange(filterFrom, e.target.value)}
              title="Akhir rentang"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm dark:[color-scheme:dark]"
            />
          </div>
          {(filterFrom || filterTo) && (
            <>
              <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
                {filterFrom ? fmtInputDate(filterFrom) || '…' : 'Awal'} — {filterTo ? fmtInputDate(filterTo) || '…' : 'Sekarang'}
              </span>
              <Button variant="outline" size="sm" onClick={() => setRange('', '')}>
                <Icon name="circle-xmark" size={14} />
                Reset Rentang
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Skeleton HANYA saat belum pernah ada data. Setelah daftar pernah
          tampil, penyegaran berjalan diam-diam: mengganti tabel dengan skeleton
          membuat pengguna kehilangan posisi gulir dan filter yang sedang diisi,
          persis seperti menekan F5. */}
      {keadaan === 'memuat' ? (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-border bg-card" />
          ))}
        </div>
      ) : keadaan === 'galat' ? (
        <Card className="p-10 text-center">
          <Icon name="triangle-warning" size={40} className="mx-auto mb-2 text-danger" />
          <p className="text-sm text-muted-foreground">
            Gagal memuat laporan. Periksa koneksi Anda.
          </p>
          {galat ? <p className="mt-1 text-xs text-danger">{galat}</p> : null}
          <Button size="sm" className="mt-4" disabled={menyegarkan} onClick={() => void segarkan(true)}>
            <Icon name="refresh" size={14} />
            Coba Lagi
          </Button>
        </Card>
      ) : (
        <>
          {/* Galat saat data SUDAH tampil. Tabelnya tetap di layar: satu
              permintaan gagal bukan alasan menyembunyikan laporan yang sudah
              benar. */}
          {galat !== '' ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger print:hidden">
              <Icon name="triangle-warning" size={16} className="shrink-0" />
              <span className="min-w-0 flex-1">{galat}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={menyegarkan}
                onClick={() => void segarkan(true)}
              >
                <Icon name="refresh" size={14} className={cn('mr-1.5', menyegarkan && 'animate-spin')} />
                Coba Lagi
              </Button>
            </div>
          ) : null}
          {/* Statistik */}
          <div className="grid grid-cols-2 gap-3 print:grid-cols-4 lg:grid-cols-4">
            <Card className="p-4 print:border print:border-gray-300 print:bg-white">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
                <Icon name="package" size={12} />
                Total Order
              </div>
              <div className="mt-2 text-[26px] font-extrabold leading-none text-primary tabular-nums print:text-black">
                {stats.total}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground print:text-gray-500">Semua pesanan</div>
            </Card>
            <Card className="p-4 print:border print:border-gray-300 print:bg-white">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
                <Icon name="check-double" size={12} />
                Selesai
              </div>
              <div className="mt-2 text-[26px] font-extrabold leading-none text-success tabular-nums print:text-black">
                {stats.selesai}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground print:text-gray-500">
                {stats.persenSelesai}% dari total
              </div>
            </Card>
            <Card className="p-4 print:border print:border-gray-300 print:bg-white">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
                <Icon name="truck-side" size={12} />
                Berjalan
              </div>
              <div className="mt-2 text-[26px] font-extrabold leading-none text-warning tabular-nums print:text-black">
                {stats.berjalan}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground print:text-gray-500">
                {stats.berjalan > 0 ? 'Sedang di rantai' : 'Tidak ada yang berjalan'}
              </div>
            </Card>
            <Card className="p-4 print:border print:border-gray-300 print:bg-white">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground print:text-gray-500">
                <Icon name="circle-xmark" size={12} />
                Perlu Tindakan / Ditolak
              </div>
              <div className="mt-2 text-[26px] font-extrabold leading-none text-danger tabular-nums print:text-black">
                {stats.perluTindakan + stats.ditolak}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground print:text-gray-500">
                {stats.perluTindakan} perlu tindakan, {stats.ditolak} ditolak
                {stats.lain > 0 ? `, ${stats.lain} status tak dikenal` : ''}
              </div>
            </Card>
          </div>

          {/* Rekap per Cabang */}
          <Card className="overflow-hidden print:border print:border-gray-300 print:bg-white">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3.5 print:border-gray-300">
              <Icon name="chart-pie" size={16} className="text-primary print:hidden" />
              <h2 className="font-display text-[15px] font-bold">Rekap per Cabang</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Cabang</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Nama Toko</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">PIC</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Total</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Berjalan</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Selesai</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Perlu Tindakan</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Ditolak</th>
                    <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Rate Selesai</th>
                  </tr>
                </thead>
                <tbody>
                  {perCabang.rows.map((r) => (
                    <tr key={r.id} className="border-b border-border/40 hover:bg-muted/30">
                      <td className="px-3.5 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-bold">
                          <Icon name="shop" size={12} />
                          {r.id}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">{r.info.nama}</td>
                      <td className="px-3.5 py-3 text-muted-foreground">{r.info.pic}</td>
                      <td className="px-3.5 py-3 text-right font-bold tabular-nums">{r.total}</td>
                      <td className="px-3.5 py-3 text-right text-warning tabular-nums">{r.berjalan}</td>
                      <td className="px-3.5 py-3 text-right font-bold text-success tabular-nums">{r.selesai}</td>
                      <td className="px-3.5 py-3 text-right text-danger tabular-nums">{r.perluTindakan}</td>
                      <td className="px-3.5 py-3 text-right text-danger tabular-nums">{r.ditolak}</td>
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-success to-primary transition-all duration-500"
                              style={{ width: `${r.persenSelesai}%` }}
                            />
                          </div>
                          <span className="min-w-[40px] text-right text-xs font-bold text-success tabular-nums">{r.persenSelesai}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-muted/50 font-extrabold">
                    <td colSpan={3} className="px-3.5 py-3 text-primary">
                      TOTAL
                    </td>
                    <td className="px-3.5 py-3 text-right text-primary tabular-nums">{perCabang.grand.total}</td>
                    <td className="px-3.5 py-3 text-right text-primary tabular-nums">{perCabang.grand.berjalan}</td>
                    <td className="px-3.5 py-3 text-right text-primary tabular-nums">{perCabang.grand.selesai}</td>
                    <td className="px-3.5 py-3 text-right text-primary tabular-nums">{perCabang.grand.perluTindakan}</td>
                    <td className="px-3.5 py-3 text-right text-primary tabular-nums">{perCabang.grand.ditolak}</td>
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-success to-primary"
                            style={{ width: `${perCabang.grandPersenSelesai}%` }}
                          />
                        </div>
                        <span className="min-w-[40px] text-right text-xs font-bold text-primary tabular-nums">{perCabang.grandPersenSelesai}%</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          {/* Detail Order */}
          <Card className="overflow-hidden print:border print:border-gray-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 print:border-gray-300">
              <div className="flex items-center gap-2">
                <Icon name="list" size={16} className="text-primary print:hidden" />
                <h2 className="font-display text-[15px] font-bold">Detail Order</h2>
              </div>
              <span className="text-xs text-muted-foreground">{stats.total} order</span>
            </div>
            {sorted.length === 0 ? (
              <div className="py-14 text-center text-muted-foreground">
                <Icon name="file" size={48} className="mx-auto mb-3 opacity-50" />
                <p className="text-sm">Tidak ada data yang cocok dengan filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="w-10 px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">#</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Order ID</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Cabang</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Tanggal</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Status</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Item</th>
                      <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted-foreground print:text-gray-500">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownRows.map((order, i) => {
                      const status = String(order.STATUS || 'PENDING').toUpperCase();
                      const branch = cabangById(cabangMap, order.ID_CABANG) || { pic: '-' };
                      const itemCount = (order.DETAIL as DetailItem[] | undefined)?.length || 0;
                      const { total, parsial } = calcTotal(order);
                      // Label, ikon, dan warna status diambil dari satu sumber
                      // (getStatusInfo) supaya tidak ada lagi cabang `else` yang
                      // menebak status tak dikenal sebagai "Tertunda".
                      const info = getStatusInfo(status);
                      return (
                        <tr key={String(order.ORDER_ID)} className="border-b border-border/40 hover:bg-muted/30">
                          <td className="px-3.5 py-3 text-muted-foreground tabular-nums">{i + 1}</td>
                          <td className="px-3.5 py-3">
                            <span className="font-mono text-[11px] font-bold text-primary">
                              {order.ORDER_ID}
                            </span>
                          </td>
                          <td className="px-3.5 py-3">
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-bold">
                              <Icon name="shop" size={12} />
                              {order.ID_CABANG}
                            </span>
                            <div className="mt-0.5 text-[11px] text-muted-foreground">{branch.pic}</div>
                          </td>
                          <td className="px-3.5 py-3 text-xs">{formatDateOnly(order.TANGGAL_ORDER)}</td>
                          <td className="px-3.5 py-3">
                            <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold', KELAS_BADGE[info.color])}>
                              <Icon name={info.iconName} size={12} />
                              {info.label}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums">{itemCount}</td>
                          <td className="px-3.5 py-3 text-right font-bold text-primary tabular-nums">
                             {parsial && <span className="block text-xs font-normal">Item berharga</span>}
                             {formatHargaOrder(total)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {sorted.length > shownRows.length && (
              <div className="flex flex-col items-center gap-2 border-t border-border px-4 py-3 print:hidden">
                <p className="text-xs text-muted-foreground">
                  Menampilkan {shownRows.length} dari {sorted.length} order
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleRows((n) => n + SETTINGS.itemsPerPage)}
                >
                  Muat {Math.min(SETTINGS.itemsPerPage, sorted.length - shownRows.length)} lagi
                </Button>
              </div>
            )}
          </Card>

          <div className="flex justify-end print:hidden">
            <Button size="sm" onClick={printReport}>
              <Icon name="download" size={16} />
              Print / PDF
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
