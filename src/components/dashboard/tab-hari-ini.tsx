// Tab "Hari Ini": angka order hari ini menurut tanggal WITA.
//
// Angka di sini dihitung server, bukan klien. Kalau klien yang menjumlah, dua
// peramban yang dibuka pada jam berbeda bisa menampilkan angka berbeda untuk
// hari yang sama.
import { Icon } from '../ui/icon';
import { AngkaKartu, Bagian, Kosong } from './kartu';
import type { RingkasanHariIni } from './tipe';

export function TabHariIni({
  hariIni,
  ringkasan,
  terbatas,
}: {
  hariIni: string;
  ringkasan: RingkasanHariIni;
  terbatas: boolean;
}) {
  return (
    <div className="space-y-3">
      <Bagian
        judul="Order masuk hari ini"
        keterangan={
          'Tanggal ' +
          hariIni +
          ' (WITA)' +
          (terbatas ? ' - hanya cabang Anda.' : ' - seluruh cabang.')
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <AngkaKartu label="Order masuk" nilai={ringkasan.orderMasuk} ikon="list-check" />
          <AngkaKartu
            label="Masih diproses"
            nilai={ringkasan.masihProses}
            ikon="hourglass"
            nada="info"
          />
          <AngkaKartu label="Siap kirim" nilai={ringkasan.siapKirim} ikon="box" nada="info" />
          {/* Angka `diJalan` hanya menghitung order BERTANGGAL HARI INI, sedangkan
              `trukDiJalan` menghitung seluruh truk yang belum sampai tanpa batas
              tanggal. Dulu keduanya ditampilkan dalam satu kartu sehingga muncul
              "0" dengan keterangan "1 truk belum sampai" - terbaca seperti salah
              hitung padahal dua cakupan berbeda. Cakupan keterangan kini disebut
              eksplisit. */}
          <AngkaKartu
            label="Di jalan"
            nilai={ringkasan.diJalan}
            ikon="truck-side"
            nada="info"
            keterangan={
              ringkasan.trukDiJalan > 0
                ? ringkasan.trukDiJalan + ' truk belum sampai (semua tanggal)'
                : undefined
            }
          />
          <AngkaKartu label="Selesai" nilai={ringkasan.selesai} ikon="check-circle" nada="aman" />
          <AngkaKartu
            label="Bermasalah"
            nilai={ringkasan.bermasalah}
            ikon="triangle-warning"
            nada={ringkasan.bermasalah > 0 ? 'bahaya' : 'netral'}
          />
        </div>
      </Bagian>

      {ringkasan.orderMasuk === 0 ? (
        <Kosong
          pesan="Belum ada order masuk hari ini. Order yang masuk setelah tengah malam WITA akan muncul di sini."
          ikon="list-check"
        />
      ) : null}

      <div className="rounded-xl border bg-muted/30 p-3">
        <div className="flex items-start gap-2">
          <Icon name="clock" size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
          <p className="text-[11px] leading-snug text-muted-foreground">
            Tanggal dihitung menurut WITA, bukan UTC. Order yang masuk pukul 01.00 WITA
            dihitung hari ini, bukan kemarin.
          </p>
        </div>
      </div>
    </div>
  );
}
