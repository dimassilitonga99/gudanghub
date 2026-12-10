// Pengaturan tampilan dashboard: tab pembuka, urutan, dan tab yang disembunyikan.
//
// Tab "Perlu Tindakan" tidak disediakan tombol sembunyikan sama sekali di sini.
// Server tetap menolaknya kalau dikirim lewat API langsung, tetapi menghilangkan
// tombolnya membuat admin tidak mencoba sesuatu yang pasti ditolak.
import { useEffect, useState } from 'react';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import { TAB_DASHBOARD, type PreferensiDashboard } from './preferensi';

export function PengaturanTab({
  preferensi,
  onSimpan,
  onTutup,
  menyimpan,
}: {
  preferensi: PreferensiDashboard;
  onSimpan: (nilai: {
    tabPembuka: string;
    urutanTab: string[];
    tabTersembunyi: string[];
  }) => void;
  onTutup: () => void;
  menyimpan: boolean;
}) {
  const [urutan, setUrutan] = useState<string[]>([]);
  const [tersembunyi, setTersembunyi] = useState<string[]>([]);
  const [pembuka, setPembuka] = useState('');

  // Efek ini menyelaraskan isian dialog dengan preferensi server. Ia HARUS
  // bergantung pada ISI, bukan identitas objek `preferensi`.
  //
  // `preferensi` berasal dari `preferensiTampil(...)` yang selalu membangun
  // objek literal baru setiap render, dan `ringkasan` berganti identitas pada
  // SETIAP respons (server mengembalikan hasil JSON.parse). Kalau efek bergantung
  // pada identitas, ia berjalan pada setiap penyegaran latar - termasuk
  // `visibilitychange` saat admin berpindah jendela untuk menimbang urutan tab.
  // Akibatnya seluruh suntingan yang belum disimpan dikembalikan ke nilai server
  // tanpa pemberitahuan, lalu ia menekan Simpan dan menyimpan urutan lama.
  const kunciPref = JSON.stringify([
    String(preferensi?.tabPembuka ?? ''),
    Array.isArray(preferensi?.urutanTab) ? preferensi.urutanTab : [],
    Array.isArray(preferensi?.tabTersembunyi) ? preferensi.tabTersembunyi : [],
  ]);
  useEffect(() => {
    const disebut = Array.isArray(preferensi?.urutanTab) ? preferensi.urutanTab : [];
    const sisa = TAB_DASHBOARD.map((t) => t.id).filter((id) => !disebut.includes(id));
    setUrutan([...disebut.filter((id) => TAB_DASHBOARD.some((t) => t.id === id)), ...sisa]);
    setTersembunyi(Array.isArray(preferensi?.tabTersembunyi) ? [...preferensi.tabTersembunyi] : []);
    setPembuka(String(preferensi?.tabPembuka || ''));
    // `kunciPref` adalah ringkasan ISI dari ketiga nilai di atas; memakai
    // `preferensi` langsung akan menjalankan efek pada setiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciPref]);

  const geser = (idx: number, arah: -1 | 1) => {
    const target = idx + arah;
    if (target < 0 || target >= urutan.length) return;
    const salinan = [...urutan];
    [salinan[idx], salinan[target]] = [salinan[target], salinan[idx]];
    setUrutan(salinan);
  };

  const alihkan = (id: string) => {
    setTersembunyi((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-muted/30 p-3">
        <p className="text-[11px] leading-snug text-muted-foreground">
          Pengaturan ini tersimpan di akun Anda, bukan di perangkat ini. Tab{' '}
          <span className="font-medium text-foreground">Perlu Tindakan</span> selalu tampil: di
          sanalah pekerjaan yang menunggu keputusan admin ditampilkan.
        </p>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-semibold">Urutan tab</h3>
        <div className="divide-y rounded-xl border">
          {urutan.map((id, idx) => {
            const tab = TAB_DASHBOARD.find((t) => t.id === id);
            if (!tab) return null;
            const wajib = Boolean(tab.wajib);
            const sembunyi = tersembunyi.includes(id);
            return (
              <div key={id} data-tab-urutan={id} className="flex items-center gap-2 p-2">
                <span className="w-4 text-center text-[10px] tabular-nums text-muted-foreground">
                  {idx + 1}
                </span>
                <span
                  className={cn(
                    'flex-1 text-xs',
                    sembunyi && 'text-muted-foreground line-through',
                  )}
                >
                  {tab.label}
                  {wajib ? (
                    <span className="ml-1.5 text-[10px] text-muted-foreground">(selalu tampil)</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => geser(idx, -1)}
                  disabled={idx === 0}
                  className="rounded p-1 text-muted-foreground disabled:opacity-30"
                  aria-label={'Naikkan ' + tab.label}
                >
                  <Icon name="arrow-left" size={12} className="-rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => geser(idx, 1)}
                  disabled={idx === urutan.length - 1}
                  className="rounded p-1 text-muted-foreground disabled:opacity-30"
                  aria-label={'Turunkan ' + tab.label}
                >
                  <Icon name="arrow-left" size={12} className="rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => alihkan(id)}
                  disabled={wajib}
                  className={cn(
                    'rounded p-1',
                    wajib ? 'text-muted-foreground opacity-30' : 'text-muted-foreground',
                  )}
                  aria-label={sembunyi ? 'Tampilkan ' + tab.label : 'Sembunyikan ' + tab.label}
                >
                  <Icon name={sembunyi ? 'eye' : 'lock'} size={12} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-semibold">Tab yang dibuka pertama</h3>
        <div className="flex flex-wrap gap-1.5">
          {TAB_DASHBOARD.filter((t) => !tersembunyi.includes(t.id)).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setPembuka(t.id)}
              className={cn(
                'rounded-md border px-2 py-1 text-[11px]',
                pembuka === t.id
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onTutup} disabled={menyimpan}>
          Batal
        </Button>
        <Button
          size="sm"
          disabled={menyimpan}
          onClick={() => onSimpan({ tabPembuka: pembuka, urutanTab: urutan, tabTersembunyi: tersembunyi })}
        >
          {menyimpan ? 'Menyimpan...' : 'Simpan pengaturan'}
        </Button>
      </div>
    </div>
  );
}
