// Meja kerja rantai pengiriman.
//
// Satu halaman untuk seluruh rantai: tab per tahap, angka merah pada tab
// "Perlu Tindakan", dan tombol tindakan yang HANYA muncul untuk peran yang
// memang berhak. Tombol yang tidak berhak disembunyikan, bukan ditampilkan lalu
// ditolak server - tombol yang selalu gagal membuat petugas kehilangan
// kepercayaan pada seluruh layar.
//
// Daftar dibaca lewat `useResource` dan setiap tindakan dijalankan lewat
// `jalankanAksi`. Dua aturan yang mengikat halaman ini:
//
// 1. Daftar yang sudah tampil TIDAK PERNAH dikosongkan hanya karena ada
//    penyegaran. Skeleton hanya untuk keadaan benar-benar belum ada data; layar
//    yang berkedip membuat pengguna kehilangan posisi gulir dan isian yang
//    sedang diketik, persis seperti menekan F5.
// 2. Aksi yang status hasilnya tunggal menambal status LEBIH DULU, sehingga
//    barisnya berpindah tab di milidetik yang sama dengan klik, lalu server
//    memverifikasi. Bila server menolak, tampilan dikembalikan. Nomor dokumen
//    tidak pernah ditebak: nilainya hanya diambil dari respons server.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { pengiriman as apiPengiriman } from '@/lib/api';
import { useCabangMap, cabangById } from '@/lib/cabang-store';
import { KUNCI } from '@/lib/data-cache';
import { useResource } from '@/lib/use-resource';
import { jalankanAksi, type EfekAksi } from '@/lib/aksi';
import {
  LABEL_STATUS,
  TAHAP_TAB,
  WARNA_STATUS,
  IKON_STATUS,
  tambalDokumen,
  tambalStatus,
  type DokumenServer,
  type StatusPengiriman,
} from '@/lib/pengiriman';
import { cn, formatWita } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { useDialog } from '@/lib/dialog';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface BarisPengiriman {
  id: string;
  nomor: string;
  cabangId: string;
  tanggal: string;
  status: string;
  jumlahItem: number;
  totalQty: number;
  truk: string;
  plat: string;
  supir: string;
  jumlahKoli: number | null;
  nomorSj: string;
  nomorFaktur: string;
  revisiKe: number | null;
  temuanChecker: number;
}

const WARNA_BADGE: Record<string, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  info: 'border-info/30 bg-info/10 text-info',
  muted: 'border-border bg-muted text-muted-foreground',
};

function BadgeStatus({ status }: { status: string }) {
  const label = LABEL_STATUS[status as StatusPengiriman] || status;
  const warna = WARNA_STATUS[status as StatusPengiriman] || 'muted';
  const ikon = IKON_STATUS[status as StatusPengiriman] || 'circle-info';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        WARNA_BADGE[warna],
      )}
    >
      <Icon name={ikon} size={12} />
      {label}
    </span>
  );
}

