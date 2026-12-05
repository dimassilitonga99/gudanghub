import { SESSION, ROUTES, getHomeRoute as getHomeRouteFromConfig, type Role } from './config';

export interface SessionData {
  username: string;
  nama: string;
  role: Role;
  idCabang: string | null;
  token: string | null;
  refreshToken: string | null;
  loginAt: string;
  expires: string;
}

export function getSession(): SessionData | null {
  try {
    const raw = sessionStorage.getItem(SESSION.key);
    if (!raw) return null;
    const session = JSON.parse(raw) as SessionData;
    
    // Load refresh token from localStorage if not in session
    if (!session.refreshToken) {
      const refreshToken = localStorage.getItem(SESSION.key + '_refresh');
      if (refreshToken) {
        session.refreshToken = refreshToken;
      }
    }
    
    return session;
  } catch {
    return null;
  }
}

export function setSession(
  user: { username?: string; nama?: string; role?: string; idCabang?: string | null },
  token: string | null = null,
  refreshToken: string | null = null,
): SessionData | null {
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION.durationHours * 60 * 60 * 1000);

  const sessionData: SessionData = {
    username: String(user.username || '').toLowerCase(),
    nama: String(user.nama || ''),
    role: String(user.role || '').toLowerCase() as Role,
    idCabang: user.idCabang ? String(user.idCabang).toUpperCase() : null,
    token: token || null,
    refreshToken: refreshToken || null,
    loginAt: now.toISOString(),
    expires: expires.toISOString(),
  };

  try {
    sessionStorage.setItem(SESSION.key, JSON.stringify(sessionData));
    
    // Store refresh token in localStorage for persistence across sessions
    if (refreshToken) {
      localStorage.setItem(SESSION.key + '_refresh', refreshToken);
    }
    
    return sessionData;
  } catch {
    return null;
  }
}

export function clearSession(): boolean {
  try {
    sessionStorage.removeItem(SESSION.key);
    localStorage.removeItem(SESSION.key + '_refresh');
    return true;
  } catch {
    return false;
  }
}

/**
 * Perpanjang masa berlaku sesi setelah aktivitas sah (sliding expiry).
 *
 * Sesi 8 jam yang kaku membuat pengguna di tengah shift tiba-tiba ter-logout
 * saat menyimpan order. Selama aplikasi dipakai, sesi ikut bergerak maju.
 * Tidak menulis apa pun bila sesi sudah tidak valid (jangan menghidupkan
 * kembali sesi yang sudah mati).
 */
export function touchSession(): void {
  try {
    const raw = sessionStorage.getItem(SESSION.key);
    if (!raw) return;
    const s = JSON.parse(raw) as SessionData;
    if (!s || !s.expires) return;
    if (!['admin', 'cabang', 'picker'].includes(String(s.role || ''))) return;
    if (new Date(s.expires).getTime() <= Date.now()) return;
    const next = new Date(Date.now() + SESSION.durationHours * 60 * 60 * 1000);
    // Tulis paling sering sekali per menit agar tidak membanjiri storage.
    if (next.getTime() - new Date(s.expires).getTime() < 60 * 1000) return;
    sessionStorage.setItem(SESSION.key, JSON.stringify({ ...s, expires: next.toISOString() }));
  } catch {
    /* ignore */
  }
}

export function isSessionValid(currentSession: SessionData | null = null): boolean {
  const s = currentSession || getSession();
  if (!s || !s.expires) return false;
  if (!['admin', 'cabang', 'picker'].includes(s.role)) return false;
  try {
    return new Date(s.expires) > new Date();
  } catch {
    return false;
  }
}

export function isAdmin(currentSession: SessionData | null = null): boolean {
  const s = currentSession || getSession();
  return s?.role === 'admin';
}

export function isCabang(currentSession: SessionData | null = null): boolean {
  const s = currentSession || getSession();
  return s?.role === 'cabang';
}

export function isPicker(currentSession: SessionData | null = null): boolean {
  const s = currentSession || getSession();
  return s?.role === 'picker';
}

export function getSessionRemainingMinutes(): number {
  const s = getSession();
  if (!s || !s.expires) return 0;
  try {
    const diff = new Date(s.expires).getTime() - Date.now();
    return Math.max(0, Math.floor(diff / 60000));
  } catch {
    return 0;
  }
}

export function getLastUsername(): string {
  try {
    return localStorage.getItem(SESSION.lastUserKey) || '';
  } catch {
    return '';
  }
}

export function setLastUsername(username: string): boolean {
  try {
    if (username) {
      localStorage.setItem(SESSION.lastUserKey, String(username));
    } else {
      localStorage.removeItem(SESSION.lastUserKey);
    }
    return true;
  } catch {
    return false;
  }
}

export function getHomeRoute(role: string): string {
  return getHomeRouteFromConfig(role);
}

export function homeRouteForSession(s: SessionData | null): string {
  if (!s) return ROUTES.login;
  // Hanya `cabang` yang butuh parameter cabang di URL. Peran lain memakai satu
  // sumber kebenaran di config.ts. Dulu berkas ini menyalin logika peran
  // sendiri, dan `checker` terlewat sehingga diarahkan ke /order yang
  // menolaknya -> loop redirect.
  if (s.role === 'cabang') {
    return s.idCabang ? `${ROUTES.order}?cabang=${encodeURIComponent(s.idCabang)}` : ROUTES.order;
  }
  return getHomeRouteFromConfig(s.role);
}

export function logout(redirectAfter = true): void {
  clearSession();
  if (redirectAfter) {
    window.location.href = ROUTES.login;
  }
}

export function onSessionChange(callback: (s: SessionData | null) => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === SESSION.key) {
      callback(e.newValue ? (JSON.parse(e.newValue) as SessionData) : null);
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

export function watchSessionExpiry(onExpired: () => void, intervalMs = 60000): () => void {
  const check = () => {
    if (!isSessionValid()) {
      onExpired?.();
    }
  };
  const timer = setInterval(check, intervalMs);
  return () => clearInterval(timer);
}