# Revisi 03 — UI Admin (`apps/admin-web`): React + Vite

Baca `CLAUDE.md` dulu. Kerjakan fase **berurutan**; di akhir tiap fase `bun run check` hijau lalu **satu commit**.
Berhenti dan tanya bila ada hal yang bertentangan dengan instruksi ini. Hal yang wajib ditanyakan ditandai **[TANYA]**.

Pengguna: maks. 10 recruiter + admin (+ supervisor bila role itu ada). Bahasa UI: **Indonesia**.
Recruiter sering membuka dari **HP** (cek antrean review, menandai kehadiran di lokasi interview), jadi
halaman Review dan Kehadiran **wajib nyaman di layar 360 px**; halaman lain cukup responsif.

---

## 0. Keputusan teknis (sudah ditetapkan — jangan diganti tanpa bertanya)

| Kebutuhan          | Pilihan                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| Build & dev server | Vite + React + TypeScript (strict), dijalankan via `bun run`                                             |
| Routing            | React Router (mode library), filter disimpan di **URL search params** agar rekap bisa dibagikan via link |
| Data fetching      | TanStack Query                                                                                           |
| Klien API          | Hono RPC client `hc<AppType>()` — tipe request/response langsung dari `admin-api`                        |
| UI kit             | Tailwind CSS + shadcn/ui (komponen disalin ke repo), ikon lucide, toast sonner                           |
| Tabel              | TanStack Table (pola data-table shadcn)                                                                  |
| Form               | react-hook-form + zod                                                                                    |
| Tanggal            | `Intl.DateTimeFormat` dengan `timeZone: 'Asia/Jakarta'`; date picker shadcn (react-day-picker)           |
| Tes                | Vitest + Testing Library + jsdom (khusus paket ini)                                                      |

Pakai versi stabil terbaru masing-masing; ikuti dokumentasi resmi yang terpasang (baca `.d.ts`), bukan ingatan.
Hindari menambah library di luar tabel ini; bila benar-benar perlu, sebutkan di laporan.

### Aturan arsitektur untuk paket ini

- `admin-web` hanya boleh mengimpor:
  - **tipe** dari `admin-api` (`import type { AppType } ...`) — ekspor lewat subpath `@recap/admin-api/client`
    di `package.json` admin-api yang menunjuk ke `src/app.ts`;
  - `@recap/core` (murni, tanpa I/O) — mis. tipe `Permission`, `maskPhone`, template format tanggal.
- Dilarang: `@recap/db`, `@recap/services`, `@recap/config`, `@recap/ai`, dan impor runtime dari `admin-api`.
- Tambahkan aturan tersebut ke `.dependency-cruiser.cjs` (impor tipe dari admin-api diizinkan dengan `dependencyTypesNot: ['type-only']`).
- `tsconfig.json` paket ini: `"lib": ["ES2023", "DOM", "DOM.Iterable"]`, `"jsx": "react-jsx"`, tanpa `types: ["node"]`.

### Konvensi file (lanjutan revisi 02)

```text
apps/admin-web/src/
├─ main.tsx                      # entry
├─ app/                          # shell: router.tsx, layout.component.tsx, providers.tsx, auth-guard.component.tsx
├─ lib/                          # api.ts (hc client + error handling), query-client.ts, format.ts
├─ components/ui/                # hasil shadcn (dikecualikan dari cek nama file)
├─ components/                   # komponen bersama: data-table.component.tsx, empty-state.component.tsx, ...
└─ <modul>/                      # access · attendance · channels · recap · settings
   ├─ <nama>.page.tsx            # satu halaman/route
   ├─ <nama>.component.tsx       # komponen khusus modul
   ├─ <nama>.query.ts            # hook TanStack Query (useXxxQuery / useXxxMutation)
   ├─ <nama>.schema.ts           # skema zod form (bukan skema DB)
   └─ *.test.tsx
```
Perbarui `scripts/check-filenames.ts`: akhiran `.page.tsx`, `.component.tsx`, `.query.ts`, `.schema.ts` (khusus admin-web),
`.test.tsx`; pengecualian `main.tsx`, `components/ui/**`.

---

## Fase 0 — Inventaris API & penyesuaian kecil di backend