export default function Pengiriman() {
  const { session } = useAuth();
  const { prompt, dialog } = useDialog();
  const cabangMap = useCabangMap();
  const navigate = useNavigate();

  const { data, memuat, menyegarkan, galat, segarkan, ubah } = useResource<BarisPengiriman[]>(
    KUNCI.pengirimanDaftar,
    () => apiPengiriman.daftar(),
    // `awal: []` menulis daftar kosong ke cache di dalam efek pertama, jadi
    // SEBELUM efek itu berjalan render pertama masih melihat `data` kosong dan
    // `memuat` benar - satu frame skeleton tetap muncul saat mount. Sesudah itu
    // `memuat` tidak pernah benar lagi, sehingga penyegaran berikutnya tidak
    // pernah mengganti daftar dengan skeleton. Jangan dihapus: tanpa `awal`,
    // `memuat` tetap benar sampai jaringan menjawab dan skeleton bertahan jauh
    // lebih lama daripada satu frame.
    { awal: [] },
  );
  const daftar = data ?? [];
  const [tab, setTab] = useState('perlu-tindakan');
  const [cari, setCari] = useState('');
  // Kunci aksi yang sedang berjalan, sebagai HIMPUNAN bukan satu nilai.
  //
  // Satu slot dulu dipakai di sini, dan itu salah: kalau dua aksi berjalan
  // bersamaan, aksi pertama yang selesai akan mengosongkan slot dan menyalakan
  // kembali tombol aksi kedua yang permintaannya MASIH berjalan. Himpunan membuat
  // setiap aksi menutup penandanya sendiri tanpa menyentuh penanda aksi lain.
  const [sedangProses, setSedangProses] = useState<ReadonlySet<string>>(() => new Set());

  // Form data truk untuk menerbitkan dokumen. Ditampilkan sebagai panel di
  // dalam kartu order, bukan dialog terpisah: datanya dibaca sambil melihat
  // baris order yang akan dicetak di surat jalan.
  const [terbitUntuk, setTerbitUntuk] = useState('');
  const [formTruk, setFormTruk] = useState({ truk: '', plat: '', supir: '', jumlahKoli: '' });
  // Dokumen yang baru saja terbit. Ditampilkan langsung di kartu supaya admin
  // bisa mencetak tanpa mencari ordernya lagi - nomor dokumen hanya bisa
  // dicocokkan checker kalau kertasnya sudah tercetak.
  //
  // Tipenya `DokumenServer` supaya sama persis dengan yang dibaca dari respons
  // server; `revisiKe` boleh null karena respons yang cacat bentuk tidak boleh
  // dipaksa menjadi angka palsu.
  const [dokumenBaru, setDokumenBaru] = useState<Record<string, DokumenServer>>({});

  const peran = session?.role || 'cabang';
  const bolehTerbitkan = peran === 'admin';

  // `efek` disimpan di `useMemo` dengan dependensi kosong supaya identitasnya
  // stabil. `jalankanAksi` tidak memakainya sebagai dependensi, tetapi objek
  // baru setiap render membuat pembacaan kode berikutnya membingungkan.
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

  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return daftar;
    return daftar.filter(
      (d) =>
        String(d.id).toLowerCase().includes(q) ||
        String(d.nomor || '').toLowerCase().includes(q) ||
        String(d.cabangId || '').toLowerCase().includes(q) ||
        String(d.nomorSj || '').toLowerCase().includes(q) ||
        String(d.supir || '').toLowerCase().includes(q),
    );
  }, [daftar, cari]);

  const perTab = useMemo(() => {
    const hasil: Record<string, BarisPengiriman[]> = {};
    for (const t of TAHAP_TAB) {
      hasil[t.kunci] = tersaring.filter((d) => t.status.includes(d.status as StatusPengiriman));
    }
    return hasil;
  }, [tersaring]);

  // Setiap aksi lewat `jalankanAksi` supaya urutannya sama: tambal tampilan lebih
  // dulu (pengguna melihat hasilnya di milidetik yang sama), server diverifikasi,
  // lalu gulung balik bila server menolak.
  //
  // Status "sebelum" untuk gulung balik diambil dari JSX tombolnya, bukan dari
  // rantai status di server: yang menentukan status mana yang benar-benar tampil
  // saat tombol itu dirender adalah syarat render di bawah. Ketiga tombol di
  // halaman ini masing-masing hanya muncul pada SATU status, jadi menambal status
  // aman untuk ketiganya. Tombol yang bisa muncul di lebih dari satu status tidak
  // boleh ditambal - status "sebelum" yang salah akan mengembalikan baris ke tab
  // yang tidak pernah ia tinggali.
  const aksiSiapkan = async (id: string) => {
    await jalankanAksi(
      'siapkan-' + id,
      () => apiPengiriman.siapkan(id),
      {
        // Tombol "Tandai Siap" hanya dirender saat status APPROVED.
        tambal: () => ubah((lama) => tambalStatus(lama ?? [], id, 'PREPARED')),
        gulungBalik: () => ubah((lama) => tambalStatus(lama ?? [], id, 'APPROVED')),
        sukses: 'Barang ditandai siap di gudang.',
      },
      efek,
    );
  };

  const aksiSetujui = async (id: string) => {
    await jalankanAksi(
      'setujui-' + id,
      () => apiPengiriman.setujuiRevisi(id),
      {
        // Tombol "Setujui Revisi" hanya dirender saat status REVIEW.
        tambal: () => ubah((lama) => tambalStatus(lama ?? [], id, 'APPROVED')),
        gulungBalik: () => ubah((lama) => tambalStatus(lama ?? [], id, 'REVIEW')),
        sukses: 'Revisi disetujui. Order lanjut disiapkan.',
      },
      efek,
    );
  };

  const aksiTerbitkan = async (id: string) => {
    const koli = Number(formTruk.jumlahKoli);
    if (!formTruk.truk.trim() || !formTruk.plat.trim() || !formTruk.supir.trim() || !(koli >= 1)) {
      toastError('Lengkapi nama truk, plat, supir, dan jumlah koli sebelum menerbitkan.');
      return;
    }
    // Status TIDAK ditambal lebih dulu di sini, dan itu disengaja: nomor dokumen
    // hanya diketahui server. Menebak nomor berarti mencetak nomor yang tidak ada
    // di database. Tambalan dilakukan dari respons sesudah sukses.
    const r = await jalankanAksi(
      'terbit-' + id,
      () =>
        apiPengiriman.terbitkan(id, {
          truk: formTruk.truk.trim(),
          plat: formTruk.plat.trim(),
          supir: formTruk.supir.trim(),
          jumlahKoli: koli,
        }),
      { sukses: 'Dokumen terbit. Cetak lalu serahkan ke checker.' },
      efek,
    );
    if (!r) return;
    // BENTUK RESPONS `terbitkanDokumen` (diverifikasi di ketiga repo):
    //
    // - API (`src/routes/pengiriman.js` rute POST `/:orderId/terbitkan`, baris 1754)
    //   menjawab `c.json({ data: hasil.data, dokumen: hasil.dataSesudah || null })`.
    //   `hasil.data` adalah BARIS TABEL `orders` (`transisiStatus` mengembalikan
    //   `data: row` dari `UPDATE orders ... RETURNING *`), dan tabel `orders`
    //   TIDAK menyimpan nomor dokumen sama sekali - nomor itu hidup di
    //   `pengiriman_revisi`. Nomor dokumen ada di `dokumen`.
    // - Worker proxy meneruskan seluruh payload apa adanya, jadi `r.dokumen`
    //   sampai ke browser.
    //
    // Karena itu nomor dokumen dibaca dari `r.dokumen`, BUKAN `r.data`.
    const mentah = (r.dokumen as Partial<DokumenServer> | null | undefined) ?? null;
    const nomorSj = typeof mentah?.nomorSj === 'string' ? mentah.nomorSj.trim() : '';
    const dok: DokumenServer | null = nomorSj
      ? {
          nomorSj,
          nomorFaktur: typeof mentah?.nomorFaktur === 'string' ? mentah.nomorFaktur : '',
          // Revisi yang tidak terbaca sebagai angka disimpan null, bukan 0:
          // "revisi 0" tidak pernah ada.
          revisiKe:
            typeof mentah?.revisiKe === 'number' && Number.isFinite(mentah.revisiKe)
              ? mentah.revisiKe
              : null,
        }
      : null;
    if (dok) {
      // Nomor dokumen disimpan per order supaya kartu bisa langsung menawarkan
      // cetak. Tanpa ini admin harus membuka detail hanya untuk tahu nomornya.
      setDokumenBaru((s) => ({ ...s, [id]: dok }));
      // Status baru dan nomor dokumen diambil dari respons server, bukan ditebak.
      ubah((lama) => tambalStatus(tambalDokumen(lama ?? [], id, dok), id, 'ISSUED'));
    } else {
      // Server tidak mengembalikan dokumen: jangan menebak apa pun, ambil ulang
      // diam-diam. `segarkan` tidak mengosongkan daftar, jadi layar tetap terisi
      // selama permintaan berjalan.
      await segarkan(true);
    }
    setTerbitUntuk('');
    setFormTruk({ truk: '', plat: '', supir: '', jumlahKoli: '' });
  };

  const aksiBatalDokumen = async (id: string) => {
    // Alasan ditanyakan lewat dialog aplikasi, bukan `window.prompt`: dialog
    // bawaan peramban tidak bisa menjelaskan akibatnya dan tidak bisa
    // memvalidasi panjang alasan sebelum dikirim.
    const teks = await prompt({
      title: 'Batalkan dokumen',
      message:
        'Dokumen yang sudah dicetak tidak dihapus, hanya ditandai batal beserta alasannya. ' +
        'Tuliskan alasan yang jelas - alasan ini dibaca orang lain di kemudian hari.',
      placeholder: 'Contoh: Salah cabang tujuan, harus ke Cabang B',
      required: true,
      okText: 'Batalkan dokumen',
      okVariant: 'destructive',
      icon: 'triangle-warning',
    });
    if (teks === null) return;
    const isi = typeof teks === 'string' ? teks.trim() : '';
    if (isi.length < 10) {
      toastError('Alasan pembatalan minimal 10 karakter.');
      return;
    }
    await jalankanAksi(
      'batal-' + id,
      () => apiPengiriman.batalDokumen(id, isi),
      {
        // Tombol "Batalkan Dokumen" hanya dirender saat status ISSUED (lihat
        // JSX-nya: `d.status === 'ISSUED' && bolehTerbitkan`). Rantai status di
        // server juga hanya mengizinkan ISSUED -> PREPARED untuk pembatalan
        // (`status.js`: REVISI_DOKUMEN hanya boleh ke ISSUED), jadi ISSUED adalah
        // satu-satunya status "sebelum" yang mungkin.
        tambal: () => ubah((lama) => tambalStatus(lama ?? [], id, 'PREPARED')),
        gulungBalik: () => ubah((lama) => tambalStatus(lama ?? [], id, 'ISSUED')),
        sukses: 'Dokumen dibatalkan. Order kembali ke tahap disiapkan.',
      },
      efek,
    );
    // Nomor dokumen dibersihkan dari kartu SESUDAH sukses, lewat penyegaran
    // diam-diam: server menandai revisi aktif menjadi BATAL dan query daftar
    // hanya menyertakan revisi AKTIF, sehingga nomor lama tidak boleh terus
    // tampil. Respons `batal-dokumen` hanya berisi baris order (tanpa nomor),
    // jadi klien tidak punya cara lain mengetahuinya. Penyegaran tidak
    // mengosongkan daftar, jadi layar tetap terisi selama permintaan berjalan.
    await segarkan(true);
    setDokumenBaru((s) => {
      const salinan = { ...s };
      delete salinan[id];
      return salinan;
    });
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Pengiriman</h1>
          <p className="text-sm text-muted-foreground">
            Seluruh rantai dari order masuk sampai diterima cabang.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari order, cabang, surat jalan, supir"
            className="h-9 w-64"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => void segarkan()}
            disabled={menyegarkan}
          >
            {/* Penanda penyegaran yang tidak mengganggu: ikon berputar dan
                tombol mati selama permintaan berjalan. Daftar TIDAK dikosongkan
                dan tidak ada skeleton - layar yang berkedip membuat pengguna
                kehilangan posisi gulir dan isian yang sedang diketik. */}
            <Icon
              name="refresh"
              size={14}
              className={cn('mr-1.5', menyegarkan && 'animate-spin')}
            />
            Muat ulang
          </Button>
        </div>
      </div>

      {galat && (
        <Card className="border-danger/40 bg-danger/5">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-danger">
            <Icon name="triangle-warning" size={16} />
            {galat}
          </CardContent>
        </Card>
      )}

      {/* Skeleton HANYA bila memang belum ada data. Selama penyegaran di atas
          daftar yang sudah tampil, tab dan daftar tetap dirender - lihat
          komentar di atas berkas. */}
      {memuat && daftar.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
            {TAHAP_TAB.map((t) => {
              const jumlah = perTab[t.kunci]?.length || 0;
              // Tab Perlu Tindakan memakai angka merah: inilah satu-satunya tab
              // yang kalau diabaikan membuat barang berhenti bergerak.
              const merah = t.kunci === 'perlu-tindakan' && jumlah > 0;
              return (
                <TabsTrigger
                  key={t.kunci}
                  value={t.kunci}
                  className="gap-1.5 border border-border data-[state=active]:border-brand/40"
                >
                  {t.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-xs font-semibold',
                      merah
                        ? 'bg-danger text-white'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {jumlah}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {TAHAP_TAB.map((t) => (
            <TabsContent key={t.kunci} value={t.kunci} className="mt-3 space-y-2">
              {(perTab[t.kunci] || []).length === 0 ? (
                <Card>
                  <CardContent className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
                    <Icon name="box-open" size={28} />
                    Tidak ada order di tahap ini.
                  </CardContent>
                </Card>
              ) : (
                (perTab[t.kunci] || []).map((d) => {
                  const namaCabang = cabangById(cabangMap, d.cabangId)?.nama || d.cabangId || '';
                  const bukaTerbit = terbitUntuk === d.id;
                  return (
                    <Card key={d.id}>
                      <CardContent className="space-y-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="truncate font-semibold hover:underline"
                                onClick={() => navigate('/pengiriman/' + encodeURIComponent(d.id))}
                              >
                                {d.nomor || d.id}
                              </button>
                              <BadgeStatus status={d.status} />
                              {d.temuanChecker > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                                  <Icon name="triangle-warning" size={12} />
                                  {d.temuanChecker} temuan checker
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {namaCabang} - {formatWita(d.tanggal)} - {d.jumlahItem} baris /{' '}
                              {d.totalQty} qty
                            </p>
                            {(d.nomorSj || d.nomorFaktur) && (
                              <p className="text-xs text-muted-foreground">
                                Surat jalan {d.nomorSj || '-'} - Faktur {d.nomorFaktur || '-'}
                                {d.revisiKe !== null ? ' (revisi ' + d.revisiKe + ')' : ''}
                              </p>
                            )}
                            {(d.truk || d.plat || d.supir) && (
                              <p className="text-xs text-muted-foreground">
                                {[d.truk, d.plat, d.supir].filter(Boolean).join(' - ')}
                                {d.jumlahKoli !== null ? ' - ' + d.jumlahKoli + ' koli' : ''}
                              </p>
                            )}
                            {dokumenBaru[d.id] && (
                              <p className="text-xs font-semibold text-success">
                                <Icon name="file" size={12} className="mr-1" />
                                Dokumen terbit: {dokumenBaru[d.id].nomorSj}
                                {dokumenBaru[d.id].revisiKe !== null
                                  ? ' (revisi ' + dokumenBaru[d.id].revisiKe + ')'
                                  : ''}
                                . Buka detail untuk mencetak.
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => navigate('/pengiriman/' + encodeURIComponent(d.id))}
                            >
                              <Icon name="eye" size={14} className="mr-1.5" />
                              Detail
                            </Button>

                            {d.status === 'APPROVED' && (peran === 'picker' || bolehTerbitkan) && (
                              <Button
                                size="sm"
                                disabled={sedangProses.has('siapkan-' + d.id)}
                                onClick={() => void aksiSiapkan(d.id)}
                              >
                                <Icon name="box" size={14} className="mr-1.5" />
                                Tandai Siap
                              </Button>
                            )}

                            {d.status === 'REVIEW' && peran === 'cabang' && (
                              <Button
                                size="sm"
                                disabled={sedangProses.has('setujui-' + d.id)}
                                onClick={() => void aksiSetujui(d.id)}
                              >
                                <Icon name="check-circle" size={14} className="mr-1.5" />
                                Setujui Revisi
                              </Button>
                            )}

                            {d.status === 'PREPARED' && bolehTerbitkan && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setTerbitUntuk(bukaTerbit ? '' : d.id);
                                  setFormTruk({ truk: '', plat: '', supir: '', jumlahKoli: '' });
                                }}
                              >
                                <Icon name="file" size={14} className="mr-1.5" />
                                {bukaTerbit ? 'Tutup' : 'Terbitkan Dokumen'}
                              </Button>
                            )}

                            {d.status === 'ISSUED' && bolehTerbitkan && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={sedangProses.has('batal-' + d.id)}
                                onClick={() => void aksiBatalDokumen(d.id)}
                              >
                                <Icon name="circle-xmark" size={14} className="mr-1.5" />
                                Batalkan Dokumen
                              </Button>
                            )}
                          </div>
                        </div>

                        {bukaTerbit && d.status === 'PREPARED' && (
                          <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-4">
                            <Input
                              value={formTruk.truk}
                              onChange={(e) => setFormTruk((f) => ({ ...f, truk: e.target.value }))}
                              placeholder="Nama truk"
                              className="h-9"
                            />
                            <Input
                              value={formTruk.plat}
                              onChange={(e) => setFormTruk((f) => ({ ...f, plat: e.target.value }))}
                              placeholder="Nomor plat"
                              className="h-9"
                            />
                            <Input
                              value={formTruk.supir}
                              onChange={(e) => setFormTruk((f) => ({ ...f, supir: e.target.value }))}
                              placeholder="Nama supir"
                              className="h-9"
                            />
                            <div className="flex gap-2">
                              <Input
                                value={formTruk.jumlahKoli}
                                onChange={(e) =>
                                  setFormTruk((f) => ({ ...f, jumlahKoli: e.target.value }))
                                }
                                placeholder="Jumlah koli"
                                inputMode="numeric"
                                className="h-9"
                              />
                              <Button
                                size="sm"
                                disabled={sedangProses.has('terbit-' + d.id)}
                                onClick={() => void aksiTerbitkan(d.id)}
                              >
                                Terbitkan
                              </Button>
                            </div>
                            <p className="text-xs text-muted-foreground sm:col-span-4">
                              Data ini dicetak di surat jalan, jadi wajib lengkap sebelum terbit.
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </TabsContent>
          ))}
        </Tabs>
      )}

      {dialog}
    </div>
  );
}
