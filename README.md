# Recruiter Recap Bot

Bot WhatsApp yang merekap konfirmasi kehadiran interview kandidat untuk maksimal 10 recruiter / 10 nomor.
Modular monolith: satu Postgres, empat proses kecil, satu inti domain.

---

## Tech stack

| Lapisan                       | Pilihan                                               | Catatan                                                                     |
| ----------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Runtime                       | **Node.js 26 LTS** + **TypeScript** (strict)          | `.nvmrc`; minimal Node 24. Semua app berjalan di Node                       |
| Package manager & task runner | **Bun** (workspaces)                                  | `apps/*` + `packages/*`, lockfile `bun.lock`                                |
| WhatsApp                      | **Baileys v7** (`baileys`)                            | Di balik port `ChannelProvider` → bisa ganti ke WhatsApp Cloud API          |
| Database                      | **PostgreSQL 18**                                     | Satu-satunya penyimpanan, termasuk queue & auth WA                          |
| ORM / query                   | **Drizzle ORM** (`node-postgres`)                     | Skema TypeScript = sumber kebenaran; tipe langsung dari skema               |
| Migrasi                       | **drizzle-kit** `generate` + migrator Drizzle         | File SQL di-review & di-commit; production tanpa drizzle-kit                |
| Job queue                     | **pg-boss**                                           | Klasifikasi, pengingat H-1 (cron) — tanpa Redis                             |
| MCP                           | **@modelcontextprotocol/sdk** (Streamable HTTP)       | Adapter read-only untuk Claude/agent                                        |
| Admin                         | **Admin UI** (React + Vite) + CLI darurat (commander) | UI: `apps/admin-web` (Hono RPC, shadcn/ui, TanStack Query) — ADR-16, ADR-17 |
| Validasi & config             | **zod**                                               | Env divalidasi saat start                                                   |
| Logging                       | **pino** (JSON)                                       | Nomor & isi pesan di-redact                                                 |
| Klasifikasi intent            | Aturan → **ONNX** (ML ringan) → **Gemini** (opsional) | ML dilatih dengan Python/scikit-learn di luar server                        |
| Test                          | **node:test** via **tsx**                             | Core murni → tes cepat tanpa DB                                             |
| Lint/format                   | **Biome**                                             | + **dependency-cruiser** untuk aturan arsitektur                            |
| Build                         | **tsup**                                              | Bundle per app ke `dist/`                                                   |
| Deploy                        | **Docker Compose** + **Caddy** (HTTPS)                | Satu VPS 2 vCPU / 4 GB                                                      |
| CI                            | **GitHub Actions**                                    | lint → typecheck → arch → test dengan Postgres                              |

---

## Struktur folder

Pohon lengkap semua file: [`docs/STRUKTUR.md`](docs/STRUKTUR.md) (dibuat ulang dengan `bun run docs:tree`).

```text
recruiter-recap/
├─ apps/                         # proses yang di-deploy: composition root + adapter khusus app
│  ├─ wa-gateway/src/            # socket WhatsApp: channels/*.adapter (Baileys), messaging/*.handler (inbound, outbox), http/health
│  ├─ worker/src/                # job: classification/*.handler + factory, attendance/h1-reminder.handler, bin/migrate
│  ├─ mcp-server/src/            # tool MCP read-only: <modul>/*.tools, access/token.middleware
│  ├─ admin-api/src/             # REST untuk Admin UI: <modul>/*.routes, http/*.middleware, app.ts
│  ├─ admin-web/src/             # Admin UI (SPA): <modul>/*.page|component|query|schema, app/, lib/, components/
│  └─ admin/src/                 # CLI darurat (bootstrap admin, pemulihan akses, seed dev) — ADR-17
├─ packages/                     # kode bersama (tidak di-deploy sendiri)
│  ├─ core/src/<modul>/          # ★ tipe, port, rules, konstanta, template. TANPA dependensi npm & I/O
│  ├─ services/src/<modul>/      # use case (*.service) dipakai CLI/MCP/API/worker; hanya bergantung pada port core
│  ├─ db/                        # SATU-SATUNYA yang tahu database
│  │  ├─ src/schema/             # <modul>.schema.ts (Drizzle)
│  │  ├─ src/repositories/<modul>/ # *.repository.ts — implementasi port core
│  │  ├─ migrations/             # SQL hasil `bun run db:generate` (di-commit)
│  │  └─ test/schema-contract.sql# uji kontrak constraint (dijalankan di CI)
│  ├─ ai/src/                    # *.classifier.ts: ONNX (ML ringan) & Gemini
│  └─ config/src/                # env (zod) + logger (pino)
├─ ml/intent-classifier/         # pelatihan model ML ringan (Python, offline)
├─ infra/                        # Dockerfile, compose production, Caddy, backup
├─ docs/{adr,runbooks,tasks}/    # keputusan arsitektur, panduan operasional, catatan revisi
├─ scripts/                      # bootstrap, uji skema, check-filenames, docs-tree
├─ compose.yml                   # infrastruktur dev (Postgres)
└─ .github/workflows/ci.yml
```

