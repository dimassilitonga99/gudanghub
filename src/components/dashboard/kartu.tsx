// Kartu angka dan label kecil yang dipakai bersama oleh keenam tab.
//
// Disatukan supaya keenam tab memakai ukuran, warna, dan tanda yang sama.
// Dashboard yang tiap tabnya mengatur sendiri tampilan angka akan membuat
// admin membandingkan dua angka yang sebenarnya berbeda arti.
import type { ReactNode } from 'react';
import { Icon } from '../ui/icon';
import { cn } from '@/lib/utils';

export function AngkaKartu({
  label,
  nilai,
  keterangan,
  nada = 'netral',
  ikon,
}: {
  label: string;
  nilai: number | string;
  keterangan?: string;
  nada?: 'netral' | 'bahaya' | 'hati-hati' | 'aman' | 'info';
  ikon?: string;
}) {
  const warna = {
    netral: 'text-foreground',
    bahaya: 'text-danger',
    'hati-hati': 'text-warning',
    aman: 'text-success',
    info: 'text-info',
  }[nada];

  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
        {ikon ? <Icon name={ikon} size={12} /> : null}
        <span>{label}</span>
      </div>
      <div className={cn('mt-1 text-2xl font-semibold leading-none tabular-nums', warna)}>
        {nilai}
      </div>
      {keterangan ? (
        <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{keterangan}</div>
      ) : null}
    </div>
  );
}

export function Kosong({ pesan, ikon = 'check-circle' }: { pesan: string; ikon?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-8 text-center">
      <Icon name={ikon} size={22} className="text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{pesan}</p>
    </div>
  );
}

export function Bagian({
  judul,
  keterangan,
  aksi,
  children,
}: {
  judul: string;
  keterangan?: string;
  aksi?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{judul}</h3>
          {keterangan ? (
            <p className="text-[11px] text-muted-foreground">{keterangan}</p>
          ) : null}
        </div>
        {aksi}
      </div>
      {children}
    </section>
  );
}

export function Tanda({ children, nada }: { children: ReactNode; nada: string }) {
  const warna: Record<string, string> = {
    danger: 'bg-danger/10 text-danger border-danger/30',
    warning: 'bg-warning/10 text-warning border-warning/30',
    success: 'bg-success/10 text-success border-success/30',
    info: 'bg-info/10 text-info border-info/30',
    muted: 'bg-muted text-muted-foreground border-border',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
        warna[nada] || warna.muted,
      )}
    >
      {children}
    </span>
  );
}

/** Format rupiah ringkas untuk kartu: 1.250.000 -> Rp1,3 jt. */
export function rupiahRingkas(nilai: number): string {
  const n = Number(nilai) || 0;
  if (Math.abs(n) >= 1_000_000_000) return 'Rp' + (n / 1_000_000_000).toFixed(1).replace('.', ',') + ' M';
  if (Math.abs(n) >= 1_000_000) return 'Rp' + (n / 1_000_000).toFixed(1).replace('.', ',') + ' jt';
  if (Math.abs(n) >= 1_000) return 'Rp' + (n / 1_000).toFixed(0) + ' rb';
  return 'Rp' + n.toFixed(0);
}

/** Tanggal-waktu WITA ringkas; kosong jadi tanda hubung, bukan "Invalid Date". */
export function waktuRingkas(nilai: string | null | undefined): string {
  if (!nilai) return '-';
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
