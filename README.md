# Recruiter Recap Bot

Bot WhatsApp yang merekap konfirmasi kehadiran interview kandidat untuk maksimal 10 recruiter / 10 nomor.
Modular monolith: satu Postgres, empat proses kecil, satu inti domain.

---

## Tech stack

| Lapisan                       | Pilihan                                               | Catatan                                                            |
| ----------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| Runtime                       | **Node.js 26 LTS** + **TypeScript** (strict)          | `.nvmrc`; minimal Node 24. Semua app berjalan di Node              |
| Package manager & task runner | **Bun** (workspaces)                                  | `apps/*` + `packages/*`, lockfile `bun.lock`                       |
| WhatsApp                      | **Baileys v7** (`baileys`)                            | Di balik port `ChannelProvider` → bisa ganti ke WhatsApp Cloud API |
| Database                      | **PostgreSQL 18**                                     | Satu-satunya penyimpanan, termasuk queue & auth WA                 |
| ORM / query                   | **Drizzle ORM** (`node-postgres`)                     | Skema TypeScript = sumber kebenaran; tipe langsung dari skema      |
| Migrasi                       | **drizzle-kit** `generate` + migrator Drizzle         | File SQL di-review & di-commit; production tanpa drizzle-kit       |
| Job queue                     | **pg-boss**                                           | Klasifikasi, pengingat H-1 (cron) — tanpa Redis                    |
| MCP                           | **@modelcontextprotocol/sdk** (Streamable HTTP)       | Adapter read-only untuk Claude/agent                               |
| Admin                         | **commander** (CLI)                                   | UI web menyusul; operasi sama via `packages/core`                  |
| Validasi & config             | **zod**                                               | Env divalidasi saat start                                          |
| Logging                       | **pino** (JSON)                                       | Nomor & isi pesan di-redact                                        |
| Klasifikasi intent            | Aturan → **ONNX** (ML ringan) → **Gemini** (opsional) | ML dilatih dengan Python/scikit-learn di luar server               |
| Test                          | **node:test** via **tsx**                             | Core murni → tes cepat tanpa DB                                    |
| Lint/format                   | **Biome**                                             | + **dependency-cruiser** untuk aturan arsitektur                   |
| Build                         | **tsup**                                              | Bundle per app ke `dist/`                                          |
| Deploy                        | **Docker Compose** + **Caddy** (HTTPS)                | Satu VPS 2 vCPU / 4 GB                                             |
| CI                            | **GitHub Actions**                                    | lint → typecheck → arch → test dengan Postgres                     |

---

## Struktur folder

```text
recruiter-recap/
├─ apps/                         # proses yang di-deploy (composition root, tipis)
│  ├─ wa-gateway/                # 10 socket WhatsApp, simpan pesan, kirim outbox
│  │  └─ src/
│  │     ├─ baileys/             # BaileysProvider (implements ChannelProvider), auth state di Postgres
│  │     ├─ inbound/             # simpan pesan masuk (idempoten) → antre klasifikasi
│  │     ├─ outbox/              # satu-satunya jalur pesan keluar (rate limit, jeda acak)
│  │     └─ health.ts
│  ├─ worker/                    # job: klasifikasi, auto-reply template, pengingat H-1
│  │  └─ src/{jobs,reply,classifier-factory.ts}
│  ├─ mcp-server/                # tool MCP read-only, scoping per recruiter, audit log
│  │  └─ src/{tools,auth.ts}
│  └─ admin/                     # CLI operasi berisiko: bot, migrasi nomor, slot, saklar
│     └─ src/commands/
├─ packages/                     # kode bersama (tidak di-deploy sendiri)
│  ├─ core/                      # ★ domain murni: aturan bisnis, state machine, port. TANPA dependensi luar
│  │  └─ src/{attendance,classification,channel,recap,settings,shared}
│  ├─ db/                        # SATU-SATUNYA yang tahu database
│  │  ├─ src/schema/             # skema Drizzle per domain (identity, conversation, recruitment, operations, views)
│  │  ├─ src/repositories/       # semua query; apps hanya memanggil method di sini
│  │  ├─ migrations/             # SQL hasil `bun run db:generate` (di-commit)
│  │  ├─ reference/schema.sql    # skema yang diuji manual, pembanding saat review migrasi
│  │  └─ test/schema-contract.sql# uji kontrak constraint (dijalankan di CI)
│  ├─ ai/                        # adapter klasifier: ONNX (ML ringan) & Gemini
│  └─ config/                    # env (zod) + logger (pino)
├─ ml/intent-classifier/         # pelatihan model ML ringan (Python, offline)
├─ infra/                        # Dockerfile, compose production, Caddy, backup
├─ docs/{adr,runbooks}/          # keputusan arsitektur & panduan operasional
├─ scripts/bootstrap-deps.sh     # pasang dependensi pertama kali
├─ compose.yml                   # infrastruktur dev (Postgres)
└─ .github/workflows/ci.yml
```