### Modul — nama yang sama di setiap lapisan

| Modul            | Cakupan                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `access`         | recruiter, role, izin (`can`, `ownerScope`), session, login, audit log                               |
| `channels`       | bot, nomor WA (`wa_accounts`), auth state WA, kesehatan nomor, migrasi nomor, port `ChannelProvider` |
| `messaging`      | kontak, percakapan, pesan, outbox, FAQ, asisten WhatsApp (ADR-18), teks pesan ke kandidat            |
| `attendance`     | posisi, slot, undangan, event undangan, aturan RSVP, kehadiran, pengingat H-1, antrean review        |
| `classification` | port klasifier, klasifier aturan, rantai klasifier (ONNX/Gemini ada di `packages/ai`)                |
| `recap`          | rekap, detail, export                                                                                |
| `settings`       | saklar runtime (`app_settings`)                                                                      |
| `shared`         | utilitas **tanpa domain** saja: telepon, teks, jam, id, error dasar                                  |

Dipakai di `core/src/<modul>/`, `db/src/schema/<modul>.schema.ts`, `db/src/repositories/<modul>/`,
`services/src/<modul>/`, dan `apps/*/src/<modul>/`.

### Peran paket

| Paket      | Berisi                                                                                                   | Tidak boleh berisi                       |
| ---------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `core`     | tipe, **port** (interface), **rules** (fungsi murni), konstanta, template teks                           | orkestrasi/use case, I/O, dependensi npm |
| `services` | **use case**: alur yang merangkai port + rules + izin, dipanggil CLI/MCP/API/worker                      | definisi port, SQL, framework HTTP       |
| `db`       | skema Drizzle, repository (implementasi port core), client, migrasi, seed                                | aturan bisnis                            |
| `ai`       | implementasi `IntentClassifier` (ONNX, Gemini)                                                           | —                                        |
| `config`   | env (zod), logger                                                                                        | —                                        |
| `apps/*`   | composition root + adapter khusus app (HTTP route, tool MCP, handler job, adapter Baileys, perintah CLI) | aturan bisnis, query database            |

**Aturan dependensi** (dicek otomatis dengan `bun run arch`; nama file dengan `bun run names`):

```text
apps/*/src/index.ts, src/bin/*  ──►  @recap/db  (createRepositories)
apps/*  ──►  @recap/services  ──►  @recap/core  ◄──  @recap/db, @recap/ai
                                   ▲ tidak mengimpor apa pun selain dirinya & node:*
```

- `core` berisi _port_ (`InvitationStore`, `OutboxStore`, `ChannelProvider`, `IntentClassifier`, …);
  `db`, `ai`, dan `wa-gateway` berisi _adapter_ yang mengimplementasikannya.
- Di apps, **hanya `src/index.ts` (composition root) dan `src/bin/*`** yang boleh mengimpor `@recap/db`.
- Apps & services tidak boleh mengimpor `drizzle-orm`/`pg` atau skema. Butuh query baru →
  tambah method di `packages/db/src/repositories/<modul>/` (dan port-nya di core).
- Antar-modul core hanya lewat `index.ts` modul tujuan; `classification` tidak bergantung pada `attendance`.
- Satu app tidak boleh mengimpor app lain; kode bersama dipindah ke `packages/`.
- Port palsu untuk tes: `@recap/services/testing` — hanya dari `*.test.ts` / `src/testing/`.

---

## Setup development lokal

### Prasyarat

| Tool                    | Versi                                                  | Cek                                                       |
| ----------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| Node.js                 | 26 LTS (via nvm/fnm) — **wajib**, ini runtime aplikasi | `node -v`                                                 |
| Bun                     | 1.2+ — package manager & task runner                   | `curl -fsSL https://bun.sh/install \| bash` lalu `bun -v` |
| Docker + Docker Compose | terbaru                                                | `docker compose version`                                  |
| Python                  | 3.11+ (hanya untuk melatih ML)                         | `python3 --version`                                       |
| HP + nomor WhatsApp uji | **jangan pakai nomor recruiter asli**                  | —                                                         |

