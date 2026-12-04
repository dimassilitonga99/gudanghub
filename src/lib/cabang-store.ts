import { useEffect, useSyncExternalStore } from 'react';
import { cabang as cabangApi } from './api';
import { CABANG, type CabangInfo } from './config';

/**
 * Sumber daftar cabang untuk UI.
 *
 * Dulu semua halaman memakai konstanta `CABANG` di config, sehingga cabang yang
 * ditambahkan admin lewat API (createCabang) tidak pernah muncul di Dashboard,
 * Laporan, atau Settings — dan cabang yang dihapus tetap tampil. Sekarang:
 *
 * - konstanta `CABANG` hanya dipakai sebagai tampilan awal (instan, tanpa
 *   kedipan) sekaligus cadangan bila API gagal;
 * - hasil `getCabang` menimpanya dan dipakai bersama seluruh halaman.
 *
 * Supaya tidak menambah round-trip per halaman, permintaan dijalankan sekali
 * per sesi di tingkat modul (bukan per komponen) dan hasilnya disimpan di
 * cache API 30 menit. Pemanggil berikutnya memakai promise yang sama.
 */

export type CabangMap = Record<string, CabangInfo>;

const PALETTE = ['#ff6b00', '#22c55e', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6'];

function mergeRows(rows: unknown): CabangMap {
  if (!Array.isArray(rows)) return CABANG;
  const out: CabangMap = {};
  rows.forEach((raw, i) => {
    const r = (raw || {}) as Record<string, unknown>;
    const id = String(r.ID_CABANG ?? r.id ?? '').trim().toUpperCase();
    if (!id) return;
    const base = CABANG[id];
    out[id] = {
      id,
      nama: String(r.NAMA_CABANG ?? r.nama ?? base?.nama ?? id),
      pic: String(r.PIC ?? r.pic ?? base?.pic ?? ''),
      icon: base?.icon || 'store',
      color: base?.color || PALETTE[i % PALETTE.length],
      telepon: String(r.TELEPON ?? r.telepon ?? base?.telepon ?? ''),
      alamat: String(r.ALAMAT ?? r.alamat ?? base?.alamat ?? ''),
    };
  });
  // API bisa mengembalikan daftar kosong (mis. cabang belum diisi). Jangan
  // pernah menampilkan daftar kosong ke UI yang butuh nama cabang.
  return Object.keys(out).length ? out : CABANG;
}

let snapshot: CabangMap = CABANG;
let inflight: Promise<CabangMap> | null = null;
/** true setelah API pernah menjawab sukses — mount berikutnya tidak memanggil lagi. */
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* listener rusak tidak boleh menghentikan yang lain */
    }
  });
}

export function getCabangSnapshot(): CabangMap {
  return snapshot;
}

export function subscribeCabang(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Ambil daftar cabang dari API sekali saja; aman dipanggil berkali-kali. */
export function loadCabang(): Promise<CabangMap> {
  if (inflight) return inflight;
  if (loaded) return Promise.resolve(snapshot);
  inflight = cabangApi
    .getAll()
    .then((r) => {
      if (r.status === 'ok') {
        const next = mergeRows(r.data);
        loaded = true;
        if (next !== snapshot) {
          snapshot = next;
          emit();
        }
      }
      return snapshot;
    })
    .catch(() => snapshot)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Paksa muat ulang (dipakai setelah admin menambah/mengubah cabang). */
export function reloadCabang(): Promise<CabangMap> {
  inflight = null;
  loaded = false;
  return loadCabang();
}

/** Hook: daftar cabang reaktif (instan dari konstanta, lalu diperbarui API). */
export function useCabangMap(): CabangMap {
  const map = useSyncExternalStore(subscribeCabang, getCabangSnapshot, getCabangSnapshot);
  // Efek samping tidak boleh di badan render: muat sekali setelah mount.
  // Promise-nya dibagi di tingkat modul, jadi 10 komponen = tetap 1 request.
  useEffect(() => {
    void loadCabang();
  }, []);
  return map;
}

/** Cari satu cabang; `undefined` bila tidak dikenal (jangan menebak). */
export function cabangById(map: CabangMap, id: unknown): CabangInfo | undefined {
  const key = String(id ?? '').trim().toUpperCase();
  return key ? map[key] : undefined;
}
