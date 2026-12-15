// Harness mutan untuk repo WEB (gudanghub).
//
// Cara kerja: satu mutan = satu perubahan kecil pada kode produksi. Tes yang
// relevan dijalankan; mutan dianggap TERTANGKAP bila ada tes yang GAGAL.
//
// Aturan yang dipegang di sini, semuanya karena pernah salah di proyek ini:
//
//  - Modul yang dimutasi ditulis DI DALAM repo (bukan direktori sementara).
//    Kalau ditulis di luar, impor relatifnya putus dan seluruh tes crash - dan
//    crash yang dihitung "gagal" akan membuat setiap mutan tampak tertangkap
//    padahal penyebabnya bukan mutasinya.
//  - Crash TETAP dihitung sebagai RUSAK (bukan tertangkap), dan dilaporkan
//    terpisah supaya tidak menyamar sebagai bukti.
//  - Berkas produksi bisa ber-CRLF. Pola ditulis dengan `\n` lalu disesuaikan.
//  - Pola berisi `${...}` WAJIB ditulis di Node, bukan PowerShell: PowerShell
//    menginterpolasi `${...}` dan merusak pola tanpa suara. Karena itu seluruh
//    daftar mutan hidup di berkas .mjs ini, bukan di skrip shell.
//
// PEMULIHAN SETELAH CRASH: sebelum mutan pertama ditulis, isi asli berkas
// disalin ke `<berkas>.mutan-backup`. Kalau proses terbunuh di tengah jalan
// (server restart, Ctrl+C, listrik), salinan itu tertinggal dan dipulihkan
// otomatis pada penjalanan berikutnya. Tanpa ini, kode produksi bisa tertinggal
// dalam keadaan TERMUTASI - dan mutan yang tertinggal di kode adalah kegagalan
// yang jauh lebih mahal daripada mutan yang lolos.
//
// PENJAGA TES KOSONG: kalau `--test-name-pattern` tidak cocok dengan satu tes
// pun, `node --test` keluar 0 dengan NOL tes dan mutan dilaporkan LOLOS. Tes
// repo web BUKAN `node:test` (memakai `tes(nama, fn)` sendiri), jadi jumlah tes
// dihitung dari baris `ok  ` / `GAGAL  ` di keluaran, bukan dari `ℹ tests N`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Pulihkan berkas dari salinan cadangan bila ada sisa crash sebelumnya. */
export function pulihkanSisaCrash(berkas) {
  const cadangan = berkas + '.mutan-backup';
  if (!fs.existsSync(cadangan)) return false;
  const isi = fs.readFileSync(cadangan, 'utf8');
  fs.writeFileSync(berkas, isi, 'utf8');
  fs.unlinkSync(cadangan);
  console.log(
    '[PULIH] Ditemukan sisa mutan dari penjalanan yang terputus. ' +
      'Berkas produksi dikembalikan ke isi aslinya sebelum melanjutkan.',
  );
  return true;
}

