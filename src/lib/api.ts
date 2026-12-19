import { fetchEventSource } from '@microsoft/fetch-event-source';
import { API_URL, SETTINGS } from './config';
import { getSession, touchSession } from './session';

export { API_URL };

export interface ApiResult<T = unknown> {
  status: 'ok' | 'error';
  message?: string;
  code?: string;
  hppTerbaru?: { kode: string; harga: number | null }[];
  data?: T;
  // Kunci tingkat atas yang dikirim backend di luar `data`. Worker meneruskan
  // seluruh payload apa adanya (`teruskanPayload`), jadi kunci ini benar-benar
  // sampai ke browser.
  //
  // `lembar` milik `terbitkan`/`terbitkanLembar`/`terbitkanRevisi`: SEMUA kertas
  // yang baru terbit beserta nomor dan QR-nya. Nomor itu TIDAK ADA di `data`,
  // karena `data` adalah baris tabel `orders`. `menggantikan` menyebut kertas
  // lama yang ditandai BATAL, dan `dipulihkan` menyebut token yang hidup lagi.
  //
  // `dokumen` dan `qr` TIDAK ADA LAGI: keduanya bentuk lama sebelum surat jalan
  // dipecah per lembar. Membiarkan tipenya berarti layar boleh membacanya, dan
  // pembaca berikutnya akan mengira nomor dokumen masih tingkat order.
  lembar?: unknown;
  menggantikan?: unknown;
  dipulihkan?: unknown;
  gembokDilewati?: unknown;
  [key: string]: unknown;
}

// ─────────────────────────────────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────────────────────────────────

const pendingRequests = new Map<string, Promise<ApiResult>>();
const memCache = new Map<string, { data: ApiResult; time: number }>();
const LS_CACHE_PREFIX = 'gudanghub_cache_v2_';
const catalogListeners = new Set<(items: Record<string, unknown>[], snapshot: boolean) => void>();
let catalogStreamController: AbortController | null = null;
let catalogStreamToken: string | null = null;
let catalogStreamRun = 0;

export const PUBLIC_ACTIONS = ['login', 'forgotPassword', 'ping'];

// ─────────────────────────────────────────────────────────────────────────
// AUTH-REQUIRED HANDLER (global, bisa di-override oleh React app)
// ─────────────────────────────────────────────────────────────────────────

let authRequiredHandler: (() => void) | null = null;

export function setAuthRequiredHandler(fn: (() => void) | null): void {
  authRequiredHandler = fn;
}

// ─────────────────────────────────────────────────────────────────────────
// TOKEN REFRESH
// ─────────────────────────────────────────────────────────────────────────

let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  // PENTING: refresh token TIDAK dilakukan di klien.
  //
  // Worker hanya punya endpoint `?action=...`; tidak ada route `/auth/refresh`.
  // Dulu fungsi ini menembak `API_URL + '/auth/refresh'` yang selalu 404,
  // sehingga setiap 401 memicu satu request sia-sia (menambah latensi sebelum
  // logout) dan menulis warning palsu di konsol.
  //
  // Desain sebenarnya: token yang disimpan klien adalah refresh-JWT (7 hari),
  // dan Worker menukarnya menjadi access token di sisi server lewat
  // `ensureAccess()`. Jadi tidak ada yang perlu di-refresh di sini.
  // Bila Worker menjawab AUTH_REQUIRED, sesi memang sudah tidak sah.
  isRefreshing = true;
  refreshPromise = Promise.resolve(false).finally(() => {
    isRefreshing = false;
    refreshPromise = null;
  });

  return refreshPromise;
}

function identitasSesi() {
  const s = getSession();
  return s ? JSON.stringify([s.username, s.role, s.idCabang, s.loginAt, s.refreshToken || s.token]) : '';
}

async function handleAuthRequired(sesiPeminta = identitasSesi()): Promise<void> {
  const s = getSession();
  // Sesi login-cached belum punya token asli (verifyInBackground masih berjalan).
  // Jangan logout — token asli akan tersimpan begitu verifikasi selesai,
  // dan request berikutnya memakai token tersebut.
  if (s && s.token && s.token.indexOf('cached-') === 0 && !s.refreshToken) {
    return;
  }
  // Try to refresh token first
  const refreshed = await refreshAccessToken();
  if (refreshed) {
    console.log('[API] Token refreshed, retrying request');
    return; // Token refreshed, caller should retry
  }
  if (identitasSesi() !== sesiPeminta) return;

  // Refresh failed, clear session and logout
  try {
    clearAllDataCache();
    sessionStorage.removeItem('gudanghub_session');
    localStorage.removeItem('gudanghub_session');
    localStorage.removeItem('gudanghub_session_refresh');
  } catch {
    /* ignore */
  }
  if (authRequiredHandler) {
    authRequiredHandler();
    return;
  }
  try {
    const isLoginPage = window.location.pathname.indexOf('login') !== -1;
    if (!isLoginPage) {
      window.location.href = './login';
    }
  } catch {
    /* ignore */
  }
}

function attachToken(action: string, payload: Record<string, unknown>): Record<string, unknown> {
  if (PUBLIC_ACTIONS.indexOf(action) !== -1) return payload;
  const s = getSession();
  if (s && (s.refreshToken || s.token)) {
    // Worker proxy expects refresh token as "token" for stateless session
    return { ...payload, token: s.refreshToken || s.token };
  }
  return payload;
}

// ─────────────────────────────────────────────────────────────────────────
// LOCAL STORAGE CACHE
// ─────────────────────────────────────────────────────────────────────────

interface LSCacheEntry {
  time: number;
  data: ApiResult;
}

