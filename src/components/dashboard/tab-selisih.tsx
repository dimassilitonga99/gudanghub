// Tab "Selisih": temuan penerimaan dan keputusannya.
//
// Temuan yang BELUM diputuskan ditaruh paling atas dan ditandai merah. Itulah
// satu-satunya bagian tab ini yang memblokir penyelesaian order; sisanya
// riwayat. Tanpa pemisahan itu, admin harus membaca seluruh daftar untuk tahu
// mana yang masih menggantung.
import { Icon } from '../ui/icon';
import { cn } from '@/lib/utils';
import { selisihTerpotong } from '@/lib/dashboard';
import { Bagian, Kosong, Tanda, waktuRingkas } from './kartu';
import type { BarisSelisih } from './tipe';

const LABEL_KEPUTUSAN: Record<string, string> = {
  TAGIH: 'Ditagihkan',
  GANTI: 'Diganti',
  RETUR: 'Diretur',
};

const LABEL_HASIL: Record<string, string> = {
  KURANG_LEBIH: 'Kurang/Lebih',
  SALAH_BARANG: 'Salah Barang',
  SESUAI: 'Sesuai',
};

function formatSelisih(nilai: number | null): string {
  if (nilai === null || nilai === undefined) return '-';
  const n = Number(nilai);
  if (!Number.isFinite(n)) return '-';
  if (n === 0) return '0';
  return (n > 0 ? '+' : '') + n;
}

export function TabSelisih({
  terbuka,
  baris,
  terbatas,
}: {
  terbuka: number;
  baris: BarisSelisih[];
  terbatas: boolean;
}) {
  const belum = baris.filter((b) => !String(b.keputusan || '').trim());
  const sudah = baris.filter((b) => String(b.keputusan || '').trim());
  // Keputusan "dipotong atau tidak" ada di `selisihTerpotong` (lib/dashboard.ts)
  // supaya bisa diuji tanpa merender komponen.
  const terpotong = selisihTerpotong(terbatas, terbuka, belum.length);

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'rounded-xl border p-3',
          terbuka > 0 ? 'border-danger/40 bg-danger/5' : 'border-border bg-muted/30',
        )}
      >
        <div className="flex items-center gap-2">
          <Icon
            name="triangle-warning"
            size={15}
            className={terbuka > 0 ? 'text-danger' : 'text-muted-foreground'}
          />
          <span className="text-sm font-semibold">
            {terbuka > 0 ? terbuka + ' selisih belum diputuskan' : 'Semua selisih sudah diputuskan'}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
          {terbuka > 0
            ? 'Order dengan selisih terbuka tidak bisa diselesaikan. Tentukan tagih, ganti, atau retur.'
            : 'Temuan yang sudah diputuskan tetap tersimpan di sini sebagai riwayat.'}
        </p>
        {terpotong ? (
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Daftar di bawah menampilkan {belum.length} dari {terbuka} temuan terbaru.
          </p>
        ) : null}
      </div>

      <Bagian judul="Belum diputuskan" keterangan="Urut dari temuan terbaru.">
        {belum.length === 0 ? (
          <Kosong pesan="Tidak ada selisih yang menunggu keputusan." />
        ) : (
          <div className="space-y-2">
            {belum.map((b) => (
              <KartuSelisih key={b.id} baris={b} belum />
            ))}
          </div>
        )}
      </Bagian>

      {sudah.length > 0 ? (
        <Bagian judul="Sudah diputuskan" keterangan="Riwayat keputusan atas temuan penerimaan.">
          <div className="space-y-2">
            {sudah.map((b) => (
              <KartuSelisih key={b.id} baris={b} belum={false} />
            ))}
          </div>
        </Bagian>
      ) : null}
    </div>
  );
}

function KartuSelisih({ baris, belum }: { baris: BarisSelisih; belum: boolean }) {
  const hasil = String(baris.hasil || '');
  return (
    <div
      className={cn(
        'rounded-xl border p-3',
        belum ? 'border-danger/30 bg-danger/5' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold">{baris.nomor}</span>
            <Tanda nada={hasil === 'SALAH_BARANG' ? 'danger' : 'warning'}>
              {LABEL_HASIL[hasil] || hasil || 'Temuan'}
            </Tanda>
            {baris.tahap === 'PENERIMA' ? <Tanda nada="info">penerimaan cabang</Tanda> : null}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {baris.cabang_nama} - {baris.kode_barang} {baris.nama_barang}
          </p>
        </div>
        {belum ? (
          <span className="text-[10px] font-medium text-danger">menunggu keputusan</span>
        ) : (
          <Tanda nada="success">{LABEL_KEPUTUSAN[baris.keputusan] || baris.keputusan}</Tanda>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
        <div>
          <div className="text-muted-foreground">Surat</div>
          <div className="font-medium tabular-nums">{baris.qty_surat ?? '-'}</div>
        </div>
        <div>
          <div className="text-muted-foreground">Nyata</div>
          <div className="font-medium tabular-nums">{baris.qty_nyata ?? '-'}</div>
        </div>
        <div>
          <div className="text-muted-foreground">Selisih</div>
          <div
            className={cn(
              'font-medium tabular-nums',
              Number(baris.selisih) !== 0 ? 'text-danger' : 'text-muted-foreground',
            )}
          >
            {formatSelisih(baris.selisih)}
          </div>
        </div>
      </div>

      {baris.catatan ? (
        <p className="mt-2 rounded-md bg-muted/60 px-2 py-1 text-[11px] leading-snug">
          {baris.catatan}
        </p>
      ) : null}

      {!belum && baris.keputusan_alasan ? (
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          Alasan: {baris.keputusan_alasan}
          {baris.diputuskan_oleh ? ' - ' + baris.diputuskan_oleh : ''}
          {baris.diputuskan_at ? ', ' + waktuRingkas(baris.diputuskan_at) : ''}
        </p>
      ) : null}
    </div>
  );
}