function jalankanTes(akar, berkasTes) {
  return new Promise((selesai) => {
    const anak = spawn(process.execPath, [berkasTes], {
      cwd: akar,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let keluaran = '';
    anak.stdout.on('data', (b) => (keluaran += b.toString('utf8')));
    anak.stderr.on('data', (b) => (keluaran += b.toString('utf8')));
    anak.on('close', (kode) => selesai({ kode, keluaran }));
  });
}

/** Hitung tes yang BENAR-BENAR berjalan, dan yang gagal. */
export function hitungTes(keluaran) {
  const lulus = (keluaran.match(/^\s*ok\s{2,}/gm) || []).length;
  const gagal = (keluaran.match(/^\s*GAGAL\s{2,}/gm) || []).length;
  return { lulus, gagal, total: lulus + gagal };
}

/**
 * Jalankan seluruh mutan pada SATU berkas produksi.
 *
 * @param {{berkas: string, berkasTes: string, daftar: Array<{nama:string, cari:string, ganti:string}>}} opsi
 */
export async function jalankanMutan({ berkas, berkasTes, daftar }) {
  const akar = process.cwd();
  const cadangan = berkas + '.mutan-backup';

  pulihkanSisaCrash(berkas);

  const asli = fs.readFileSync(berkas, 'utf8');
  const pakaiCrlf = asli.includes('\r\n');
  const pola = (teks) => (pakaiCrlf ? teks.replace(/\n/g, '\r\n') : teks);

  // Salinan cadangan ditulis SEBELUM mutan pertama. Selama berkas ini ada,
  // pemulihan otomatis akan mengembalikan isi asli pada penjalanan berikutnya.
  fs.writeFileSync(cadangan, asli, 'utf8');

  let sudahPulih = false;
  const pulihkan = () => {
    if (sudahPulih) return;
    sudahPulih = true;
    try {
      fs.writeFileSync(berkas, asli, 'utf8');
      fs.unlinkSync(cadangan);
    } catch {
      // Tidak ada yang bisa dilakukan lagi di sini; salinan cadangan tetap ada
      // dan akan dipulihkan pada penjalanan berikutnya.
    }
  };

  for (const sinyal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sinyal, () => {
      pulihkan();
      console.log(`\n[PULIH] ${sinyal}: berkas produksi dikembalikan ke isi asli.`);
      process.exit(130);
    });
  }
  process.on('uncaughtException', (err) => {
    pulihkan();
    console.error('[PULIH] Kegagalan tak tertangani, berkas dikembalikan:', err);
    process.exit(1);
  });

  const hasil = [];
  try {
    for (const mentah of daftar) {
      const m = { ...mentah, cari: pola(mentah.cari), ganti: pola(mentah.ganti) };
      if (!asli.includes(m.cari)) {
        hasil.push({ ...m, status: 'POLA-TIDAK-KETEMU' });
        console.log(`[?] ${m.nama}: pola tidak ditemukan di kode`);
        continue;
      }
      const jumlah = asli.split(m.cari).length - 1;
      if (jumlah !== 1) {
        hasil.push({ ...m, status: 'POLA-GANDA' });
        console.log(`[?] ${m.nama}: pola muncul ${jumlah}x, harus tepat 1`);
        continue;
      }

      fs.writeFileSync(berkas, asli.replace(m.cari, m.ganti), 'utf8');
      const { kode, keluaran } = await jalankanTes(akar, berkasTes);
      fs.writeFileSync(berkas, asli, 'utf8');

      const { gagal, total } = hitungTes(keluaran);
      // Penjaga TES KOSONG: nol tes berarti pola nama tidak cocok dengan satu
      // tes pun. Tanpa penjagaan ini, mutan yang tidak pernah diuji dilaporkan
      // "LOLOS" - dan tes yang lolos hampa adalah cacat, bukan bukti.
      if (total === 0) {
        hasil.push({ ...m, status: 'TES-KOSONG', kode });
        console.log(`[!!] ${m.nama}: TIDAK ADA tes berjalan - mutan tidak terbukti apa pun`);
        continue;
      }

      const rusak = /SyntaxError|ReferenceError|TypeError: /.test(keluaran);
      let status;
      if (kode === 0 && gagal === 0) status = 'LOLOS';
      else if (rusak && gagal === 0) status = 'RUSAK';
      else status = 'TERTANGKAP';

      hasil.push({ ...m, status, kode, gagal, total });
      console.log(`[${status === 'TERTANGKAP' ? 'OK' : '!!'}] ${m.nama} -> ${status}`);
    }
  } finally {
    pulihkan();
  }

  const tertangkap = hasil.filter((h) => h.status === 'TERTANGKAP').length;
  const bocor = hasil.filter((h) => h.status !== 'TERTANGKAP');
  console.log(`\nTERTANGKAP ${tertangkap}/${hasil.length}`);
  if (bocor.length) {
    console.log('TIDAK TERTANGKAP:');
    for (const b of bocor) console.log(`  - ${b.nama} (${b.status})`);
    process.exitCode = 1;
  }
  return hasil;
}

/**
 * Periksa bahwa setiap pola unik di dalam berkas, TANPA menjalankan apa pun.
 *
 * Dipakai sebelum menjalankan mutan: pola yang tidak unik akan dilaporkan
 * `POLA-GANDA` dan mutannya tidak pernah diuji, jadi lebih baik ketahuan lebih
 * dulu.
 */
export function periksaPola(berkas, daftar) {
  const asli = fs.readFileSync(berkas, 'utf8');
  const pakaiCrlf = asli.includes('\r\n');
  const pola = (teks) => (pakaiCrlf ? teks.replace(/\n/g, '\r\n') : teks);
  let buruk = 0;
  for (const m of daftar) {
    const cari = pola(m.cari);
    const jumlah = asli.split(cari).length - 1;
    if (jumlah !== 1) {
      console.log(`[?] ${m.nama}: pola muncul ${jumlah}x (harus 1)`);
      buruk++;
    }
  }
  return buruk;
}

export const AKAR = process.cwd();
export const BERKAS_UTILS = path.join('src', 'lib', 'utils.ts');
export const BERKAS_PENGIRIMAN = path.join('src', 'lib', 'pengiriman.ts');
export const BERKAS_DETAIL = path.join('src', 'lib', 'pengiriman-detail.ts');
export const BERKAS_CETAK = path.join('src', 'components', 'pengiriman', 'cetak-dokumen.tsx');
export const BERKAS_DASHBOARD = path.join('src', 'lib', 'dashboard.ts');
export const BERKAS_TAMPILAN = path.join('src', 'lib', 'tampilan.ts');