// Cache localStorage DIPISAH per akun. Tanpa ini, akun B yang login di perangkat
// yang sama melihat data akun A (order, katalog, cabang) sebelum request
// pertamanya selesai — kebocoran data antar cabang.
function lsUserTag(): string {
  try {
    const s = getSession();
    return String(s?.username || 'anon').toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  } catch {
    return 'anon';
  }
}

function lsKey(action: string): string {
  return `${LS_CACHE_PREFIX}${lsUserTag()}_${action}`;
}

function getLSCache(action: string): { data: ApiResult; time: number; age: number } | null {
  try {
    const raw = localStorage.getItem(lsKey(action));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LSCacheEntry;
    if (!parsed || !parsed.time || !parsed.data) return null;
    return { data: parsed.data, time: parsed.time, age: Date.now() - parsed.time };
  } catch {
    return null;
  }
}

function setLSCache(action: string, data: ApiResult): void {
  try {
    localStorage.setItem(
      lsKey(action),
      JSON.stringify({ time: Date.now(), data } satisfies LSCacheEntry),
    );
  } catch (e) {
    console.warn('[API] LS cache write failed:', (e as Error).message);
  }
}

export function subscribeCatalog(onItems: (items: Record<string, unknown>[], snapshot: boolean) => void, tokenOverride?: string | null): () => void {
  catalogListeners.add(onItems);
  const token = tokenOverride || getSession()?.refreshToken || getSession()?.token;
  const stop = () => {
    catalogStreamRun++;
    catalogStreamController?.abort();
    catalogStreamController = null;
    catalogStreamToken = null;
  };
  const start = () => {
    if (!token || !catalogListeners.size || catalogStreamController || typeof fetchEventSource !== 'function') return;
    const controller = new AbortController();
    catalogStreamController = controller;
    catalogStreamToken = token;
    const run = ++catalogStreamRun;
    void katalog.refresh().then((r) => {
      if (run === catalogStreamRun && r.status === 'ok' && Array.isArray(r.data)) catalogListeners.forEach((listener) => listener(r.data as Record<string, unknown>[], true));
    }).catch(() => {});
    const formData = new FormData();
    formData.append('payload', JSON.stringify({ action: 'catalogEventsAuth', token }));
    void fetchEventSource(API_URL, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
      onmessage(message) {
        if (run !== catalogStreamRun || message.event !== 'items') return;
        try {
          const data = JSON.parse(message.data);
          if (!Array.isArray(data)) return;
          const items = data.map((item) => {
            const row = item as Record<string, unknown>;
            return { ...row, KODE_BARANG: row.KODE_BARANG || row.kode, NAMA_BARANG: row.NAMA_BARANG || row.nama, KATEGORI: row.KATEGORI || row.kategori, SATUAN: row.SATUAN || row.satuan, HARGA: row.HARGA ?? row.harga, STOK: row.STOK ?? row.stok, STOK_GUDANG: row.STOK_GUDANG ?? row.stok_gudang, STOK_TOKO: row.STOK_TOKO ?? row.stok_toko, DESKRIPSI: row.DESKRIPSI || row.deskripsi, GAMBAR: row.GAMBAR || row.gambar };
          });
          for (const item of items) {
            const row = item as Record<string, unknown>;
            const kode = String(row.KODE_BARANG || '').toUpperCase();
            if (kode) row.KODE_BARANG = kode;
          }
          const result: ApiResult = { status: 'ok', data: items };
          // GABUNGKAN delta ke katalog yang sudah ada — jangan menimpa.
          // Dulu stream menimpa cache dengan hanya barang yang berubah, sehingga
          // katalog 5.000 item menyusut jadi beberapa baris setelah satu edit.
          const prev = getLSCache('getBarang');
          const prevList = prev && Array.isArray(prev.data?.data)
            ? (prev.data.data as Record<string, unknown>[])
            : null;
          let merged: ApiResult = result;
          if (prevList && prevList.length > items.length) {
            const byKode = new Map<string, Record<string, unknown>>();
            for (const row of prevList) {
              const k = String(row.KODE_BARANG || '').toUpperCase();
              if (k) byKode.set(k, row);
            }
            for (const row of items) {
              const k = String(row.KODE_BARANG || '').toUpperCase();
              if (k) byKode.set(k, { ...byKode.get(k), ...row });
            }
            merged = { status: 'ok', data: Array.from(byKode.values()) };
          }
          memCache.set('getBarang::{}', { data: merged, time: Date.now() });
          setLSCache('getBarang', merged);
          catalogListeners.forEach((listener) => listener(items, false));
        } catch { /* ignore malformed stream messages */ }
      },
      onclose() { throw new Error('Catalog stream closed'); },
      onerror(error) {
        if (run !== catalogStreamRun) throw error;
        void katalog.refresh().then((r) => {
          if (run === catalogStreamRun && r.status === 'ok' && Array.isArray(r.data)) catalogListeners.forEach((listener) => listener(r.data as Record<string, unknown>[], true));
        }).catch(() => {});
        return 5000;
      },
    }).catch(() => {
      if (run !== catalogStreamRun || controller.signal.aborted) return;
      catalogStreamController = null;
      catalogStreamToken = null;
      void katalog.refresh().then((r) => {
        if (run !== catalogStreamRun || r.status !== 'ok' || !Array.isArray(r.data)) return;
        catalogListeners.forEach((listener) => listener(r.data as Record<string, unknown>[], true));
      }).catch(() => {}).finally(() => {
        if (run === catalogStreamRun) setTimeout(start, 5000);
      });
    });
  };
  if (catalogStreamToken && catalogStreamToken !== token) stop();
  start();
  return () => {
    catalogListeners.delete(onItems);
    if (!catalogListeners.size) stop();
  };
}