**Aturan dependensi** (dicek otomatis dengan `bun run arch`):

```text
apps/*  ──►  packages/{db, ai, config}  ──►  packages/core
                                             ▲ tidak boleh mengimpor apa pun selain dirinya
```

- `core` berisi _port_ (interface) seperti `InvitationRepository`, `ChannelProvider`, `IntentClassifier`.
- `db`, `ai`, dan `wa-gateway` berisi _adapter_ yang mengimplementasikan port tersebut.
- Satu app tidak boleh mengimpor app lain; kode bersama dipindah ke `packages/`.
- **Apps tidak boleh mengimpor `drizzle-orm`/`pg`** dan tidak boleh menyentuh skema. Butuh query baru →
  tambahkan method di `packages/db/src/repositories/`. Dengan begitu ganti ORM cukup menyentuh satu paket.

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
#   Review SQL-nya, bandingkan dengan packages/db/reference/schema.sql, lalu commit.

# 3. Environment
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # isi ke WA_AUTH_ENC_KEY

# 4. Database
bun run infra:up             # Postgres 18 di Docker
bun run db:migrate           # jalankan migrasi
bun run db:test              # uji kontrak skema — harus "SEMUA LOLOS"
bun run db:seed              # admin@example.com, posisi A/B, template, pengaturan default

# 5. Nomor WhatsApp uji
bun run admin bot:create --name "Bot Dev" --owner admin@example.com --phone 0812xxxxxxx

# 6. Jalankan semua app (hot reload)
bun run dev                  # QR muncul di terminal gateway → scan dari HP uji
```

### Mencoba alur lengkap

```bash
bun run admin slot:create --position A --at 2026-12-03T09:00:00+07:00 --location "Kantor Cikarang" --by admin@example.com
bun run admin invite --bot <bot_id> --slot <slot_id> --phone 0857xxxxxxx --name "Rina" --by admin@example.com
# Balas dari HP kandidat uji: "siap kak" → cek tabel invitations: rsvp_status = confirmed
```

Rekap via Claude Desktop: tambahkan MCP server remote `http://localhost:3100/mcp`
dengan header `Authorization: Bearer dev-token-admin`.

### Perintah harian

| Perintah                                 | Fungsi                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| `bun run dev`                            | Semua app dengan hot reload (`dev:gateway`, `dev:worker`, `dev:mcp` untuk satu app) |
| `bun run test`                           | Unit test (core tanpa DB, < 1 detik)                                                |
| `bun run check`                          | lint + typecheck + aturan arsitektur + test (sama dengan CI)                        |
| `bun run db:generate --name <nama>`      | Setelah mengubah `packages/db/src/schema/` → file migrasi baru (review dulu!)       |
| `bun run db:migrate` / `bun run db:test` | Terapkan migrasi / uji kontrak skema                                                |
| `bun run db:studio`                      | Drizzle Studio — lihat & edit data lokal di browser                                 |
| `bun run admin <perintah> --help`        | Operasi admin                                                                       |

### Cek pertama setelah `bun run bootstrap`

Scaffold ini ditulis sebelum dependensi terpasang. Yang **sudah diverifikasi**:
`packages/core` (typecheck + 37 unit test), skema referensi + uji kontrak skema (lolos, dan terbukti
gagal bila constraint dihapus), serta SQL mentah di repository (klaim outbox, pengingat H-1, seed,
upsert pengaturan) — semuanya dijalankan di Postgres.

Yang **perlu dicek pertama kali** (`bun run typecheck`, lalu sesuaikan bila API versi terpasang berbeda):

- **Migrasi awal Drizzle**: SQL hasil `bun run db:generate` harus setara `reference/schema.sql`;
  `bun run db:test` adalah penjaganya. Perhatikan index parsial, index ekspresi `coalesce(bot_id, …)`,
  CHECK, dan view `v_recap`.
- `drizzle-orm`: bentuk `drizzle({ client, schema })` dan callback ketiga `pgTable` berupa array.
- `baileys` v7: nama event & tipe auth state (`apps/wa-gateway/src/baileys/`).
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
