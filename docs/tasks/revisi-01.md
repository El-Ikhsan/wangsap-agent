# Revisi 01 — Fondasi siap jalan, izin terpusat, dan Admin API (Hono + Swagger)

Baca `CLAUDE.md` dan `README.md` dulu. Kerjakan fase **berurutan**. Di akhir setiap fase:
jalankan `bun run check` sampai hijau, lalu buat **satu commit** dengan pesan Conventional Commits.
Jangan lanjut ke fase berikutnya bila fase sekarang belum hijau.

Jika menemukan hal yang bertentangan dengan instruksi ini atau dengan `CLAUDE.md`, **berhenti dan tanya** —
jangan memutuskan sendiri. Hal yang wajib ditanyakan ditandai **[TANYA]**.

---

## Fase 0 — Fondasi tooling & verifikasi scaffold

Tujuan: repo bisa di-install, lolos typecheck, dan migrasi awal Drizzle terbukti setara desain.

1. Buat `bunfig.toml` di root:

   ```toml
   [install]
   linker = "isolated"
   ```
2. Jika `bun.lock` belum ada: `bun run bootstrap`. Jalankan `bun pm untrusted` dan laporkan hasilnya
   (jangan men-trust apa pun tanpa alasan yang jelas).
3. Cek tidak ada dua versi zod: `bun pm ls zod`. Jika ada, samakan versinya.
4. `bun run typecheck`, lalu perbaiki semua error. Titik yang paling mungkin perlu disesuaikan
   (lihat README bagian "Cek pertama"):
   - `drizzle-orm`: bentuk `drizzle({ client, schema })`, callback ketiga `pgTable` berupa array,
     `.on(sql)` / `.where(sql)` pada index, `customType` bytea.
   - `baileys` v7: event & tipe auth state di `apps/wa-gateway/src/baileys/`.
   - `pg-boss`: bentuk import dan signature `work()`, `schedule()`, `createQueue()`.
   - `@modelcontextprotocol/sdk`: `registerTool` dan `StreamableHTTPServerTransport`.
     Aturan: perbaiki dengan membaca `.d.ts` yang terpasang. **Jangan mengubah perilaku**, hanya menyesuaikan API.
     Jangan menonaktifkan pengecekan tipe (`@ts-ignore`, `any`) kecuali tidak ada jalan lain — dan jelaskan di laporan.
5. Ganti script `db:test` agar tidak bergantung pada Docker (database saya tidak lewat compose):
   buat `scripts/db-test.sh` yang memuat `.env` bila ada, lalu menjalankan
   `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f packages/db/test/schema-contract.sql`.
   Script `db:test` memanggil file ini.
6. Migrasi awal:
   - `bun run db:generate --name init`
   - Bandingkan SQL hasil generate dengan `packages/db/reference/schema.sql` secara **semantik**:
     semua tabel, kolom, tipe, NOT NULL, default, FK, CHECK, unique, index parsial
     (`wa_accounts_one_live_per_bot`, `wa_accounts_phone_live`, `outbox_ready`, `invitations_review`),
     index ekspresi `coalesce(bot_id, '00000000-…'::uuid)` di `app_settings` & `reply_templates`, dan view `v_recap`.
   - Jika berbeda: **perbaiki skema TypeScript**, hapus migrasi yang belum di-commit, generate ulang. Jangan edit SQL hasil generate.
   - `bun run db:migrate` lalu `bun run db:test` → harus "KONTRAK SKEMA: SEMUA LOLOS".
7. `bun run db:seed` dan jalankan `bun run admin seed:dev` sekali lagi untuk membuktikan idempoten.

Selesai bila: `bun run check` hijau, migrasi `0000_init` di-commit, `db:test` lolos.
Laporkan daftar penyesuaian API yang dilakukan (file + alasan).

---

## Fase 1 — Izin terpusat dengan `can()`

Tujuan: semua pengecekan hak akses lewat satu fungsi di core; menambah role nanti cukup satu baris.

1. Buat `packages/core/src/shared/permissions.ts`:
   - `type Permission` (union literal) dan peta `PERMISSIONS: Record<Role, readonly Permission[]>`.
   - Izin awal:
     - `recruiter`: `recap:own`, `review:own`, `invite:own`, `attendance:own`, `health:own`
     - `admin`: `recap:all`, `review:all`, `invite:all`, `attendance:all`, `health:all`,
       `export:all`, `channel:manage`, `settings:manage`, `users:manage`
   - `can(viewer, permission): boolean` dan helper `ownerScope(viewer, 'recap')` yang mengembalikan
     `null` (semua bot) bila viewer punya `recap:all`, atau `viewer.recruiterId` bila hanya `recap:own`.
   - Ekspor dari `packages/core/src/index.ts`. Tetap tanpa dependensi npm.