export function clearLSCache(action?: string): void {
  try {
    const tag = lsUserTag();
    const suffix = action ? `_${action}` : '';
    Object.keys(localStorage).forEach((k) => {
      if (!k.startsWith(LS_CACHE_PREFIX)) return;
      // Buang key milik akun ini; key akun lain (dan key format lama tanpa tag)
      // juga dibersihkan karena isinya tidak lagi bisa dipastikan milik siapa.
      const rest = k.slice(LS_CACHE_PREFIX.length);
      const punyaTag = rest.startsWith(tag + '_');
      if (action) {
        if (rest === action || (punyaTag && rest === tag + suffix)) localStorage.removeItem(k);
      } else {
        localStorage.removeItem(k);
      }
    });
  } catch {
    /* ignore */
  }
}

/**
 * Bersihkan SEMUA cache data (memori + localStorage) milik akun mana pun.
 * Dipakai saat logout / sesi dicabut, supaya akun berikutnya di perangkat yang
 * sama tidak pernah melihat data akun sebelumnya.
 */
export function clearAllDataCache(): void {
  memCache.clear();
  pendingRequests.clear();
  clearLSCache();
}

// ─────────────────────────────────────────────────────────────────────────
// RESPONSE PARSER (mendukung GZIP 'GZ1:')
// ─────────────────────────────────────────────────────────────────────────

async function decompressGz(text: string): Promise<string> {
  const b64 = text.slice(4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung dekompresi.');
  }
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

export async function parseResponse(text: string): Promise<ApiResult> {
  if (!text || !text.trim()) {
    return { status: 'error', message: 'Respons kosong dari server.' };
  }

  try {
    if (text.indexOf('GZ1:') === 0) {
      const plain = await decompressGz(text);
      return JSON.parse(plain) as ApiResult;
    }
    return JSON.parse(text) as ApiResult;
  } catch {
    /* continue */
  }

  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]) as ApiResult;
    }
  } catch {
    /* continue */
  }

  const lower = text.toLowerCase();
  if (lower.includes('sign in') || lower.includes('accounts.google')) {
    return {
      status: 'error',
      message: 'Server AppScript butuh login. Cek deployment access ke "Anyone".',
    };
  }

  return { status: 'error', message: 'Format respons server tidak valid.' };
}

// ─────────────────────────────────────────────────────────────────────────
// FETCH WITH TIMEOUT
// ─────────────────────────────────────────────────────────────────────────

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeout: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return response;
  } catch (error) {
    clearTimeout(timer);
    if ((error as Error).name === 'AbortError') {
      throw new Error('Server lambat (timeout). Coba lagi dalam beberapa detik.');
    }
    throw error;
  }
}

// ─────────────────────────────────────────────────────────────────────────
// LOW-LEVEL CALLS
// ─────────────────────────────────────────────────────────────────────────

async function apiPostForm(action: string, payload: Record<string, unknown>, timeout: number): Promise<ApiResult> {
  const body = JSON.stringify({ ...attachToken(action, payload), action });
  const formData = new FormData();
  formData.append('payload', body);
  const response = await fetchWithTimeout(API_URL, { method: 'POST', body: formData }, timeout);
  const text = await response.text();
  return await parseResponse(text);
}

// CATATAN: jalur GET dengan payload di query string SUDAH DIHAPUS.
//
// Payload GET memuat token sesi di URL, sehingga token ikut tercatat di log
// Cloudflare, riwayat browser, dan header Referer — kebocoran kredensial yang
// tidak perlu. POST FormData sudah bekerja di semua jaringan yang mendukung
// HTTPS, jadi tidak ada kemampuan yang hilang.

// ─────────────────────────────────────────────────────────────────────────
// EXECUTE WITH RETRY
// ─────────────────────────────────────────────────────────────────────────

async function executeWithRetry(
  action: string,
  payload: Record<string, unknown>,
  timeout: number,
  maxRetries: number,
): Promise<ApiResult> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await apiPostForm(action, payload, timeout);
      if (result && result.status) {
        return result;
      }
    } catch (error) {
      lastError = error as Error;
      console.warn('[API] attempt', attempt, 'failed:', (error as Error).message);
    }
    if (attempt < maxRetries) {
      const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 3000);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return {
    status: 'error',
    code: 'NETWORK_ERROR',
    message: lastError
      ? lastError.message
      : 'Gagal terhubung ke server. Periksa koneksi internet Anda.',
  };
}

// ─────────────────────────────────────────────────────────────────────────
// PUBLIC: callApi
// ─────────────────────────────────────────────────────────────────────────

export interface CallOptions {
  dedupe?: boolean;
  cache?: boolean;
  cacheTtl?: number;
  timeout?: number;
  maxRetries?: number;
}