1. Ambil `GET /api/openapi.json` dan cocokkan dengan kebutuhan halaman di bawah. Buat tabel di laporan:
   kebutuhan → endpoint yang dipakai → **ada / perlu ditambah**.

   | Kebutuhan UI                                           | Kemungkinan endpoint                                                                                  |
   | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
   | Info user & izin untuk menampilkan menu                | `GET /api/auth/me` → **harus** mengembalikan `permissions: Permission[]` (dihitung dari core)         |
   | Ringkasan hari ini & besok                             | `GET /api/recap` (tanggal = hari ini/besok) + `GET /api/review` (jumlah) + `GET /api/channels/health` |
   | Rekap + detail + export                                | `GET /api/recap`, `GET /api/recap/details`, `GET /api/recap/export.csv`                               |
   | Antrean review + keputusan                             | `GET /api/review`, `POST /api/review/:invitationId/decision`                                          |
   | Daftar slot                                            | `GET /api/slots` (filter rentang tanggal & posisi)                                                    |
   | Daftar undangan per slot (untuk kehadiran)             | `GET /api/slots/:id/invitations` — **kemungkinan belum ada**                                          |
   | Buat slot, kirim undangan, tandai kehadiran            | `POST /api/slots`, `POST /api/invitations`, `POST /api/invitations/:id/attendance`                    |
   | Daftar posisi & daftar bot milik user (untuk dropdown) | `GET /api/positions`, `GET /api/channels` — **kemungkinan belum ada**                                 |
   | Status nomor + migrasi nomor (admin)                   | `GET /api/channels/health`, `POST /api/channels/:botId/move-number`                                   |
   | Pengaturan (admin)                                     | `GET /api/settings`, `PUT /api/settings/:key`                                                         |

