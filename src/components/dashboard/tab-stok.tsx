// Tab "Stok": pengajuan koreksi dan barang yang menipis.
//
// Dua bagian ini sengaja dipisah tegas. Koreksi stok adalah USULAN yang belum
// mengubah apa pun; daftar barang menipis adalah keputusan pembelian. Menyatukan
// keduanya membuat admin mengira stok sudah berubah padahal baru diajukan.
import { Icon } from '../ui/icon';
import { Bagian, Kosong, Tanda, waktuRingkas } from './kartu';
import type { BarangMenipis, BarisKoreksi } from './tipe';

const LABEL_STATUS: Record<string, string> = {
  MENUNGGU: 'Menunggu keputusan',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
};

const WARNA_STATUS: Record<string, string> = {
  MENUNGGU: 'warning',
  DISETUJUI: 'success',
  DITOLAK: 'danger',
};

export function TabStok({
  koreksi,
  menipis,
  terbatas,
}: {
  koreksi: BarisKoreksi[];
  menipis: BarangMenipis[];
  terbatas: boolean;
}) {
  const menunggu = koreksi.filter((k) => String(k.status) === 'MENUNGGU');
  const lain = koreksi.filter((k) => String(k.status) !== 'MENUNGGU');

  return (
    <div className="space-y-3">
      <Bagian
        judul="Koreksi stok menunggu"
        keterangan="Stok BELUM berubah. Angka baru berlaku setelah admin menyetujui."
      >
        {menunggu.length === 0 ? (
          <Kosong pesan="Tidak ada pengajuan koreksi stok." ikon="box" />
        ) : (
          <div className="space-y-2">
            {menunggu.map((k) => (
              <KartuKoreksi key={k.id} baris={k} />
            ))}
          </div>
        )}
      </Bagian>

      {lain.length > 0 ? (
        <Bagian judul="Riwayat koreksi" keterangan="Pengajuan yang sudah diputuskan.">
          <div className="space-y-2">
            {lain.map((k) => (
              <KartuKoreksi key={k.id} baris={k} />
            ))}
          </div>
        </Bagian>
      ) : null}

      {!terbatas ? (
        <Bagian
          judul="Stok menipis"
          keterangan="Lima atau kurang. Daftar ini hanya untuk admin: ambangnya keputusan pembelian."
        >
          {menipis.length === 0 ? (
            <Kosong pesan="Tidak ada barang dengan stok menipis." ikon="check-circle" />
          ) : (
            <div className="divide-y rounded-xl border">
              {menipis.map((b) => (
                <div key={b.kode} className="flex items-center justify-between gap-2 p-2.5">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-semibold">{b.kode}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{b.nama}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums text-danger">{b.stok}</div>
                    <div className="text-[10px] text-muted-foreground">{b.satuan || 'unit'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Bagian>
      ) : null}
    </div>
  );
}

function KartuKoreksi({ baris }: { baris: BarisKoreksi }) {
  const selisih = Number(baris.selisih) || 0;
  return (
    <div className="rounded-xl border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold">{baris.kode_barang}</span>
            <Tanda nada={WARNA_STATUS[String(baris.status)] || 'muted'}>
              {LABEL_STATUS[String(baris.status)] || baris.status}
            </Tanda>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {baris.nomor}
            {baris.diajukan_oleh ? ' - diajukan ' + baris.diajukan_oleh : ''}
          </p>
        </div>
        <span className="text-[10px] text-muted-foreground">{waktuRingkas(baris.created_at)}</span>
      </div>

      <div className="mt-2 flex items-center gap-3 text-[11px]">
        <span className="text-muted-foreground">
          Sebelum <span className="font-medium tabular-nums">{baris.stok_sebelum}</span>
        </span>
        <Icon name="arrow-left" size={11} className="rotate-180 text-muted-foreground" />
        <span className="text-muted-foreground">
          Sesudah <span className="font-medium tabular-nums">{baris.stok_sesudah}</span>
        </span>
        <span className={selisih === 0 ? 'text-muted-foreground' : 'font-medium text-danger'}>
          ({selisih > 0 ? '+' : ''}
          {selisih})
        </span>
      </div>

      {baris.alasan ? (
        <p className="mt-2 rounded-md bg-muted/60 px-2 py-1 text-[11px] leading-snug">
          {baris.alasan}
        </p>
      ) : null}
    </div>
  );
}
