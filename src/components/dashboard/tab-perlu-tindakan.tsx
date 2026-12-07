// Tab "Perlu Tindakan": pekerjaan yang menunggu KEPUTUSAN admin.
//
// Tab ini tidak bisa disembunyikan (ditegakkan server dan lapisan preferensi).
// Alasannya: setiap angka di sini adalah order yang berhenti bergerak. Kalau
// tabnya bisa disembunyikan, order bisa tertahan berhari-hari tanpa ada yang
// melihatnya - dan yang menanggung akibatnya adalah cabang yang menunggu barang.
import { Icon } from '../ui/icon';
import { cn } from '@/lib/utils';
import { AngkaKartu, Bagian, Kosong } from './kartu';
import type { RincianTindakan } from './tipe';

interface BarisTindakan {
  kunci: keyof RincianTindakan;
  label: string;
  ikon: string;
  /** Tab tujuan saat baris ditekan. */
  tab: string;
  keterangan: string;
}

const BARIS_TINDAKAN: BarisTindakan[] = [
  {
    kunci: 'menungguReview',
    label: 'Menunggu review stok',
    ikon: 'clipboard-check',
    tab: 'hari-ini',
    keterangan: 'Laporan picker sudah masuk dan menunggu keputusan admin.',
  },
  {
    kunci: 'menungguPersetujuanCabang',
    label: 'Menunggu persetujuan cabang',
    ikon: 'hourglass',
    tab: 'hari-ini',
    keterangan: 'Revisi qty sudah diputuskan admin dan menunggu cabang.',
  },
  {
    kunci: 'menungguDokumenRevisi',
    label: 'Dokumen perlu diterbitkan ulang',
    ikon: 'file',
    tab: 'pengiriman',
    keterangan: 'Checker menolak dokumen. Barang tidak boleh keluar sebelum terbit ulang.',
  },
  {
    kunci: 'selisihBelumDiputuskan',
    label: 'Selisih belum diputuskan',
    ikon: 'triangle-warning',
    tab: 'selisih',
    keterangan: 'Temuan penerimaan cabang: tagih, ganti, atau retur.',
  },
  {
    kunci: 'koreksiStokMenunggu',
    label: 'Koreksi stok menunggu',
    ikon: 'box',
    tab: 'stok',
    keterangan: 'Pengajuan koreksi dari PIC. Stok baru berubah setelah disetujui.',
  },
  {
    kunci: 'bukaKembaliMenunggu',
    label: 'Buka kembali menunggu',
    ikon: 'refresh',
    tab: 'pengiriman',
    keterangan: 'Cabang mengajukan pembukaan order yang sudah selesai.',
  },
];

export function TabPerluTindakan({
  total,
  rincian,
  onPindahTab,
}: {
  total: number;
  rincian: RincianTindakan;
  onPindahTab: (tab: string) => void;
}) {
  const adaKerja = total > 0;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-danger/40 bg-danger/5 p-4">
        <div className="flex items-center gap-2">
          <Icon name="triangle-warning" size={18} className="text-danger" />
          <h2 className="text-sm font-semibold text-danger">Perlu Tindakan</h2>
        </div>
        <p className="mt-1 text-3xl font-semibold leading-none tabular-nums text-danger">{total}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {adaKerja
            ? 'Pekerjaan berikut menunggu keputusan admin. Order tidak bergerak sampai salah satunya diselesaikan.'
            : 'Tidak ada pekerjaan yang menunggu keputusan. Semua order bergerak atau sudah selesai.'}
        </p>
      </div>

      <Bagian
        judul="Rincian"
        keterangan="Tekan satu baris untuk membuka tab tempat pekerjaannya diselesaikan."
      >
        {adaKerja ? (
          <div className="divide-y rounded-xl border">
            {BARIS_TINDAKAN.filter((b) => Number(rincian[b.kunci]) > 0).map((b) => (
              <button
                key={b.kunci}
                type="button"
                onClick={() => onPindahTab(b.tab)}
                className="flex w-full items-start gap-3 p-3 text-left transition-colors hover:bg-muted/50"
              >
                <Icon name={b.ikon} size={16} className="mt-0.5 shrink-0 text-danger" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{b.label}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-danger">
                      {rincian[b.kunci]}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-muted-foreground">{b.keterangan}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <Kosong pesan="Tidak ada yang menunggu keputusan." />
        )}
      </Bagian>
    </div>
  );
}

/** Ringkasan angka "Perlu Tindakan" untuk ditempel di atas semua tab. */
export function SpandukPerluTindakan({
  total,
  aktif,
  onClick,
}: {
  total: number;
  aktif: boolean;
  onClick: () => void;
}) {
  if (total <= 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors',
        aktif
          ? 'border-danger/60 bg-danger/10'
          : 'border-danger/30 bg-danger/5 hover:bg-danger/10',
      )}
    >
      <Icon name="triangle-warning" size={14} className="shrink-0 text-danger" />
      <span className="flex-1 text-xs font-medium text-danger">
        {total} pekerjaan menunggu tindakan
      </span>
      <span className="text-[10px] text-danger">buka</span>
    </button>
  );
}

/** Dipakai tab lain saat datanya kosong: arahkan ke tempat yang benar. */
export function PetunjukKosong({ pesan, ikon }: { pesan: string; ikon?: string }) {
  return <Kosong pesan={pesan} ikon={ikon} />;
}

export { AngkaKartu };