Disarankan: VS Code + ekstensi Biome; klien DB (DBeaver/TablePlus) ke `localhost:5432`.

> **Kenapa Bun hanya untuk install & menjalankan script, bukan runtime?**
> Baileys (WhatsApp) paling teruji di Node.js; proyek gateway WhatsApp lain berbasis Baileys
> menyarankan Node untuk production karena ada masalah yang diketahui di Bun. Jadi `bun install` /
> `bun run <script>` dipakai untuk kecepatan, sedangkan script app memanggil `tsx` → berjalan di Node,
> sama seperti production. Pastikan Node terpasang; tanpa Node, Bun bisa diam-diam menjalankan
> script dengan runtime Bun.
>
> Bun memblokir lifecycle script dependensi secara default. Cek dengan `bun pm untrusted`;
> untuk proyek ini biasanya tidak ada yang wajib di-trust.

### Pertama kali

```bash
# 1. Dependensi (sekali saja oleh orang pertama; commit bun.lock)
bun run bootstrap         # developer berikutnya cukup: bun install

# 2. Migrasi awal (sekali saja oleh orang pertama)
bun run db:generate --name init   # → packages/db/migrations/0000_init.sql
#   Review SQL-nya (cocokkan dengan skema di src/schema/), jalankan db:test, lalu commit.

# 3. Environment
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # isi ke WA_AUTH_ENC_KEY

# 4. Database
bun run infra:up             # Postgres 18 di Docker
bun run db:migrate           # jalankan migrasi
bun run db:test              # uji kontrak skema — harus "SEMUA LOLOS"
bun run db:seed              # admin@example.com, posisi A/B, template, pengaturan default

# 5. Admin pertama (sekali saja; selebihnya lewat Admin UI)
bun run admin user:create-admin --email admin@contoh.id --name "Admin"

# 6. Jalankan semua app (hot reload)
bun run dev
# Admin UI → Nomor WhatsApp → Tambah bot → scan QR yang tampil di browser
```

### Admin UI

`bun run dev` ikut menjalankan Vite di **http://localhost:5173** (proxy `/api` → admin-api :3200).
Semua pekerjaan sehari-hari dilakukan di sini, termasuk menambah bot dan **scan QR WhatsApp di
browser** (gateway menyimpan QR terbaru di DB; bot baru dijalankan otomatis dalam ±5 detik, tanpa
restart). Akun dev dari `db:seed` (`admin@example.com`, `sari@example.com`) belum punya password —
atur dari menu Pengguna, atau dengan CLI darurat `bun run admin user:set-password --email …`.

| Menu                                                                                                        | Route                            | Izin                                |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------- |
| Ringkasan                                                                                                   | `/`                              | `recap:own` / `recap:all`           |
| Lowongan: daftar → halaman lowongan (buat slot, tab Jadwal/Kandidat/Info, rekap; Export CSV: `export:all`)  | `/positions`, `/positions/:code` | `recap:*` / `invite:*`              |
| Antrean Review                                                                                              | `/review`                        | `review:own` / `review:all`         |
| Slot & undang kandidat (dibuka dari halaman lowongan)                                                       | `/slots/:id`                     | `invite:own` / `invite:all`         |
| Kehadiran hari-H                                                                                            | `/slots/:id/attendance`          | `attendance:own` / `attendance:all` |
| Nomor WhatsApp (tambah bot, tautkan ulang, pindah nomor: `channel:manage`; scan QR: admin atau pemilik bot) | `/channels`                      | `health:own` / `health:all`         |
| Percakapan (semua chat, eskalasi asisten, balas dari browser, tandai selesai, "tidak merespons >24 jam")    | `/conversations`                 | `review:own` / `review:all`         |
| Asisten (profil, jam kerja, pesan tunggu, FAQ — global oleh admin, per bot oleh pemiliknya)                 | `/assistant`                     | `invite:own` / `invite:all`         |
| Pengguna (tambah, role, password, keluarkan sesi)                                                           | `/users`                         | `users:manage`                      |
| Pengaturan                                                                                                  | `/settings`                      | `settings:manage`                   |
| Ganti password sendiri (tombol di header)                                                                   | —                                | semua                               |

