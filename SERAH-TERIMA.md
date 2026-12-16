# SERAH-TERIMA: GudangHub untuk agent Codex

Dokumen ini menggantikan konteks sesi OpenCode yang panjang. Semua yang
dibutuhkan untuk melanjutkan kerja ada di sini atau di berkas yang disebutnya.
Bahasa kerja: **Indonesia**.

## 1. Keadaan sekarang (2026-12-16)

Seluruh rantai pengiriman digital **sudah selesai, teruji, ter-commit,
ter-push, dan ter-deploy ke produksi**. Tidak ada pekerjaan setengah jadi dan
tidak ada perubahan belum-commit di ketiga repo.

| Repo | Path | Branch | Deploy |
|---|---|---|---|
| web | `C:\Users\kassa\gudanghub` | `main` | Cloudflare Pages `https://gudanghub.pages.dev` |
| API | `C:\Users\kassa\Documents\gudanghub-api` | `main` | Vercel `https://gudanghub-api-rosy.vercel.app/api` |
| Worker | `C:\Users\kassa\Documents\cf-workers\gudanghub-proxy` | `master` | `https://gudanghub-api-proxy.silitongadimas.workers.dev` |

JANGAN percaya nomor commit yang tertulis di dokumen mana pun (termasuk dokumen
ini) - nomor selalu basi. Selalu jalankan `git log --oneline -3` dan
`git status` di tiap repo untuk keadaan sebenarnya.

Keadaan per 2026-12-16: fitur surat jalan per lembar sudah ter-deploy, dan di
atasnya ada satu commit `docs:` berisi dokumen serah-terima ini yang **belum
di-push**. Migrasi `db/migrasi-fase4.sql` sudah diterapkan ke schema `public`
produksi.

**JEBAKAN**: `C:\Users\kassa\Documents\gudanghub` juga ada - direktori LAIN,
salah sasaran. Selalu pakai `C:\Users\kassa\gudanghub`.

## 2. Baca dulu, jangan turunkan ulang dari kode

| Sumber | Isi |
|---|---|
| `C:\Users\kassa\.agents\skills\gudanghub-knowledge\SKILL.md` | Peta proyek, rantai status, alur kerja, anti-pattern |
| `...\gudanghub-knowledge\REFERENCE.md` | Peran, rantai status sah, nama aksi, bentuk respons, berkas penting |
| `...\gudanghub-knowledge\JEBATAN.md` | 49+ cacat NYATA yang pernah terjadi + akar penyebab berulang |
| `docs\superpowers\specs\2026-12-12-surat-jalan-lembar-design.md` | Desain surat jalan per lembar (fitur terakhir) |
| `docs\superpowers\plans\2026-12-12-surat-jalan-lembar.md` | Rencana eksekusi 13 task (semua selesai) |
| `.superpowers\sdd\2026-12-12-surat-jalan-lembar\progress.md` | Catatan kerja terperinci sesi terakhir (ruling, cacat, perbaikan) |
| `AGENTS.md` (web) | Aturan kerja proyek: izin commit/push, base Vite, login, build |

Catatan memori: server `agentmemory` hanya hidup di mesin ini dan terikat ke
harness OpenCode. Salinan permanennya adalah ketiga berkas skill di atas plus
`.superpowers\sdd\...\progress.md` - baca itu, bukan memori MCP.

## 3. Rantai status (urutan MENGIKAT, tanpa skip)

```
PENDING -> STOCK_CHECK -> REVIEW -> APPROVED -> PREPARED -> ISSUED -> CHECKED
  -> SHIPPED -> RECEIVED | RECEIVED_ISSUE -> COMPLETED
Samping: REVISI_DOKUMEN, PROBLEM, PICKED (legacy, jangan ditulis), REJECTED (terminal)
```

Satu peristiwa bisnis = satu jalur tulis status. `PATCH /orders/:id/status`
menjawab **410 `LEWAT_RANTAI`**. Satu-satunya penulis di API:
`pindahkanStatus(sql, { order, ke, pengguna, konteksTambahan, lewatiGembok })`
di `src/routes/pengiriman.js` - ia juga pemanggil `periksaGembok`.

## 4. Fitur terakhir: surat jalan per lembar

