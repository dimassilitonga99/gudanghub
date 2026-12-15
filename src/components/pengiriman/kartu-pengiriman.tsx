// Satu kartu pengiriman di daftar Pengiriman.
//
// Dipisah dari halaman supaya halaman tinggal mengurus data dan tab, dan supaya
// kartu ini bisa dipakai mode tampilan apa pun: saat mode "Per Item", kartu
// mewakili SATU BARANG dan menampilkan nama barangnya; di mode lain kartu
// mewakili pengiriman utuh dan tidak menampilkan barang.
//
// Kartu TIDAK memutuskan apa pun soal izin. Semua tombol yang dirender di sini
// sudah ditentukan oleh pemanggil lewat `peran` dan `bolehTerbitkan`. Yang
// dijaga di sini hanya dua hal: tombol yang sedang berjalan mati (pakai
// `sedangProses`), dan tombol yang tidak berhak tidak dirender sama sekali.
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { cn, formatWita } from '@/lib/utils';
import {
  LABEL_STATUS,
  WARNA_STATUS,
  IKON_STATUS,
  type DokumenServer,
  type StatusPengiriman,
} from '@/lib/pengiriman';
import type { BarisTampil } from '@/lib/tampilan';

const WARNA_BADGE: Record<string, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  info: 'border-info/30 bg-info/10 text-info',
  muted: 'border-border bg-muted text-muted-foreground',
};