export async function callApi(
  action: string,
  payload: Record<string, unknown> = {},
  options: CallOptions = {},
): Promise<ApiResult> {
  const dedupe = options.dedupe !== undefined ? options.dedupe : true;
  const useCache = options.cache || false;
  const cacheTtl = options.cacheTtl || SETTINGS.cacheDuration;
  const timeout = options.timeout || 45000;
  const maxRetries = options.maxRetries || 2;

  const cacheKey = action + '::' + JSON.stringify(payload);

  if (useCache) {
    const cached = memCache.get(cacheKey);
    if (cached && Date.now() - cached.time < cacheTtl) {
      return cached.data;
    }
  }

  if (dedupe && pendingRequests.has(cacheKey)) {
    return pendingRequests.get(cacheKey)!;
  }

  const sesiPeminta = identitasSesi();
  const promise = executeWithRetry(action, payload, timeout, maxRetries)
    .then(async (result) => {
      if (identitasSesi() !== sesiPeminta) return result;
      // Sesi diperpanjang hanya saat request benar-benar sah. 403/429 TIDAK
      // boleh memicu logout: itu masalah izin/kuota, bukan sesi mati.
      if (result && result.status === 'ok' && PUBLIC_ACTIONS.indexOf(action) === -1) {
        touchSession();
      }
      if (result && result.code === 'AUTH_REQUIRED' && PUBLIC_ACTIONS.indexOf(action) === -1) {
        await handleAuthRequired(sesiPeminta);
      }
      // Write-through: data bersama (getOrders/getBarang/getCabang) selalu
      // disegarkan di cache lokal walau dipanggil dengan cache:false,
      // supaya refresh pasca-write tidak meninggalkan cache basi.
      const sharedReads = action === 'getOrders' || action === 'getBarang' || action === 'getCabang';
      // Hasil KOSONG pun ditulis (array sah): reset semua order membuat getOrders
      // mengembalikan [], dan cache lokal harus ikut bersih — bukan data lama.
      if ((useCache || sharedReads) && result.status === 'ok' && Array.isArray(result.data)) {
        memCache.set(cacheKey, { data: result, time: Date.now() });
        setLSCache(action, result);
      }
      return result;
    })
    .finally(() => {
      if (dedupe) pendingRequests.delete(cacheKey);
    });

  if (dedupe) pendingRequests.set(cacheKey, promise);

  return promise;
}

// ─────────────────────────────────────────────────────────────────────────
// STALE-WHILE-REVALIDATE
// ─────────────────────────────────────────────────────────────────────────

export interface StaleOptions extends CallOptions {
  ttl?: number;
  maxAge?: number;
  onFresh?: (result: ApiResult) => void;
}

