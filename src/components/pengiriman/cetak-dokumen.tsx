// Cetak faktur dan surat jalan untuk satu revisi dokumen.
//
// Kenapa dicetak dari data server, bukan disusun di layar: checker membandingkan
// barang fisik dengan KERTAS yang sudah di tangannya. Kalau nomor di kertas
// berbeda dengan yang tercatat di server, seluruh pemeriksaan menjadi tidak sah
// dan tidak ada yang bisa membuktikannya kemudian.
//
// Karena itu semua yang tercetak diambil dari `revisi` yang tersimpan: nomor
// surat jalan, nomor faktur, nomor revisi, data truk, dan qty per baris. Tidak
// ada satu angka pun yang dihitung ulang di sini.
//
// Halaman ini membuka jendela baru lalu memanggil `window.print()`. Jendela
// terpisah dipakai supaya tata letak cetak tidak bertabrakan dengan tata letak
// aplikasi, dan supaya pengguna bisa mencetak ulang tanpa menutup aplikasi.
import { useCallback, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { formatRupiah, formatWita } from '@/lib/utils';

export interface ItemCetak {
  id: number;
  kodeBarang: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
}

export interface DokumenCetak {
  revisiKe: number;
  nomorSj: string;
  nomorFaktur: string;
  truk: string;
  plat: string;
  supir: string;
  jumlahKoli: number | null;
  cabangNama: string;
  cabangId: string;
  tanggal: string;
  catatan: string;
  /**
   * Token penerimaan yang tercetak sebagai QR di surat jalan.
   *
   * Hanya bermakna untuk SURAT_JALAN: faktur adalah dokumen keuangan yang
   * disimpan di kantor, sedangkan surat jalan ikut supir ke jalan dan
   * dipegang cabang saat truk tiba. Kalau QR ikut tercetak di faktur, kertas
   * faktur yang tersimpan bisa dipakai orang lain untuk menerima barang.
   */
  qrToken?: string;
}

import QRCode from 'qrcode';

const escape = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Bangun HTML satu lembar dokumen.
 *
 * `jenis` menentukan judul dan kolom harga: faktur memuat harga (dokumen
 * keuangan), surat jalan TIDAK memuat harga sama sekali - supir dan cabang tidak
 * perlu tahu nilai barang, dan kertas yang hilang di jalan tidak membocorkan
 * harga ke orang yang salah.
 */
function bangunLembar(
  jenis: 'FAKTUR' | 'SURAT_JALAN',
  dok: DokumenCetak,
  item: ItemCetak[],
  qrDataUrl?: string,
): string {
  const judul = jenis === 'FAKTUR' ? 'FAKTUR' : 'SURAT JALAN';
  const nomor = jenis === 'FAKTUR' ? dok.nomorFaktur : dok.nomorSj;
  const total = item.reduce((n, it) => n + Number(it.subtotal || 0), 0);
  const totalQty = item.reduce((n, it) => n + Number(it.qty || 0), 0);

  const baris = item
    .map((it, i) => {
      const harga =
        jenis === 'FAKTUR'
          ? `<td class="num">${escape(formatRupiah(it.harga))}</td><td class="num">${escape(
              formatRupiah(it.subtotal),
            )}</td>`
          : '';
      return `<tr>
        <td class="num">${i + 1}</td>
        <td class="kode">${escape(it.kodeBarang)}</td>
        <td>${escape(it.nama)}</td>
        <td class="num">${escape(it.qty)}</td>
        <td>${escape(it.satuan)}</td>
        ${harga}
      </tr>`;
    })
    .join('');

  const kolomHarga =
    jenis === 'FAKTUR'
      ? '<th class="num">Harga</th><th class="num">Subtotal</th>'
      : '';
  // QR penerimaan HANYA di surat jalan. Faktur disimpan di kantor dan
  // tidak ikut ke jalan; kalau QR-nya ikut tercetak di sana, salinan
  // faktur yang tersimpan bisa dipakai siapa pun untuk menerima barang.
  const qrBlok =
    jenis === 'SURAT_JALAN' && qrDataUrl
      ? `<div class="qr"><img src="${qrDataUrl}" alt="QR penerimaan" />
         <p>Pindai untuk menerima barang</p></div>`
      : '';

  const barisTotal =
    jenis === 'FAKTUR'
      ? `<tr class="total"><td colspan="5">TOTAL</td>
         <td class="num" colspan="2">${escape(formatRupiah(total))}</td></tr>`
      : '';

  return `<section class="lembar">
    <header>
      <div>
        <h1>${judul}</h1>
        <p class="nomor">${escape(nomor)}</p>
        <p class="revisi">Revisi ke-${escape(dok.revisiKe)}</p>
      </div>
      <div class="kanan">
        <p><strong>PT Central Perabut Utama</strong></p>
        <p>Tanggal: ${escape(formatWita(dok.tanggal))}</p>
      </div>
    </header>

    <div class="tujuan">
      <div>
        <p class="label">Kepada</p>
        <p><strong>${escape(dok.cabangNama || dok.cabangId)}</strong></p>
        <p class="kecil">${escape(dok.cabangId)}</p>
      </div>
      <div>
        <p class="label">Pengiriman</p>
        <p>Truk: ${escape(dok.truk || '-')} / ${escape(dok.plat || '-')}</p>
        <p>Supir: ${escape(dok.supir || '-')}</p>
        <p>Jumlah koli: ${escape(dok.jumlahKoli ?? '-')}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="num">No</th>
          <th>Kode</th>
          <th>Nama Barang</th>
          <th class="num">Qty</th>
          <th>Satuan</th>
          ${kolomHarga}
        </tr>
      </thead>
      <tbody>${baris}</tbody>
      <tfoot>
        <tr class="total">
          <td colspan="3">JUMLAH</td>
          <td class="num">${escape(totalQty)}</td>
          <td colspan="${jenis === 'FAKTUR' ? 3 : 1}"></td>
        </tr>
        ${barisTotal}
      </tfoot>
    </table>

    ${qrBlok}

    ${dok.catatan ? `<p class="catatan">Catatan: ${escape(dok.catatan)}</p>` : ''}

    <div class="ttd">
      <div><p>Checker</p><div class="garis"></div></div>
      <div><p>Supir</p><div class="garis"></div></div>
      <div><p>Penerima Cabang</p><div class="garis"></div></div>
    </div>

    <p class="kaki">
      Dokumen ini sah hanya bila nomor dan revisinya sesuai dengan yang tercatat di sistem.
      Periksa setiap baris terhadap barang fisik sebelum menandatangani.
    </p>
  </section>`;
}

/**
 * Buka jendela cetak berisi faktur dan surat jalan.
 *
 * Keduanya dicetak dalam SATU jendela, satu lembar per halaman, karena checker
 * memerlukan keduanya sekaligus dan mencetak dua kali memisahkan kertas yang
 * seharusnya dibaca berdampingan.
 */
export async function cetakDokumen(dok: DokumenCetak, item: ItemCetak[]): Promise<boolean> {
  // QR dibuat di sini, bukan di layar: hanya dokumen yang benar-benar
  // dicetak yang perlu membawa QR, dan hanya surat jalan yang membawanya.
  const qrDataUrl = dok.qrToken
    ? await QRCode.toDataURL(dok.qrToken, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
    : undefined;

  const isi = [
    bangunLembar('FAKTUR', dok, item),
    bangunLembar('SURAT_JALAN', dok, item, qrDataUrl),
  ].join('');

  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>${escape(dok.nomorSj || dok.nomorFaktur)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 11px; color: #111; margin: 0; padding: 0;
  }
  .lembar {
    page-break-after: always;
    padding: 0 0 4mm 0;
  }
  .lembar:last-child { page-break-after: auto; }
  header {
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 10px;
  }
  h1 { font-size: 18px; margin: 0; letter-spacing: 1px; }
  .nomor { font-size: 13px; font-weight: 700; margin: 2px 0 0; font-family: ui-monospace, monospace; }
  .revisi { font-size: 10px; margin: 2px 0 0; color: #555; }
  .kanan { text-align: right; font-size: 11px; }
  .kanan p { margin: 1px 0; }
  .tujuan { display: flex; gap: 24px; margin-bottom: 10px; }
  .tujuan p { margin: 1px 0; }
  .label { font-size: 9px; text-transform: uppercase; color: #666; letter-spacing: 0.5px; }
  .kecil { font-size: 10px; color: #555; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #999; padding: 4px 5px; text-align: left; vertical-align: top; }
  th { background: #eee; font-size: 10px; text-transform: uppercase; letter-spacing: 0.3px; }
  .num { text-align: right; white-space: nowrap; }
  .kode { font-family: ui-monospace, monospace; font-size: 10px; white-space: nowrap; }
  tfoot .total { font-weight: 700; background: #f5f5f5; }
  .catatan { margin: 8px 0 0; font-size: 10px; }
  .ttd { display: flex; justify-content: space-between; gap: 20px; margin-top: 18px; }
  .ttd div { flex: 1; text-align: center; }
  .ttd p { margin: 0 0 28px; font-size: 10px; }
  .garis { border-top: 1px solid #111; margin: 0 8px; }
  .qr { margin-top: 10px; text-align: center; }
  .qr img { width: 26mm; height: 26mm; image-rendering: pixelated; }
  .qr p { margin: 2px 0 0; font-size: 8px; color: #555; }
  .kaki { margin-top: 14px; font-size: 9px; color: #666; text-align: center; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style></head><body>${isi}
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { try { window.print(); } catch (e) {} }, 350);
  });
</script>
</body></html>`;

  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  return true;
}

/** Tombol cetak untuk satu revisi dokumen. */
export function TombolCetak({
  dok,
  item,
  label = 'Cetak Faktur + Surat Jalan',
}: {
  dok: DokumenCetak;
  item: ItemCetak[];
  label?: string;
}) {
  const [gagal, setGagal] = useState('');

  const klik = useCallback(async () => {
    setGagal('');
    const berhasil = await cetakDokumen(dok, item);
    if (!berhasil) {
      // Jendela baru diblokir peramban. Ini sering terjadi dan pesannya harus
      // menjelaskan apa yang harus dilakukan, bukan sekadar "gagal".
      setGagal('Jendela cetak diblokir peramban. Izinkan pop-up untuk situs ini, lalu coba lagi.');
    }
  }, [dok, item]);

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