2. Ganti **semua** `role === 'admin'` / `role !== 'admin'` / `needAdmin` di repo dengan `can()` / `ownerScope()`:
   `RecapService.scope`, `adminCommands` (`actor()`), tool MCP (`ownerId`), dan tempat lain yang ditemukan.
3. Untuk operasi "own": pastikan recruiter **tidak bisa** bertindak pada bot milik recruiter lain
   (invite, attendance:mark, rsvp:set). Tambahkan pengecekan kepemilikan bot lewat repository
   (mis. `channels.ownerOf(botId)` / `invitations.ownerOf(invitationId)`), keputusan izinnya di core.
4. Tes unit di core: matriks izin per role, `ownerScope`, dan kasus "recruiter mencoba bot orang lain".
5. Bukti: `grep -rn "role ===\|role !==\|needAdmin" apps packages` → kosong (kecuali di `permissions.ts`).
6. **[TANYA]** Apakah perlu role `supervisor` (hanya lihat: `recap:all`, `health:all`, `export:all`)?
   Jika saya jawab ya: tambah ke `ROLES` di skema + `PERMISSIONS`, `db:generate --name add_supervisor_role`,
   review SQL (hanya mengubah CHECK `recruiters_role_check`), migrate, `db:test`, tes izin supervisor.

Selesai bila: `bun run check` hijau dan grep di langkah 5 kosong.

---

## Fase 2 — Lapisan aplikasi bersama (`packages/services`)

Alasan: `admin-api` tidak boleh mengimpor `apps/admin` (aturan `apps-are-isolated`), padahal
use case admin (`adminCommands`) harus dipakai CLI **dan** API.

1. Buat paket `@recap/services` di `packages/services` (depends: `@recap/core`, `@recap/db`).
2. Pindahkan `apps/admin/src/commands/index.ts` → `packages/services/src/admin-commands.ts`.
   Ubah signature agar menerima `Viewer` yang sudah terautentikasi (bukan email), contoh:
   `createSlot(viewer, input)`. CLI yang mencari viewer dari `--by <email>` lalu memanggil service.
3. Tambahkan juga di services: `RecapService` wiring, `listNeedsReview`, `botHealth`, `exportRecapCsv`
   — semuanya menerima `Viewer` dan memakai `can()`/`ownerScope()`.
4. `apps/admin` (CLI) dan `apps/mcp-server` memakai `@recap/services`. Perilaku CLI dan MCP tidak berubah.
5. Tambah aturan dependency-cruiser: `packages/services` tidak boleh diimpor oleh `packages/core` / `packages/db`.
6. Tes unit services dengan repository palsu (in-memory) untuk alur izin.

Selesai bila: `bun run check` hijau, CLI `bun run admin --help` dan seed tetap jalan.

---

## Fase 3 — `apps/admin-api` (Hono + OpenAPI/Swagger)

Tujuan: HTTP API untuk dashboard React nanti. Tipis: route + validasi + auth, logika di `@recap/services`.

### Stack

`hono`, `@hono/node-server`, `@hono/zod-openapi`, `@hono/swagger-ui`, `zod` (versi sama dengan paket lain).
Runtime Node via `tsx` (dev) dan `tsup` (build), mengikuti pola app lain.

### Struktur

```text
apps/admin-api/src/
├─ index.ts              # composition root: env, db, repos, services, serve()
├─ app.ts                # buat OpenAPIHono, pasang middleware & route; export type AppType
├─ middleware/
│  ├─ session.ts         # baca cookie → Viewer (c.set('viewer'))
│  ├─ require.ts         # requirePermission('settings:manage') → 403
│  ├─ csrf.ts            # tolak POST/PUT/PATCH/DELETE tanpa Origin yang diizinkan
│  └─ errors.ts          # format error seragam
├─ routes/
│  ├─ auth.ts            # POST /auth/login, POST /auth/logout, GET /auth/me
│  ├─ recap.ts           # GET /recap, GET /recap/details, GET /recap/export.csv
│  ├─ review.ts          # GET /review, POST /review/:invitationId/decision
│  ├─ slots.ts           # GET/POST /slots
│  ├─ invitations.ts     # POST /invitations, POST /invitations/:id/attendance
│  ├─ channels.ts        # GET /channels/health, POST /channels/:botId/move-number (channel:manage)
│  └─ settings.ts        # GET /settings, PUT /settings/:key (settings:manage)
└─ *.test.ts
```
Semua route di bawah prefix `/api`. Setiap route didefinisikan dengan `createRoute` + skema zod untuk
request **dan** response, sehingga OpenAPI dihasilkan dari kode.

### Auth & keamanan

- Login email + password. Hash password dengan `node:crypto` `scrypt` (tanpa dependensi native),
  bandingkan dengan `timingSafeEqual`.
