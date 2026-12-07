// Halaman label barcode: daftar barang, pilih layout, cetak, tandai sudah dicetak.
//
// Kenapa halaman ini ada: sebagian barang punya barcode pabrik, sebagian harus
// dilabeli sendiri, dan sebagian belum punya sama sekali. Tanpa satu layar yang
// menunjukkan mana yang mana, label tercetak kosong atau tidak tercetak sama
// sekali - dan barang masuk gudang tanpa bisa dipindai.
//
// Tiga aturan yang dipegang halaman ini:
//
//   1. Barang yang barcode-nya kosong TIDAK diberi tombol cetak. Mencetak label
//      kosong lebih buruk daripada tidak mencetak: kelihatannya sudah beres.
//   2. Pilihan layout (A4 stiker / thermal) disimpan di perangkat, bukan di
//      server. Ini pilihan printer yang sedang dipakai, bukan preferensi akun.
//   3. "Tandai sudah dicetak" hanya mengirim kode yang BENAR-BENAR tercetak di
//      halaman ini, bukan seluruh hasil pencarian.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { label as apiLabel } from '@/lib/api';
import { bisaCode39, code39, lebarCode39, batangGelap } from '@/lib/barcode';

interface BarisLabel {
  kode: string;
  nama: string;
  kategori: string;
  satuan: string;
  stok: number;
  sumber: 'PABRIK' | 'LABEL_NN' | 'TIDAK_ADA';
  barcode: string;
  tercetak: boolean;
  perluDilengkapi: boolean;
  alasan: string;
}

interface RingkasanLabel {
  total: number;
  belumDicetak: number;
  tanpaBarcode: number;
  labelNN: number;
  pabrik: number;
}

type Layout = 'a4' | 'thermal';

const KUNCI_LAYOUT = 'gudanghub_label_layout';

const LABEL_SUMBER: Record<string, string> = {
  PABRIK: 'Barcode pabrik',
  LABEL_NN: 'Label NN',
  TIDAK_ADA: 'Belum ditentukan',
};

// ── Gambar barcode ──────────────────────────────────────────────────────

/**
 * Barcode sebagai SVG. Tinggi batang tetap, lebar mengikuti jumlah batang,
 * sehingga barcode panjang tidak dipaksa masuk kotak sempit dan berubah
 * menjadi garis-garis yang tidak terbaca pemindai.
 */
function Barcode({ nilai, tinggi = 34 }: { nilai: string; tinggi?: number }) {
  const pola = useMemo(() => {
    try {
      return bisaCode39(nilai) ? code39(nilai) : null;
    } catch {
      return null;
    }
  }, [nilai]);

  if (!pola) {
    return (
      <div className="flex h-10 items-center justify-center rounded border border-danger/40 bg-danger/5 px-1 text-center text-[9px] leading-tight text-danger">
        Barcode tidak bisa dicetak
      </div>
    );
  }

  const total = lebarCode39(pola);
  const batang = batangGelap(pola);

  return (
    <svg
      viewBox={'0 0 ' + total + ' ' + tinggi}
      preserveAspectRatio="none"
      className="h-10 w-full"
      role="img"
      aria-label={'Barcode ' + nilai}
    >
      <rect x="0" y="0" width={total} height={tinggi} fill="#ffffff" />
      {batang.map((b, i) => (
        <rect key={i} x={b.x} y="0" width={b.lebar} height={tinggi} fill="#000000" />
      ))}
    </svg>
  );
}

// ── Satu label ──────────────────────────────────────────────────────────

function SatuLabel({ baris }: { baris: BarisLabel }) {
  return (
    <div className="flex h-full flex-col justify-between gap-0.5 rounded border border-black/20 bg-white p-1 text-black">
      <div className="min-w-0">
        <div className="truncate text-[8px] font-semibold leading-tight">{baris.nama || '-'}</div>
        <div className="truncate font-mono text-[7px] leading-tight text-black/70">{baris.kode}</div>
      </div>
      {baris.perluDilengkapi ? (
        <div className="flex h-10 items-center justify-center rounded border border-red-400 px-1 text-center text-[7px] leading-tight text-red-700">
          {baris.alasan || 'Barcode belum siap'}
        </div>
      ) : (
        <Barcode nilai={baris.barcode} />
      )}
      <div className="truncate text-center font-mono text-[7px] leading-tight">{baris.barcode || '-'}</div>
    </div>
  );
}

// ── Halaman ─────────────────────────────────────────────────────────────

