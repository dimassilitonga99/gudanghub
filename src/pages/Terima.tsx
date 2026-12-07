// Halaman penerimaan barang di cabang - dipakai dari PONSEL, lewat QR di
// surat jalan.
//
// Kenapa halaman ini terpisah dari PengirimanDetail dan tidak memakai
// AppShell: yang membukanya adalah PIC cabang yang berdiri di depan truk,
// memegang ponsel satu tangan. Ia tidak butuh sidebar, menu, atau navigasi.
// Yang ia butuh: daftar barang yang bisa dibaca sambil berdiri, tombol besar,
// dan tanda tangan yang bisa digores dengan jempol.
//
// Halaman ini juga SENGAJA tidak bisa dibuka admin (server menolak 403).
// Penerimaan harus dicatat oleh cabang yang benar-benar menerima barang.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { pengiriman as apiPengiriman } from '@/lib/api';
import { bacaSebagaiDataUrl, kompresGambar } from '@/lib/kompres-foto';
import { cn, formatWita } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Hasil = 'SESUAI' | 'KURANG_LEBIH' | 'SALAH_BARANG';

interface BarisSurat {
  orderItemId: number;
  kodeBarang: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
}

interface BarisCek {
  orderItemId: number;
  hasil: Hasil;
  qtyNyata: string;
  catatan: string;
  fotoKey: string;
}

interface DataTerima {
  order: {
    id: string;
    nomor: string;
    cabangId: string;
    tanggal: string;
    catatan: string;
    status: string;
  };
  pengiriman: {
    id: number;
    truk: string;
    plat: string;
    supir: string;
    jumlahKoli: number | null;
    berangkatAt: string | null;
  };
  dokumen: { revisiKe: number; nomorSj: string; nomorFaktur: string } | null;
  baris: BarisSurat[];
  ttd: { peran: string; nama: string; ttdKey: string; ditandatanganiAt: string }[];
  cek: {
    orderItemId: number;
    hasil: string;
    qtySurat: number;
    qtyNyata: number | null;
    selisih: number;
    catatan: string;
    fotoKey: string;
  }[];
  token: { expiresAt: string };
}

const LABEL_HASIL: Record<Hasil, string> = {
  SESUAI: 'Sesuai',
  KURANG_LEBIH: 'Kurang / Lebih',
  SALAH_BARANG: 'Salah Barang',
};

const IKON_HASIL: Record<Hasil, string> = {
  SESUAI: 'check-circle',
  KURANG_LEBIH: 'triangle-warning',
  SALAH_BARANG: 'circle-xmark',
};

const PERAN_TTD = [
  { peran: 'SUPIR', label: 'Supir', petunjuk: 'Minta supir menandatangani di layar ini.' },
  { peran: 'PENERIMA', label: 'Penerima', petunjuk: 'Nama PIC cabang yang menerima barang.' },
] as const;

/**
 * Kanvas tanda tangan.
 *
 * Dipisah sebagai komponen karena punya satu tanggung jawab yang mudah salah:
 * mengubah goresan jari menjadi dataUrl yang benar. Kalau kanvasnya kosong,
 * hasilnya HARUS null - bukan gambar putih kosong yang tampak seperti tanda
 * tangan sah.
 */