- Skema (lewat Drizzle + migrasi baru `add_auth`):
  - kolom `recruiters.password_hash text null`
  - tabel `sessions`: `id_hash text pk` (SHA-256 dari token acak 32 byte; token mentah hanya di cookie),
    `recruiter_id uuid fk`, `created_at`, `expires_at`, `last_seen_at`, `user_agent text null`,
    index pada `recruiter_id` dan `expires_at`.
  - Repository baru di `packages/db`: `SessionRepository` (create, findValid, touch, revoke, revokeAllFor, purgeExpired).
- Cookie: `HttpOnly`, `SameSite=Lax`, `Secure` di production, `Path=/`, masa berlaku 12 jam (sliding).
- CSRF: untuk metode yang mengubah data, wajib `Origin` ∈ `ADMIN_ALLOWED_ORIGINS`.
- Rate limit login sederhana di memori: maks. 5 percobaan gagal / 15 menit per email+IP → 429.
- Pesan login gagal selalu generik ("email atau password salah").
- Perintah CLI baru: `bun run admin user:set-password --email <x>` (minta password lewat prompt tersembunyi, bukan argumen).
- Semua aksi tulis dicatat ke `audit_log` dengan `source: 'ui'`.

### Kontrak & dokumentasi

- Format error: `{ "error": { "code": "forbidden" | "not_found" | "validation" | ..., "message": "..." } }`.
  Error zod → 400 dengan detail field.
- `GET /api/openapi.json` dan Swagger UI di `GET /api/docs`:
  **hanya aktif bila `NODE_ENV !== 'production'`**; di production kembalikan 404.
- `export type AppType = typeof app` dari `app.ts` (untuk Hono RPC client di `admin-web` nanti).
- `GET /healthz` tanpa auth.

### Konfigurasi & infra

- Env baru di `packages/config` (zod): `ADMIN_API_PORT` (default 3200), `ADMIN_ALLOWED_ORIGINS`
  (daftar dipisah koma, default `http://localhost:5173`). Update `.env.example`.
- Untuk dev, UI nanti memakai **proxy Vite** ke `/api` → jangan aktifkan CORS terbuka.
- `infra/compose.prod.yml`: tambah service `admin-api` (memory limit 256m).
  `infra/caddy/Caddyfile`: teruskan `/api/*` ke `admin-api:3200` (MCP tetap di `/mcp`).
- Aturan dependency-cruiser: `apps/admin-api` tidak boleh mengimpor `drizzle-orm`/`pg`/skema (sudah tercakup),
  dan nanti `apps/admin-web` hanya boleh mengimpor **tipe** dari `apps/admin-api/src/app.ts`.

### Tes (wajib)

Gunakan `app.request()` Hono dengan services/repository palsu:

- tanpa cookie → 401; cookie kedaluwarsa → 401
- recruiter mengakses `/api/recap?bot_id=<bot orang lain>` → hanya data miliknya / 403
- recruiter `PUT /api/settings/llm.enabled` → 403; admin → 200 dan tercatat di audit
- POST tanpa `Origin` yang diizinkan → 403
- 6× login gagal → 429
- `/api/docs` di `NODE_ENV=production` → 404
- validasi: tanggal salah format → 400 dengan detail field

Selesai bila: `bun run check` hijau, `bun run dev` menjalankan admin-api, Swagger terbuka di
`http://localhost:3200/api/docs`, login + rekap bisa dicoba dari Swagger.

---

## Fase 4 — Dokumentasi

1. `README.md`: tech stack (Hono, zod-openapi), struktur folder (`packages/services`, `apps/admin-api`),
   setup (set password admin, buka Swagger), tabel izin per role.
2. `docs/adr/README.md`: tambah
   - ADR-12: izin terpusat `can()` di core, role = data, bukan percabangan kode
   - ADR-13: Admin API Hono + OpenAPI dari zod; Swagger hanya di non-production
   - ADR-14: lapisan `packages/services` untuk use case bersama CLI/MCP/API
3. `docs/runbooks/operasional.md`: tambah "Membuat akun & reset password" dan "Mencabut semua sesi user".
4. Perbarui `CLAUDE.md` bila ada aturan baru.

---

## Di luar lingkup revisi ini (jangan dikerjakan)

- `apps/admin-web` (React + Vite) — revisi berikutnya.
- Redis, WebSocket server, GraphQL, tRPC, tabel roles/permissions dinamis.
- Mengubah perilaku klasifier, state machine RSVP, outbox, atau gateway WhatsApp.
- Deploy ke server.

## Laporan akhir

Tulis ringkasan berisi:

1. Commit per fase (hash + judul).
2. Penyesuaian API library di Fase 0 (file + alasan).
3. Perbedaan yang ditemukan antara migrasi Drizzle dan `reference/schema.sql`, dan cara memperbaikinya.
4. Daftar endpoint final (method, path, izin yang dibutuhkan).
5. Hal yang belum selesai / risiko / pertanyaan terbuka.
