import { Icon } from '../components/ui/icon';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { toastError, toastSuccess } from '@/lib/toast';

import { useAuth } from '@/context/AuthContext';
import { APP, ROUTES } from '@/lib/config';
import { useCabangMap } from '@/lib/cabang-store';
import { isStandalone } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { useDialog } from '@/lib/dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { clearAllDataCache, clearPending, callApi } from '@/lib/api';

const PREFS_KEY = 'gudanghub_prefs';

// Key data lokal milik aplikasi. Sesi & token SENGAJA tidak termasuk: "Hapus
// cache" tidak boleh sama dengan logout.
const APP_DATA_KEYS = [
  PREFS_KEY,
  'gudanghub_picker_data',
  'gudanghub_notif_read',
  'gudanghub_install_dismissed',
  'gudanghub_login_cache',
];

function removeAppLocalKeys(): void {
  try {
    for (const k of APP_DATA_KEYS) localStorage.removeItem(k);
    // Keranjang per akun: kuncinya gudanghub_cart_<username>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('gudanghub_cart_'))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

const DEFAULT_PREFS = {
  darkMode: true,
  browserNotif: false,
  soundNotif: false,
  autoRefresh: true,
};

type Prefs = typeof DEFAULT_PREFS;

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* storage penuh */
  }
}

function playTestSound() {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1108, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    /* audio tidak tersedia */
  }
}