function KanvasTtd({
  onSelesai,
  nama,
  onNama,
  terkirim,
}: {
  onSelesai: (dataUrl: string | null) => void;
  nama: string;
  onNama: (v: string) => void;
  terkirim: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const menggambar = useRef(false);
  const adaGoresan = useRef(false);

  // Ukuran kanvas disamakan dengan ukuran tampilnya (setelah CSS), lalu
  // diskalakan ke resolusi perangkat supaya garisnya tidak pecah di layar
  // berkerapatan tinggi. Tanpa ini, tanda tangan tampak bergerigi.
  useEffect(() => {
    const kanvas = ref.current;
    if (!kanvas) return;
    const rasio = window.devicePixelRatio || 1;
    const kotak = kanvas.getBoundingClientRect();
    const lebar = Math.max(1, Math.round(kotak.width));
    const tinggi = Math.max(1, Math.round(kotak.height));
    kanvas.width = Math.round(lebar * rasio);
    kanvas.height = Math.round(tinggi * rasio);
    const ctx = kanvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(rasio, rasio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Warna garis mengikuti tema: di mode gelap, tinta hitam tidak terlihat.
    ctx.strokeStyle = getComputedStyle(document.documentElement)
      .getPropertyValue('--foreground')
      .trim() || '#111';
    adaGoresan.current = false;
    onSelesai(null);
    // onSelesai sengaja tidak masuk daftar ketergantungan: ia hanya dipanggil
    // saat kanvas direset, dan memasukkannya membuat kanvas terhapus setiap
    // kali induknya menggambar ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const titik = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const kotak = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - kotak.left, y: e.clientY - kotak.top };
  };

  const mulai = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (terkirim) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = titik(e);
    menggambar.current = true;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const gerak = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!menggambar.current || terkirim) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = titik(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    adaGoresan.current = true;
  };

  const selesai = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!menggambar.current) return;
    menggambar.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    // Kanvas kosong menghasilkan dataUrl gambar putih. Itu BUKAN tanda tangan.
    onSelesai(adaGoresan.current ? e.currentTarget.toDataURL('image/png') : null);
  };

  const hapus = () => {
    const kanvas = ref.current;
    if (!kanvas) return;
    const ctx = kanvas.getContext('2d');
    if (!ctx) return;
    const rasio = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, kanvas.width / rasio, kanvas.height / rasio);
    adaGoresan.current = false;
    onSelesai(null);
  };

  return (
    <div className="space-y-2">
      <Input
        value={nama}
        onChange={(e) => onNama(e.target.value)}
        placeholder="Nama lengkap penanda tangan"
        disabled={terkirim}
        className="h-11 text-base"
      />
      <div className="relative rounded-lg border-2 border-dashed border-border bg-background">
        <canvas
          ref={ref}
          onPointerDown={mulai}
          onPointerMove={gerak}
          onPointerUp={selesai}
          onPointerLeave={selesai}
          className="block h-36 w-full touch-none rounded-lg"
          aria-label="Area tanda tangan"
        />
        <span className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-xs text-muted-foreground">
          Goreskan tanda tangan di sini
        </span>
      </div>
      {!terkirim && (
        <Button type="button" variant="outline" size="sm" onClick={hapus} className="w-full">
          <Icon name="refresh" size={14} className="mr-2" />
          Hapus goresan
        </Button>
      )}
    </div>
  );
}

