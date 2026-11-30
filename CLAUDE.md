# CLAUDE.md — Recruiter Recap Bot

Bot WhatsApp yang merekap konfirmasi kehadiran interview (maks. 10 recruiter / 10 nomor).
Modular monolith TypeScript: satu Postgres, beberapa proses kecil, satu inti domain.
Detail lengkap: `README.md`, keputusan arsitektur: `docs/adr/README.md`.

## Perintah

```bash
bun install                 # dependensi (lockfile: bun.lock)
bun run dev                 # semua app (hot reload, runtime Node via tsx)
bun run check               # lint + typecheck + aturan arsitektur + test — WAJIB hijau sebelum selesai
bun run test                # unit test (node:test via tsx)
bun run db:generate --name <nama>   # setelah ubah packages/db/src/schema → migrasi baru
bun run db:migrate          # terapkan migrasi
bun run db:test             # uji kontrak skema (harus "SEMUA LOLOS")
bun run admin <perintah>    # CLI admin
```

## Aturan arsitektur (dijaga `bun run arch`)

- `packages/core` = aturan bisnis murni. **Tanpa dependensi npm**, tanpa I/O. Port (interface) didefinisikan di sini.
- `packages/db` = **satu-satunya** yang tahu database (Drizzle). Apps tidak boleh mengimpor `drizzle-orm`, `pg`, atau skema.
  Butuh query baru → tambah method di `packages/db/src/repositories/`.
- `packages/ai` = adapter klasifier (ONNX, Gemini). `packages/config` = env (zod) + logger (pino).
- `apps/*` = composition root yang tipis. Satu app tidak boleh mengimpor app lain; kode bersama → `packages/`.
- Operasi berisiko (migrasi nomor, ubah pengaturan, ubah status) **tidak boleh** diekspos sebagai tool MCP.
- Semua pesan keluar WhatsApp **hanya** lewat tabel `outbox` (`OutboxRepository`).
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

- Identifier bahasa Inggris; komentar, log operator, dan teks ke kandidat bahasa Indonesia.
- Nomor telepon selalu lewat `normalizePhone()` (E.164) dan ditampilkan dengan `maskPhone()`.
- Jangan log isi pesan/nomor lengkap. Jangan kirim nama/nomor kandidat ke LLM.
- Validasi input dengan zod. Tidak ada `any` (Biome `noExplicitAny: error`).
- Test: `node:test` + `node:assert/strict`, file `*.test.ts` di sebelah kodenya.
- Saat ragu soal API library, **baca file `.d.ts` di `node_modules`**, jangan menebak dari ingatan.

## Larangan

- Jangan commit `.env`, data kandidat, atau file di `ml/**/data/`.
- Jangan menjalankan `wa-gateway` lebih dari satu instance untuk nomor yang sama.
- Jangan menambah layanan infrastruktur baru (Redis, dll.) tanpa persetujuan.