export async function callApiStale(
  action: string,
  payload: Record<string, unknown> = {},
  options: StaleOptions = {},
): Promise<ApiResult> {
  const maxAge = options.maxAge || 24 * 60 * 60 * 1000;
  const onFresh = options.onFresh || null;
  const timeout = options.timeout || 45000;

  const cached = getLSCache(action);

  if (cached && cached.age < maxAge) {
    // SELALU revalidate di background (bukan hanya saat umur > ttl):
    // data bisa basi karena write dari browser lain (reset order, approve,
    // reject, order baru). Tanpa ini, F5 dalam ttl menampilkan data lama
    // yang tidak pernah terkoreksi.
    setTimeout(() => {
      executeWithRetry(action, payload, timeout, 2)
        .then(async (freshResult) => {
          if (
            freshResult &&
            freshResult.code === 'AUTH_REQUIRED' &&
            PUBLIC_ACTIONS.indexOf(action) === -1
          ) {
            await handleAuthRequired();
            return;
          }
          // Hasil KOSONG pun sah (mis. semua order direset): tetap tulis cache
          // dan kabari UI, supaya data lama tidak hidup terus.
          if (freshResult && freshResult.status === 'ok' && Array.isArray(freshResult.data)) {
            setLSCache(action, freshResult);
            memCache.set(action + '::' + JSON.stringify(payload), {
              data: freshResult,
              time: Date.now(),
            });
            if (typeof onFresh === 'function') {
              onFresh(freshResult);
            }
          }
        })
        .catch(() => {
          /* ignore */
        });
    }, 100);

    return { ...cached.data, _fromCache: true, _cacheAge: cached.age, _stale: true };
  }

  const result = await executeWithRetry(action, payload, timeout, 2);

  if (result && result.code === 'AUTH_REQUIRED' && PUBLIC_ACTIONS.indexOf(action) === -1) {
    await handleAuthRequired();
    return result;
  }

  if (result && result.status === 'ok' && Array.isArray(result.data)) {
    setLSCache(action, result);
    memCache.set(action + '::' + JSON.stringify(payload), { data: result, time: Date.now() });
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────
// PREWARM & KEEP-ALIVE
// ─────────────────────────────────────────────────────────────────────────

let prewarmDone = false;

export function prewarmAppScript(): void {
  if (prewarmDone) return;
  prewarmDone = true;
  try {
    fetch(API_URL + '?action=ping&t=' + Date.now(), {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
    }).catch(() => {
      /* ignore */
    });
  } catch {
    /* ignore */
  }
}

let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

export function startKeepAlive(intervalMs = 4 * 60 * 1000): void {
  if (keepAliveTimer) return;
  keepAliveTimer = setInterval(() => {
    try {
      if (!document.hidden) {
        fetch(API_URL + '?action=ping&t=' + Date.now(), {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
        }).catch(() => {
          /* ignore */
        });
      }
    } catch {
      /* ignore */
    }
  }, intervalMs);
}

startKeepAlive();

// ─────────────────────────────────────────────────────────────────────────
// CACHE MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────

export function clearCache(prefix?: string): void {
  if (!prefix) {
    memCache.clear();
    return;
  }
  const keysToDelete: string[] = [];
  for (const key of memCache.keys()) {
    if (key.startsWith(prefix)) keysToDelete.push(key);
  }
  keysToDelete.forEach((k) => memCache.delete(k));
}

export function clearPending(): void {
  pendingRequests.clear();
}

// ─────────────────────────────────────────────────────────────────────────
// HIGH-LEVEL API METHODS
// ─────────────────────────────────────────────────────────────────────────

export const auth = {
  /**
   * Login. Respons Worker berbentuk `{ status:'ok', token, user:{username,nama,role,idCabang} }`.
   * Field user DIRATAKAN di sini supaya semua pemanggil (lama maupun baru) membaca
   * `result.role` / `result.idCabang` dengan benar. Dulu `Login.tsx` membaca field
   * datar sehingga cache kredensial tersimpan `{}` dan login kedua di perangkat
   * yang sama selalu gagal sampai localStorage dibersihkan.
   */
  async login(data: Record<string, unknown>): Promise<ApiResult> {
    clearPending();
    const result = await callApi('login', data, { dedupe: false, cache: false, timeout: 45000, maxRetries: 2 });
    const user = result && typeof result.user === 'object' && result.user !== null
      ? (result.user as Record<string, unknown>)
      : null;
    if (result?.status === 'ok' && user) {
      return { ...result, ...user, user };
    }
    return result;
  },
  changePassword(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('changePassword', data, { dedupe: false, timeout: 20000 });
  },
  forgotPassword(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('forgotPassword', data, { dedupe: false, timeout: 20000 });
  },
};

export type JenisKatalogIpos = 'toko' | 'cp';
export type StatusKatalogToko = 'ada' | 'belum_ada' | 'perlu_cek' | 'belum_bisa_cek';

export interface HalamanKatalogIpos {
  items: {
    kode: string;
    nama: string;
    kategori: string;
    satuan: string;
    stok: number | null;
    harga: number | null;
    harga2: number | null;
    hpp?: number | null;
    stokToko?: number | null;
    statusToko?: StatusKatalogToko;
  }[];
  cabangId: string | null;
  nama: string;
  tersinkronAt: string | null;
  tokoTersinkronAt?: string | null;
  kategori?: string[];
  jumlah?: number;
  basi: boolean;
  adaLagi: boolean;
}

export const katalogIpos = {
  get({ order, ...params }: {
    jenis: JenisKatalogIpos; cabangId?: string; q: string; halaman: number; order?: boolean;
    kategori?: string; urut?: 'nama' | 'kode'; arah?: 'asc' | 'desc'; batas?: number;
  }) {
    return callApi('getKatalogIpos', { ...params, ...(order ? { order: 1 } : {}) }, {
      cache: false, dedupe: false, timeout: 15_000, maxRetries: 1,
    }) as Promise<ApiResult<HalamanKatalogIpos>>;
  },
};

export const katalog = {
  getAll(options: CallOptions = {}): Promise<ApiResult> {
    return callApi('getBarang', {}, {
      cache: options.cache !== false,
      cacheTtl: 1000,
      timeout: 45000,
      maxRetries: options.maxRetries ?? 2,
    });
  },
  getAllFast(onFresh?: (r: ApiResult) => void): Promise<ApiResult> {
    return callApiStale('getBarang', {}, {
      ttl: 5 * 60 * 1000,
      maxAge: 24 * 60 * 60 * 1000,
      onFresh,
      timeout: 45000,
    });
  },
  async refresh(): Promise<ApiResult> {
    clearCache('getBarang');
    clearLSCache('getBarang');
    return katalog.getAll({ cache: false });
  },
  create(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('createBarang', data, { dedupe: false, timeout: 90000, maxRetries: 3 });
  },
  update(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('updateBarang', data, { dedupe: false, timeout: 90000, maxRetries: 3 });
  },
  remove(kode: string): Promise<ApiResult> {
    return callApi('deleteBarang', { kode }, { dedupe: false, timeout: 60000, maxRetries: 3 });
  },
  getGambar(kode: string): Promise<ApiResult> {
    return callApi('getGambar', { kode }, { dedupe: false, cache: false, timeout: 30000 });
  },
};

export const cabang = {
  getAll(options: CallOptions = {}): Promise<ApiResult> {
    return callApi('getCabang', {}, {
      cache: options.cache !== false,
      cacheTtl: 30 * 60 * 1000,
      timeout: 45000,
    });
  },
  create(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getCabang');
    clearLSCache('getCabang');
    return callApi('createCabang', data, { dedupe: false, cache: false, timeout: 30000 });
  },
  update(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getCabang');
    clearLSCache('getCabang');
    return callApi('updateCabang', data, { dedupe: false, cache: false, timeout: 30000 });
  },
  remove(id: string): Promise<ApiResult> {
    clearCache('getCabang');
    clearLSCache('getCabang');
    return callApi('deleteCabang', { id }, { dedupe: false, cache: false, timeout: 30000 });
  },
};

// Kelola user (khusus admin) — hasilnya tidak di-cache.
export const users = {
  getAll(): Promise<ApiResult> {
    return callApi('getUsers', {}, { cache: false, timeout: 30000 });
  },
  create(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('createUser', data, { dedupe: false, cache: false, timeout: 30000 });
  },
  update(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('updateUser', data, { dedupe: false, cache: false, timeout: 30000 });
  },
  remove(id: number): Promise<ApiResult> {
    return callApi('deleteUser', { id }, { dedupe: false, cache: false, timeout: 30000 });
  },
  resetPassword(id: number): Promise<ApiResult> {
    return callApi('resetUserPassword', { id }, { dedupe: false, cache: false, timeout: 30000 });
  },
};

export const cart = {
  sync(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('syncCart', data, { dedupe: false, timeout: 15000, cache: false });
  },
  get(username: string): Promise<ApiResult> {
    return callApi('getCart', { username }, { dedupe: true, timeout: 15000, cache: false });
  },
};

export const orders = {
  getAll(options: CallOptions = {}): Promise<ApiResult> {
    return callApi('getOrders', {}, {
      cache: options.cache !== false,
      cacheTtl: 30 * 1000,
      timeout: 45000,
    });
  },
  getAllFast(onFresh?: (r: ApiResult) => void): Promise<ApiResult> {
    return callApiStale('getOrders', {}, {
      ttl: 30 * 1000,
      maxAge: 60 * 60 * 1000,
      onFresh,
      timeout: 45000,
    });
  },
  getDetail(orderId: string): Promise<ApiResult> {
    return callApi('getOrderDetail', { orderId }, { cache: false, timeout: 30000 });
  },
  submit(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getOrders');
    clearLSCache('getOrders');
    return callApi('submitOrder', data, { dedupe: false, timeout: 60000 });
  },
  edit(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getOrders');
    clearLSCache('getOrders');
    return callApi('editOrder', data, { dedupe: false, timeout: 60000 });
  },
  sendEmail(data: Record<string, unknown>): Promise<ApiResult> {
    return callApi('sendEmailNotif', data, { dedupe: false, timeout: 30000 });
  },
  refresh(): Promise<ApiResult> {
    clearCache('getOrders');
    clearLSCache('getOrders');
    return orders.getAll({ cache: false });
  },
  resetAll(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getOrders');
    clearLSCache('getOrders');
    return callApi('resetAllOrders', data, { dedupe: false, timeout: 60000 });
  },
};

// Klien rantai pengiriman digital.
//
// Semua pembacaan memakai `cache: false`: data pengiriman selalu segar. Daftar
// order yang tertinggal satu tahap karena cache lokal akan membuat admin
// menekan tombol yang sudah tidak berlaku, dan itu berujung pada penolakan 409
// yang membingungkan.
//
// Setiap tindakan yang MENGUBAH status ikut membersihkan cache daftar, supaya
// layar tidak menampilkan order di tab lama setelah dipindahkan.
const bersihkanCachePengiriman = () => {
  clearCache('getPengiriman');
  clearLSCache('getPengiriman');
  clearCache('getPengirimanDetail');
};

export const pengiriman = {
  daftar(tahap?: string, bentuk?: string): Promise<ApiResult> {
    const muatan: Record<string, string> = {};
    if (tahap) muatan.tahap = tahap;
    // `bentuk` diteruskan apa adanya; API yang memutuskan bentuk mana yang sah
    // dan menjawab bentuk lama untuk nilai yang tidak dikenal.
    if (bentuk) muatan.bentuk = bentuk;
    return callApi('getPengiriman', muatan, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  detail(orderId: string): Promise<ApiResult> {
    return callApi('getPengirimanDetail', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  timeline(orderId: string): Promise<ApiResult> {
    return callApi('getPengirimanTimeline', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  laporanPicker(orderId: string): Promise<ApiResult> {
    return callApi('getLaporanPicker', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  mulaiStok(orderId: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('mulaiStok', { orderId }, { dedupe: false, cache: false, timeout: 30000 });
  },
  simpanLaporan(orderId: string, baris: unknown[]): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('laporanPicker', { orderId, baris }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },
  review(orderId: string, keputusan: unknown[]): Promise<ApiResult> {
    bersihkanCachePengiriman();
    // Nama field `keputusan` HARUS sama dengan yang dibaca endpoint review.
    // Kalau dikirim sebagai `baris`, server akan menolak dengan "Daftar
    // keputusan kosong" padahal layar sudah terisi penuh.
    return callApi('reviewPengiriman', { orderId, keputusan }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },
  setujuiRevisi(orderId: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('setujuiRevisi', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  siapkan(orderId: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('siapkanPengiriman', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  cekChecker(orderId: string, lembarId: number, baris: unknown[]): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('cekChecker', { orderId, lembarId, baris }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },
  terbitkan(
    orderId: string,
    data: { truk: string; plat: string; supir: string; jumlahKoli: number },
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('terbitkanDokumen', { orderId, ...data }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },
  /**
   * Terbitkan dokumen revisi pengganti untuk order yang DIBUKA KEMBALI (PROBLEM).
   *
   * Bukan `terbitkan`: rute itu memindahkan status ke ISSUED dan menuntut
   * seluruh rantai diulang. Di sini barang sudah ada di cabang, jadi hanya
   * dokumennya yang diperbaiki - status tetap PROBLEM, dan gembok COMPLETED
   * yang menahan penutupan sampai revisi baru ini terbit.
   */
  terbitkanRevisi(
    orderId: string,
    data: { truk: string; plat: string; supir: string; jumlahKoli: number },
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('terbitkanRevisi', { orderId, ...data }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },
  batalDokumen(orderId: string, alasan: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('batalDokumen', { orderId, alasan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  bukaGembok(orderId: string, ke: string, alasan: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('bukaGembok', { orderId, ke, alasan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },

  // ── fase 2: keberangkatan ────────────────────────────────────────────
  //
  // `dataUrl` adalah foto yang SUDAH dikompresi di perangkat (lihat
  // lib/kompres-foto.ts). Batas 400 KB berlaku pada dataUrl yang sudah base64,
  // jadi jangan mengirim gambar mentah dari kamera.
  unggahFoto(orderId: string, jenis: string, dataUrl: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('unggahFoto', { orderId, jenis, dataUrl }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },

  // Foto bukti untuk SATU baris pemeriksaan. Dipakai saat hasilnya
  // SALAH_BARANG, yang memang mewajibkan foto barang yang benar-benar ada.
  // Mengembalikan `fotoKey` yang lalu dikirim bersama hasil pemeriksaan.
  unggahFotoBaris(orderId: string, orderItemId: number, dataUrl: string): Promise<ApiResult> {
    return callApi('unggahFotoBaris', { orderId, orderItemId, dataUrl }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },
  berangkat(
    orderId: string,
    data: { truk: string; plat: string; supir: string; jumlahKoli: number },
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('berangkat', { orderId, ...data }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },

  // ── fase 2: penerimaan cabang (token QR) ─────────────────────────────
  //
  // Cabang hanya memegang token dari QR, bukan orderId. Karena itu keempat
  // metode di bawah mengirim token QR, dan Worker memetakannya ke
  // /pengiriman/terima/:token.
  //
  // NAMA FIELD: `tokenTerima`, BUKAN `token`.
  //
  // `token` sudah dipakai untuk token SESI oleh attachToken() di bawah. Selama
  // token QR memakai nama yang sama, attachToken menimpanya dan yang sampai ke
  // Worker selalu token sesi - akibatnya halaman /terima/:token SELALU menjawab
  // "Kode penerimaan tidak dikenal", dan tidak ada penerimaan yang pernah bisa
  // dicatat. Satu nama untuk dua makna adalah akar cacatnya, jadi nama fieldnya
  // yang dipisahkan - bukan urutan penulisannya yang diakali.
  terimaDetail(tokenTerima: string): Promise<ApiResult> {
    return callApi('terimaDetail', { tokenTerima }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  unggahTtd(tokenTerima: string, peran: string, nama: string, dataUrl: string): Promise<ApiResult> {
    return callApi('unggahTtd', { tokenTerima, peran, nama, dataUrl }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },

  // Foto barang salah kirim, diunggah cabang lewat token karena cabang tidak
  // memegang orderId.
  unggahFotoBarisToken(tokenTerima: string, orderItemId: number, dataUrl: string): Promise<ApiResult> {
    return callApi('unggahFotoBarisToken', { tokenTerima, orderItemId, dataUrl }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },
  terima(tokenTerima: string, baris: unknown[]): Promise<ApiResult> {
    return callApi('terima', { tokenTerima, baris }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },

  /**
   * Terbitkan ulang SATU lembar surat jalan.
   *
   * Dipakai untuk tiga keadaan yang sama-sama TIDAK memindahkan status:
   * dokumen direvisi karena temuan checker, salah cetak sesudah terbit, dan
   * order yang dibuka kembali. Kertas lain tetap berlaku - hanya lembar yang
   * disebut yang diganti (Opsi A2).
   *
   * Data truk opsional: kalau dikirim, server memvalidasinya; kalau tidak,
   * baris `pengiriman` tidak disentuh sama sekali.
   */
  terbitkanLembar(
    orderId: string,
    data: {
      lembarId: number;
      truk?: string;
      plat?: string;
      supir?: string;
      jumlahKoli?: number;
    },
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('terbitkanLembar', { orderId, ...data }, {
      dedupe: false,
      cache: false,
      timeout: 45000,
    });
  },
  /**
   * Tandai satu lembar surat jalan HILANG sesudah berangkat.
   *
   * Lembar yang hilang tidak boleh diam-diam dianggap diterima: barangnya tidak
   * pernah sampai, jadi pemeriksaannya ditulis sebagai temuan agar order tidak
   * bisa ditutup sebelum admin memutuskan.
   */
  tandaiLembarHilang(orderId: string, lembarId: number, alasan: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('tandaiLembarHilang', { orderId, lembarId, alasan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  /**
   * Terbitkan ulang QR penerimaan untuk SATU lembar (atau semua lembar bila
   * `lembarId` tidak disebut).
   *
   * Hanya admin. Dipakai ketika QR di surat jalan hilang atau kedaluwarsa
   * (masa berlakunya 72 jam): tanpa ini, order yang sudah SHIPPED tidak bisa
   * diterima cabang dan menggantung selamanya.
   */
  pulihkanQr(orderId: string, lembarId?: number): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('pulihkanQr', lembarId === undefined ? { orderId } : { orderId, lembarId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },

  // ── fase 5: keputusan selisih, koreksi stok, buka kembali ────────────
  //
  // Semua aksi di bawah mengubah status atau uang, jadi cache pengiriman
  // dibersihkan lebih dulu: daftar dan detail yang masih memuat status lama
  // akan membuat admin menekan tombol yang sama dua kali.
  putuskanSelisih(orderId: string, cekId: number, keputusan: string, alasan: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('putuskanSelisih', { orderId, cekId, keputusan, alasan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  koreksiStok(orderId: string, baris: unknown[]): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('koreksiStok', { orderId, baris }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  putuskanKoreksiStok(
    orderId: string,
    koreksiId: number,
    setuju: boolean,
    catatan: string,
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('putuskanKoreksiStok', { orderId, koreksiId, setuju, catatan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  selesaikan(orderId: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('selesaikanPengiriman', { orderId }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  bukaKembali(orderId: string, alasan: string, fotoKey?: string): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('bukaKembali', { orderId, alasan, fotoKey }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  putuskanBukaKembali(
    orderId: string,
    pengajuanId: number,
    setuju: boolean,
    catatan: string,
  ): Promise<ApiResult> {
    bersihkanCachePengiriman();
    return callApi('putuskanBukaKembali', { orderId, pengajuanId, setuju, catatan }, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
};

// ── dashboard ──────────────────────────────────────────────────────────
//
// Satu panggilan untuk enam tab. `cache: false` disengaja: angka dashboard
// adalah pekerjaan hari ini, dan angka kemarin yang tersimpan di cache akan
// membuat admin mengira tidak ada yang perlu dikerjakan.
export interface PreferensiDashboardApi {
  tabPembuka: string;
  urutanTab: string[];
  tabTersembunyi: string[];
  semuaTab: string[];
  tabWajib: string[];
  tampil: string[];
}

export const dashboard = {
  ringkasan(): Promise<ApiResult> {
    return callApi('ringkasanDashboard', {}, { dedupe: false, cache: false, timeout: 30000 });
  },
  preferensi(): Promise<ApiResult> {
    return callApi('getPreferensiDashboard', {}, { dedupe: false, cache: false, timeout: 30000 });
  },
  simpanPreferensi(data: {
    tabPembuka: string;
    urutanTab: string[];
    tabTersembunyi: string[];
  }): Promise<ApiResult> {
    return callApi('simpanPreferensiDashboard', data, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
};

// ── rekap dan arsip ────────────────────────────────────────────────────
// ── preferensi tampilan daftar ──────────────────────────────────────────
//
// Disimpan di server, bukan `localStorage`: yang diatur di sini adalah tombol
// aksi mana yang TAMPIL, dan server wajib bisa menolak nilai yang berbahaya
// (mis. menyembunyikan `putuskan`). Preferensi juga harus ikut dari ponsel ke
// desktop.
//
// `cache: false` disengaja: preferensi yang dibaca dari cache setelah disimpan
// akan menampilkan nilai LAMA, dan pengguna mengira simpanannya gagal.
export const tampilan = {
  preferensi(): Promise<ApiResult> {
    return callApi('getPreferensiTampilan', {}, { dedupe: false, cache: false, timeout: 30000 });
  },
  simpanPreferensi(data: {
    mode: string;
    urut: string;
    arah: string;
    aksiTersembunyi: string[];
    aksiUrutan: string[];
    filterCabang: string[];
  }): Promise<ApiResult> {
    return callApi('simpanPreferensiTampilan', data, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
};

export const rekap = {
  susun(jenis: string, dari: string, sampai: string, cabang?: string): Promise<ApiResult> {
    return callApi('getRekap', { jenis, dari, sampai, cabang }, {
      dedupe: false,
      cache: false,
      timeout: 60000,
    });
  },
  arsipkan(
    jenis: string,
    dari: string,
    sampai: string,
    format: 'XLSX' | 'PDF',
    cabang?: string,
  ): Promise<ApiResult> {
    return callApi('arsipkanRekap', { jenis, dari, sampai, format, cabang }, {
      dedupe: false,
      cache: false,
      timeout: 120000,
    });
  },
  daftarArsip(jenis?: string): Promise<ApiResult> {
    return callApi('getArsipRekap', jenis ? { jenis } : {}, {
      dedupe: false,
      cache: false,
      timeout: 30000,
    });
  },
  // Mengembalikan base64; web yang menyusun blob dan memicu unduhan.
  unduh(id: number): Promise<ApiResult> {
    return callApi('unduhRekap', { id }, { dedupe: false, cache: false, timeout: 120000 });
  },
};

// ── label barcode ──────────────────────────────────────────────────────
//
// `cache: false` disengaja: setelah menandai "sudah dicetak", daftar yang
// tersimpan di cache akan menampilkan barang yang sama seolah belum dicetak,
// dan petugas mencetaknya dua kali.
export const label = {
  daftar(q: string, hanyaBelum: boolean): Promise<ApiResult> {
    return callApi(
      'getLabel',
      { q, hanyaBelum: hanyaBelum ? '1' : '' },
      { dedupe: false, cache: false, timeout: 30000 },
    );
  },
  tandai(kode: string[]): Promise<ApiResult> {
    return callApi('tandaiLabel', { kode }, { dedupe: false, cache: false, timeout: 30000 });
  },
};

// Scan foto form order → baris item (OCR via Worker + Workers AI).
export const scan = {
  orderForm(gambar: string): Promise<ApiResult> {
    return callApi('scanOrderItems', { gambar }, {
      dedupe: false,
      cache: false,
      timeout: 180000,
      maxRetries: 0,
    });
  },
};

export const storeTakes = {
  getAll(options: CallOptions = {}): Promise<ApiResult> {
    return callApi('getStoreTakes', {}, {
      cache: options.cache !== false,
      cacheTtl: 30 * 1000,
      timeout: 45000,
    });
  },
  getAllFast(onFresh?: (r: ApiResult) => void): Promise<ApiResult> {
    return callApiStale('getStoreTakes', {}, {
      ttl: 30 * 1000,
      maxAge: 24 * 60 * 60 * 1000,
      onFresh,
      timeout: 45000,
    });
  },
  submit(data: Record<string, unknown>): Promise<ApiResult> {
    clearCache('getStoreTakes');
    clearLSCache('getStoreTakes');
    return callApi('submitStoreTake', data, { dedupe: false, timeout: 60000 });
  },
  refresh(): Promise<ApiResult> {
    clearCache('getStoreTakes');
    clearLSCache('getStoreTakes');
    return storeTakes.getAll({ cache: false });
  },
};

// ─────────────────────────────────────────────────────────────────────────
// LOAD ALL (parallel)
// ─────────────────────────────────────────────────────────────────────────

export async function loadAll(options: { cache?: boolean } = {}): Promise<{
  orders: unknown[];
  katalog: unknown[];
  errors: unknown[];
}> {
  const useCache = options.cache !== undefined ? options.cache : true;
  const results = await Promise.allSettled([
    orders.getAll({ cache: useCache }),
    katalog.getAll({ cache: useCache }),
  ]);

  const ordersRes = results[0];
  const katalogRes = results[1];

  return {
    orders:
      ordersRes.status === 'fulfilled' && ordersRes.value.status === 'ok'
        ? (ordersRes.value.data as unknown[])
        : [],
    katalog:
      katalogRes.status === 'fulfilled' && katalogRes.value.status === 'ok'
        ? (katalogRes.value.data as unknown[])
        : [],
    errors: [
      ordersRes.status === 'rejected' ? ordersRes.reason : null,
      katalogRes.status === 'rejected' ? katalogRes.reason : null,
    ].filter(Boolean),
  };
}
