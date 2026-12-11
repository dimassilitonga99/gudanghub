// Panel pengaturan tombol aksi daftar pengiriman.
//
// Kenapa panel ini ada padahal preferensinya sudah dibaca halaman: tanpa panel,
// satu-satunya cara mengubah tombol mana yang tampil adalah mengirim PATCH ke
// API langsung. Fitur yang hanya bisa dipakai lewat curl bukan fitur.
//
// Aturan yang dipegang panel ini:
//
// 1. Aksi WAJIB (`putuskan`, `periksa`) tidak punya tombol sembunyikan sama
//    sekali. Server tetap menolaknya kalau dikirim lewat API langsung, tetapi
//    menghilangkan tombolnya membuat pengguna tidak mencoba sesuatu yang pasti
//    ditolak.
// 2. Aksi yang SUDAH tersembunyi tetap tampil di daftar ini (dicoret), supaya
//    bisa ditampilkan kembali. Daftar yang hanya memuat aksi tampil membuat
//    aksi yang pernah disembunyikan hilang selamanya dari layar.
// 3. Yang disimpan adalah SELURUH urutan, bukan hanya yang digeser: urutan
//    itulah yang dipakai `susunAksi()` sebagai dasar tombol.
// 4. Panel tidak menyimpan sendiri. Ia menyerahkan nilai ke pemanggil, yang
//    mengirim PATCH lalu memakai RESPONS server sebagai sumber kebenaran.
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  AKSI_SAH,
  ID_AKSI_WAJIB,
  bolehSembunyikanAksi,
  preferensiAksiDari,
  urutanAksiLengkap,
  type PreferensiTampilanServer,
} from '@/lib/tampilan';

export interface PengaturanAksiProps {
  readonly preferensi: PreferensiTampilanServer;
  readonly onSimpan: (nilai: { aksiTersembunyi: string[]; aksiUrutan: string[] }) => void;
  readonly onTutup: () => void;
  readonly menyimpan: boolean;
}

export function PengaturanAksi({ preferensi, onSimpan, onTutup, menyimpan }: PengaturanAksiProps) {
  const [urutan, setUrutan] = useState<string[]>(() => [...urutanAksiLengkap(preferensi)]);
  const [tersembunyi, setTersembunyi] = useState<string[]>(() => [
    ...(preferensiAksiDari(preferensi).aksiTersembunyi ?? []),
  ]);

  const geser = (idx: number, arah: -1 | 1) => {
    const target = idx + arah;
    if (target < 0 || target >= urutan.length) return;
    const salinan = [...urutan];
    [salinan[idx], salinan[target]] = [salinan[target], salinan[idx]];
    setUrutan(salinan);
  };

  const alihkan = (id: string) => {
    // TIDAK ada pemeriksaan `bolehSembunyikanAksi` di sini. Tombolnya sudah
    // dimatikan untuk aksi wajib, jadi cabang ini tidak pernah tercapai - dan
    // penjaga yang tidak terjangkau tidak bisa dibuktikan tes mana pun. Aturan
    // "aksi wajib tidak bisa disembunyikan" ditegakkan di SATU tempat:
    // `bolehSembunyikanAksi`, yang dipakai `disabled` tombol itu.
    setTersembunyi((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-3" data-pengaturan-aksi>
      <div className="rounded-xl border bg-muted/30 p-3">
        <p className="text-[11px] leading-snug text-muted-foreground">
          Pengaturan ini tersimpan di akun Anda, bukan di perangkat ini. Tombol{' '}
          <span className="font-medium text-foreground">Putuskan Selisih</span> dan{' '}
          <span className="font-medium text-foreground">Periksa Fisik</span> selalu tampil: keduanya
          satu-satunya jalan keluar dari keadaan yang menahan barang.
        </p>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-semibold">Urutan dan tombol yang tampil</h3>
        <div className="divide-y rounded-xl border">
          {urutan.map((id, idx) => {
            const aksi = AKSI_SAH.find((a) => a.id === id);
            if (!aksi) return null;
            const wajib = ID_AKSI_WAJIB.includes(id);
            const sembunyi = tersembunyi.includes(id);
            return (
              <div key={id} data-aksi-urutan={id} className="flex items-center gap-2 p-2">
                <span className="w-4 text-center text-[10px] tabular-nums text-muted-foreground">
                  {idx + 1}
                </span>
                <span
                  className={cn(
                    'flex-1 text-xs',
                    sembunyi && !wajib && 'text-muted-foreground line-through',
                  )}
                >
                  {aksi.label}
                  {wajib ? (
                    <span className="ml-1.5 text-[10px] text-muted-foreground">
                      (selalu tampil)
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => geser(idx, -1)}
                  disabled={idx === 0}
                  className="rounded p-1 text-muted-foreground disabled:opacity-30"
                  aria-label={'Naikkan ' + aksi.label}
                >
                  <Icon name="arrow-left" size={12} className="-rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => geser(idx, 1)}
                  disabled={idx === urutan.length - 1}
                  className="rounded p-1 text-muted-foreground disabled:opacity-30"
                  aria-label={'Turunkan ' + aksi.label}
                >
                  <Icon name="arrow-left" size={12} className="rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => alihkan(id)}
                  disabled={!bolehSembunyikanAksi(id)}
                  className={cn(
                    'rounded p-1',
                    wajib ? 'text-muted-foreground opacity-30' : 'text-muted-foreground',
                  )}
                  aria-label={sembunyi ? 'Tampilkan ' + aksi.label : 'Sembunyikan ' + aksi.label}
                >
                  <Icon name={sembunyi ? 'eye' : 'lock'} size={12} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onTutup} disabled={menyimpan}>
          Batal
        </Button>
        <Button
          size="sm"
          disabled={menyimpan}
          onClick={() => onSimpan({ aksiTersembunyi: tersembunyi, aksiUrutan: urutan })}
        >
          {menyimpan ? 'Menyimpan...' : 'Simpan pengaturan'}
        </Button>
      </div>
    </div>
  );
}
