// Bilah tampilan bersama: mode, urutan, arah, pencarian, filter cabang.
//
// Satu komponen untuk Pengiriman, Laporan, dan Rekap. Sebelumnya tiap halaman
// menumbuhkan kotak pencariannya sendiri dengan perilaku yang sedikit berbeda -
// dan tidak satu pun punya cara melihat daftar yang sama dengan pengelompokan
// lain. Permintaan aslinya persis ini: "satu daftar banyak cara melihat".
//
// Komponen ini TIDAK memutuskan apa pun. Ia hanya merender nilai yang diberikan
// dan memanggil balik saat pengguna mengubahnya. Semua keputusan (mode sah,
// pengelompokan, pemotongan) tinggal di `lib/tampilan.ts` dan diuji di Node.
//
// Tata letak: satu baris di desktop, bertumpuk di ponsel. Setiap kontrol punya
// label yang terlihat, bukan hanya placeholder - placeholder hilang begitu
// pengguna mengetik, dan kontrol tanpa label tidak bisa dipakai kembali.
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  MODE_TAMPIL,
  type KunciUrut,
  type ModeTampil,
  type NilaiBilah,
} from '@/lib/tampilan';

export interface OpsiCabang {
  readonly id: string;
  readonly nama: string;
}

/**
 * Nilai bilah berasal dari lib/tampilan.ts (satu sumber), bukan didefinisikan
 * ulang di sini: dua bentuk untuk satu nilai cepat menyimpang, dan halaman yang
 * mengirim bentuk yang salah ke server tidak akan menimbulkan error TypeScript.
 */
export type NilaiBilahTampilan = NilaiBilah;

export interface BilahTampilanProps {
  readonly nilai: NilaiBilahTampilan;
  readonly onUbah: (perubahan: Partial<NilaiBilahTampilan>) => void;
  /** Daftar cabang untuk disaring. Kosong = kontrol cabang tidak dirender. */
  readonly cabang?: readonly OpsiCabang[];
  /** Sembunyikan pemilih mode (mis. halaman yang hanya punya satu bentuk). */
  readonly tanpaMode?: boolean;
  readonly placeholderCari?: string;
}

const LABEL_KUNCI: Record<KunciUrut, string> = {
  tanggal: 'Tanggal',
  nota: 'No Nota',
  cabang: 'Cabang',
};

export function BilahTampilan({
  nilai,
  onUbah,
  cabang,
  tanpaMode,
  placeholderCari,
}: BilahTampilanProps) {
  const daftarCabang = Array.isArray(cabang) ? cabang : [];
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-3">
      <div className="min-w-0 flex-1 sm:flex-none">
        <label
          htmlFor="bilah-cari"
          className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Cari
        </label>
        <div className="relative">
          <Icon
            name="search"
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="bilah-cari"
            value={nilai.cari}
            onChange={(e) => onUbah({ cari: e.target.value })}
            placeholder={placeholderCari || 'Cari nomor, cabang, barang'}
            className="h-9 w-full pl-8 sm:w-64"
          />
        </div>
      </div>

      {!tanpaMode && (
        <div>
          <label
            htmlFor="bilah-mode"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Tampilan
          </label>
          <Select
            value={nilai.mode}
            onValueChange={(v) => onUbah({ mode: v as ModeTampil })}
          >
            <SelectTrigger id="bilah-mode" className="h-9 w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODE_TAMPIL.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div>
        <label
          htmlFor="bilah-urut"
          className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Urutkan
        </label>
        <Select
          value={nilai.kunciUrut}
          onValueChange={(v) => onUbah({ kunciUrut: v as KunciUrut })}
        >
          <SelectTrigger id="bilah-urut" className="h-9 w-full sm:w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LABEL_KUNCI) as KunciUrut[]).map((k) => (
              <SelectItem key={k} value={k}>
                {LABEL_KUNCI[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <button
        type="button"
        onClick={() => onUbah({ arah: nilai.arah === 'naik' ? 'turun' : 'naik' })}
        className={cn(
          'inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium',
          'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
        aria-label={nilai.arah === 'naik' ? 'Urutan menaik, ubah ke menurun' : 'Urutan menurun, ubah ke menaik'}
        title={nilai.arah === 'naik' ? 'Menaik' : 'Menurun'}
      >
        <Icon name="arrow-up" size={14} className={nilai.arah === 'turun' ? 'rotate-180' : ''} />
        {nilai.arah === 'naik' ? 'Naik' : 'Turun'}
      </button>

      {daftarCabang.length > 0 && (
        <div>
          <label
            htmlFor="bilah-cabang"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Cabang
          </label>
          <Select value={nilai.cabang} onValueChange={(v) => onUbah({ cabang: v })}>
            <SelectTrigger id="bilah-cabang" className="h-9 w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semua">Semua cabang</SelectItem>
              {daftarCabang.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nama || c.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
