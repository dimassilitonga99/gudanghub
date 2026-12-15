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
//
// CATATAN JUJUR SOAL RIWAYAT BERKAS INI: versi sebelumnya TIDAK memuat ulang
// data setelah aksi - `muat()` hanya dipanggil sekali saat mount. Jadi tidak
// pernah ada cacat "isian hilang setelah klik". Yang salah di versi itu adalah
// POLANYA: satu boolean pemuatan memegang seluruh layar, sehingga spinner
// menggantikan halaman setiap kali data diambil, dan data tidak pernah
// di-cache sehingga membuka ulang QR yang sama selalu memuat dari nol.
// Perubahan di sini menyeragamkan pola dengan halaman lain dan memberi cache
// per token - bukan memperbaiki bug yang tidak ada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { pengiriman as apiPengiriman } from '@/lib/api';
import { bacaSebagaiDataUrl, kompresGambar } from '@/lib/kompres-foto';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import {
  apakahPerluIsiUlang,
  isiCekAwal,
  isiTtdAwal,
  kodeGalatTampil,
  kunciIsiTerima,
  pilihLayar,
  ringkasKurang,
  statusAkhirTerima,
  tambalTtd,
  PERAN_TTD_TERIMA,
  type DataTerima,
  type HasilTerima,
  type IsianCekTerima,
  type StatusAkhirTerima,
  type TtdLokalTerima,
} from '@/lib/terima';
import { cn, formatWita } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const LABEL_HASIL: Record<HasilTerima, string> = {
  SESUAI: 'Sesuai',
  KURANG_LEBIH: 'Kurang / Lebih',
  SALAH_BARANG: 'Salah Barang',
};

const IKON_HASIL: Record<HasilTerima, string> = {
  SESUAI: 'check-circle',
  KURANG_LEBIH: 'triangle-warning',
  SALAH_BARANG: 'circle-xmark',
};

