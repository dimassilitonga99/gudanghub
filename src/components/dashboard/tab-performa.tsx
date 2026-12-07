// Tab "Performa": berapa lama order berjalan dan berapa yang berhenti.
//
// Angka di sini sengaja TIDAK memakai grafik. Dashboard ini dibuka pagi hari
// untuk memutuskan apa yang dikerjakan, bukan untuk membaca tren; satu angka
// rata-jam lebih berguna daripada grafik yang perlu ditafsirkan.
import { AngkaKartu, Bagian } from './kartu';
import { Icon } from '../ui/icon';

export function TabPerforma({
  orderSelesai,
  rataJam,
  denganMasalah,
  onBukaPanelLama,
}: {
  orderSelesai: number;
  rataJam: number;
  denganMasalah: number;
  onBukaPanelLama: () => void;
}) {
  return (
    <div className="space-y-3">
      <Bagian judul="Tujuh hari terakhir" keterangan="Dihitung dari order yang masuk tujuh hari terakhir.">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <AngkaKartu label="Order selesai" nilai={orderSelesai} ikon="check-double" nada="aman" />
          <AngkaKartu
            label="Rata-rata jam"
            nilai={rataJam.toFixed(1)}
            ikon="clock"
            keterangan="Dari order masuk sampai selesai"
          />
          <AngkaKartu
            label="Dengan masalah"
            nilai={denganMasalah}
            ikon="triangle-warning"
            nada={denganMasalah > 0 ? 'hati-hati' : 'netral'}
          />
        </div>
      </Bagian>

      <div className="rounded-xl border bg-muted/30 p-3">
        <div className="flex items-start gap-2">
          <Icon name="triangle-warning" size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
          <div className="text-[11px] leading-snug text-muted-foreground">
            <p>
              Angka rata-rata jam dihitung dari order yang sudah selesai. Order yang masih
              berjalan tidak ikut dihitung, jadi angkanya tidak membaik hanya karena ada order
              baru yang belum lama masuk.
            </p>
            <button
              type="button"
              onClick={onBukaPanelLama}
              className="mt-2 font-medium text-foreground underline underline-offset-2"
            >
              Buka laporan lengkap dan grafik
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
