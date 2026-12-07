// Halaman rekap: tiga jenis laporan, rentang tanggal, filter cabang, unduh sekali klik.
//
// Kenapa satu halaman: rekap dibaca orang di luar sistem (keuangan, audit).
// Kalau membuat dan mengunduh harus lewat dua layar berbeda, yang terjadi adalah
// orang mengunduh berkas yang rentangnya sudah tidak diingat lagi. Di sini
// rentang, filter, dan berkas yang dihasilkan terlihat bersamaan.
//
// Dua aturan yang dipegang halaman ini:
//
//   1. Unduhan memakai blob + anchor, BUKAN membuka tab baru. Tab baru diblokir
//      di peramban ponsel, dan admin hanya melihat layar kosong tanpa penjelasan.
//   2. Angka pratinjau dan angka di berkas berasal dari panggilan yang sama
//      bentuknya. Yang diunduh selalu rentang yang terlihat di layar, bukan
//      rentang yang terakhir tersimpan.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { rekap as apiRekap } from '@/lib/api';
import { CABANG_LIST } from '@/lib/config';

type Jenis = 'harian' | 'bulanan' | 'audit';
type Format = 'XLSX' | 'PDF';

interface Pratinjau {
  jenis: string;
  dari: string;
  sampai: string;
  cabang: string;
  kolom: string[];
  baris: (string | number | null)[][];
  totalBaris: number;
  dipotong: boolean;
}

interface Arsip {
  id: number;
  jenis: string;
  format: string;
  parameter: { dari?: string; sampai?: string; cabang?: string; jumlahBaris?: number } | null;
  ukuran: number;
  sidikJari: string;
  dibuatOleh: string;
  dibuatPada: string;
}

const JENIS: { id: Jenis; label: string; keterangan: string; ikon: string }[] = [
  {
    id: 'harian',
    label: 'Harian per cabang',
    keterangan: 'Jumlah order, item, nilai, dan selisih tiap hari untuk setiap cabang.',
    ikon: 'list-check',
  },
  {
    id: 'bulanan',
    label: 'Bulanan keuangan',
    keterangan: 'Nilai order dan jumlah order selesai per bulan, untuk pembukuan.',
    ikon: 'file',
  },
  {
    id: 'audit',
    label: 'Audit per item',
    keterangan: 'Picker, checker, supir, penerima, tanda tangan, dan selisih tiap baris.',
    ikon: 'clipboard-check',
  },
];

const LABEL_JENIS_DB: Record<string, string> = {
  REKAP_HARIAN: 'Harian per cabang',
  REKAP_BULANAN: 'Bulanan keuangan',
  REKAP_AUDIT: 'Audit per item',
};

/** Tanggal hari ini menurut WITA, dalam bentuk YYYY-MM-DD. */
function hariIniWita(): string {
  // `toISOString()` memakai UTC: pukul 01.00 WITA tanggal 2 masih tanggal 1
  // di UTC, dan rekap yang dibuat pagi hari akan mundur sehari.
  const sekarang = new Date();
  const wita = new Date(sekarang.getTime() + 8 * 60 * 60 * 1000);
  return wita.toISOString().slice(0, 10);
}

function awalBulanWita(): string {
  return hariIniWita().slice(0, 8) + '01';
}

/** Ukuran berkas dalam satuan yang terbaca; 0 jadi tanda hubung, bukan "0 B". */
function ukuranBerkas(byte: number): string {
  const n = Number(byte) || 0;
  if (n <= 0) return '-';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
  return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}

