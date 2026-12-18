import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { katalogIpos, type HalamanKatalogIpos, type JenisKatalogIpos, type StatusKatalogToko } from '@/lib/api';
import { useCabangMap } from '@/lib/cabang-store';
import { formatHargaOrder, formatRupiah } from '@/lib/utils';

const angka = new Intl.NumberFormat('id-ID');
const waktu = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Makassar',
});
const BASI_MS = 3 * 60_000;
const labelToko: Record<StatusKatalogToko, string> = {
  ada: 'Sudah ada di katalog toko',
  belum_ada: 'Belum ada di katalog toko',
  perlu_cek: 'Perlu cek',
  belum_bisa_cek: 'Belum bisa dicek',
};
export type ItemKatalogIpos = HalamanKatalogIpos['items'][number];

export function KatalogUntukOrder({ jenis, onTambah }: {
  jenis: JenisKatalogIpos;
  onTambah: (item: ItemKatalogIpos, tokoTersinkronAt: string | null) => void;
}) {
  const [q, setQ] = useState('');
  const [halaman, setHalaman] = useState(1);
  return (
    <>
      <label className="grid w-full max-w-sm gap-1 text-sm">
        Cari nama atau kode barang
        <Input type="search" value={q} maxLength={100} onChange={event => { setQ(event.target.value); setHalaman(1); }} />
      </label>
      <DaftarKatalog key={JSON.stringify([jenis, q.trim(), halaman])} jenis={jenis} q={q.trim()} halaman={halaman}
        setHalaman={setHalaman} onTambah={onTambah} />
    </>
  );
}

export default function KatalogIpos() {
  const { session } = useAuth();
  if (!session) return null;
  const kunciSesi = JSON.stringify([session.username, session.role, session.idCabang, session.loginAt]);
  return <PilihanKatalog key={kunciSesi} admin={session.role === 'admin'} />;
}