export function BadgeStatus({ status }: { status: string }) {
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

export interface FormTruk {
  truk: string;
  plat: string;
  supir: string;
  jumlahKoli: string;
}

export interface KartuPengirimanProps {
  readonly baris: BarisTampil;
  readonly namaCabang: string;
  readonly peran: string;
  readonly bolehTerbitkan: boolean;
  readonly sedangProses: ReadonlySet<string>;
  readonly dokumenBaru?: DokumenServer;
  readonly bukaTerbit: boolean;
  readonly formTruk: FormTruk;
  /**
   * Id aksi yang boleh tampil untuk baris ini, sudah disaring status + peran +
   * preferensi pengguna (`susunAksi`). Dihitung PEMANGGIL, bukan di sini:
   * keputusan bercabang yang tinggal di dalam JSX tidak bisa diuji tanpa
   * merender seluruh halaman.
   */
  readonly aksiTampil: readonly string[];
  readonly onUbahTruk: (perubahan: Partial<FormTruk>) => void;
  readonly onBuka: (id: string) => void;
  readonly onSiapkan: (id: string) => void;
  readonly onSetujui: (id: string) => void;
  readonly onToggleTerbit: (id: string) => void;
  readonly onTerbitkan: (id: string) => void;
  readonly onBatalDokumen: (id: string) => void;
}

export function KartuPengiriman({
  baris,
  namaCabang,
  peran,
  bolehTerbitkan,
  sedangProses,
  dokumenBaru,
  bukaTerbit,
  formTruk,
  aksiTampil,
  onUbahTruk,
  onBuka,
  onSiapkan,
  onSetujui,
  onToggleTerbit,
  onTerbitkan,
  onBatalDokumen,
}: KartuPengirimanProps) {
  const d = baris.induk;
  const barang = baris.barang;
  const id = String(d.id);

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="truncate font-semibold hover:underline"
                onClick={() => onBuka(id)}
              >
                {d.nomor || id}
              </button>
              <BadgeStatus status={d.status} />
              {(d.temuanChecker ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                  <Icon name="triangle-warning" size={12} />
                  {d.temuanChecker} temuan checker
                </span>
              )}
            </div>

            {/* Baris barang: hanya terisi di mode Per Item. Di mode lain kartu
                mewakili pengiriman utuh, jadi identitas barang tidak relevan. */}
            {barang && (
              <p className="text-sm font-medium">
                {barang.namaBarang || barang.kodeBarang || 'Tanpa nama'}
                {barang.kodeBarang ? (
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    ({barang.kodeBarang})
                  </span>
                ) : null}
                {barang.qty !== null && (
                  <span className="ml-1.5 font-semibold">
                    {barang.qty} {barang.satuan || ''}
                  </span>
                )}
              </p>
            )}

            <p className="text-sm text-muted-foreground">
              {namaCabang} - {formatWita(d.tanggal)} - {d.jumlahItem ?? 0} baris /{' '}
              {d.totalQty ?? 0} qty
            </p>
            {(d.nomorSj || (d.jumlahLembar ?? 0) > 0) && (
              <p className="text-xs text-muted-foreground">
                Surat jalan {d.nomorSj || '-'}
                {/* Satu order bisa dipecah jadi beberapa kertas. Menampilkan
                    nomor pertama saja membuat admin mengira cuma ada satu
                    kertas dan tidak mencetak yang lain. */}
                {(d.jumlahLembar ?? 0) > 1 ? ' (+' + ((d.jumlahLembar ?? 1) - 1) + ' lembar)' : ''}
                {typeof d.revisiKe === 'number' && d.revisiKe > 0
                  ? ' (revisi ' + d.revisiKe + ')'
                  : ''}
              </p>
            )}
            {(d.truk || d.plat || d.supir) && (
              <p className="text-xs text-muted-foreground">
                {[d.truk, d.plat, d.supir].filter(Boolean).join(' - ')}
                {typeof d.jumlahKoli === 'number' ? ' - ' + d.jumlahKoli + ' koli' : ''}
              </p>
            )}
            {dokumenBaru && (
              <p className="text-xs font-semibold text-success">
                <Icon name="file" size={12} className="mr-1" />
                Dokumen terbit: {dokumenBaru.nomorSj}
                {dokumenBaru.jumlahLembar > 1 ? ' (+' + (dokumenBaru.jumlahLembar - 1) + ' lembar)' : ''}
                {typeof dokumenBaru.revisiKe === 'number' && dokumenBaru.revisiKe > 0
                  ? ' (revisi ' + dokumenBaru.revisiKe + ')'
                  : ''}
                . Buka detail untuk mencetak.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onBuka(id)}>
              <Icon name="eye" size={14} className="mr-1.5" />
              Detail
            </Button>

            {/* Tombol aksi dirender MENURUT `aksiTampil`, sehingga urutan yang
                dipilih pengguna di preferensi benar-benar terlihat. Peta di
                bawah memetakan id -> elemen; id yang tidak ada di peta tidak
                dirender sama sekali. */}
            {aksiTampil.map((aksiId) => {
              if (aksiId === 'siapkan') {
                if (!(d.status === 'APPROVED' && (peran === 'picker' || bolehTerbitkan))) {
                  return null;
                }
                return (
                  <Button
                    key={aksiId}
                    size="sm"
                    disabled={sedangProses.has('siapkan-' + id)}
                    onClick={() => onSiapkan(id)}
                  >
                    <Icon name="box" size={14} className="mr-1.5" />
                    Tandai Siap
                  </Button>
                );
              }
              if (aksiId === 'setujui-revisi') {
                if (!(d.status === 'REVIEW' && peran === 'cabang')) return null;
                return (
                  <Button
                    key={aksiId}
                    size="sm"
                    disabled={sedangProses.has('setujui-' + id)}
                    onClick={() => onSetujui(id)}
                  >
                    <Icon name="check-circle" size={14} className="mr-1.5" />
                    Setujui Revisi
                  </Button>
                );
              }
              if (aksiId === 'terbitkan') {
                if (!(d.status === 'PREPARED' && bolehTerbitkan)) return null;
                return (
                  <Button key={aksiId} size="sm" onClick={() => onToggleTerbit(id)}>
                    <Icon name="file" size={14} className="mr-1.5" />
                    {bukaTerbit ? 'Tutup' : 'Terbitkan Dokumen'}
                  </Button>
                );
              }
              if (aksiId === 'batal-dokumen') {
                if (!(d.status === 'ISSUED' && bolehTerbitkan)) return null;
                return (
                  <Button
                    key={aksiId}
                    variant="outline"
                    size="sm"
                    disabled={sedangProses.has('batal-' + id)}
                    onClick={() => onBatalDokumen(id)}
                  >
                    <Icon name="circle-xmark" size={14} className="mr-1.5" />
                    Batalkan Dokumen
                  </Button>
                );
              }
              // Aksi yang dikenal `AKSI_SAH` tetapi tidak punya tombol di kartu
              // ini (mis. `periksa` milik halaman detail) tidak dirender.
              return null;
            })}
          </div>
        </div>

        {bukaTerbit && d.status === 'PREPARED' && (
          <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-4">
            <Input
              value={formTruk.truk}
              onChange={(e) => onUbahTruk({ truk: e.target.value })}
              placeholder="Nama truk"
              aria-label="Nama truk"
              className="h-9"
            />
            <Input
              value={formTruk.plat}
              onChange={(e) => onUbahTruk({ plat: e.target.value })}
              placeholder="Nomor plat"
              aria-label="Nomor plat"
              className="h-9"
            />
            <Input
              value={formTruk.supir}
              onChange={(e) => onUbahTruk({ supir: e.target.value })}
              placeholder="Nama supir"
              aria-label="Nama supir"
              className="h-9"
            />
            <div className="flex gap-2">
              <Input
                value={formTruk.jumlahKoli}
                onChange={(e) => onUbahTruk({ jumlahKoli: e.target.value })}
                placeholder="Jumlah koli"
                aria-label="Jumlah koli"
                inputMode="numeric"
                className="h-9"
              />
              <Button
                size="sm"
                disabled={sedangProses.has('terbit-' + id)}
                onClick={() => onTerbitkan(id)}
              >
                Terbitkan
              </Button>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-4">
              Data ini dicetak di surat jalan, jadi wajib lengkap sebelum terbit.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