export default function Settings() {
  const { session } = useAuth();
  const cabangMap = useCabangMap();
  const { confirm, dialog } = useDialog();
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [storageUsed, setStorageUsed] = useState('-');
  const [pwaStatus, setPwaStatus] = useState('-');
  const [browserInfo, setBrowserInfo] = useState('Unknown');
  const [sweeping, setSweeping] = useState(false);

  useEffect(() => {
    try {
      let total = 0;
      for (const key in localStorage) {
        if (Object.prototype.hasOwnProperty.call(localStorage, key)) {
          total += ((localStorage.getItem(key) || '').length + key.length) * 2;
        }
      }
      setStorageUsed((total / 1024).toFixed(1) + ' KB');
    } catch {
      setStorageUsed('N/A');
    }

    const isPwa = isStandalone();
    const swSupported = 'serviceWorker' in navigator;
    setPwaStatus(isPwa ? 'Installed' : swSupported ? 'Ready' : 'Not Supported');

    const ua = navigator.userAgent;
    let browser = 'Unknown';
    if (/chrome/i.test(ua) && !/edg/i.test(ua)) browser = 'Chrome';
    else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';
    else if (/firefox/i.test(ua)) browser = 'Firefox';
    else if (/edg/i.test(ua)) browser = 'Edge';
    else if (/opera|opr/i.test(ua)) browser = 'Opera';
    setBrowserInfo(browser);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.darkMode);
  }, [prefs.darkMode]);

  const setPref = (key: keyof Prefs, value: boolean, toastMsg?: string) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    savePrefs(next);
    if (toastMsg) toastSuccess(toastMsg);
  };

  const handleBrowserNotif = async (checked: boolean) => {
    if (!checked) {
      setPref('browserNotif', false);
      return;
    }
    if (!('Notification' in window)) {
      toastError('Browser tidak mendukung notifikasi.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast.warning('Izin notifikasi ditolak oleh browser.');
        setPref('browserNotif', false);
        return;
      }
      setPref('browserNotif', true, 'Notifikasi browser aktif!');
      try {
        new Notification('GudangHub', {
          body: 'Notifikasi berhasil diaktifkan!',
          // Path harus menunjuk berkas yang BENAR-BENAR ada. Sebelumnya
          // 'icons/icon-192.png' (tanpa awalan '/') tidak pernah ada sehingga
          // notifikasi tampil tanpa ikon.
          icon: '/android-chrome-192x192.png',
          badge: '/favicon-32x32.png',
        });
      } catch {
        /* notifikasi tidak didukung */
      }
    } catch {
      setPref('browserNotif', false);
      toastError('Gagal mengaktifkan notifikasi.');
    }
  };

  const handleClearCache = async () => {
    const ok = await confirm({
      icon: 'trash',
      title: 'Hapus Cache Lokal?',
      message:
        'Semua data lokal akan dihapus:\n• Preferensi\n• Riwayat notifikasi\n• Cache API\n\nAnda TIDAK akan logout.',
      okText: 'Ya, Hapus',
      okVariant: 'destructive',
    });
    if (!ok) return;

    try {
      // HANYA key milik aplikasi yang dihapus. `localStorage.clear()` dulu ikut
      // membuang refresh token (gudanghub_session_refresh) sehingga pengguna
      // ter-logout pada reload berikutnya, padahal dialog menjanjikan sebaliknya.
      clearAllDataCache();
      clearPending();
      removeAppLocalKeys();
      toastSuccess('Cache lokal berhasil dihapus.');
      setTimeout(() => window.location.reload(), 1000);
    } catch {
      toastError('Gagal menghapus cache.');
    }
  };

  const handleResetPrefs = async () => {
    const ok = await confirm({
      icon: 'refresh',
      title: 'Reset ke Default?',
      message: 'Semua preferensi akan dikembalikan ke pengaturan default.',
      okText: 'Ya, Reset',
    });
    if (!ok) return;
    setPrefs({ ...DEFAULT_PREFS });
    savePrefs({ ...DEFAULT_PREFS });
    toastSuccess('Preferensi direset ke default.');
  };

  // Pemeriksa & pembersih gambar yatim di R2. Tanpa ini, berkas yang gagal
  // ditautkan ke barang (mis. simpan gagal di versi lama) menumpuk selamanya
  // dan tetap ditagihkan. Dua langkah supaya tidak ada penghapusan buta:
  // periksa dulu (dryRun), baru bersihkan setelah admin melihat jumlahnya.
  const handleSweepImages = async () => {
    setSweeping(true);
    try {
      const cek = await callApi('sweepOrphanImages', { dryRun: true }, { cache: false, timeout: 60000 });
      if (cek.status !== 'ok') {
        toastError(String(cek.message || 'Gagal memeriksa gambar.'));
        return;
      }
      const info = (cek.data ?? {}) as { yatim?: number; dirujuk?: number };
      const jumlah = Number(info.yatim) || 0;
      if (jumlah === 0) {
        toastSuccess('Tidak ada gambar yatim. Penyimpanan gambar sudah bersih.');
        return;
      }
      const ok = await confirm({
        icon: 'broom',
        title: 'Hapus Gambar Yatim?',
        message:
          `${jumlah} gambar tidak dipakai barang mana pun ` +
          `(dari ${Number(info.dirujuk) || 0} gambar yang dipakai).\n\n` +
          'Gambar berumur kurang dari 1 jam tidak akan disentuh. ' +
          'Maksimum 200 berkas dihapus per pembersihan.',
        okText: 'Ya, Bersihkan',
        okVariant: 'destructive',
      });
      if (!ok) return;
      const hapus = await callApi(
        'sweepOrphanImages',
        { dryRun: false, maxDelete: 200 },
        { cache: false, timeout: 120000 },
      );
      if (hapus.status !== 'ok') {
        toastError(String(hapus.message || 'Gagal membersihkan gambar.'));
        return;
      }
      toastSuccess(String(hapus.message || 'Pembersihan selesai.'));
    } catch (e) {
      toastError('Gagal memeriksa gambar: ' + (e as Error).message);
    } finally {
      setSweeping(false);
    }
  };

  const navigate = useNavigate();
  const isAdmin = session?.role === 'admin';

  const prefRow = (label: string, help: string, icon: React.ReactNode, checked: boolean, onToggle: (v: boolean) => void) => (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-muted-foreground">{icon}</span>
        <div>
          <div className="text-sm font-medium">{label}</div>
          <div className="text-xs text-muted-foreground">{help}</div>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onToggle} />
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="font-display text-2xl font-bold">Pengaturan</h1>

      {/* Preferensi */}
      <Card className="divide-y divide-border px-5">
        {prefRow(
          'Mode Gelap',
          'Gunakan tema gelap di seluruh aplikasi',
          <Icon name="moon" size={16} />,
          prefs.darkMode,
          (v) => setPref('darkMode', v, `Mode ${v ? 'gelap' : 'terang'} diaktifkan.`),
        )}
        {prefRow(
          'Notifikasi Browser',
          'Tampilkan notifikasi sistem saat ada order baru',
          <Icon name="smartphone" size={16} />,
          prefs.browserNotif,
          (v) => void handleBrowserNotif(v),
        )}
        {prefRow(
          'Suara Notifikasi',
          'Bunyi saat ada notifikasi baru',
          <Icon name="triangle-warning" size={16} />,
          prefs.soundNotif,
          (v) => {
            setPref('soundNotif', v);
            if (v) {
              playTestSound();
              toastSuccess('Suara notifikasi aktif.');
            }
          },
        )}
        {prefRow(
          'Auto Refresh Dashboard',
          'Refresh data otomatis setiap 1 menit',
          <Icon name="refresh" size={16} />,
          prefs.autoRefresh,
          (v) => {
            setPref('autoRefresh', v);
            toast.info(v ? 'Auto-refresh aktif (setiap 1 menit)' : 'Auto-refresh dimatikan');
          },
        )}
      </Card>

      {/* Kelola User (admin) */}
      {isAdmin && (
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon name="users" size={22} />
            </span>
            <div>
              <h2 className="font-display text-base font-bold">Kelola User</h2>
              <p className="text-xs text-muted-foreground">Tambah, ubah, nonaktifkan, dan reset password akun</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => navigate(ROUTES.users)}>
            <Icon name="users" size={16} />
            <span className="ml-2">Buka Kelola User</span>
          </Button>
        </Card>
      )}

      {/* Daftar Cabang */}
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon name="shop" size={22} />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Daftar Cabang</h2>
            <p className="text-xs text-muted-foreground">Cabang aktif di sistem</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(cabangMap).map(([id, info]) => (
            <div key={id} className="rounded-lg border border-border bg-muted/20 p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon name="shop" size={20} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{info.nama}</div>
                  <div className="text-xs text-muted-foreground">
                    {id} · PIC: {info.pic}
                  </div>
                </div>
              </div>
              <div className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <Icon name="phone-call" size={12} />
                  <b className="font-medium">{info.telepon || '-'}</b>
                </div>
                <div className="flex items-center gap-1.5">
                  <Icon name="map-marker" size={12} />
                  {info.alamat || '-'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Informasi Sistem */}
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon name="info" size={22} />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Informasi Sistem</h2>
            <p className="text-xs text-muted-foreground">Detail teknis aplikasi</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { label: 'App Version', value: `v${APP.version}`, icon: <Icon name="tags" size={12} />, accent: true },
            { label: 'Backend', value: 'Cloudflare Worker + Vercel', icon: <Icon name="database" size={12} /> },
            { label: 'Timezone', value: 'Asia/Makassar', icon: <Icon name="globe" size={12} /> },
            { label: 'Storage Used', value: storageUsed, icon: <Icon name="database" size={12} /> },
            { label: 'PWA Status', value: pwaStatus, icon: <Icon name="smartphone" size={12} />, green: pwaStatus === 'Installed' },
            { label: 'Browser', value: browserInfo, icon: <Icon name="dashboard-monitor" size={12} /> },
          ].map((tile) => (
            <div key={tile.label} className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {tile.icon}
                {tile.label}
              </div>
              <div className={tile.accent ? 'mt-1 text-sm font-bold text-primary' : tile.green ? 'mt-1 text-sm font-bold text-success' : 'mt-1 text-sm font-bold'}>
                {tile.value}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Danger Zone */}
      <Card className="border-danger/30 p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-danger/10 text-danger">
            <Icon name="triangle-warning" size={22} />
          </span>
          <div>
            <h2 className="font-display text-base font-bold text-danger">Danger Zone</h2>
            <p className="text-xs text-muted-foreground">Aksi yang bersifat destruktif — hati-hati!</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Icon name="trash" size={16} />
                Hapus Cache Lokal
              </div>
              <div className="text-xs text-muted-foreground">
                Hapus semua data yang tersimpan di browser (setting, notifikasi dibaca, dll)
              </div>
            </div>
            <Button variant="destructive" size="sm" onClick={() => void handleClearCache()}>
              <Icon name="trash" size={16} />
              Hapus
            </Button>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Icon name="refresh" size={16} />
                Reset Preferensi
              </div>
              <div className="text-xs text-muted-foreground">Kembalikan semua setting ke default</div>
            </div>
            <Button variant="destructive" size="sm" onClick={() => void handleResetPrefs()}>
              <Icon name="refresh" size={16} />
              Reset
            </Button>
          </div>
          {session?.role === 'admin' && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Icon name="broom" size={16} />
                  Bersihkan Gambar Yatim
                </div>
                <div className="text-xs text-muted-foreground">
                  Hapus foto barang di penyimpanan yang sudah tidak dipakai barang mana pun.
                  Diperiksa dulu sebelum menghapus.
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleSweepImages()}
                disabled={sweeping}
              >
                <Icon name="broom" size={16} />
                {sweeping ? 'Memeriksa…' : 'Periksa'}
              </Button>
            </div>
          )}
        </div>
      </Card>

      {dialog}
    </div>
  );
}