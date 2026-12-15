// Cetak SURAT JALAN saja. Faktur resmi dikeluarkan iPOS di komputer lain, jadi
// tidak ada satu pun bagian di berkas ini yang menyusun dokumen keuangan.
//
// Kenapa dicetak dari data server, bukan disusun di layar: checker membandingkan
// barang fisik dengan KERTAS yang sudah di tangannya. Kalau nomor di kertas
// berbeda dengan yang tercatat di server, seluruh pemeriksaan menjadi tidak sah
// dan tidak ada yang bisa membuktikannya kemudian. Karena itu semua yang
// tercetak diambil dari `LembarCetak` yang sudah jadi: nomor surat jalan, kode
// toko, waktu terbit, penerbit, dan qty per baris. Nomor transaksi DITURUNKAN
// dari nomor surat jalan (kode tokonya dibuang), bukan dibaca dari field kedua.
// Tidak ada satu angka pun yang dihitung ulang dari data lain di sini.
//
// Satu lembar kertas berdiri sendiri (Opsi A): nomor sendiri, QR sendiri. Kalau
// satu lembar bermasalah, hanya lembar itu yang terbit ulang (Opsi A2) - karena
// itu fungsi di bawah menerima DAFTAR lembar dan mencetaknya sebagai halaman
// terpisah, bukan menggabungkannya menjadi satu dokumen.
import { useCallback, useState } from 'react';
import QRCode from 'qrcode';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { escapeHtml, formatJml, parseAnyDate } from '@/lib/utils';
import { nomorTransaksiDari } from '@/lib/pengiriman';
import { APP } from '@/lib/config';

/** Satu baris barang yang tercetak di kertas. Tanpa harga: kertas ini ikut ke jalan. */
export interface ItemCetak {
  kodeBarang: string;
  nama: string;
  qty: number;
  satuan: string;
}

/**
 * Satu lembar surat jalan, sudah dalam bentuk siap cetak.
 *
 * Pemetaan dari payload server dikerjakan pemanggil (`PengirimanDetail.tsx`);
 * komponen ini tidak pernah membaca API sendiri. Kalau ia memanggil API, ada
 * saat di mana kertas tercetak dengan data setengah jadi - dan kertas itu sudah
 * dipegang supir sebelum ada yang menyadarinya.
 */
export interface LembarCetak {
  urutan: number;
  /** Basis 0: kertas pertama = 0. Label "Revisi 1" baru muncul saat >= 1. */
  revisiKe: number;
  /**
   * Nomor surat jalan lengkap, mis. `ELT 000187-0926`.
   *
   * Ini SATU-SATUNYA nomor yang diterima komponen ini. Nomor transaksi yang
   * tercetak di kolom sebelahnya DITURUNKAN dari nomor ini (kode toko dibuang),
   * bukan dikirim sebagai field kedua: dua field untuk satu nomor bisa
   * menyimpang, dan kertas yang mencetak dua nomor berbeda untuk satu dokumen
   * tidak bisa dipertanggungjawabkan.
   */
  nomorSj: string;
  kodeToko: string;
  tanggal: string;
  kasir: string;
  pelanggan: string;
  alamat: string;
  catatan: string;
  qrToken?: string;
  item: ItemCetak[];
}

/**
 * Jumlah baris per halaman.
 *
 * Server sudah memecah order menjadi lembar maksimal 16 baris, jadi angka ini
 * normalnya tidak pernah terpakai. Ia ada sebagai penjaga: kalau data lama atau
 * kesalahan suatu hari mengirim 17 baris dalam satu lembar, kertasnya harus
 * pecah menjadi dua halaman - bukan meluber ke halaman berikutnya yang kosong
 * atau terpotong di printer.
 */
const MAKS_BARIS_HALAMAN = 16;

const pad2 = (x: number) => String(x).padStart(2, '0');