Production: Caddy menyajikan build SPA (`infra/docker/caddy.Dockerfile`); isi `.env.production` dari
`.env.production.example`.

### Mencoba alur lengkap

Di Admin UI: **Lowongan** → Buat lowongan (admin) → di halaman lowongan: Buat slot → otomatis ke halaman
slot → undang nomor kandidat uji. Balas dari HP kandidat uji: "siap kak" → halaman lowongan, tab
**Kandidat**: status `confirmed`. URL lama `/recap` & `/slots` dialihkan ke `/positions`.

Rekap via Claude Desktop: tambahkan MCP server remote `http://localhost:3100/mcp`
dengan header `Authorization: Bearer dev-token-admin`.

### Perintah harian

| Perintah                                 | Fungsi                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| `bun run dev`                            | Semua app dengan hot reload (`dev:gateway`, `dev:worker`, `dev:mcp` untuk satu app)       |
| `bun run test`                           | Unit test (core tanpa DB, < 1 detik)                                                      |
| `bun run check`                          | lint + typecheck + aturan arsitektur + nama file + test (sama dengan CI)                  |
| `bun run docs:tree`                      | Tulis ulang `docs/STRUKTUR.md` (pohon file yang dilacak git)                              |
| `bun run db:generate --name <nama>`      | Setelah mengubah `packages/db/src/schema/` → file migrasi baru (review dulu!)             |
| `bun run db:migrate` / `bun run db:test` | Terapkan migrasi / uji kontrak skema                                                      |
| `bun run db:studio`                      | Drizzle Studio — lihat & edit data lokal di browser                                       |
| `bun run admin --help`                   | CLI darurat: `user:create-admin`, `user:set-password`, `user:revoke-sessions`, `seed:dev` |

### Cek pertama setelah `bun run bootstrap`

Scaffold ini ditulis sebelum dependensi terpasang. Yang **sudah diverifikasi**:
`packages/core` (typecheck + 37 unit test), skema referensi + uji kontrak skema (lolos, dan terbukti
gagal bila constraint dihapus), serta SQL mentah di repository (klaim outbox, pengingat H-1, seed,
upsert pengaturan) — semuanya dijalankan di Postgres.

Yang **perlu dicek pertama kali** (`bun run typecheck`, lalu sesuaikan bila API versi terpasang berbeda):

- **Migrasi awal Drizzle**: SQL hasil `bun run db:generate` harus setara skema di `packages/db/src/schema/`;
  `bun run db:test` adalah penjaganya. Perhatikan index parsial, index ekspresi `coalesce(bot_id, …)`,
  CHECK, dan view `v_recap`.
- `drizzle-orm`: bentuk `drizzle({ client, schema })` dan callback ketiga `pgTable` berupa array.
- `baileys` v7: nama event & tipe auth state (`apps/wa-gateway/src/channels/`).
- `pg-boss`: bentuk import (`PgBoss`) dan signature `work()` (`apps/worker/src/index.ts`).
- `@modelcontextprotocol/sdk`: `registerTool` & transport HTTP (`apps/mcp-server/`).

---

## Konvensi

- **Bahasa kode**: identifier bahasa Inggris; komentar, log untuk operator, dan pesan ke kandidat bahasa Indonesia.
- **Waktu**: simpan `timestamptz` (UTC); tampilkan & hitung "tanggal interview" di `Asia/Jakarta`.
- **Nomor telepon**: selalu lewat `normalizePhone()` → E.164; tampilkan dengan `maskPhone()`.
- **Migrasi**: skema diubah di `src/schema/` → `bun run db:generate` → review SQL → commit bersama.
  Forward-only di production. Jangan pakai `drizzle-kit push` selain di DB lokal sekali pakai.
  CI gagal bila skema berubah tanpa file migrasi.
- **Query**: query builder Drizzle untuk CRUD; SQL mentah (`sql\`...\``) untuk query kompleks/kritis
  (klaim outbox, pengingat) — tetap di dalam repository dan diuji di Postgres.
- **Data pribadi**: jangan log isi pesan/nomor; jangan commit data ML; LLM hanya menerima isi pesan + konteks undangan.
- **Commit**: Conventional Commits (`feat:`, `fix:`, `chore:` …).

Panduan operasional (tambah nomor, nomor banned, saklar Gemini, restore): `docs/runbooks/operasional.md`.
Menjalankan semua service secara manual, memperbarui Docker Compose, dan menguji image Caddy:
`docs/runbooks/menjalankan-lokal.md`.
