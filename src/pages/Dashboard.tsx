// Dashboard enam tab.
//
// Kerangka ini sengaja tipis: ia hanya memuat data, menyusun tab dari
// preferensi, dan merender komponen tab. Semua isi tab ada di
// `components/dashboard/tab-*.tsx`, dan semua aturan urutan/tab wajib ada di
// `components/dashboard/preferensi.ts` (fungsi murni, teruji tanpa peramban).
//
// Dua hal yang TIDAK boleh terjadi di sini, dan keduanya ditegakkan di tempat
// lain supaya tidak bergantung pada kerapian komponen ini:
//
//   1. Tab "Perlu Tindakan" hilang. Server menolak preferensi yang
//      menyembunyikannya, dan `susunTab` tetap memunculkannya walau preferensi
//      lama sudah terlanjur memuatnya.
//   2. Angka cabang lain bocor ke dashboard cabang. Penyaringan dilakukan di
//      API, bukan dengan menyembunyikan baris di layar.
//
// Pola penyegaran halaman ini mengikuti `Pengiriman.tsx` dan `Terima.tsx`:
// daftar dibaca lewat `useResource` (cache bersama, tidak pernah mengosongkan
// layar saat menyegarkan), aksi ditulis lewat `jalankanAksi` (tambal dulu, gulung
// balik bila server menolak), dan keputusan yang mudah salah dipindah ke
// `lib/dashboard.ts` supaya bisa diuji sebagai perilaku.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { dashboard as apiDashboard } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import {
  keadaanDashboard,
  permintaanSimpanPreferensi,
  preferensiDariJawaban,
  preferensiTampil,
  tabAktifBerikutnya,
} from '@/lib/dashboard';
import {
  TAB_DASHBOARD,
  susunTab,
  tabPembukaValid,
  type PreferensiDashboard,
} from '@/components/dashboard/preferensi';
import { PengaturanTab } from '@/components/dashboard/pengaturan-tab';
import { SpandukPerluTindakan, TabPerluTindakan } from '@/components/dashboard/tab-perlu-tindakan';
import { TabHariIni } from '@/components/dashboard/tab-hari-ini';
import { TabPengiriman } from '@/components/dashboard/tab-pengiriman';
import { TabSelisih } from '@/components/dashboard/tab-selisih';
import { TabStok } from '@/components/dashboard/tab-stok';
import { TabPerforma } from '@/components/dashboard/tab-performa';
import { PanelLama } from '@/components/dashboard/tab-lama';
import { RINCIAN_KOSONG, type RingkasanDashboard } from '@/components/dashboard/tipe';

/** Ikon tiap tab ada di `TAB_DASHBOARD` (components/dashboard/preferensi.ts),
 *  satu sumber kebenaran - nama ikon yang salah di peta terpisah hanya tampil
 *  sebagai kotak kosong dan tidak pernah tertangkap tes mana pun. */
function ikonTab(id: string): string {
  const t = TAB_DASHBOARD.find((x) => x.id === id);
  return t ? t.ikon : 'box';
}

/** Kunci aksi penyimpanan pengaturan. Dipakai juga oleh penanda proses. */
const KUNCI_SIMPAN = 'simpan-preferensi';