/**
 * Waktu terbit dalam WITA, dalam dua bentuk seperti foto acuan:
 * kepala kertas `DD/MM/YYYY HH.mm.ss` (titik pada jam), cap bawah `DD/MM/YYYY HH:mm`.
 *
 * Waktu yang tak terbaca MENOLAK. Kertas yang mencetak tanggal karangan lebih
 * buruk daripada kertas yang gagal dicetak: tanggal itu dipakai untuk
 * mempertanggungjawabkan kapan barang keluar gudang.
 */
function waktuCetak(tanggal: string): { kepala: string; kaki: string } {
  const d = parseAnyDate(tanggal);
  if (!d) {
    throw new Error('Waktu terbit surat jalan tidak terbaca: ' + String(tanggal));
  }
  const w = new Date(d.getTime() + APP.timezoneOffset * 60 * 60 * 1000);
  const tgl = `${pad2(w.getUTCDate())}/${pad2(w.getUTCMonth() + 1)}/${w.getUTCFullYear()}`;
  const jam = `${pad2(w.getUTCHours())}.${pad2(w.getUTCMinutes())}.${pad2(w.getUTCSeconds())}`;
  const jamPendek = `${pad2(w.getUTCHours())}:${pad2(w.getUTCMinutes())}`;
  return { kepala: `${tgl} ${jam}`, kaki: `${tgl} ${jamPendek}` };
}

/**
 * Label revisi. HANYA muncul bila kertas ini benar-benar terbit ulang.
 *
 * Kertas pertama yang bertuliskan "Revisi 1" membuat cabang mengira ada dokumen
 * lain yang harus dicari, dan surat jalan yang dianggap tidak lengkap bisa
 * ditolak di pintu gudang.
 */
function labelRevisi(revisiKe: number): string {
  if (!Number.isFinite(revisiKe) || revisiKe < 1) return '';
  return 'Revisi ' + String(Math.trunc(revisiKe));
}

function bagiHalaman(item: ItemCetak[]): ItemCetak[][] {
  const halaman: ItemCetak[][] = [];
  for (let i = 0; i < item.length; i += MAKS_BARIS_HALAMAN) {
    halaman.push(item.slice(i, i + MAKS_BARIS_HALAMAN));
  }
  return halaman.length > 0 ? halaman : [[]];
}

