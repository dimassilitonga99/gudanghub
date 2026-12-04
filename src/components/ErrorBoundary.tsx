import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Penangkap error render terakhir.
 *
 * Tanpa ini, satu error di satu halaman membuat SELURUH aplikasi menjadi layar
 * putih kosong tanpa jalan keluar selain menutup tab. Sekarang pengguna melihat
 * penyebabnya dan bisa memuat ulang tanpa kehilangan sesi (sesi ada di
 * sessionStorage/localStorage, bukan state React).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Simpan jejak singkat agar bisa diperiksa lewat konsol tanpa membuka
    // DevTools saat kejadian (berguna di perangkat kasir).
    try {
      console.error('[ErrorBoundary]', error.message, info.componentStack);
    } catch {
      /* ignore */
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
            <Icon name="triangle-warning" size={24} />
          </div>
          <h1 className="text-lg font-bold">Halaman gagal ditampilkan</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ada kesalahan tak terduga. Data Anda tidak hilang dan sesi login tetap aktif.
          </p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-md bg-muted/60 p-2 text-left text-[11px] leading-relaxed text-muted-foreground">
            {error.message || String(error)}
          </pre>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              onClick={() => window.location.reload()}
            >
              Muat ulang halaman
            </button>
            <button
              type="button"
              className="rounded-md border border-border px-4 py-2 text-sm font-semibold"
              onClick={() => {
                this.setState({ error: null });
                window.location.href = './';
              }}
            >
              Kembali ke beranda
            </button>
          </div>
        </div>
      </div>
    );
  }
}