function waktuRingkas(nilai: string | null | undefined): string {
  if (!nilai) return '-';
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Simpan blob sebagai berkas. Anchor + objectURL, bukan tab baru. */
function simpanBlob(blob: Blob, nama: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nama;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // ObjectURL tidak dibebaskan otomatis; tanpa ini blob tetap di memori sampai
  // halaman ditutup, dan mengunduh sepuluh rekap besar akan menghabiskan RAM.
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function base64KeBlob(b64: string, tipe: string): Blob {
  const biner = atob(b64);
  const byte = new Uint8Array(biner.length);
  for (let i = 0; i < biner.length; i++) byte[i] = biner.charCodeAt(i);
  return new Blob([byte], { type: tipe || 'application/octet-stream' });
}

export default function Rekap() {
  const [jenis, setJenis] = useState<Jenis>('harian');
  const [dari, setDari] = useState(awalBulanWita);
  const [sampai, setSampai] = useState(hariIniWita);
  const [cabang, setCabang] = useState('');
  const [pratinjau, setPratinjau] = useState<Pratinjau | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState('');
  const [membuat, setMembuat] = useState<Format | ''>('');
  const [arsip, setArsip] = useState<Arsip[]>([]);
  const [memuatArsip, setMemuatArsip] = useState(true);
  const [mengunduh, setMengunduh] = useState<number | null>(null);

  const jenisAktif = useMemo(
    () => JENIS.find((j) => j.id === jenis) || JENIS[0],
    [jenis],
  );

  const muatArsip = useCallback(async () => {
    setMemuatArsip(true);
    const r = await apiRekap.daftarArsip();
    if (r.status === 'ok' && Array.isArray(r.data)) {
      setArsip(r.data as Arsip[]);
    }
    setMemuatArsip(false);
  }, []);

  useEffect(() => {
    void muatArsip();
  }, [muatArsip]);

  const muatPratinjau = useCallback(async () => {
    setMemuat(true);
    const r = await apiRekap.susun(jenis, dari, sampai, cabang || undefined);
    if (r.status !== 'ok' || !r.data) {
      setGalat(String(r.message || 'Rekap gagal disusun.'));
      setPratinjau(null);
      setMemuat(false);
      return;
    }
    setPratinjau(r.data as Pratinjau);
    setGalat('');
    setMemuat(false);
  }, [jenis, dari, sampai, cabang]);

  // Pratinjau dimuat ulang saat pilihan berubah. Ditunda sebentar supaya
  // mengetik tanggal tidak memicu satu kueri per ketikan.
  useEffect(() => {
    const t = setTimeout(() => void muatPratinjau(), 350);
    return () => clearTimeout(t);
  }, [muatPratinjau]);

  const buatDanUnduh = async (format: Format) => {
    setMembuat(format);
    try {
      const r = await apiRekap.arsipkan(jenis, dari, sampai, format, cabang || undefined);
      if (r.status !== 'ok' || !r.data) {
        toastError(String(r.message || 'Berkas rekap gagal dibuat.'));
        return;
      }
      const d = r.data as {
        id: number;
        namaBerkas: string;
        ukuran: number;
        jumlahBaris: number;
      };

      const unduh = await apiRekap.unduh(d.id);
      if (unduh.status !== 'ok' || !unduh.data) {
        toastError(String(unduh.message || 'Berkas rekap gagal diunduh.'));
        await muatArsip();
        return;
      }
      const isi = unduh.data as { dataBase64: string; tipe: string; nama: string };
      const nama = isi.nama || d.namaBerkas || 'rekap';
      simpanBlob(base64KeBlob(isi.dataBase64, isi.tipe), nama);
      toastSuccess(
        'Rekap ' + d.jumlahBaris + ' baris tersimpan sebagai arsip dan diunduh (' + nama + ').',
      );
      await muatArsip();
    } finally {
      setMembuat('');
    }
  };

  const unduhArsip = async (a: Arsip) => {
    setMengunduh(a.id);
    try {
      const r = await apiRekap.unduh(a.id);
      if (r.status !== 'ok' || !r.data) {
        toastError(String(r.message || 'Arsip gagal diunduh.'));
        return;
      }
      const isi = r.data as { dataBase64: string; tipe: string; nama: string };
      const param = a.parameter || {};
      const nama =
        isi.nama ||
        'rekap-' +
          String(a.jenis || '').replace('REKAP_', '').toLowerCase() +
          '-' +
          (param.dari || '') +
          '-' +
          (param.sampai || '') +
          '.' +
          String(a.format || '').toLowerCase();
      simpanBlob(base64KeBlob(isi.dataBase64, isi.tipe), nama);
    } finally {
      setMengunduh(null);
    }
  };

  const rentangSalah = !dari || !sampai || dari > sampai;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Rekap</h1>
          <p className="text-[11px] text-muted-foreground">
            Tiga jenis rekap operasi. Setiap berkas yang dibuat disimpan di server beserta sidik
            jarinya, sehingga unduhan ulang selalu berkas yang sama.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void muatArsip()}>
          <Icon name="refresh" size={13} className="mr-1" /> Muat ulang arsip
        </Button>
      </div>

      {/* Jenis rekap */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {JENIS.map((j) => (
          <button
            key={j.id}
            type="button"
            onClick={() => setJenis(j.id)}
            className={cn(
              'rounded-xl border p-3 text-left transition-colors',
              jenis === j.id
                ? 'border-foreground/40 bg-muted'
                : 'border-border hover:bg-muted/50',
            )}
          >
            <div className="flex items-center gap-1.5">
              <Icon name={j.ikon} size={13} className="text-muted-foreground" />
              <span className="text-xs font-semibold">{j.label}</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{j.keterangan}</p>
          </button>
        ))}
      </div>

      {/* Rentang dan filter */}
      <div className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Dari tanggal</span>
          <Input
            type="date"
            value={dari}
            max={sampai || undefined}
            onChange={(e) => setDari(e.target.value)}
            className="h-9 text-xs"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Sampai tanggal</span>
          <Input
            type="date"
            value={sampai}
            min={dari || undefined}
            onChange={(e) => setSampai(e.target.value)}
            className="h-9 text-xs"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Cabang</span>
          <select
            value={cabang}
            onChange={(e) => setCabang(e.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="">Semua cabang</option>
            {CABANG_LIST.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nama}
              </option>
            ))}
          </select>
        </label>
      </div>

      {rentangSalah ? (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          <Icon name="triangle-warning" size={14} className="shrink-0" />
          Tanggal "sampai" harus setelah tanggal "dari".
        </div>
      ) : null}

      {galat ? (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          <Icon name="triangle-warning" size={14} className="shrink-0" /> {galat}
        </div>
      ) : null}

      {/* Aksi: buat & unduh */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium">{jenisAktif.label}</div>
          <div className="text-[11px] text-muted-foreground">
            {pratinjau
              ? pratinjau.totalBaris +
                ' baris' +
                (pratinjau.dipotong
                  ? ' (pratinjau menampilkan ' + pratinjau.baris.length + ' baris pertama)'
                  : '') +
                ' | ' +
                dari +
                ' sampai ' +
                sampai +
                ' | ' +
                (cabang || 'semua cabang')
              : memuat
                ? 'Menyusun pratinjau...'
                : 'Belum ada pratinjau'}
          </div>
        </div>
        <Button
          size="sm"
          disabled={rentangSalah || Boolean(membuat)}
          onClick={() => void buatDanUnduh('XLSX')}
        >
          <Icon name="file" size={13} className="mr-1" />
          {membuat === 'XLSX' ? 'Membuat...' : 'Buat & unduh Excel'}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={rentangSalah || Boolean(membuat)}
          onClick={() => void buatDanUnduh('PDF')}
        >
          <Icon name="file" size={13} className="mr-1" />
          {membuat === 'PDF' ? 'Membuat...' : 'Buat & unduh PDF'}
        </Button>
      </div>

      {/* Pratinjau */}
      {memuat && !pratinjau ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : pratinjau ? (
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold">Pratinjau</h2>
          {pratinjau.baris.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
              <Icon name="file" size={22} className="text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Tidak ada data pada rentang ini. Berkas tetap bisa dibuat dan akan berisi kolom
                saja.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-max text-[11px]">
                <thead className="bg-muted/60">
                  <tr>
                    {pratinjau.kolom.map((k, i) => (
                      <th key={i} className="whitespace-nowrap px-2 py-1.5 text-left font-medium">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pratinjau.baris.map((r, i) => (
                    <tr key={i}>
                      {r.map((sel, j) => (
                        <td
                          key={j}
                          className={cn(
                            'whitespace-nowrap px-2 py-1.5',
                            typeof sel === 'number' && 'text-right tabular-nums',
                          )}
                        >
                          {sel === null || sel === '' ? '-' : String(sel)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Arsip */}
      <div className="space-y-1.5">
        <h2 className="text-sm font-semibold">Arsip tersimpan</h2>
        <p className="text-[11px] text-muted-foreground">
          Setiap berkas disimpan di server. Unduh ulang memakai berkas aslinya, bukan membuat
          ulang - dan sidik jarinya diperiksa sebelum dikirim.
        </p>
        {memuatArsip ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : arsip.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
            <Icon name="file" size={22} className="text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Belum ada arsip. Tekan "Buat & unduh" untuk membuat berkas pertama.
            </p>
          </div>
        ) : (
          <div className="divide-y rounded-xl border">
            {arsip.map((a) => {
              const param = a.parameter || {};
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-2 p-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium">
                        {LABEL_JENIS_DB[String(a.jenis)] || a.jenis}
                      </span>
                      <span className="rounded border border-border bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                        {a.format}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {ukuranBerkas(a.ukuran)}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {param.dari || '?'} sampai {param.sampai || '?'}
                      {' | '}
                      {param.cabang || 'semua cabang'}
                      {typeof param.jumlahBaris === 'number' ? ' | ' + param.jumlahBaris + ' baris' : ''}
                      {' | '}
                      {a.dibuatOleh || '-'}
                      {', ' + waktuRingkas(a.dibuatPada)}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      sidik jari {String(a.sidikJari || '').slice(0, 16)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mengunduh === a.id}
                    onClick={() => void unduhArsip(a)}
                  >
                    <Icon name="file" size={13} className="mr-1" />
                    {mengunduh === a.id ? 'Mengunduh...' : 'Unduh'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