function bangunHalaman(
  lembar: LembarCetak,
  barisHalaman: ItemCetak[],
  qrDataUrl: string | undefined,
  nomorHalaman: number,
  jumlahHalaman: number,
): string {
  const { kepala, kaki } = waktuCetak(lembar.tanggal);
  const revisi = labelRevisi(lembar.revisiKe);
  // Nomor transaksi DITURUNKAN dari nomor surat jalan: kode tokonya dibuang,
  // sisanya dicetak. Satu nomor, satu sumber kebenaran.
  const nomorTransaksi = nomorTransaksiDari(lembar.nomorSj, lembar.kodeToko);

  const baris = barisHalaman
    .map(
      (it, i) => `<tr>
        <td class="no">${i + 1}</td>
        <td class="kode">${escapeHtml(it.kodeBarang)}</td>
        <td>${escapeHtml(it.nama)}</td>
        <td class="num">${escapeHtml(formatJml(it.qty))}</td>
        <td>${escapeHtml(it.satuan)}</td>
      </tr>`,
    )
    .join('');

  const totalItem = barisHalaman.reduce((n, it) => n + it.qty, 0);

  // QR hanya disisipkan bila tokennya ada. Tanpa token, TIDAK boleh ada elemen
  // gambar kosong: kertas dengan kotak QR kosong akan dipindai sia-sia di cabang.
  const qrBlok = qrDataUrl
    ? `<div class="qr">
         <img src="${qrDataUrl}" alt="QR penerimaan" />
         <p class="qr-teks">Pindai untuk menerima barang</p>
       </div>`
    : '<div class="qr"></div>';

  const halamanInfo =
    jumlahHalaman > 1 ? `<p class="halaman">Halaman ${nomorHalaman} dari ${jumlahHalaman}</p>` : '';

  return `<section class="lembar">
    <div class="kepala">
      <div class="kiri">
        <h1>SURAT JALAN</h1>
        <p class="nomor-sj">${escapeHtml(lembar.nomorSj)}</p>
        <p class="sales">Sales : ${escapeHtml(lembar.kodeToko)}</p>
        ${revisi ? `<p class="revisi">${escapeHtml(revisi)}</p>` : ''}
        ${halamanInfo}
      </div>
      <div class="tengah">
        <p>No Transaksi : ${escapeHtml(nomorTransaksi)}</p>
        <p>Tanggal : ${escapeHtml(kepala)}</p>
        <p class="pelanggan">Pelanggan : ${escapeHtml(lembar.pelanggan)}</p>
      </div>
      <div class="kanan">
        <p>Kasir : ${escapeHtml(lembar.kasir)}</p>
        ${lembar.alamat ? `<p class="alamat">${escapeHtml(lembar.alamat)}</p>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="no">No.</th>
          <th class="kode">Kode</th>
          <th>Nama Item</th>
          <th class="num">Jml</th>
          <th>Satuan</th>
        </tr>
      </thead>
      <tbody>${baris}</tbody>
    </table>

    <p class="total-item">Total Item : ${escapeHtml(formatJml(totalItem))}</p>

    <p class="keterangan">Keterangan : ${escapeHtml(lembar.catatan || '')}</p>

    <div class="kaki-lembar">
      <div class="ttd">
        <div><p>Diperiksa oleh</p><p class="titik">(....................)</p></div>
        <div><p>Mengetahui</p><p class="titik">(....................)</p></div>
        <div><p>Penerima</p><p class="titik">(....................)</p><p class="manager">MANAGER</p></div>
      </div>
      ${qrBlok}
    </div>

    <p class="cap">${escapeHtml(kaki)}</p>
  </section>`;
}

/**
 * Bangun HTML satu lembar surat jalan (satu atau beberapa `<section class="lembar">`
 * bila barisnya melebihi kapasitas satu halaman).
 *
 * @param lembar data siap cetak, sudah dipetakan dari payload server
 * @param qrDataUrl data URL QR penerimaan; tanpa ini QR tidak dicetak sama sekali
 */
export function bangunSuratJalan(lembar: LembarCetak, qrDataUrl?: string): string {
  const halaman = bagiHalaman(lembar.item);
  return halaman
    .map((baris, i) => bangunHalaman(lembar, baris, qrDataUrl, i + 1, halaman.length))
    .join('');
}

/** CSS cetak. A4 LANDSCAPE margin 8 mm, satu lembar per halaman. */
const GAYA = `
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, ui-sans-serif, system-ui, sans-serif;
    font-size: 11px; color: #111; margin: 0; padding: 0;
  }
  .lembar { page-break-after: always; padding: 0 0 2mm 0; }
  .lembar:last-child { page-break-after: auto; }
  .kepala { display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; }
  .kiri { flex: 0 0 auto; }
  .tengah { flex: 1 1 auto; padding-left: 4mm; }
  .kanan { flex: 0 0 auto; text-align: right; }
  .kiri h1 { font-size: 17px; margin: 0; letter-spacing: 0.5px; }
  .nomor-sj { font-size: 12px; font-weight: 700; margin: 2px 0 0; font-family: ui-monospace, monospace; }
  .sales { margin: 6px 0 0; }
  .revisi { margin: 2px 0 0; font-weight: 700; }
  .halaman { margin: 2px 0 0; font-size: 9px; color: #555; }
  .tengah p, .kanan p { margin: 1px 0; }
  .pelanggan { font-weight: 700; text-transform: uppercase; }
  .alamat { text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #333; padding: 3px 5px; text-align: left; vertical-align: top; }
  th { font-size: 10px; font-weight: 700; }
  th.no, td.no { width: 10mm; }
  th.kode, td.kode { width: 28mm; font-family: ui-monospace, monospace; }
  th.num, td.num { width: 26mm; text-align: right; white-space: nowrap; }
  td:nth-child(5) { width: 20mm; }
  .total-item { text-align: right; font-weight: 700; margin: 6px 0 0; }
  .keterangan { margin: 10px 0 0; }
  .kaki-lembar { display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; margin-top: 10mm; }
  .ttd { display: flex; gap: 12mm; flex: 1; }
  .ttd div { text-align: center; min-width: 34mm; }
  .ttd p { margin: 0; }
  .ttd .titik { margin-top: 14mm; }
  .ttd .manager { margin-top: 2px; font-weight: 700; }
  .qr { text-align: right; }
  .qr img { width: 22mm; height: 22mm; image-rendering: pixelated; }
  .qr-teks { margin: 1px 0 0; font-size: 8px; color: #333; }
  .cap { margin: 3mm 0 0; font-size: 9px; color: #333; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
`;

/**
 * Buka jendela cetak berisi SEMUA lembar yang diberikan, satu lembar per halaman.
 *
 * Mengembalikan `false` bila jendela diblokir peramban - pemanggil yang
 * menampilkan pesannya, karena hanya di layar pengguna tahu apa yang harus
 * dilakukan (izinkan pop-up).
 */
export async function cetakSuratJalan(lembar: LembarCetak[]): Promise<boolean> {
  const isi: string[] = [];
  for (const l of lembar) {
    // QR dibuat dari TOKEN, bukan dari nomor surat jalan. QR berisi nomor bisa
    // ditebak siapa pun yang memotret kertas dan dipakai membuka penerimaan
    // order yang bukan haknya.
    const qrDataUrl = l.qrToken
      ? await QRCode.toDataURL(l.qrToken, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
      : undefined;
    isi.push(bangunSuratJalan(l, qrDataUrl));
  }

  const judul = lembar.length === 1 ? lembar[0].nomorSj : 'Surat Jalan';
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>${escapeHtml(judul)}</title>
<style>${GAYA}</style></head><body>${isi.join('')}
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { try { window.print(); } catch (e) {} }, 350);
  });
</script>
</body></html>`;

  const w = window.open('', '_blank', 'width=1100,height=800');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  return true;
}

/** Tombol cetak untuk satu lembar atau seluruh lembar aktif sekaligus. */
export function TombolCetak({
  lembar,
  label = 'Cetak Surat Jalan',
}: {
  lembar: LembarCetak[];
  label?: string;
}) {
  const [gagal, setGagal] = useState('');

  const klik = useCallback(async () => {
    setGagal('');
    try {
      const berhasil = await cetakSuratJalan(lembar);
      if (!berhasil) {
        // Jendela baru diblokir peramban. Ini sering terjadi dan pesannya harus
        // menjelaskan apa yang harus dilakukan, bukan sekadar "gagal".
        setGagal('Jendela cetak diblokir peramban. Izinkan pop-up untuk situs ini, lalu coba lagi.');
      }
    } catch (e) {
      // Waktu terbit atau angka yang tak terbaca dilempar dari penyusun HTML.
      // Menelannya membuat tombol tampak berhasil sementara tidak ada kertas.
      setGagal(e instanceof Error ? e.message : String(e));
    }
  }, [lembar]);

  return (
    <div className="space-y-1">
      <Button variant="outline" size="sm" onClick={klik}>
        <Icon name="file" size={14} className="mr-1.5" />
        {label}
      </Button>
      {gagal && (
        <p className="text-xs text-danger">
          <Icon name="triangle-warning" size={12} className="mr-1" />
          {gagal}
        </p>
      )}
    </div>
  );
}

export default TombolCetak;