- Satu order dipecah menjadi beberapa KERTAS surat jalan, maks **16 baris per
  kertas** (`MAKS_ITEM_LEMBAR`). Tiap kertas: nomor sendiri, QR sendiri,
  pemeriksaan sendiri, tanda tangan sendiri.
- Nomor urut GLOBAL lintas cabang, format `ELT 000187-1226`, reset per bulan
  (periode WITA), diambil sebagai blok lewat `INSERT ... ON CONFLICT DO UPDATE
  ... RETURNING` pada tabel `nomor_surat_jalan_urut`.
- Kode toko: CB001 `ELT`, CB002 `PM`, CB003 `TDM`, CB004 `KEF` (`cabang.kode_toko`).
- **No Transaksi = nomor surat jalan TANPA kode toko.** Diturunkan lewat
  `nomorTransaksiDari(nomorSj, kodeToko)` - jangan pernah dibaca dari kolom.
- Tabel utama: `pengiriman_surat_jalan` (`urutan` = identitas kertas,
  `revisi_ke` = berapa kali kertas itu terbit ulang, basis 0) +
  `pengiriman_surat_jalan_item`. Menggantikan `pengiriman_revisi` (sudah di-drop).
- `qr_token.lembar_id`, `pengiriman_cek.lembar_id`, `pengiriman_ttd.lembar_id`.
- Web hanya mencetak **surat jalan**; faktur dikeluarkan iPOS di komputer lain.

## 5. Aturan kerja (ringkas)

- **Commit langsung di `main`/`master` ketiga repo; PUSH/DEPLOY hanya setelah
  persetujuan eksplisit pengguna.** Jabarkan berkas, isi perubahan, dan pesan
  commit sebelum bertanya.
- Tidak boleh ada emoji di kode maupun teks UI (web). Emoji di email API dikecualikan.
- Jangan ubah `base` Vite - Cloudflare Pages menyajikan di root.
- Login wajib divalidasi ke server (timeout 30 detik, 2 attempt x 1 retry).
- Semua aksi UI harus optimistis/instan (verifikasi diam-diam, gulung balik bila
  server menolak), tanpa muat ulang halaman penuh.

## 6. Verifikasi (jalankan sebelum commit)

```powershell
# web
cd C:\Users\kassa\gudanghub
npx tsc --noEmit
npm test                 # 38 berkas .mjs, semua terdaftar di package.json
npm run build

# API (butuh env DATABASE_URL schema uji + JWT_SECRET)
cd C:\Users\kassa\Documents\gudanghub-api
node --test "test/*.test.mjs"
```

Tes DB API memakai schema Postgres `uji` di database yang sama dengan produksi:

```powershell
$env:DATABASE_URL = ((Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' }) -replace '^DATABASE_URL=', '') + '&options=-c%20search_path%3Duji'
$env:JWT_SECRET = (Get-Content .env | Where-Object { $_ -match '^JWT_SECRET=' }) -replace '^JWT_SECRET=', ''
```

`.env` API ber-BOM - buang `\uFEFF` sebelum membaca baris pertama.

## 7. Ruling penting yang wajib dibawa

- Tes hijau belum membuktikan penjaga bekerja: setiap penjaga penting diuji
  dengan MUTAN (ubah perilaku, pastikan tes yang disebut GAGAL, pulihkan).
- `assert.throws` wajib mencocokkan PESAN, bukan hanya "melempar".
- Nilai tak terbaca TIDAK BOLEH jatuh ke pernyataan definitif atau ke nilai
  "menguntungkan"; keputusan bercabang dipindah ke fungsi murni.
- Halaman wajib dirender di peramban sungguhan untuk wiring; tes murni/SSR tidak
  cukup. Jeda tetap (`waitForTimeout`) dilarang - tunggu KONDISI.
- Satu kunci cache = satu sumber kebenaran; daftar berkas tulisan tangan = cacat.
- Fixture tes harus menyerupai data nyata (ambil contoh dari produksi).
- Untuk memulihkan mutan pakai cadangan `.mutan-backup` + `Copy-Item`, JANGAN
  `git checkout -- <berkas>` (menghapus seluruh perubahan belum-commit).
- Jangan dua proses tes DB serentak pada schema `uji`; jangan tes DB API + `npm test`
  web penuh bersamaan (ETIMEDOUT Neon).

