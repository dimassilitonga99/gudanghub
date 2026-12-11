// Perender kelompok tampil dengan judul yang bisa dilipat.
//
// Kenapa dilipat: satu daftar bisa berisi ratusan baris. Tanpa lipatan,
// pengguna harus menggulir melewati kelompok yang tidak sedang dikerjakan untuk
// mencapai kelompok berikutnya - dan posisi gulirnya hilang setiap kali daftar
// disegarkan.
//
// Keadaan lipatan disimpan di MEMORI SESI (state komponen), bukan di database.
// Lipatan adalah pilihan sesaat saat melihat, bukan preferensi yang layak
// ditanyakan ke server setiap kali halaman dibuka. Kalau disimpan di DB,
// pengguna yang pernah melipat satu kelompok akan mendapatinya tetap terlipat
// berhari-hari kemudian tanpa ingat pernah melakukannya.
//
// Komponen ini tidak tahu apa pun tentang mode tampilan atau isi barisnya:
// `renderBaris` diserahkan pemanggil. Itu membuat pengelompokan tetap satu
// sumber kebenaran di `lib/tampilan.ts`.
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { TransisiBaris, TransisiDaftar } from '@/components/ui/transisi';
import { cn } from '@/lib/utils';
import type { KelompokTampil } from '@/lib/tampilan';

export interface KelompokProps<T> {
  readonly kelompok: readonly KelompokTampil<T>[];
  readonly renderBaris: (baris: T, indeks: number) => ReactNode;
  /** Kunci kelompok yang mulai terlipat. */
  readonly mulaiTerlipat?: readonly string[];
  /**
   * Kunci unik per baris, dipakai animasi masuk/keluar.
   *
   * WAJIB diserahkan pemanggil: hanya pemanggil yang tahu apa yang membuat dua
   * baris berbeda (id order, atau id order + id barang pada mode Per Item).
   * Mengarang kunci dari indeks berarti baris TIDAK beranimasi saat isinya
   * berubah - indeksnya tetap sama - dan beranimasi salah saat baris lain
   * disisipkan di atasnya.
   */
  readonly kunciBaris: (baris: T, indeks: number) => string;
}

export function DaftarKelompok<T>({
  kelompok,
  renderBaris,
  mulaiTerlipat,
  kunciBaris,
}: KelompokProps<T>) {
  const [terlipat, setTerlipat] = useState<ReadonlySet<string>>(
    () => new Set(Array.isArray(mulaiTerlipat) ? mulaiTerlipat : []),
  );

  const alih = (kunci: string) =>
    setTerlipat((lama) => {
      const baru = new Set(lama);
      if (baru.has(kunci)) baru.delete(kunci);
      else baru.add(kunci);
      return baru;
    });

  return (
    <div className="space-y-3">
      {kelompok.map((k) => {
        const lipat = terlipat.has(k.kunci);
        return (
          <section key={k.kunci} className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => alih(k.kunci)}
                aria-expanded={!lipat}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold',
                  'text-foreground hover:bg-accent',
                )}
              >
                <Icon
                  name="angle-small-down"
                  size={16}
                  className={cn('transition-transform', lipat && '-rotate-90')}
                />
                {k.judul}
              </button>
              {k.ringkas && (
                <span className="text-xs text-muted-foreground">{k.ringkas}</span>
              )}
              <span className="rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground">
                {k.baris.length}
              </span>
            </div>
            {!lipat && (
              // `div` pembungkus HARUS di LUAR `TransisiDaftar`. Kalau ia berada
              // di antara `AnimatePresence` dan baris-barisnya, yang dilihat
              // `AnimatePresence` hanyalah SATU anak tetap yang tidak pernah
              // berganti - dan `initial={false}` lalu menekan animasi masuk
              // SELURUH keturunannya. Akibatnya tidak ada animasi masuk sama
              // sekali; itu terbukti hanya lewat pengukuran `transform` di
              // peramban, bukan dari membaca kode.
              <div className="space-y-2">
                <TransisiDaftar>
                  {k.baris.map((b, i) => (
                    <TransisiBaris key={kunciBaris(b, i)} kunci={kunciBaris(b, i)}>
                      {renderBaris(b, i)}
                    </TransisiBaris>
                  ))}
                </TransisiDaftar>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
