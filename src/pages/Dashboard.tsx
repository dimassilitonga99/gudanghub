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
import { useCallback, useEffect, useMemo, useState } from 'react';
import { dashboard as apiDashboard, type ApiResult } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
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

/** Ikon tiap tab. Nama harus ada di font ikon (dijaga test/ikon-teks.mjs). */
const IKON_TAB: Record<string, string> = {
  'perlu-tindakan': 'triangle-warning',
  'hari-ini': 'list-check',
  pengiriman: 'truck-side',
  selisih: 'triangle-warning',
  stok: 'box',
  performa: 'clock',
};

function pesanGagal(r: ApiResult): string {
  return String(r.message || 'Dashboard gagal dimuat.');
}

export default function Dashboard() {
  const { session } = useAuth();
  const [ringkasan, setRingkasan] = useState<RingkasanDashboard | null>(null);
  const [preferensi, setPreferensi] = useState<PreferensiDashboard>({});
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState('');
  const [tabAktif, setTabAktif] = useState('');
  const [bukaPengaturan, setBukaPengaturan] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [bukaPanelLama, setBukaPanelLama] = useState(false);

  const muat = useCallback(async (tampilkanGalat = true) => {
    const r = await apiDashboard.ringkasan();
    if (r.status !== 'ok' || !r.data) {
      if (tampilkanGalat) {
        setGalat(pesanGagal(r));
        toastError(pesanGagal(r));
      }
      setMemuat(false);
      return;
    }
    const d = r.data as RingkasanDashboard;
    setRingkasan(d);
    setGalat('');
    setPreferensi({
      tabPembuka: d.tab?.pembuka || '',
      urutanTab: Array.isArray(d.tab?.urutan) ? d.tab.urutan : [],
      tabTersembunyi: Array.isArray(d.tab?.tersembunyi) ? d.tab.tersembunyi : [],
    });
    setMemuat(false);
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Tab yang benar-benar ditampilkan, menurut preferensi. Dihitung ulang saat
  // preferensi berubah supaya pengaturan langsung terlihat hasilnya.
  const tabTampil = useMemo(() => susunTab(preferensi, TAB_DASHBOARD), [preferensi]);

  // Tab aktif dijaga tetap sah: kalau tab yang sedang dibuka lalu disembunyikan
  // lewat pengaturan, layar tidak boleh tetap menampilkan tab yang sudah tidak
  // ada di daftar.
  useEffect(() => {
    const pembuka = tabPembukaValid(preferensi, TAB_DASHBOARD);
    if (!tabAktif || !tabTampil.some((t) => t.id === tabAktif)) {
      setTabAktif(pembuka);
    }
  }, [preferensi, tabTampil, tabAktif]);

  const simpanPreferensi = useCallback(
    async (nilai: { tabPembuka: string; urutanTab: string[]; tabTersembunyi: string[] }) => {
      setMenyimpan(true);
      try {
        const r = await apiDashboard.simpanPreferensi(nilai);
        if (r.status !== 'ok') {
          toastError(String(r.message || 'Pengaturan gagal disimpan.'));
          return;
        }
        // Server mengembalikan preferensi yang SUDAH dirapikan (tab wajib
        // dikeluarkan dari daftar tersembunyi, pembuka yang tidak sah
        // diganti). Yang dipakai adalah jawaban server, bukan yang dikirim:
        // kalau tidak, layar menampilkan pengaturan yang sebenarnya ditolak.
        const d = (r.data || {}) as PreferensiDashboard;
        setPreferensi({
          tabPembuka: String(d.tabPembuka || nilai.tabPembuka),
          urutanTab: Array.isArray(d.urutanTab) ? d.urutanTab : nilai.urutanTab,
          tabTersembunyi: Array.isArray(d.tabTersembunyi) ? d.tabTersembunyi : nilai.tabTersembunyi,
        });
        setBukaPengaturan(false);
        toastSuccess('Pengaturan dashboard disimpan.');
      } finally {
        setMenyimpan(false);
      }
    },
    [],
  );

  const pindahTab = useCallback((id: string) => {
    if (TAB_DASHBOARD.some((t) => t.id === id)) setTabAktif(id);
  }, []);

  const totalTindakan = ringkasan?.perluTindakan?.total ?? 0;
  const rincian = ringkasan?.perluTindakan?.rincian ?? RINCIAN_KOSONG;

  if (memuat && !ringkasan) {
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

  if (galat && !ringkasan) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-danger/40 bg-danger/5 p-8 text-center">
        <Icon name="triangle-warning" size={24} className="text-danger" />
        <p className="text-sm text-danger">{galat}</p>
        <Button size="sm" onClick={() => void muat()}>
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
          <Button variant="ghost" size="sm" onClick={() => void muat()}>
            <Icon name="refresh" size={13} className="mr-1" /> Muat ulang
          </Button>
        </div>
      </div>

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
                <Icon name={IKON_TAB[t.id] || 'box'} size={12} />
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
        <TabSelisih terbuka={ringkasan.selisih.terbuka} baris={ringkasan.selisih.baris} />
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

      <Dialog open={bukaPengaturan} onOpenChange={setBukaPengaturan}>        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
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
