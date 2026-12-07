// Kompresi foto bukti pengiriman di perangkat SEBELUM dikirim.
//
// Kenapa wajib: jalur unggah ke R2 lewat Worker dibatasi 400 KB per berkas
// (lihat BATAS_BERKAS di worker.js). Foto kamera ponsel sekarang 3-8 MB. Tanpa
// kompresi, setiap unggahan foto akan ditolak dan petugas gudang melihat galat
// yang tidak bisa ia perbaiki sendiri.
//
// Kenapa di perangkat, bukan di server: sinyal di gudang dan di jalan sering
// buruk. Mengirim 5 MB untuk dikecilkan di server memakan waktu dan kuota
// petugas, lalu gagal di tengah. Menekan di ponsel membuat berkas yang
// dikirim langsung kecil.
//
// Berkas ini dipisah dua lapis dengan sengaja:
//   1. `rencanaKompresi` - fungsi MURNI, tanpa peramban, bisa diuji.
//   2. `kompresGambar` - lapisan tipis yang memakai canvas.
// Yang paling sering salah adalah perhitungan ukurannya (berkas tetap terlalu
// besar, atau dikecilkan sampai tak terbaca). Itu ada di lapisan murni.

/** Batas keras Worker. Dua kali lipat dari ini tidak akan pernah diterima. */
export const BATAS_BERKAS_BYTE = 400 * 1024;

// Sasaran internal sengaja jauh di bawah batas. Base64 membengkakkan data
// sekitar 33%, dan batas diukur pada dataUrl yang SUDAH base64 - jadi berkas
// 300 KB menjadi ~400 KB saat dikirim. Menyisakan ruang juga menutup selisih
// antarperamban dalam mengubah ukuran.
export const SASARAN_BYTE = 260 * 1024;

// Sisi terpanjang. 1600 px cukup untuk membaca label, nomor koli, dan wajah
// supir, tetapi jauh lebih kecil dari foto kamera asli.
export const SISI_MAKS = 1600;

// Ukuran awal untuk foto yang datang dari kamera ponsel. Dipakai sebagai titik
// mulai pencarian, bukan angka keramat.
const SISI_AWAL = 1600;

// Kualitas JPEG mulai dari yang paling jujur, lalu turun bertahap. Berhenti di
// 0.5: di bawah itu tulisan pada label mulai tidak terbaca, dan foto bukti yang
// tidak terbaca sama saja dengan tidak punya foto.
const KUALITAS = [0.82, 0.72, 0.62, 0.5];

/**
 * Hitung ukuran byte dari sebuah data URL base64.
 *
 * Dipakai untuk memutuskan apakah hasil kompresi sudah cukup kecil. Fungsi
 * murni supaya bisa diuji: kesalahan di sini membuat berkas lolos dari
 * pemeriksaan lalu ditolak Worker dengan pesan yang membingungkan.
 *
 * @param {string} dataUrl
 * @returns {number} perkiraan jumlah byte data biner
 */
export function ukuranDataUrl(dataUrl: string): number {
  const teks = String(dataUrl || '');
  const koma = teks.indexOf(',');
  if (koma < 0) return 0;
  const b64 = teks.slice(koma + 1);
  if (!b64) return 0;

  // Hitung padding tanpa membuat salinan panjang: `=` di ujung berarti byte
  // yang tidak terpakai.
  let padding = 0;
  if (b64.endsWith('==')) padding = 2;
  else if (b64.endsWith('=')) padding = 1;

  // Setiap 4 karakter base64 mewakili 3 byte.
  return Math.floor((b64.length * 3) / 4) - padding;
}

/**
 * Susun rencana kompresi: daftar percobaan dari kualitas terbaik ke terburuk.
 *
 * Daftar, bukan satu angka, karena hasil kompresi tidak bisa diprediksi tepat:
 * foto gudang yang gelap dan berbutir bisa tetap besar di kualitas 0.82,
 * sedangkan foto label yang tajam sudah kecil di kualitas pertama. Pemanggil
 * mencoba berurutan dan berhenti di percobaan pertama yang muat.
 *
 * @param {Object} [opsi]
 * @param {number} [opsi.lebar] lebar asli
 * @param {number} [opsi.tinggi] tinggi asli
 * @param {number} [opsi.batasByte] batas yang harus dipenuhi
 * @returns {{percobaan: Array<{sisiMaks:number, kualitas:number}>, sisiMaks:number}}
 */
