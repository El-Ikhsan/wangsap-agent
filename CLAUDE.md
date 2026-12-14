# CLAUDE.md — Recruiter Recap Bot

Bot WhatsApp yang merekap konfirmasi kehadiran interview (maks. 10 recruiter / 10 nomor).
Modular monolith TypeScript: satu Postgres, beberapa proses kecil, satu inti domain.
Detail lengkap: `README.md`, keputusan arsitektur: `docs/adr/README.md`, pohon file: `docs/STRUKTUR.md`.

## Perintah

```bash
bun install                 # dependensi (lockfile: bun.lock)
bun run dev                 # semua app (hot reload, runtime Node via tsx)
bun run check               # lint + typecheck + arsitektur + nama file + test — WAJIB hijau
bun run test                # unit test (node:test via tsx)
bun run db:generate --name <nama>   # setelah ubah packages/db/src/schema → migrasi baru
bun run db:migrate          # terapkan migrasi
bun run db:test             # uji kontrak skema (harus "SEMUA LOLOS")
bun run admin --help        # CLI darurat: bootstrap admin & pemulihan akses (lainnya lewat Admin UI)
bun run docs:tree           # tulis ulang docs/STRUKTUR.md
```

## Modul (nama SAMA di setiap lapisan)

`access` (recruiter, role, izin, sesi, audit) · `channels` (bot, nomor WA, auth state, kesehatan, migrasi nomor) ·
`messaging` (kontak, percakapan, pesan, outbox, FAQ, asisten, kotak masuk) · `attendance` (slot, undangan, RSVP,
kehadiran, pengingat H-1, review) · `classification` (port & rantai klasifier) · `recap` (rekap, ekspor) ·
`settings` (`app_settings`) · `shared` (utilitas tanpa domain: telepon, teks, jam, id, error).

Lokasi: `core/src/<modul>/`, `db/src/schema/<modul>.schema.ts`, `db/src/repositories/<modul>/`,
`services/src/<modul>/`, `apps/*/src/<modul>/`. Modul baru = keputusan desain (update tabel ini & README).

## Aturan arsitektur (dijaga `bun run arch`)

| Paket            | Berisi                                                                               | Tidak boleh                                |
| ---------------- | ------------------------------------------------------------------------------------ | ------------------------------------------ |
| `core`           | tipe, **port** (interface), **rules** (fungsi murni), konstanta, template teks       | use case, I/O, dependensi npm              |
| `services`       | **use case** yang merangkai port + rules + izin (CLI/MCP/API/worker)                 | definisi port, SQL, `@recap/db`, HTTP      |
| `db`             | skema Drizzle, repository (`implements` port core), client, migrasi, seed            | aturan bisnis                              |
| `ai`             | implementasi `IntentClassifier` (ONNX, Gemini)                                       | —                                          |
| `config`         | env (zod) + logger (pino)                                                            | —                                          |
| `apps/*`         | composition root + adapter (route, tool MCP, handler, adapter Baileys, CLI)          | aturan bisnis, query database              |
| `apps/admin-web` | SPA React (Vite); hanya `@recap/core` + `import type` dari `@recap/admin-api/client` | paket server, `node:*`, `Buffer`/`process` |

- Di apps, **hanya `src/index.ts` (composition root) dan `src/bin/*`** yang boleh mengimpor `@recap/db`.
  File lain memakai `@recap/services` / port `@recap/core`.
- Apps & services tidak boleh mengimpor `drizzle-orm`, `pg`, atau skema. Butuh query baru → port di
  `core/src/<modul>/<modul>.port.ts` + method di `packages/db/src/repositories/<modul>/`.
- Antar-modul core hanya lewat `index.ts` modul tujuan. `classification` tidak boleh bergantung pada `attendance`.
- Satu app tidak boleh mengimpor app lain; kode bersama → `packages/`.
- Port palsu tes: `@recap/services/testing` — hanya dari `*.test.ts` / `src/testing/`.
- Operasi berisiko (migrasi nomor, ubah pengaturan, ubah status) **tidak boleh** diekspos sebagai tool MCP.
- Operasi admin sehari-hari lewat **Admin UI** (ADR-17). CLI (`apps/admin`) hanya untuk bootstrap admin
  pertama, pemulihan password/sesi, dan `seed:dev` — jangan menambah perintah CLI untuk fitur baru.
- QR WhatsApp **tidak** dicetak ke terminal: gateway menyimpannya di `wa_accounts.qr_code` dan Admin UI
  menampilkannya (hanya admin & pemilik bot). Gateway menyamakan channel dengan DB tiap ±5 detik.
- Semua pesan keluar WhatsApp **hanya** lewat tabel `outbox` (`OutboxRepository` / port `OutboxStore`).
- Asisten (ADR-18): jawab hanya dari profil, FAQ (`reply_templates`, acuan isi — ditulis ulang LLM) & data
  jadwal; selain itu eskalasi (review). Jam kerja: review diam-diam tanpa balasan & tanpa read receipt;
  di luar jam kerja: balas "di luar jam kerja" + review. Recruiter membalas manual (web/HP) → AI nonaktif
  di chat itu sampai "Aktifkan AI" atau otomatis sesudah `agent.auto_resume_hours` (bawaan 6 jam). Chat dibuka (read receipt) & "mengetik" sebelum membalas.
  Tidak boleh mengaku manusia. Satu akun = satu bot WhatsApp.