## 8. Jebakan lingkungan

- **Codex CLI di mesin ini TIDAK BISA memakai sandbox.** Windows 10 build 17763
  (`MXC availability: false`, `Windows sandbox selection: disabled`), akibatnya
  mode `read-only` MAUPUN `workspace-write` menolak SEMUA perintah shell
  ("blocked by policy") sehingga agent tidak bisa membaca berkas apa pun.
  Satu-satunya cara yang bekerja:
  `codex exec -C C:\Users\kassa\gudanghub --add-dir C:\Users\kassa\Documents\gudanghub-api --add-dir C:\Users\kassa\Documents\cf-workers\gudanghub-proxy --dangerously-bypass-approvals-and-sandbox "<prompt>"`.
  Karena itu aturan izin commit/push di AGENTS.md WAJIB dipatuhi manual - tidak
  ada sandbox yang menahan agent.
- Tiga repo berada di tiga direktori berbeda. Codex hanya menganggap SATU
  direktori sebagai workspace; dua lainnya wajib lewat `--add-dir` atau agent
  tidak bisa menulis ke sana.
- Shell hanya PowerShell (tidak ada bash). Jangan memipa proses panjang lewat
  `Select-Object`; jangan pakai `node -e` (backtick/kutip merusak perintah) -
  tulis berkas skrip.
- `git commit -m` dengan tanda kutip bermasalah - pakai `git commit -F <berkas>`.
- Jangan `git add -A` saat harness berjalan - `git add` per berkas.
- Deploy Vercel WAJIB `npx vercel deploy --prod --yes --scope gudang-hub-production`
  (tanpa `--scope` dijawab "Not authorized"). Auth di
  `%APPDATA%\com.vercel.cli\Data\auth.json`.
- Deploy API pernah MACET di "Building…" tanpa galat; matikan proses CLI yang
  menggantung lalu deploy ulang.
- Deploy web: push ke `main` sudah memicu Cloudflare Pages otomatis.
- Deploy Worker: `npx wrangler deploy` di repo worker.
- Setelah deploy web, unregister service worker + hapus cache sebelum
  memverifikasi UI.
- `core.autocrlf=true`: peringatan "LF will be replaced by CRLF" normal.
- Jangan menulis berkas ber-UTF-8 lewat `[System.IO.File]::WriteAllLines` -
  merusak isi. Pakai tool edit/write atau Node `fs.writeFileSync(p, isi, 'utf8')`.

## 9. Kontrak data produksi yang sudah diverifikasi

- `GET /pengiriman?bentuk=lengkap` -> `{ data: { pengiriman: [...] } }`, semua baris
  punya `nomorSjSemua` (larik), `jumlahLembar`, `temuanChecker`; TANPA `nomorFaktur`.
  Satu baris per order (subquery per angka, bukan join yang menggandakan).
- `GET /pengiriman/:orderId` -> kunci `order, item, laporan, pengiriman, lembar,
  lembarAktif, cekChecker, cekPenerima, koreksiStok, bukaKembali, gembok, foto, ttd,
  timeline`; `lembarAktif { jumlah, terbitTerakhir, revisiMaks }`; tidak ada `revisi[]`.
- `GET /terima/:token` -> `lembar` objek TUNGGAL per kertas.
- Worker: HTTP 200 hampir selalu; kegagalan bisnis di `{status:'error', code,
  message}`. Pengecualian: `updateStatus` -> 410; `getOrders` -> `GZ1:` + base64(gzip).
- Satu sisa `nomorFaktur` ada di `timeline` kejadian `DOKUMEN_TERBIT` lama
  (`FK-20261208-CB004-R1`) - data riwayat historis, sengaja tidak diubah.

## 10. Langkah berikutnya

Rantai selesai; tidak ada task terbuka dari rencana terakhir. Yang tersisa adalah
keputusan pengguna: fitur berikutnya, atau pembersihan dokumen lama. Tanyakan
sebelum mulai - jangan mengarang pekerjaan.

Bila diminta mengubah apa pun: baca `SKILL.md` + `REFERENCE.md` dulu, tentukan
lapisan (API / Worker / web), lalu ikuti aturan commit/push di atas.