export interface OpsiRencana {
  lebar?: number;
  tinggi?: number;
  batasByte?: number;
}

export function rencanaKompresi({ lebar, tinggi, batasByte = SASARAN_BYTE }: OpsiRencana = {}) {
  const w = Number(lebar);
  const h = Number(tinggi);
  const batas = Number(batasByte);

  // Sisi terpanjang gambar asli. Kalau ukurannya tidak diketahui (0/NaN),
  // pakai titik awal yang aman.
  const sisiAsli = Math.max(Number.isFinite(w) ? w : 0, Number.isFinite(h) ? h : 0);
  const sisiAwal = sisiAsli > 0 ? Math.min(sisiAsli, SISI_AWAL) : SISI_AWAL;

  const percobaan: { sisiMaks: number; kualitas: number }[] = [];
  for (const kualitas of KUALITAS) {
    percobaan.push({ sisiMaks: sisiAwal, kualitas });
  }

  // Kalau masih belum muat di kualitas terendah, perkecil sisinya. Dua langkah
  // sudah cukup untuk kasus ekstrem; lebih dari itu foto tidak lagi berguna
  // sebagai bukti dan lebih baik dilaporkan gagal daripada disimpan buram.
  //
  // Kualitas TIDAK dinaikkan lagi di sini. Percobaan harus monoton: sisi
  // mengecil dan kualitas menurun. Urutan yang naik-turun membuat "percobaan
  // ke berapa yang berhasil" tidak lagi bermakna, dan menyulitkan membaca log.
  const sisiKecil = Math.round(sisiAwal * 0.75);
  const sisiTerkecil = Math.round(sisiAwal * 0.56);
  if (sisiKecil > 320) {
    percobaan.push({ sisiMaks: sisiKecil, kualitas: 0.5 });
  }
  if (sisiTerkecil > 320) {
    percobaan.push({ sisiMaks: sisiTerkecil, kualitas: 0.5 });
  }

  return {
    percobaan,
    sisiMaks: sisiAwal,
    batasByte: Number.isFinite(batas) && batas > 0 ? batas : SASARAN_BYTE,
  };
}

/**
 * Hitung dimensi hasil penskalaan, menjaga rasio aspek.
 *
 * Tidak pernah memperbesar gambar: memperbesar hanya menambah byte tanpa
 * menambah informasi, dan membuat foto buram terlihat "besar".
 *
 * @param {number} lebar
 * @param {number} tinggi
 * @param {number} sisiMaks
 * @returns {{lebar:number, tinggi:number}}
 */
export function hitungDimensi(lebar: number, tinggi: number, sisiMaks: number): { lebar: number; tinggi: number } {
  const w = Number(lebar);
  const h = Number(tinggi);
  const maks = Number(sisiMaks);

  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { lebar: 0, tinggi: 0 };
  }
  if (!Number.isFinite(maks) || maks <= 0) return { lebar: Math.round(w), tinggi: Math.round(h) };

  const terpanjang = Math.max(w, h);
  if (terpanjang <= maks) return { lebar: Math.round(w), tinggi: Math.round(h) };

  const skala = maks / terpanjang;
  return {
    // Minimal 1 px: gambar 0 px tidak bisa digambar ke canvas.
    lebar: Math.max(1, Math.round(w * skala)),
    tinggi: Math.max(1, Math.round(h * skala)),
  };
}

/**
 * Apakah hasil kompresi sudah memenuhi batas?
 *
 * @param {string} dataUrl
 * @param {number} [batasByte]
 * @returns {boolean}
 */
export function cukupKecil(dataUrl: string, batasByte: number = SASARAN_BYTE): boolean {
  return ukuranDataUrl(dataUrl) <= batasByte;
}