2. Tambahkan **hanya** endpoint baca yang kurang, mengikuti konvensi revisi 02 (route → service → port → repository),
   dengan skema zod-openapi, pengecekan izin via `can()`/`ownerScope()`, dan tes route (termasuk "recruiter tidak bisa
   melihat bot orang lain"). Jangan mengubah kontrak endpoint yang sudah ada.
3. Ekspor `AppType` lewat subpath `@recap/admin-api/client` (hanya tipe).

Selesai bila: tabel inventaris lengkap, endpoint baru punya tes, `bun run check` hijau.

---

## Fase 1 — Kerangka aplikasi, login, dan navigasi berbasis izin

1. Buat paket `apps/admin-web` (`@recap/admin-web`) dengan script `dev`, `build`, `preview`, `typecheck`, `test`.
   Daftarkan di `bun run dev` root (berjalan bersama app lain).
2. Vite dev server port 5173 dengan **proxy** `/api` → `http://localhost:3200` (tanpa CORS; cookie tetap same-origin).
3. `lib/api.ts`: instance `hc<AppType>('/api')`; penanganan error terpusat:
   - 401 → hapus cache query, redirect ke `/login?next=<path saat ini>`;
   - 403 → toast "Anda tidak punya akses";
   - error validasi (400) → kembalikan detail field agar bisa ditampilkan di form;
   - format error mengikuti kontrak `{ error: { code, message } }`.
4. Halaman **Login** (`access/login.page.tsx`): email + password, pesan gagal generik, tombol disabled saat submit,
   menampilkan pesan khusus untuk 429 ("Terlalu banyak percobaan, coba lagi dalam beberapa menit").
5. **Auth guard**: semua route kecuali `/login` membutuhkan `GET /api/auth/me`; selama loading tampilkan skeleton.
6. **Layout**: sidebar (desktop) / bottom navigation atau drawer (HP), header berisi nama user, role, tombol keluar.
   Menu disembunyikan sesuai `permissions` dari `/auth/me` (server tetap menjadi penegak utama):

   | Menu              | Route       | Izin                                                             |
   | ----------------- | ----------- | ---------------------------------------------------------------- |
   | Ringkasan         | `/`         | `recap:own` atau `recap:all`                                     |
   | Rekap             | `/recap`    | `recap:own` atau `recap:all`                                     |
   | Antrean Review    | `/review`   | `review:own` atau `review:all`                                   |
   | Jadwal & Undangan | `/slots`    | `invite:own` atau `invite:all`                                   |
   | Nomor WhatsApp    | `/channels` | `health:own` / `health:all`; aksi migrasi butuh `channel:manage` |
   | Pengaturan        | `/settings` | `settings:manage`                                                |

   Route yang tidak diizinkan → halaman 403 sederhana (bukan crash, bukan halaman kosong).
7. Komponen bersama: `data-table`, `empty-state`, `error-state`, `page-header`, `confirm-dialog`, `status-badge`
   (warna & label Indonesia untuk setiap `rsvp_status` dan `attendance_status`, satu sumber kebenaran).

Tes wajib: menu sesuai izin per role; 401 dari API mengarah ke login dengan `next`; logout membersihkan cache.

---

## Fase 2 — Ringkasan, Rekap, dan Antrean Review

### Ringkasan (`/`)

- Kartu: interview **hari ini** dan **besok** (jumlah per status: Hadir/Konfirmasi, Menolak, Minta jadwal ulang, Belum membalas);
  jumlah antrean review (klik → `/review`); status nomor WA (badge hijau/merah; klik → `/channels`).
- Muat ulang otomatis tiap 60 detik (`refetchInterval`), hanya saat tab aktif.

### Rekap (`/recap`)

- Filter: rentang tanggal (default hari ini–7 hari ke depan), posisi, bot (hanya bot yang boleh dilihat). Semua filter di URL.
- Tabel ringkasan (tanggal × posisi × status) + tabel detail (nama, nomor tersamar, posisi, jam, status, kehadiran, tanda review).
- Tombol **Export CSV** (memakai endpoint export, mengikuti filter aktif).
- Status kosong yang jelas bila tidak ada data.

### Antrean Review (`/review`) — **mobile-first**

- Daftar kartu: nama/nomor tersamar, posisi & jadwal, **pesan terakhir kandidat**, status RSVP saat ini.
- Aksi per kartu: **Konfirmasi hadir**, **Menolak**, **Minta jadwal ulang**, **Abaikan** (bila endpoint mendukung) —
  aksi yang membalik penolakan atau di luar transisi normal meminta **alasan** (wajib, sesuai aturan state machine).
- Setelah aksi: kartu hilang dari daftar (optimistic update dengan rollback bila gagal) + toast.
- Pesan kandidat ditampilkan sebagai **teks biasa** (jangan pernah `dangerouslySetInnerHTML`).

Tes wajib: filter rekap tersinkron dengan URL; alasan wajib muncul pada override; rollback saat API gagal.

---

## Fase 3 — Jadwal, Undangan, dan Kehadiran hari-H

### Jadwal & Undangan (`/slots`)

- Daftar slot (tanggal, jam WIB, posisi, lokasi, jumlah undangan per status), filter rentang tanggal & posisi.
- **Buat slot**: posisi (dropdown), tanggal + jam (WIB), lokasi. Validasi: tidak boleh di masa lalu.
- **Detail slot** (`/slots/:id`): daftar undangan + form **Undang kandidat** (bot, nomor HP, nama opsional).
  Nomor divalidasi di form dengan aturan yang sama seperti core (`normalizePhone`), tampilkan hasil normalisasi
  (`+62812…`) sebelum kirim. Setelah sukses: toast "Undangan masuk antrean pengiriman" (pesan dikirim gateway, bukan instan).
- **[TANYA]** Undangan massal (tempel banyak nomor sekaligus) — kerjakan sekarang atau revisi berikutnya?
  Bila sekarang: lakukan di sisi klien dengan memanggil endpoint undangan satu per satu (maks. 3 paralel),
  tampilkan progres dan daftar yang gagal; jangan membuat endpoint bulk baru tanpa persetujuan.

### Kehadiran hari-H (`/slots/:id/attendance`) — **mobile-first**

- Daftar kandidat slot dengan dua tombol besar: **Hadir** / **Tidak datang**; tampilkan status RSVP sebagai konteks.
- Tombol aktif hanya saat/sesudah jam mulai (aturan `canRecordAttendance` dari core); sebelum itu tampilkan
  "Bisa diisi mulai pukul 09.00 WIB".
- Pencarian cepat by nama/4 digit terakhir nomor.

Tes wajib: validasi nomor & tampilan normalisasi; tombol kehadiran nonaktif sebelum jadwal.

---

## Fase 4 — Nomor WhatsApp & Pengaturan

### Nomor WhatsApp (`/channels`)

- Kartu per bot: nama bot, nomor (tersamar), status (`active` / `pending_qr` / `banned` / `retired`),
  terakhir terhubung, pesan masuk/keluar 24 jam, outbox gagal.
- Aksi **Pindah nomor** (hanya `channel:manage`): dialog konfirmasi dua langkah yang menjelaskan akibatnya
  (nomor lama dinonaktifkan, perlu scan QR untuk nomor baru, history tetap). Setelah sukses tampilkan instruksi
  "Restart wa-gateway lalu scan QR dari terminal" — **menampilkan QR di UI di luar lingkup revisi ini**.

### Pengaturan (`/settings`) — hanya `settings:manage`

- Saklar: `llm.enabled` (Gemini), `ml.enabled`, `reply.auto_enabled`; angka: `classifier.min_confidence` (0.5–1.0),
  `reply.human_hold_minutes` (0–240). Setiap item punya penjelasan singkat dalam bahasa awam.
- Opsi menimpa per bot (bila endpoint mendukung `bot_id`); tampilkan mana yang global dan mana yang override.
- Perubahan disimpan per item dengan konfirmasi untuk saklar Gemini (menjelaskan bahwa isi pesan kandidat dikirim ke Google).
- Info "Perubahan berlaku dalam ±10 detik, tanpa restart".

Tes wajib: halaman tidak bisa diakses tanpa `settings:manage`; validasi rentang angka.

---

## Fase 5 — Build, deploy, dan dokumentasi

1. **Production**: `vite build` → `apps/admin-web/dist`. Tambahkan target image Caddy yang menyertakan hasil build:
   stage build (oven/bun) → `FROM caddy:2` + salin `dist` ke `/srv/admin-web` + `Caddyfile`.
   `Caddyfile`: `/api/*` → `admin-api:3200`, `/mcp` → `mcp-server:3100`, sisanya file statis dengan SPA fallback
   (`try_files {path} /index.html`), header keamanan (`Content-Security-Policy` ketat tanpa inline script,
   `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`), cache panjang untuk `/assets/*`,
   tanpa cache untuk `index.html`.
2. Update `infra/compose.prod.yml` (service caddy memakai image hasil build tersebut) dan
   `ADMIN_ALLOWED_ORIGINS` di contoh env production (domain sebenarnya).
3. CI: tambahkan build `admin-web` dan tesnya.
4. Dokumentasi: README (cara menjalankan UI, akun dev, peta halaman ↔ izin), ADR-16 (UI admin: React + Vite,
   Hono RPC, SPA disajikan Caddy, same-origin cookie), runbook (cara memberi akses user baru).

---

## Standar kualitas (berlaku di semua fase)

- Setiap halaman punya status **loading** (skeleton), **kosong**, dan **error** dengan tombol coba lagi.
- Semua aksi tulis: tombol disabled saat proses, toast sukses/gagal, invalidasi query terkait.
- Aksi berisiko (pindah nomor, override penolakan, saklar Gemini) selalu lewat dialog konfirmasi.
- Aksesibilitas dasar: label pada semua input, fokus terlihat, bisa dioperasikan dengan keyboard, kontras cukup.
- Nomor telepon selalu tersamar kecuali endpoint memberi nomor lengkap untuk user yang berhak.
- Tidak ada token/rahasia di `localStorage`; autentikasi hanya lewat cookie HttpOnly.
- Teks pesan kandidat dan input user tidak pernah dirender sebagai HTML.

## Di luar lingkup

- Menampilkan QR WhatsApp di UI dan update real-time (SSE) — revisi berikutnya.
- Manajemen user dari UI (buat user, reset password) — tetap lewat CLI.
- Endpoint bulk baru, Redis, WebSocket, i18n multi-bahasa, dark mode (boleh bila gratis dari shadcn).

## Laporan akhir

1. Commit per fase.
2. Tabel inventaris API dari Fase 0 dan endpoint yang ditambahkan.
3. Daftar halaman beserta izin yang dibutuhkan.
4. Library yang ditambahkan di luar tabel keputusan teknis (bila ada) dan alasannya.
5. Hal yang belum selesai, risiko, dan saran revisi berikutnya.