- Perubahan status RSVP **hanya** lewat `decideRsvpTransition()` di core. Kehadiran (attended/no_show) hanya diisi recruiter.
- Cek izin dengan `can(viewer, permission)` dari core — jangan menulis `role === 'admin'` di mana pun.

## Runtime

- **Bun = package manager & task runner saja. Runtime aplikasi = Node.js 26** (Baileys paling stabil di Node).
- Jangan pernah memakai `bun run --bun`, `bun <file>.ts`, atau API khusus Bun (`Bun.*`) di kode aplikasi.

## Database & migrasi

- Skema TypeScript di `packages/db/src/schema/` adalah sumber kebenaran.
- Alur: ubah skema → `bun run db:generate --name <x>` → **review SQL** → `db:migrate` → `db:test` → commit skema + migrasi bersama.
- **Jangan** memakai `drizzle-kit push`. **Jangan** mengedit file migrasi yang sudah di-commit — buat migrasi baru.
- Status disimpan sebagai `text` + `CHECK` (bukan pgEnum). Timestamp `timestamptz`; tanggal bisnis dihitung di `Asia/Jakarta`.
- Query kompleks/kritis (klaim outbox, pengingat H-1) sengaja ditulis SQL mentah di repository — ubah hanya dengan uji di Postgres.

## Konvensi kode

Nama file `kebab-case.<peran>.ts` (dijaga `bun run names`):

| Akhiran                                                                                                        | Isi                                           | Tempat   |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------- |
| `.types.ts`                                                                                                    | tipe/entitas, union & daftar status           | core     |
| `.port.ts`                                                                                                     | interface yang diimplementasikan di luar core | core     |
| `.rules.ts`                                                                                                    | fungsi murni aturan bisnis                    | core     |
| `.constants.ts`                                                                                                | konstanta (kunci setting)                     | core     |
| `.templates.ts`                                                                                                | pembentuk teks ke kandidat                    | core     |
| `.classifier.ts`                                                                                               | implementasi `IntentClassifier`               | core, ai |
| `.responder.ts`                                                                                                | implementasi `AgentResponder` (LLM asisten)   | ai       |
| `.service.ts`                                                                                                  | use case                                      | services |
| `.schema.ts`                                                                                                   | tabel/view Drizzle                            | db       |
| `.repository.ts`                                                                                               | implementasi port (termasuk query baca)       | db       |
| `.routes.ts` / `.middleware.ts` / `.tools.ts` / `.handler.ts` / `.adapter.ts` / `.commands.ts` / `.factory.ts` | adapter                                       | apps     |
| `.test.ts`                                                                                                     | tes, **di sebelah** file yang dites           | semua    |

Boleh tanpa akhiran: `index.ts` (re-export / composition root), `app.ts`, isi folder `shared/`, `bin/`, `http/`,
`testing/`, `cli/`, file berawalan `_`, `config/src/{env,logger}.ts`, `db/src/{client,seed,run-migrations}.ts`.
Tidak boleh ada dua file bernama sama dalam satu paket. Nama kelas tanpa prefiks teknologi (`InvitationRepository`).

- Identifier bahasa Inggris; komentar, log operator, dan teks ke kandidat bahasa Indonesia.
- Nomor telepon selalu lewat `normalizePhone()` (E.164) dan ditampilkan dengan `maskPhone()` — kecuali halaman
  Percakapan (kotak masuk, 2026-12-07), daftar kandidat di Lowongan/Kehadiran/Rekap (termasuk ekspor CSV), dan
  nomor bot di halaman Bot (2026-12-14), yang menampilkan nomor lengkap atas keputusan pemilik produk. Output
  MCP tetap tersamar.
- Jangan log isi pesan/nomor lengkap. **Nomor** kandidat tidak pernah dikirim ke LLM; nama & isi chat boleh
  untuk asisten (ADR-18).
- Validasi input dengan zod. Tidak ada `any` (Biome `noExplicitAny: error`).
- Test: `node:test` + `node:assert/strict`, file `*.test.ts` di sebelah kodenya.
- Saat ragu soal API library, **baca file `.d.ts` di `node_modules`**, jangan menebak dari ingatan.

## Larangan

- Jangan commit `.env`, data kandidat, atau file di `ml/**/data/`.
- Jangan menjalankan `wa-gateway` lebih dari satu instance untuk nomor yang sama. Dijaga port health
  (dipakai paling awal) + `GatewayLock` (advisory lock Postgres) sebelum koneksi WhatsApp dibuka —
  jangan dilewati, dipindah urutannya, atau dihapus.
- Jangan menambah layanan infrastruktur baru (Redis, dll.) tanpa persetujuan.