export default function Label() {
  const [baris, setBaris] = useState<BarisLabel[]>([]);
  const [ringkasan, setRingkasan] = useState<RingkasanLabel | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState('');
  const [q, setQ] = useState('');
  const [hanyaBelum, setHanyaBelum] = useState(false);
  const [dipilih, setDipilih] = useState<Set<string>>(new Set());
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      const simpan = localStorage.getItem(KUNCI_LAYOUT);
      return simpan === 'thermal' ? 'thermal' : 'a4';
    } catch {
      return 'a4';
    }
  });
  const [menandai, setMenandai] = useState(false);

  const muat = useCallback(async (cari: string, belum: boolean) => {
    setMemuat(true);
    const r = await apiLabel.daftar(cari, belum);
    if (r.status !== 'ok' || !r.data) {
      setGalat(String(r.message || 'Daftar label gagal dimuat.'));
      setMemuat(false);
      return;
    }
    const d = r.data as { baris: BarisLabel[]; ringkasan: RingkasanLabel };
    setBaris(Array.isArray(d.baris) ? d.baris : []);
    setRingkasan(d.ringkasan || null);
    setGalat('');
    setMemuat(false);
    // Pilihan direset saat daftar berubah: kode yang tidak lagi tampil tidak
    // boleh ikut tertandai hanya karena pernah dicentang.
    setDipilih(new Set());
  }, []);

  useEffect(() => {
    // Pencarian ditunda 300 ms supaya tidak ada satu permintaan per ketikan.
    const t = setTimeout(() => void muat(q, hanyaBelum), 300);
    return () => clearTimeout(t);
  }, [q, hanyaBelum, muat]);

  const ubahLayout = (nilai: Layout) => {
    setLayout(nilai);
    try {
      localStorage.setItem(KUNCI_LAYOUT, nilai);
    } catch {
      // Penyimpanan perangkat bisa diblokir (mode privat). Pilihan tetap
      // berlaku untuk sesi ini; hanya tidak diingat.
    }
  };

  const bisaDipilih = useMemo(
    () => baris.filter((b) => !b.perluDilengkapi),
    [baris],
  );

  const alihkan = (kode: string) => {
    setDipilih((prev) => {
      const baru = new Set(prev);
      if (baru.has(kode)) baru.delete(kode);
      else baru.add(kode);
      return baru;
    });
  };

  const pilihSemua = () => {
    setDipilih(new Set(bisaDipilih.map((b) => b.kode)));
  };

  const kosongkanPilihan = () => setDipilih(new Set());

  const tercetak = useMemo(() => baris.filter((b) => dipilih.has(b.kode)), [baris, dipilih]);

  const tandai = async () => {
    if (dipilih.size === 0) return;
    setMenandai(true);
    try {
      const r = await apiLabel.tandai([...dipilih]);
      if (r.status !== 'ok') {
        toastError(String(r.message || 'Penandaan gagal disimpan.'));
        return;
      }
      const d = (r.data || {}) as { ditandai?: string[]; tidakDitemukan?: string[] };
      const jumlah = (d.ditandai || []).length;
      const hilang = d.tidakDitemukan || [];
      if (hilang.length > 0) {
        toastError(
          jumlah + ' label ditandai, ' + hilang.length + ' kode tidak ditemukan di katalog.',
        );
      } else {
        toastSuccess(jumlah + ' label ditandai sudah dicetak.');
      }
      await muat(q, hanyaBelum);
    } finally {
      setMenandai(false);
    }
  };

  const cetak = () => {
    window.print();
  };

  return (
    <div className="space-y-3">
      {/* Bagian yang TIDAK ikut tercetak. */}
      <div className="no-print space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold">Label Barcode</h1>
            <p className="text-[11px] text-muted-foreground">
              Barang dengan barcode pabrik dicetak apa adanya; barang tanpa barcode dibuatkan
              label NN dari kode barangnya.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => void muat(q, hanyaBelum)}>
              <Icon name="refresh" size={13} className="mr-1" /> Muat ulang
            </Button>
          </div>
        </div>

        {ringkasan ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border bg-card p-3">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Total barang</div>
              <div className="text-2xl font-semibold leading-none tabular-nums">{ringkasan.total}</div>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Belum dicetak</div>
              <div className="text-2xl font-semibold leading-none tabular-nums text-warning">
                {ringkasan.belumDicetak}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Label NN</div>
              <div className="text-2xl font-semibold leading-none tabular-nums">{ringkasan.labelNN}</div>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Tanpa barcode</div>
              <div
                className={cn(
                  'text-2xl font-semibold leading-none tabular-nums',
                  ringkasan.tanpaBarcode > 0 && 'text-danger',
                )}
              >
                {ringkasan.tanpaBarcode}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari kode atau nama barang"
              className="h-9 text-xs"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs">
            <Checkbox
              checked={hanyaBelum}
              onCheckedChange={(v) => setHanyaBelum(Boolean(v))}
            />
            Hanya yang belum dicetak
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Layout cetak:</span>
          {(
            [
              ['a4', 'A4 stiker (3 x 8)'],
              ['thermal', 'Thermal 58 mm'],
            ] as const
          ).map(([id, teks]) => (
            <button
              key={id}
              type="button"
              onClick={() => ubahLayout(id)}
              className={cn(
                'rounded-md border px-2 py-1 text-[11px]',
                layout === id
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground',
              )}
            >
              {teks}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-2.5">
          <span className="text-[11px] text-muted-foreground">
            {dipilih.size} dari {bisaDipilih.length} label siap dicetak dipilih.
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={pilihSemua} disabled={bisaDipilih.length === 0}>
              Pilih semua yang siap
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={kosongkanPilihan}
              disabled={dipilih.size === 0}
            >
              Kosongkan
            </Button>
            <Button size="sm" onClick={cetak} disabled={tercetak.length === 0}>
              <Icon name="file" size={13} className="mr-1" /> Cetak {tercetak.length} label
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void tandai()}
              disabled={dipilih.size === 0 || menandai}
            >
              <Icon name="check-circle" size={13} className="mr-1" />
              {menandai ? 'Menyimpan...' : 'Tandai sudah dicetak'}
            </Button>
          </div>
        </div>

        {galat ? (
          <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            <Icon name="triangle-warning" size={14} className="shrink-0" /> {galat}
          </div>
        ) : null}

        {memuat ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : baris.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
            <Icon name="box" size={22} className="text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Tidak ada barang yang cocok. Ubah pencarian atau matikan saringan belum dicetak.
            </p>
          </div>
        ) : (
          <div className="divide-y rounded-xl border">
            {baris.map((b) => (
              <div key={b.kode} className="flex items-start gap-2 p-2.5">
                <div className="pt-0.5">
                  <Checkbox
                    checked={dipilih.has(b.kode)}
                    disabled={b.perluDilengkapi}
                    onCheckedChange={() => alihkan(b.kode)}
                    aria-label={'Pilih label ' + b.kode}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold">{b.kode}</span>
                    <span
                      className={cn(
                        'rounded border px-1 py-0.5 text-[10px]',
                        b.sumber === 'PABRIK'
                          ? 'border-info/30 bg-info/10 text-info'
                          : b.sumber === 'LABEL_NN'
                            ? 'border-success/30 bg-success/10 text-success'
                            : 'border-warning/30 bg-warning/10 text-warning',
                      )}
                    >
                      {LABEL_SUMBER[b.sumber] || b.sumber}
                    </span>
                    {b.tercetak ? (
                      <span className="rounded border border-border bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                        sudah dicetak
                      </span>
                    ) : null}
                    {b.perluDilengkapi ? (
                      <span className="rounded border border-danger/30 bg-danger/10 px-1 py-0.5 text-[10px] text-danger">
                        {b.alasan || 'belum siap'}
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">{b.nama}</p>
                  {!b.perluDilengkapi ? (
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{b.barcode}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[11px] tabular-nums">{b.stok}</div>
                  <div className="text-[10px] text-muted-foreground">{b.satuan || 'unit'}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bagian cetak: hanya label yang dipilih. Ukuran halaman diatur di sini
          karena `@page` tidak bisa dipilih lewat kelas: kertas thermal 58 mm
          akan memotong label A4, dan kertas A4 akan menyisakan satu label kecil
          di pojok kalau ukurannya dipaksa 58 mm. */}
      <style>{`@media print { @page { size: ${
        layout === 'thermal' ? '58mm auto' : 'A4'
      }; margin: ${layout === 'thermal' ? '2mm' : '6mm'}; } }`}</style>
      <div className="print-area">
        {tercetak.length === 0 ? (
          <p className="no-print rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            Centang label yang akan dicetak, lalu tekan Cetak.
          </p>
        ) : layout === 'a4' ? (
          <div className="grid grid-cols-3 gap-[3mm]">
            {tercetak.map((b) => (
              <div key={b.kode} className="h-[30mm]">
                <SatuLabel baris={b} />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-[3mm]">
            {tercetak.map((b) => (
              <div key={b.kode} className="h-[26mm] w-[54mm]">
                <SatuLabel baris={b} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