export default function Terima() {
  const { token = '' } = useParams();
  const [data, setData] = useState<DataTerima | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState('');
  const [kodeGalat, setKodeGalat] = useState('');
  const [cek, setCek] = useState<Record<number, BarisCek>>({});
  const [ttd, setTtd] = useState<Record<string, { nama: string; dataUrl: string | null; terkirim: boolean }>>({
    SUPIR: { nama: '', dataUrl: null, terkirim: false },
    PENERIMA: { nama: '', dataUrl: null, terkirim: false },
  });
  const [mengirim, setMengirim] = useState(false);
  const [selesai, setSelesai] = useState<'RECEIVED' | 'RECEIVED_ISSUE' | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat('');
    const r = await apiPengiriman.terimaDetail(token);
    if (r.status !== 'ok') {
      setGalat(String(r.message || 'Kode penerimaan tidak bisa dibuka.'));
      setKodeGalat(String(r.code || ''));
      setMemuat(false);
      return;
    }
    const d = r.data as unknown as DataTerima;
    setData(d);

    // Isi awal dari pemeriksaan yang sudah tersimpan. Cabang bisa saja
    // menutup halaman lalu membukanya lagi; memulai dari kosong berarti
    // pekerjaannya hilang tanpa penjelasan.
    const awal: Record<number, BarisCek> = {};
    for (const b of d.baris) {
      const lama = d.cek.find((c) => c.orderItemId === b.orderItemId);
      awal[b.orderItemId] = {
        orderItemId: b.orderItemId,
        hasil: (lama?.hasil as Hasil) || 'SESUAI',
        qtyNyata: lama?.qtyNyata === null || lama?.qtyNyata === undefined ? '' : String(lama.qtyNyata),
        catatan: lama?.catatan || '',
        fotoKey: lama?.fotoKey || '',
      };
    }
    setCek(awal);

    const t: Record<string, { nama: string; dataUrl: string | null; terkirim: boolean }> = {
      SUPIR: { nama: '', dataUrl: null, terkirim: false },
      PENERIMA: { nama: '', dataUrl: null, terkirim: false },
    };
    for (const s of d.ttd) {
      if (t[s.peran]) t[s.peran] = { nama: s.nama, dataUrl: null, terkirim: true };
    }
    setTtd(t);
    setMemuat(false);
  }, [token]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const ubah = (orderItemId: number, ubahan: Partial<BarisCek>) => {
    setCek((lama) => ({
      ...lama,
      [orderItemId]: { ...(lama[orderItemId] || { orderItemId, hasil: 'SESUAI', qtyNyata: '', catatan: '', fotoKey: '' }), ...ubahan },
    }));
  };

  // Unggah foto barang salah. Berkas dikecilkan dulu di perangkat: Worker
  // menolak apa pun di atas 400 KB, dan foto kamera ponsel jauh di atas itu.
  const unggahFoto = async (orderItemId: number, berkas: File) => {
    try {
      const mentah = await bacaSebagaiDataUrl(berkas);
      const kecil = await kompresGambar(mentah, { namaBerkas: berkas.name });
      const r = await apiPengiriman.unggahFotoBarisToken(token, orderItemId, kecil.dataUrl);
      if (r.status !== 'ok') {
        toastError(String(r.message || 'Foto gagal diunggah.'));
        return;
      }
      const key = String((r.data as { fotoKey?: string })?.fotoKey || r.fotoKey || '');      if (!key) {
        toastError('Server tidak mengembalikan kunci foto. Coba lagi.');
        return;
      }
      ubah(orderItemId, { fotoKey: key });
      toastSuccess('Foto barang tersimpan.');
    } catch (e) {
      toastError(String(e instanceof Error ? e.message : e));
    }
  };

  const kirimTtd = async (peran: string) => {
    const t = ttd[peran];
    if (!t) return;
    if (!t.nama.trim()) {
      toastError('Nama penanda tangan wajib diisi.');
      return;
    }
    if (!t.dataUrl) {
      toastError('Tanda tangan belum digores.');
      return;
    }
    const r = await apiPengiriman.unggahTtd(token, peran, t.nama.trim(), t.dataUrl);
    if (r.status !== 'ok') {
      toastError(String(r.message || 'Tanda tangan gagal disimpan.'));
      return;
    }
    setTtd((lama) => ({ ...lama, [peran]: { ...lama[peran], terkirim: true } }));
    toastSuccess('Tanda tangan ' + (peran === 'SUPIR' ? 'supir' : 'penerima') + ' tersimpan.');
  };

  // Ringkasan kelengkapan. Ditampilkan terus supaya cabang tahu apa yang
  // kurang SEBELUM menekan tombol terima - bukan sesudah ditolak server.
  const kurang = useMemo(() => {
    if (!data) return [] as string[];
    const daftar: string[] = [];
    for (const b of data.baris) {
      const c = cek[b.orderItemId];
      if (!c) {
        daftar.push(b.nama + ' belum diperiksa');
        continue;
      }
      if (c.hasil === 'KURANG_LEBIH' && !String(c.qtyNyata).trim()) {
        daftar.push(b.nama + ' belum diisi qty nyata');
      }
      if (c.hasil === 'SALAH_BARANG') {
        if (!c.catatan.trim()) daftar.push(b.nama + ' belum diberi catatan barang');
        if (!c.fotoKey) daftar.push(b.nama + ' belum difoto');
      }
    }
    for (const p of PERAN_TTD) {
      if (!ttd[p.peran]?.terkirim) daftar.push('Tanda tangan ' + p.label.toLowerCase() + ' belum ada');
    }
    return daftar;
  }, [data, cek, ttd]);

  const kirim = async () => {
    if (!data) return;
    if (kurang.length) {
      toastError('Masih ada yang harus dilengkapi: ' + kurang[0]);
      return;
    }
    setMengirim(true);
    const baris = data.baris.map((b) => {
      const c = cek[b.orderItemId];
      return {
        orderItemId: b.orderItemId,
        hasil: c.hasil,
        qtyNyata: c.hasil === 'KURANG_LEBIH' ? Number(c.qtyNyata) : undefined,
        catatan: c.catatan || undefined,
        fotoKey: c.fotoKey || undefined,
      };
    });
    const r = await apiPengiriman.terima(token, baris);
    setMengirim(false);
    if (r.status !== 'ok') {
      toastError(String(r.message || 'Penerimaan gagal dicatat.'));
      return;
    }
    const status = String((r.data as { status?: string })?.status || '');
    setSelesai(status === 'RECEIVED_ISSUE' ? 'RECEIVED_ISSUE' : 'RECEIVED');
  };

  // ── tampilan ─────────────────────────────────────────────────────────

  if (memuat) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-6">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Icon name="spinner" size={20} className="animate-spin" />
          <span>Membuka surat jalan...</span>
        </div>
      </div>
    );
  }

  if (galat) {
    const habis = kodeGalat === 'GONE';
    const tidakAda = kodeGalat === 'NOT_FOUND';
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <Icon
            name={habis ? 'clock' : tidakAda ? 'lock' : 'triangle-warning'}
            size={44}
            className="mx-auto text-muted-foreground"
          />
          <h1 className="text-lg font-semibold">
            {habis ? 'Kode sudah tidak berlaku' : tidakAda ? 'Kode tidak dikenal' : 'Tidak bisa dibuka'}
          </h1>
          <p className="text-sm text-muted-foreground">{galat}</p>
          {tidakAda && (
            <p className="text-xs text-muted-foreground">
              Pastikan Anda masuk dengan akun cabang yang menjadi tujuan pengiriman ini.
            </p>
          )}
          {habis && (
            <p className="text-xs text-muted-foreground">
              Minta admin menerbitkan kode penerimaan baru dari halaman pengiriman.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (selesai) {
    const adaTemuan = selesai === 'RECEIVED_ISSUE';
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <Icon
            name={adaTemuan ? 'triangle-warning' : 'check-circle'}
            size={52}
            className={cn('mx-auto', adaTemuan ? 'text-amber-500' : 'text-emerald-500')}
          />
          <h1 className="text-xl font-semibold">Barang sudah diterima</h1>
          <p className="text-sm text-muted-foreground">
            {adaTemuan
              ? 'Penerimaan tercatat dengan catatan selisih. Admin akan meninjau temuan sebelum pengiriman ditutup.'
              : 'Penerimaan tercatat lengkap tanpa selisih.'}
          </p>
          <p className="text-xs text-muted-foreground">
            Halaman ini sudah tidak bisa dipakai lagi. Kode penerimaan berlaku sekali.
          </p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const adaSelisih = data.baris.some((b) => cek[b.orderItemId]?.hasil !== 'SESUAI');

  return (
    <div className="min-h-dvh bg-background pb-32">
      {/* Kepala: identitas pengiriman, selalu terlihat supaya cabang yakin
          ini surat jalan yang benar sebelum memeriksa apa pun. */}
      <header className="sticky top-0 z-10 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{data.order.nomor}</p>
              <p className="truncate text-xs text-muted-foreground">
                {data.dokumen ? data.dokumen.nomorSj : 'Surat jalan belum terbit'}
                {data.dokumen ? ' - revisi ' + data.dokumen.revisiKe : ''}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs">
              {data.baris.length} baris
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 py-4">
        {/* Data truk: yang dicocokkan cabang saat truk tiba. */}
        <section className="rounded-xl border p-3">
          <h2 className="mb-2 text-sm font-semibold">Kendaraan</h2>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Truk</dt>
            <dd>{data.pengiriman.truk || '-'}</dd>
            <dt className="text-muted-foreground">Plat</dt>
            <dd className="font-mono">{data.pengiriman.plat || '-'}</dd>
            <dt className="text-muted-foreground">Supir</dt>
            <dd>{data.pengiriman.supir || '-'}</dd>
            <dt className="text-muted-foreground">Jumlah koli</dt>
            <dd>{data.pengiriman.jumlahKoli ?? '-'}</dd>
            <dt className="text-muted-foreground">Berangkat</dt>
            <dd>{data.pengiriman.berangkatAt ? formatWita(data.pengiriman.berangkatAt) : '-'}</dd>
          </dl>
        </section>

        {/* Pemeriksaan per baris. Setiap baris WAJIB diputuskan. */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Periksa barang</h2>
          {data.baris.map((b) => {
            const c = cek[b.orderItemId];
            const hasil = c?.hasil || 'SESUAI';
            return (
              <div key={b.orderItemId} className="rounded-xl border p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-tight">{b.nama}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.kodeBarang} - {b.qty} {b.satuan}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-muted px-2 py-1 text-xs font-mono">
                    {b.qty} {b.satuan}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(LABEL_HASIL) as Hasil[]).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => ubah(b.orderItemId, { hasil: h })}
                      className={cn(
                        'flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[11px] leading-tight transition',
                        hasil === h
                          ? h === 'SESUAI'
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600'
                            : 'border-amber-500 bg-amber-500/10 text-amber-600'
                          : 'border-border text-muted-foreground hover:bg-muted',
                      )}
                    >
                      <Icon name={IKON_HASIL[h]} size={16} />
                      {LABEL_HASIL[h]}
                    </button>
                  ))}
                </div>

                {hasil === 'KURANG_LEBIH' && (
                  <div className="mt-2 space-y-2">
                    <label className="block text-xs text-muted-foreground">
                      Qty yang benar-benar diterima
                    </label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={c?.qtyNyata || ''}
                      onChange={(e) => ubah(b.orderItemId, { qtyNyata: e.target.value })}
                      placeholder={'Jumlah nyata dari ' + b.qty + ' ' + b.satuan}
                      className="h-11 text-base"
                    />
                  </div>
                )}

                {hasil === 'SALAH_BARANG' && (
                  <div className="mt-2 space-y-2">
                    <Textarea
                      value={c?.catatan || ''}
                      onChange={(e) => ubah(b.orderItemId, { catatan: e.target.value })}
                      placeholder="Barang apa yang sebenarnya ada di koli ini?"
                      className="text-base"
                      rows={2}
                    />
                    <label
                      className={cn(
                        'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm',
                        c?.fotoKey
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600'
                          : 'border-border text-muted-foreground',
                      )}
                    >
                      <Icon name={c?.fotoKey ? 'check-circle' : 'camera'} size={16} />
                      {c?.fotoKey ? 'Foto sudah diambil' : 'Ambil foto barang'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void unggahFoto(b.orderItemId, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Dua tanda tangan. Supir menandatangani di layar penerima. */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Tanda tangan</h2>
          {PERAN_TTD.map((p) => {
            const t = ttd[p.peran];
            return (
              <div key={p.peran} className="rounded-xl border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-medium">{p.label}</p>
                  {t?.terkirim && (
                    <span className="flex items-center gap-1 text-xs text-emerald-600">
                      <Icon name="check-circle" size={14} />
                      Tersimpan
                    </span>
                  )}
                </div>
                <p className="mb-2 text-xs text-muted-foreground">{p.petunjuk}</p>
                {t?.terkirim ? (
                  <p className="text-sm">{t.nama}</p>
                ) : (
                  <>
                    <KanvasTtd
                      nama={t?.nama || ''}
                      onNama={(v) => setTtd((l) => ({ ...l, [p.peran]: { ...l[p.peran], nama: v } }))}
                      onSelesai={(v) => setTtd((l) => ({ ...l, [p.peran]: { ...l[p.peran], dataUrl: v } }))}
                      terkirim={false}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2 h-11 w-full"
                      onClick={() => void kirimTtd(p.peran)}
                    >
                      <Icon name="signature" size={16} className="mr-2" />
                      Simpan tanda tangan {p.label.toLowerCase()}
                    </Button>
                  </>
                )}
              </div>
            );
          })}
        </section>

        {adaSelisih && (
          <div className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
            <Icon name="triangle-warning" size={18} className="mt-0.5 shrink-0" />
            <p>
              Ada temuan pada pengiriman ini. Setelah dicatat, pengiriman masuk status selisih dan
              menunggu keputusan admin sebelum bisa ditutup.
            </p>
          </div>
        )}
      </main>

      {/* Bilah aksi tetap di bawah: jempol cabang tidak perlu menggulir. */}
      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-lg space-y-2">
          {kurang.length > 0 && (
            <p className="text-center text-xs text-amber-600">
              {kurang.length} hal belum lengkap: {kurang[0]}
            </p>
          )}
          <Button
            type="button"
            className="h-12 w-full text-base"
            disabled={mengirim || kurang.length > 0}
            onClick={() => void kirim()}
          >
            {mengirim ? (
              <>
                <Icon name="spinner" size={18} className="mr-2 animate-spin" />
                Mencatat penerimaan...
              </>
            ) : (
              <>
                <Icon name="check-double" size={18} className="mr-2" />
                Barang Diterima
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