const PERAN_TTD: {
  peran: (typeof PERAN_TTD_TERIMA)[number];
  label: string;
  petunjuk: string;
}[] = [
  { peran: 'SUPIR', label: 'Supir', petunjuk: 'Minta supir menandatangani di layar ini.' },
  { peran: 'PENERIMA', label: 'Penerima', petunjuk: 'Nama PIC cabang yang menerima barang.' },
];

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

  // Kode galat disimpan di ref, bukan di state, karena ia BUKAN bagian dari
  // data: `useResource` sengaja hanya menyimpan data dan pesan galat. Kode ini
  // hanya dipakai untuk memilih layar (kedaluwarsa / tidak dikenal / umum),
  // jadi menyalinnya ke state akan menambah satu render tanpa menambah
  // informasi.
  //
  // Yang disimpan adalah pasangan token+kode+PESAN, bukan kode saja. Alasannya
  // nyata: `ambil` di bawah menulis ref ini pada SETIAP respons, sementara
  // `useResource` hanya memakai respons TERBARU (penjaga generasi di
  // `use-resource.ts`), dan komponen ini dipakai ulang saat rute berpindah ke
  // token lain. Tanpa pencocokan, kode dari respons lama atau dari token
  // sebelumnya bisa menempel pada pesan yang sedang tampil - mis. token yang
  // ternyata masih sah tampil sebagai "kode sudah tidak berlaku".
  // `kodeGalatTampil` hanya memakai kode bila token dan pesannya sama persis.
  const kodeGalatRef = useRef<{ token: string; kode: string; pesan: string } | undefined>(
    undefined,
  );

  const { data, menyegarkan, galat, segarkan, ubah: ubahData } = useResource<DataTerima>(
    // Kunci per TOKEN, bukan per order: halaman ini tidak tahu orderId, dan dua
    // token berbeda untuk order yang sama tidak boleh berbagi entri cache.
    KUNCI.terima(token),
    async () => {
      const r = await apiPengiriman.terimaDetail(token);
      kodeGalatRef.current =
        r.status === 'ok'
          ? undefined
          : { token, kode: String(r.code || ''), pesan: String(r.message || '') };
      return r;
    },
  );

  const [cek, setCek] = useState<Record<number, IsianCekTerima>>({});
  const [ttd, setTtd] = useState<Record<string, TtdLokalTerima>>(() => isiTtdAwal());
  // Penanda aksi yang sedang berjalan, sebagai HIMPUNAN bukan satu nilai.
  // Halaman ini baru punya satu aksi (mencatat penerimaan), tetapi bentuknya
  // disamakan dengan halaman lain supaya penambahan aksi berikutnya tidak
  // mengulang cacat "satu slot": aksi pertama yang selesai akan menyalakan
  // kembali tombol aksi kedua yang permintaannya MASIH berjalan.
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());
  // Status akhir yang sudah dicatat SESI INI, disertai tokennya. Layar
  // "selesai" sengaja tidak diganti penyegaran: penerimaan final untuk cabang,
  // dan tokennya sudah habis sehingga tidak ada lagi yang bisa dikerjakan di
  // halaman ini.
  //
  // Tokennya ikut disimpan karena komponen ini dipakai ulang saat rute
  // berpindah ke token lain: tanpa itu, menerima pengiriman A lalu membuka
  // pengiriman B pada instance yang sama akan menampilkan "sudah diterima"
  // untuk B yang belum diterima siapa pun.
  const [selesai, setSelesai] = useState<{ token: string; status: StatusAkhirTerima } | null>(
    null,
  );

  const efek = useMemo<EfekAksi>(
    () => ({
      proses: (kunci, aktif) =>
        setSedangProses((lama) => {
          const baru = new Set(lama);
          if (aktif) baru.add(kunci);
          else baru.delete(kunci);
          return baru;
        }),
      galat: (pesan) => toastError(pesan),
      sukses: (pesan) => toastSuccess(pesan),
    }),
    [],
  );

  // Kunci pengisian isian: `token` + jumlah baris surat. Aturannya ada di
  // `src/lib/terima.ts` beserta alasan kenapa field lain di `DataTerima` tidak
  // dipakai. Ringkasnya: penyegaran biasa tidak mengubah kunci ini, sehingga
  // ketikan yang belum dikirim tidak pernah tertimpa; kunci hanya berubah bila
  // yang dibuka benar-benar pengiriman lain.
  const kunciIsi = kunciIsiTerima(token, data?.baris);
  const kunciTerisiRef = useRef('');

  // Isi isian SEKALI per kunci, bukan setiap `data` berubah. `data` berganti
  // identitas pada setiap penyegaran (termasuk saat tab kembali terlihat),
  // jadi memakai `data` sebagai pemicu akan menghapus ketikan cabang di tengah
  // pemeriksaan - persis seperti menekan F5.
  useEffect(() => {
    if (!data) return;
    if (!apakahPerluIsiUlang(kunciTerisiRef.current, kunciIsi)) return;
    setCek(isiCekAwal(data));
    setTtd(isiTtdAwal(data.ttd));
    kunciTerisiRef.current = kunciIsi;
  }, [data, kunciIsi]);

  const ubah = (orderItemId: number, ubahan: Partial<IsianCekTerima>) => {
    setCek((lama) => ({
      ...lama,
      [orderItemId]: {
        ...(lama[orderItemId] || {
          orderItemId,
          // Bukan `SESUAI`: entri yang belum ada berarti baris itu memang belum
          // diputuskan. `isiCekAwal` selalu membuatkan entri untuk setiap baris,
          // jadi cabang ini hanya jaring pengaman - dan jaring pengaman yang
          // menebak "Sesuai" justru menyembunyikan baris yang belum diperiksa.
          hasil: null,
          qtyNyata: '',
          catatan: '',
          fotoKey: '',
        }),
        ...ubahan,
      },
    }));
  };

  // Unggah foto barang salah. Berkas dikecilkan dulu di perangkat: Worker
  // menolak apa pun di atas 400 KB, dan foto kamera ponsel jauh di atas itu.
  //
  // TIDAK memanggil penyegaran: rute ini hanya menyimpan gambar dan
  // mengembalikan kuncinya, tanpa menulis baris pemeriksaan ke database
  // (`pengiriman.js` baris 2435-2442). Kuncinya ditambal ke isian lokal, tempat
  // ia memang dipakai saat penerimaan dikirim.
  const unggahFoto = async (orderItemId: number, berkas: File) => {
    try {
      const mentah = await bacaSebagaiDataUrl(berkas);
      const kecil = await kompresGambar(mentah, { namaBerkas: berkas.name });
      const r = await apiPengiriman.unggahFotoBarisToken(token, orderItemId, kecil.dataUrl);
      if (r.status !== 'ok') {
        toastError(String(r.message || 'Foto gagal diunggah.'));
        return;
      }
      const key = String((r.data as { fotoKey?: string })?.fotoKey || r.fotoKey || '');
      if (!key) {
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
    const nama = t.nama.trim();
    const r = await apiPengiriman.unggahTtd(token, peran, nama, t.dataUrl);
    if (r.status !== 'ok') {
      toastError(String(r.message || 'Tanda tangan gagal disimpan.'));
      return;
    }
    // Tanda tangan SUDAH tersimpan di server (`pengiriman.js` baris 2352-2368),
    // jadi cache juga harus tahu. Tanpa tambalan ini, membuka ulang halaman
    // dari cache menampilkan kanvas kosong untuk peran yang sudah menandatangani,
    // dan cabang harus menggores ulang tanda tangan yang sebenarnya sudah sah.
    // Kunci tanda tangan hanya diambil dari respons, tidak pernah ditebak.
    const ttdKey = String((r.data as { ttdKey?: string })?.ttdKey || r.ttdKey || '');
    ubahData((lama) =>
      lama ? { ...lama, ttd: tambalTtd(lama.ttd, peran, nama, ttdKey) } : undefined,
    );
    setTtd((lama) => ({ ...lama, [peran]: { ...lama[peran], nama, terkirim: true } }));
    toastSuccess('Tanda tangan ' + (peran === 'SUPIR' ? 'supir' : 'penerima') + ' tersimpan.');
  };

  // Ringkasan kelengkapan. Ditampilkan terus supaya cabang tahu apa yang
  // kurang SEBELUM menekan tombol terima - bukan sesudah ditolak server.
  const kurang = useMemo(
    () => ringkasKurang(data, cek, ttd, PERAN_TTD),
    [data, cek, ttd],
  );

  const kirim = async () => {
    if (!data) return;
    if (kurang.length) {
      toastError('Masih ada yang harus dilengkapi: ' + kurang[0]);
      return;
    }
    // Baris dengan hasil `null` sudah tertahan oleh `kurang`, tetapi diperiksa
    // ulang di sini supaya kebenaran pengiriman TIDAK bergantung pada satu
    // pemeriksaan lain di tempat berbeda. Tanpa ini, `null` akan terkirim
    // sebagai hasil kosong dan server menolaknya dengan pesan yang tidak
    // menjelaskan baris mana.
    const belumPutus = data.baris.find((b) => !cek[b.orderItemId]?.hasil);
    if (belumPutus) {
      toastError('Hasil pemeriksaan ' + belumPutus.nama + ' belum dipilih.');
      return;
    }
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
    // Lewat `jalankanAksi` supaya klik ganda tertahan di satu tempat yang sama
    // dengan halaman lain. `tambal` dan `gulungBalik` sengaja tidak dipakai:
    // status akhir ditentukan server dari hasil pemeriksaan
    // (`pengiriman.js` baris 2485 `tentukanTujuanPenerimaan`), dan menebaknya
    // di layar berarti menampilkan "diterima lengkap" untuk kiriman berselisih.
    // Penyegaran sesudah sukses juga tidak dijalankan: tokennya sudah diklaim,
    // jadi permintaan berikutnya hanya akan dijawab 410.
    const r = await jalankanAksi('terima', () => apiPengiriman.terima(token, baris), {}, efek);
    if (!r) return;
    const statusMentah = String((r.data as { status?: string } | null | undefined)?.status || '');
    const akhir = statusAkhirTerima(statusMentah) ?? 'RECEIVED';
    setSelesai({ token, status: akhir });
    // Cache ikut ditambal dengan status dari server supaya membuka ulang token
    // ini di sesi yang sama menampilkan layar "selesai", bukan formulir yang
    // tidak mungkin dikirim lagi.
    ubahData((lama) =>
      lama ? { ...lama, order: { ...lama.order, status: akhir } } : undefined,
    );
  };

  // ── tampilan ─────────────────────────────────────────────────────────
  //
  // Urutan layar diputuskan `pilihLayar` di `src/lib/terima.ts`, bukan oleh
  // satu boolean pemuatan. Spinner hanya muncul saat data belum ada DAN belum
  // ada galat; begitu data pertama tiba, halaman tidak pernah di-unmount lagi
  // oleh penyegaran.
  const kodeGalat = kodeGalatTampil(kodeGalatRef.current, galat, token);
  // Status akhir hanya dipakai bila tercatat untuk TOKEN yang sedang tampil.
  const selesaiSekarang = selesai && selesai.token === token ? selesai.status : null;
  const statusAkhir = selesaiSekarang ?? statusAkhirTerima(data?.order.status);
  const layar = pilihLayar({ adaData: Boolean(data), galat, statusAkhir, kodeGalat });

  if (layar.jenis === 'memuat') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-6">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Icon name="spinner" size={20} className="animate-spin" />
          <span>Membuka surat jalan...</span>
        </div>
      </div>
    );
  }

  if (layar.jenis === 'galat') {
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
          {/* Kode yang sudah habis atau tidak dikenal tidak akan berubah karena
              dicoba lagi; hanya galat lain (jaringan, server) yang ditawari
              tombol coba lagi. */}
          {!habis && !tidakAda && (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={menyegarkan}
              onClick={() => void segarkan(true)}
            >
              <Icon
                name="refresh"
                size={16}
                className={cn('mr-2', menyegarkan && 'animate-spin')}
              />
              Coba lagi
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (layar.jenis === 'selesai') {
    const adaTemuan = layar.status === 'RECEIVED_ISSUE';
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

  // Jaring pengaman terakhir. `pilihLayar` hanya mengembalikan "siap" bila data
  // ada, jadi cabang ini seharusnya tidak pernah tercapai.
  if (!data) return null;

  const adaSelisih = data.baris.some((b) => cek[b.orderItemId]?.hasil !== 'SESUAI');
  const sedangKirim = sedangProses.has('terima');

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
                {data.lembar ? data.lembar.nomorSj : 'Surat jalan belum terbit'}
                {/* Label revisi HANYA muncul bila kertas ini benar-benar terbit
                    ulang. Kertas pertama yang bertuliskan "revisi 0" membuat
                    cabang mengira ada kertas lain yang harus dicari. */}
                {data.lembar && data.lembar.revisiKe > 0
                  ? ' - revisi ' + data.lembar.revisiKe
                  : ''}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs">
              {data.baris.length} baris
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 py-4">
        {/* Galat saat data SUDAH tampil. Isian dan posisi gulir sengaja tetap
            di layar: satu permintaan gagal bukan alasan membuang pemeriksaan
            yang belum dikirim. Tanpa bilah ini, penyegaran yang gagal hanya
            terlihat sebagai ikon yang berhenti berputar. */}
        {galat && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
            <Icon name="triangle-warning" size={16} className="shrink-0" />
            <span className="min-w-0 flex-1">{galat}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={menyegarkan}
              onClick={() => void segarkan(true)}
            >
              <Icon
                name="refresh"
                size={14}
                className={cn('mr-1.5', menyegarkan && 'animate-spin')}
              />
              Coba lagi
            </Button>
          </div>
        )}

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
            // `null` (hasil server yang tidak dikenal) TIDAK boleh jatuh ke
            // `SESUAI`: itu akan menyorot tombol "Sesuai" untuk baris yang
            // sebenarnya belum diputuskan, dan cabang mengira sudah aman.
            const hasil = c ? c.hasil : null;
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
                  {(Object.keys(LABEL_HASIL) as HasilTerima[]).map((h) => (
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
            disabled={sedangKirim || kurang.length > 0}
            onClick={() => void kirim()}
          >
            {sedangKirim ? (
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
