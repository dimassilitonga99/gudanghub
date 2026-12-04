// Menjalankan tes logika murni dari modul TypeScript (src/lib/*.ts) tanpa browser.
//
// Modul di-bundle dulu dengan esbuild (sudah ada sebagai dependensi Vite) ke ESM
// sementara, lalu diimpor oleh Node. Ini menguji kode yang benar-benar dipakai
// aplikasi, bukan salinan logika.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'ghub-test-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

export async function loadTsModule(entry, outName = 'mod.mjs') {
  const outfile = join(dir, outName);
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
    // localStorage/`window` hanya disentuh di dalam fungsi; impor aman.
    define: { 'process.env.NODE_ENV': '"test"' },
  });
  return import(pathToFileURL(outfile).href);
}