function PilihanKatalog({ admin }: { admin: boolean }) {
  const cabang = useCabangMap();
  const [jenis, setJenis] = useState<JenisKatalogIpos>('toko');
  const [pilihan, setPilihan] = useState('');
  const [pencarian, setPencarian] = useState('');
  const [halaman, setHalaman] = useState(1);
  const cabangId = admin && jenis === 'toko' ? pilihan || Object.keys(cabang)[0] : undefined;
  const pilihToko = admin && jenis === 'toko';
  const kunciPilihan = JSON.stringify([jenis, cabangId, pencarian.trim(), halaman]);

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Katalog iPos</h1>
        <p className="text-sm text-muted-foreground">Lihat stok iPos toko dan katalog Central Perabot.</p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Pilihan katalog">
        {(['toko', 'cp'] as const).map(tujuan => (
          <Button
            key={tujuan} type="button" aria-pressed={jenis === tujuan}
            variant={jenis === tujuan ? 'default' : 'outline'}
            onClick={() => { if (jenis !== tujuan) { setJenis(tujuan); setHalaman(1); } }}
          >
            {tujuan === 'toko' ? 'Katalog Toko' : 'Central Perabot'}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {pilihToko && (
          <label className="grid gap-1 text-sm">
            Cabang
            <select
              className="h-10 rounded-md border border-input bg-background px-3"
              value={cabangId ?? ''}
              onChange={event => { setPilihan(event.target.value); setHalaman(1); }}
            >
              <option value="" disabled>Pilih cabang</option>
              {Object.entries(cabang).map(([id, toko]) => <option key={id} value={id}>{toko.nama}</option>)}
            </select>
          </label>
        )}
        <label className="grid w-full max-w-sm gap-1 text-sm">
          Cari nama atau kode barang
          <Input
            type="search" value={pencarian} maxLength={100}
            onChange={event => { setPencarian(event.target.value); setHalaman(1); }}
          />
        </label>
      </div>
      {pilihToko && !cabangId ? (
        <p>Pilih cabang untuk melihat katalog toko.</p>
      ) : (
        <DaftarKatalog
          key={kunciPilihan} jenis={jenis} cabangId={cabangId} q={pencarian.trim()}
          halaman={halaman} setHalaman={setHalaman}
        />
      )}
    </section>
  );
}

function DaftarKatalog({ jenis, cabangId, q, halaman, setHalaman, onTambah }: {
  jenis: JenisKatalogIpos;
  cabangId?: string;
  q: string;
  halaman: number;
  setHalaman: (halaman: number) => void;
  onTambah?: (item: ItemKatalogIpos, tokoTersinkronAt: string | null) => void;
}) {
  const [data, setData] = useState<HalamanKatalogIpos>();
  const [galat, setGalat] = useState('');
  const [menyegarkan, setMenyegarkan] = useState(true);
  const [versi, setVersi] = useState(0);
  const [snapshotBasi, setSnapshotBasi] = useState<string>();
  const [tokoBasi, setTokoBasi] = useState<string>();
  const waktuSnapshot = data?.tersinkronAt;
  const waktuToko = data?.tokoTersinkronAt;
  const modeOrder = Boolean(onTambah);
  useEffect(() => {
    if (!waktuToko) return;
    const timer = setTimeout(() => setTokoBasi(waktuToko), Math.max(0, Date.parse(waktuToko) + BASI_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [waktuToko]);

  useEffect(() => {
    if (!waktuSnapshot) return;
    const tersisa = Date.parse(waktuSnapshot) + BASI_MS - Date.now();
    const timer = setTimeout(() => setSnapshotBasi(waktuSnapshot), Math.max(0, tersisa));
    return () => clearTimeout(timer);
  }, [waktuSnapshot]);

  useEffect(() => {
    let aktif = true;
    let timer: ReturnType<typeof setTimeout>;
    const jadwalkan = () => { timer = setTimeout(muat, 60_000); };
    async function muat() {
      if (document.visibilityState === 'hidden') {
        jadwalkan();
        return;
      }
      setMenyegarkan(true);
      const hasil = await katalogIpos.get({ jenis, ...(cabangId ? { cabangId } : {}), q, halaman,
        ...(modeOrder ? { order: true } : {}),
      });
      if (!aktif) return;
      if (hasil.status === 'ok' && hasil.data) {
        setData(hasil.data);
        setGalat('');
      } else {
        setGalat(hasil.message || 'Katalog iPos gagal dimuat.');
      }
      setMenyegarkan(false);
      jadwalkan();
    }
    timer = setTimeout(muat, q ? 250 : 0);
    return () => { aktif = false; clearTimeout(timer); };
  }, [jenis, cabangId, q, halaman, versi, modeOrder]);

  const judul = modeOrder
    ? ['Kode', 'Nama barang', 'Kategori', 'Satuan', jenis === 'cp' ? 'Stok CP' : 'Stok Toko',
      jenis === 'cp' ? 'Harga' : 'HPP', ...(jenis === 'cp' ? ['Katalog Toko'] : []), 'Keranjang']
    : ['Kode', 'Nama barang', 'Kategori', 'Satuan', 'Stok iPos', 'Harga jual', 'Harga jual 2'];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {data && <h2 className="font-semibold">{data.nama}</h2>}
          {data?.tersinkronAt && (
            <p className="text-sm text-muted-foreground">
              Terakhir sinkron: {waktu.format(new Date(data.tersinkronAt))} WITA
            </p>
          )}
        </div>
        <Button type="button" variant="outline" disabled={menyegarkan} onClick={() => setVersi(v => v + 1)}>
          Segarkan
        </Button>
      </div>
      {galat && <p role="alert" className="text-sm text-destructive">
        {galat}{data?.tersinkronAt && ' Data terakhir masih ditampilkan.'}
      </p>}
      {waktuSnapshot && (data.basi || snapshotBasi === waktuSnapshot) && <p role="status" className="text-sm font-medium">
        Sinkronisasi iPos tertunda. Stok yang ditampilkan berasal dari sinkronisasi terakhir.
      </p>}
      {!data && !galat && <p role="status">Memuat katalog iPos...</p>}
      {data && !data.tersinkronAt && <p role="status">
        {jenis === 'toko' ? 'iPos toko belum terhubung atau belum berhasil sinkron.' :
          'iPos Central Perabot belum berhasil sinkron.'}
      </p>}
      {data?.tersinkronAt && data.items.length === 0 && <p>
        {q ? 'Barang tidak ditemukan untuk pencarian ini.' : 'Tidak ada barang di halaman ini.'}
      </p>}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-muted">
              <tr>
                {judul.map(kolom =>
                  <th key={kolom} scope="col" className="whitespace-nowrap px-3 py-2">{kolom}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {data.items.map(item => {
                const harga = modeOrder ? (jenis === 'toko' ? item.hpp ?? null : null) : item.harga;
                const pembandingBasi = !waktuToko || tokoBasi === waktuToko;
                const status = pembandingBasi ? 'belum_bisa_cek' : item.statusToko ?? 'belum_bisa_cek';
                return (
                  <tr key={item.kode} className="border-t">
                    <td className="px-3 py-2">{item.kode}</td>
                    <td className="px-3 py-2">{item.nama}</td>
                    <td className="px-3 py-2">{item.kategori || '–'}</td>
                    <td className="px-3 py-2">{item.satuan}</td>
                    <td className="whitespace-nowrap px-3 py-2">{item.stok === null ? 'Belum diketahui' : angka.format(item.stok)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{modeOrder ? formatHargaOrder(harga)
                      : harga === null ? '–' : formatRupiah(harga)}</td>
                    {!modeOrder && <td className="whitespace-nowrap px-3 py-2">{item.harga2 === null ? '–' : formatRupiah(item.harga2)}</td>}
                    {modeOrder && jenis === 'cp' && <td className="whitespace-nowrap px-3 py-2">
                      <span className="rounded bg-muted px-2 py-1">{labelToko[status]}</span>
                    </td>}
                    {onTambah && <td className="px-3 py-2">
                      <Button size="sm" type="button" aria-label={`Tambah ${item.nama}`}
                        onClick={() => onTambah({ ...item, statusToko: status,
                          stokToko: status === 'ada' || status === 'belum_ada' ? item.stokToko : null,
                        }, jenis === 'toko' ? waktuSnapshot ?? null : waktuToko ?? null)}>
                        Tambah
                      </Button>
                    </td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(halaman > 1 || data?.adaLagi) && (
        <nav aria-label="Halaman katalog" className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={halaman === 1} onClick={() => setHalaman(halaman - 1)}>Sebelumnya</Button>
          <span className="text-sm">Halaman {halaman}</span>
          <Button type="button" variant="outline" disabled={!data?.adaLagi} onClick={() => setHalaman(halaman + 1)}>Berikutnya</Button>
        </nav>
      )}
    </div>
  );
}
