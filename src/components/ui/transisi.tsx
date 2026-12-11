// Pembungkus animasi masuk/keluar untuk baris daftar.
//
// Kenapa ada: seluruh halaman sudah "instan" - data berubah seketika lewat
// tambalan optimistis. Tanpa animasi, baris yang berpindah tab atau baris yang
// baru muncul hanya BERKEDIP: mata tidak bisa membedakan "baris ini baru masuk"
// dari "layar saya berkedip". Animasi pendek memberi tahu ke mana harus
// melihat, tanpa menunda data yang sudah benar.
//
// DURASI SENGAJA PENDEK (140 ms). Animasi yang lebih lama dari ~200 ms membuat
// aplikasi terasa lambat justru pada saat ia sedang cepat.
//
// ADA DUA KOMPONEN, DAN PEMISAHAN ITU PENTING:
//
// `AnimatePresence` mengamati ANAK-ANAKNYA untuk tahu kapan satu baris pergi.
// Kalau setiap baris dibungkus `AnimatePresence`-nya sendiri, setiap baris
// adalah satu-satunya anak dari bungkusnya sendiri - jadi saat baris itu masuk
// ia dianggap anak PERTAMA, dan `initial={false}` (yang mencegah 200 animasi
// serentak saat halaman dibuka) menekan animasi masuknya. Hasilnya: animasi
// masuk TIDAK PERNAH berjalan, dan yang tersisa hanya animasi keluar. Itu
// persis yang terjadi pada versi pertama komponen ini, dan tidak terlihat dari
// kode - hanya dari mengukur `transform` di peramban.
//
// Karena itu `TransisiDaftar` membungkus SELURUH daftar (satu
// `AnimatePresence`), dan `TransisiBaris` hanya membungkus satu baris.
//
// `layout` SENGAJA TIDAK DIPAKAI. Properti itu menganimasikan pergeseran posisi
// setiap baris lain saat satu baris pergi - tampak bagus pada 5 baris, tetapi
// pada daftar 200 baris ia menghitung ulang tata letak seluruh daftar setiap
// kali data berubah. Daftar ini memang dirancang untuk ratusan baris
// (`BATAS_TAMPIL_AWAL = 200`), jadi menukar kelancaran gulir dengan animasi
// pergeseran adalah pertukaran yang salah.
//
// `prefers-reduced-motion` DIHORMATI: pengguna yang meminta gerak dikurangi
// mendapat perubahan tanpa animasi sama sekali - bukan animasi yang lebih
// cepat. Ini bukan hiasan; bagi sebagian orang animasi masuk/keluar memicu mual
// dan pusing. Perhatikan bahwa `motion` SENDIRI TIDAK cukup untuk ini: pada
// `motion` 14.8.0, `useReducedMotion()` mengembalikan `true` tetapi animasi
// `transform`/`opacity` tetap berjalan (diukur langsung di Chromium). Karena
// itu cabang tanpa-animasi di sini benar-benar mengembalikan elemen biasa.
import { type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

/** Durasi animasi baris, milidetik. Dipakai juga oleh tes. */
export const DURASI_TRANSISI_MS = 140;

/**
 * Membungkus SELURUH daftar baris.
 *
 * `initial={false}` supaya baris yang sudah ada saat halaman dibuka TIDAK ikut
 * beranimasi. Tanpa itu, membuka daftar 200 baris memicu 200 animasi sekaligus
 * dan halaman terasa berat tepat saat pertama dibuka.
 */
export function TransisiDaftar({ children }: { readonly children: ReactNode }) {
  return <AnimatePresence initial={false}>{children}</AnimatePresence>;
}

export interface TransisiBarisProps {
  /** Kunci unik baris. Kunci yang berubah = baris lama keluar, baris baru masuk. */
  readonly kunci: string;
  readonly children: ReactNode;
}

export function TransisiBaris({ kunci, children }: TransisiBarisProps) {
  const kurangiGerak = useReducedMotion();
  if (kurangiGerak) {
    // Elemen BIASA, bukan `motion.div` dengan durasi nol: tidak ada animasi
    // yang berjalan sama sekali.
    return <div key={kunci}>{children}</div>;
  }
  return (
    <motion.div
      key={kunci}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: DURASI_TRANSISI_MS / 1000, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