export default function Dashboard() {
  const { session } = useAuth();
  const [tabAktif, setTabAktif] = useState('');
  const [bukaPengaturan, setBukaPengaturan] = useState(false);
  const [bukaPanelLama, setBukaPanelLama] = useState(false);
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());

  // Hasil penyimpanan yang BELUM tercermin di data server. Selama ini berisi,
  // ia yang dipakai layar: pengguna baru menekan Simpan dan harus melihat
  // hasilnya seketika. Dikosongkan begitu penyegaran sesudah simpan selesai,
  // supaya server kembali menjadi satu-satunya sumber kebenaran.
  const [preferensiLokal, setPreferensiLokal] = useState<PreferensiDashboard | null>(null);

  // Satu permintaan memuat ringkasan DAN preferensi (`ringkasanDashboard`
  // mengembalikan `tab`). Karena itu satu kunci cache dan satu `useResource`,
  // bukan dua kunci terpisah dengan permintaan tambahan yang tidak perlu.
  const {
    data: ringkasan,
    memuat,
    menyegarkan,
    galat,
    segarkan,
  } = useResource<RingkasanDashboard>(KUNCI.dashboard, () => apiDashboard.ringkasan());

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

  const preferensi = useMemo(
    () => preferensiTampil(preferensiLokal, ringkasan),
    [preferensiLokal, ringkasan],
  );

  // Tab yang benar-benar ditampilkan, menurut preferensi. Dihitung ulang saat
  // preferensi berubah supaya pengaturan langsung terlihat hasilnya.
  const tabTampil = useMemo(() => susunTab(preferensi, TAB_DASHBOARD), [preferensi]);

  // Tab aktif dijaga tetap sah: kalau tab yang sedang dibuka lalu disembunyikan
  // lewat pengaturan, layar tidak boleh tetap menampilkan tab yang sudah tidak
  // ada di daftar.
  //
  // `pembukaSudahDiterapkan` mencegah preferensi server menimpa pilihan
  // pengguna. Tanpa itu, pembuka dari server tidak pernah dipakai sama sekali:
  // render pertama sudah mengisi `tabAktif` dengan nilai bawaan, dan nilai
  // bawaan itu selalu ada di daftar sehingga pemeriksaan "masih sah" lolos.
  const [pembukaSudahDiterapkan, setPembukaSudahDiterapkan] = useState(false);
  useEffect(() => {
    const idTampil = tabTampil.map((t) => t.id);
    const berikut = tabAktifBerikutnya({
      tabAktif,
      idTampil,
      pembuka: tabPembukaValid(preferensi, TAB_DASHBOARD),
      pembukaSudahDiterapkan,
      // Preferensi hanya sah setelah data server tiba. Menerapkannya lebih awal
      // membuat tab bawaan dianggap sebagai "pembuka dari server", dan pembuka
      // yang sebenarnya diabaikan selamanya.
      siap: Boolean(ringkasan),
    });
    if (berikut.tabAktif !== tabAktif) setTabAktif(berikut.tabAktif);
    if (berikut.pembukaSudahDiterapkan !== pembukaSudahDiterapkan) {
      setPembukaSudahDiterapkan(berikut.pembukaSudahDiterapkan);
    }
  }, [preferensi, tabTampil, tabAktif, pembukaSudahDiterapkan, ringkasan]);

  const simpanPreferensi = useCallback(
    async (nilai: { tabPembuka: string; urutanTab: string[]; tabTersembunyi: string[] }) => {
      // `sebelum` diambil SEBELUM tambalan: itulah nilai yang dipakai bila
      // server menolak.
      const sebelum = preferensiLokal;
      // Nilai yang dikirim SELALU dirapikan lebih dulu (tab wajib tidak bisa
      // disembunyikan, pembuka yang tidak sah diganti). Tanpa ini, layar bisa
      // menampilkan pengaturan yang pasti ditolak server.
      const dikirim = permintaanSimpanPreferensi(nilai);
      const r = await jalankanAksi(
        KUNCI_SIMPAN,
        () => apiDashboard.simpanPreferensi(dikirim),
        {
          // Tambal LEBIH DULU supaya tab langsung tersusun ulang tanpa menunggu
          // perjalanan ke server.
          tambal: () => setPreferensiLokal(dikirim),
          gulungBalik: () => setPreferensiLokal(sebelum),
          sukses: 'Pengaturan dashboard disimpan.',
        },
        efek,
      );
      if (!r) return;
      // Yang dipakai adalah jawaban server, bukan yang dikirim: server
      // mengembalikan preferensi yang SUDAH dirapikan.
      setPreferensiLokal(preferensiDariJawaban(r.data, dikirim));
      setBukaPengaturan(false);
      // Ringkasan memuat angka yang bisa berubah karena pengaturan tab, dan
      // respons simpan tidak memuatnya. Penyegaran tidak mengosongkan layar.
      await segarkan(true);
      // Server sudah menjadi sumber kebenaran lagi.
      setPreferensiLokal(null);
    },
    [efek, preferensiLokal, segarkan],
  );

  const pindahTab = useCallback((id: string) => {
    if (TAB_DASHBOARD.some((t) => t.id === id)) setTabAktif(id);
  }, []);

  const totalTindakan = ringkasan?.perluTindakan?.total ?? 0;
  const rincian = ringkasan?.perluTindakan?.rincian ?? RINCIAN_KOSONG;
  const keadaan = keadaanDashboard(memuat, galat, Boolean(ringkasan));
  const menyimpan = sedangProses.has(KUNCI_SIMPAN);

  if (keadaan === 'memuat') {
    return (
      <div className="space-y-3 p-1">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (keadaan === 'galat') {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-danger/40 bg-danger/5 p-8 text-center">
        <Icon name="triangle-warning" size={24} className="text-danger" />
        <p className="text-sm text-danger">{galat}</p>
        <Button size="sm" onClick={() => void segarkan(true)}>
          Coba lagi
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Dashboard</h1>
          <p className="text-[11px] text-muted-foreground">
            {session?.nama || session?.username || ''}
            {ringkasan?.terbatas ? ' - ' + (ringkasan.cabang || []).join(', ') : ' - seluruh cabang'}
            {ringkasan?.hariIni ? ' - ' + ringkasan.hariIni : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => setBukaPengaturan(true)}>
            <Icon name="settings" size={13} className="mr-1" /> Atur tab
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void segarkan()} disabled={menyegarkan}>
            <Icon name="refresh" size={13} className={cn('mr-1', menyegarkan && 'animate-spin')} />{' '}
            Muat ulang
          </Button>
        </div>
      </div>

      {/* Galat saat data SUDAH tampil. Datanya tetap di layar: satu permintaan
          gagal bukan alasan menyembunyikan angka yang sudah benar. */}
      {galat ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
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

      {/* Angka merah "Perlu Tindakan" menempel di atas SEMUA tab. Ia tidak ikut
          hilang saat admin pindah tab: justru saat sedang melihat tab lain,
          itulah satu-satunya pengingat bahwa ada pekerjaan tertahan. */}
      <SpandukPerluTindakan
        total={totalTindakan}
        aktif={tabAktif === 'perlu-tindakan'}
        onClick={() => pindahTab('perlu-tindakan')}
      />

      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex min-w-max gap-1">
          {tabTampil.map((t) => {
            const aktif = t.id === tabAktif;
            const merah = t.id === 'perlu-tindakan' && totalTindakan > 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTabAktif(t.id)}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                  aktif
                    ? 'border-foreground/30 bg-foreground text-background'
                    : 'border-border text-muted-foreground hover:bg-muted',
                  merah && !aktif && 'border-danger/40 text-danger',
                )}
              >
                <Icon name={ikonTab(t.id)} size={12} />
                {t.label}
                {merah ? (
                  <span
                    className={cn(
                      'rounded px-1 text-[10px] font-semibold tabular-nums',
                      aktif ? 'bg-background/20' : 'bg-danger/15 text-danger',
                    )}
                  >
                    {totalTindakan}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {tabAktif === 'perlu-tindakan' ? (
        <TabPerluTindakan total={totalTindakan} rincian={rincian} onPindahTab={pindahTab} />
      ) : null}

      {tabAktif === 'hari-ini' && ringkasan ? (
        <TabHariIni
          hariIni={ringkasan.hariIni}
          ringkasan={ringkasan.ringkasanHariIni}
          terbatas={ringkasan.terbatas}
        />
      ) : null}

      {tabAktif === 'pengiriman' && ringkasan ? (
        <TabPengiriman baris={ringkasan.pengiriman} />
      ) : null}

      {tabAktif === 'selisih' && ringkasan ? (
        <TabSelisih
          terbuka={ringkasan.selisih.terbuka}
          baris={ringkasan.selisih.baris}
          terbatas={ringkasan.terbatas}
        />
      ) : null}

      {tabAktif === 'stok' && ringkasan ? (
        <TabStok
          koreksi={ringkasan.stok.koreksi}
          menipis={ringkasan.stok.menipis}
          terbatas={ringkasan.terbatas}
        />
      ) : null}

      {tabAktif === 'performa' && ringkasan ? (
        <TabPerforma
          orderSelesai={ringkasan.performa.orderSelesai}
          rataJam={ringkasan.performa.rataJam}
          denganMasalah={ringkasan.performa.denganMasalah}
          onBukaPanelLama={() => setBukaPanelLama(true)}
        />
      ) : null}

      {!tabAktif ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          Tidak ada tab yang bisa ditampilkan. Buka Atur tab untuk mengaktifkan salah satunya.
        </p>
      ) : null}

      <Dialog open={bukaPengaturan} onOpenChange={setBukaPengaturan}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Atur tab dashboard</DialogTitle>
          </DialogHeader>
          <PengaturanTab
            preferensi={preferensi}
            onSimpan={simpanPreferensi}
            onTutup={() => setBukaPengaturan(false)}
            menyimpan={menyimpan}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={bukaPanelLama} onOpenChange={setBukaPanelLama}>
        <DialogContent className="max-h-[90vh] w-full max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Laporan lengkap</DialogTitle>
          </DialogHeader>
          <PanelLama />
        </DialogContent>
      </Dialog>
    </div>
  );
}
