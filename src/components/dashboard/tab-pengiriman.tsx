// Tab "Pengiriman": antrean yang sedang bergerak.
//
// Yang ditampilkan hanya order yang SUDAH punya baris pengiriman. Order yang
// belum sampai tahap itu ada di tab Hari Ini - mencampurnya di sini membuat
// daftar penuh order yang tidak bisa dikerjakan dari layar ini.
import { Link } from 'react-router-dom';
import { Icon } from '../ui/icon';
import { Bagian, Kosong, Tanda, waktuRingkas } from './kartu';
import { LABEL_STATUS, WARNA_STATUS } from '@/lib/pengiriman';
import { badgePengiriman } from '@/lib/dashboard';
import type { BarisPengiriman } from './tipe';

export function TabPengiriman({ baris }: { baris: BarisPengiriman[] }) {
  return (
    <div className="space-y-3">
      <Bagian
        judul="Pengiriman berjalan"
        keterangan="Order yang dokumennya sudah terbit dan barangnya bergerak atau menunggu penyelesaian."
      >
        {baris.length === 0 ? (
          <Kosong pesan="Tidak ada pengiriman yang sedang berjalan." ikon="truck-side" />
        ) : (
          <div className="space-y-2">
            {baris.map((p) => {
              const status = String(p.status || '').toUpperCase();
              const label =
                (LABEL_STATUS as Record<string, string>)[status] || status || 'Tidak dikenal';
              const warna = (WARNA_STATUS as Record<string, string>)[status] || 'muted';
              const diJalan = Boolean(p.berangkat_at) && !p.sampai_at;
              // Badge dihitung di fungsi murni, bukan di JSX: keputusan
              // bercabang di dalam komponen tidak bisa diuji tanpa merender
              // seluruh halaman.
              const badge = badgePengiriman(p);
              return (
                <Link
                  key={p.id}
                  to={'/pengiriman/' + encodeURIComponent(p.id)}
                  className="block rounded-xl border p-3 transition-colors hover:bg-muted/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{p.nomor}</span>
                        <Tanda nada={warna}>{label}</Tanda>
                        {badge ? <Tanda nada="info">{badge}</Tanda> : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{p.cabang_nama}</p>
                    </div>
                    <Icon name="arrow-left" size={14} className="rotate-180 text-muted-foreground" />
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] sm:grid-cols-4">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Icon name="truck-side" size={11} /> {p.truk || '-'}
                    </span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Icon name="route" size={11} /> {p.plat || '-'}
                    </span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Icon name="user" size={11} /> {p.supir || '-'}
                    </span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Icon name="clock" size={11} /> {waktuRingkas(p.berangkat_at)}
                    </span>
                  </div>

                  {diJalan ? (
                    <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-info">
                      <Icon name="route" size={11} /> Dalam perjalanan, belum sampai
                    </p>
                  ) : null}
                </Link>
              );
            })}
          </div>
        )}
      </Bagian>
    </div>
  );
}