/**
 * Kompres data URL gambar memakai canvas peramban.
 *
 * Mengembalikan dataUrl JPEG yang muat di batas, atau melempar galat dengan
 * pesan yang bisa dibaca petugas kalau gambar tidak bisa diperkecil lagi.
 *
 * @param {string} dataUrl gambar asli
 * @param {Object} [opsi]
 * @param {number} [opsi.batasByte]
 * @param {string} [opsi.namaBerkas] hanya untuk pesan galat
 * @returns {Promise<{dataUrl:string, byte:number, percobaan:number}>}
 */
export async function kompresGambar(
  dataUrl: string,
  { batasByte = SASARAN_BYTE, namaBerkas = '' }: { batasByte?: number; namaBerkas?: string } = {},
): Promise<{ dataUrl: string; byte: number; percobaan: number }> {
  const sumber = String(dataUrl || '');
  if (!/^data:image\//.test(sumber)) {
    throw new Error('Berkas yang dipilih bukan gambar.');
  }

  // Gambar yang sudah kecil tidak perlu disentuh sama sekali. Menekan ulang
  // hanya menurunkan mutu tanpa manfaat.
  if (ukuranDataUrl(sumber) <= batasByte) {
    return { dataUrl: sumber, byte: ukuranDataUrl(sumber), percobaan: 0 };
  }

  const gambar = await muatGambar(sumber);
  const rencana = rencanaKompresi({
    lebar: gambar.naturalWidth || gambar.width,
    tinggi: gambar.naturalHeight || gambar.height,
    batasByte,
  });

  const kanvas = document.createElement('canvas');
  const ctx = kanvas.getContext('2d');
  if (!ctx) throw new Error('Peramban ini tidak bisa mengolah gambar.');

  let terakhir: string | null = null;
  for (let i = 0; i < rencana.percobaan.length; i++) {
    const { sisiMaks, kualitas } = rencana.percobaan[i];
    const dim = hitungDimensi(
      gambar.naturalWidth || gambar.width,
      gambar.naturalHeight || gambar.height,
      sisiMaks,
    );
    if (dim.lebar < 1 || dim.tinggi < 1) break;

    kanvas.width = dim.lebar;
    kanvas.height = dim.tinggi;
    // Latar putih: JPEG tidak punya transparansi, dan PNG transparan yang
    // disimpan sebagai JPEG akan menghitam tanpa ini.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim.lebar, dim.tinggi);
    ctx.drawImage(gambar, 0, 0, dim.lebar, dim.tinggi);

    const hasil = kanvas.toDataURL('image/jpeg', kualitas);
    terakhir = hasil;
    if (ukuranDataUrl(hasil) <= batasByte) {
      return { dataUrl: hasil, byte: ukuranDataUrl(hasil), percobaan: i + 1 };
    }
  }

  const byte = ukuranDataUrl(terakhir || '');
  throw new Error(
    'Foto ' +
      (namaBerkas ? '"' + namaBerkas + '" ' : '') +
      'masih ' +
      Math.round(byte / 1024) +
      ' KB setelah dikompresi, sedangkan batasnya ' +
      Math.round(batasByte / 1024) +
      ' KB. Coba ambil ulang dari jarak lebih dekat atau dengan cahaya lebih terang.',
  );
}

/**
 * Muat data URL menjadi elemen gambar yang siap digambar ke canvas.
 *
 * @param {string} dataUrl
 * @returns {Promise<HTMLImageElement>}
 */
function muatGambar(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((selesai, gagal) => {
    const img = new Image();
    img.onload = () => selesai(img);
    img.onerror = () => gagal(new Error('Gambar tidak bisa dibaca. Berkasnya mungkin rusak.'));
    img.src = dataUrl;
  });
}

/**
 * Baca satu berkas dari input file menjadi data URL.
 *
 * @param {File} berkas
 * @returns {Promise<string>}
 */
export function bacaSebagaiDataUrl(berkas: File): Promise<string> {
  return new Promise((selesai, gagal) => {
    const pembaca = new FileReader();
    pembaca.onload = () => selesai(String(pembaca.result || ''));
    pembaca.onerror = () => gagal(new Error('Berkas tidak bisa dibaca dari perangkat.'));
    pembaca.readAsDataURL(berkas);
  });
}
