// Menyuntikkan versi build ke sw.js saat `npm run build`.
//
// Tanpa ini, APP_VERSION di sw.js adalah teks statis yang harus diubah manual —
// mudah terlupa, dan akibatnya Service Worker terus menyajikan cache lama
// sehingga pengguna tidak pernah menerima versi baru aplikasi.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const SW = 'sw.js';

function hashDir(dir) {
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (!full.endsWith(SW)) h.update(name).update(readFileSync(full));
    }
  };
  walk(dir);
  return h.digest('hex').slice(0, 12);
}

const version = `v${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${hashDir(DIST)}`;
const src = readFileSync(SW, 'utf8');
if (!src.includes("'__BUILD_VERSION__'")) {
  console.warn('[build-sw] penanda __BUILD_VERSION__ tidak ditemukan — sw.js tidak diubah');
} else {
  writeFileSync(join(DIST, SW), src.replace("'__BUILD_VERSION__'", `'${version}'`), 'utf8');
  console.log('[build-sw] versi service worker:', version);
}
