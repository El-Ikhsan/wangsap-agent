# Revisi 02 — Merapikan struktur: satu kosakata modul, satu konvensi nama

Baca `CLAUDE.md` dulu. Revisi ini **hanya memindah, memecah, dan mengganti nama**.
**Tidak ada perubahan perilaku**: endpoint, tool MCP, perintah CLI, skema database, dan hasil tes harus sama.

Aturan kerja:

- Pakai `git mv` untuk memindah file (supaya riwayat git tetap tersambung).
- Kerjakan langkah **berurutan**. Di akhir tiap langkah: `bun run check` hijau, lalu **satu commit**
  (`refactor(<area>): ...`). Jangan lanjut bila belum hijau.
- Jika isi sebuah file ternyata tidak cocok dengan pemetaan di bawah, putuskan berdasarkan
  **Konvensi** (bagian 1) dan catat di laporan. **Berhenti dan tanya** hanya bila keputusan itu
  bisa mengubah perilaku.

---

## 1. Konvensi (target)

### 1.1 Delapan modul — nama yang SAMA di setiap lapisan

| Modul            | Cakupan                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `access`         | recruiter, role, izin (`can`, `ownerScope`), session, login, audit log                               |
| `channels`       | bot, nomor WA (`wa_accounts`), auth state WA, kesehatan nomor, migrasi nomor, port `ChannelProvider` |
| `messaging`      | kontak, percakapan, pesan, outbox, template balasan, teks pesan ke kandidat, auto-reply              |
| `attendance`     | posisi, slot, undangan, event undangan, aturan RSVP, kehadiran, pengingat H-1, antrean review        |
| `classification` | port klasifier, klasifier aturan, rantai klasifier (ONNX/Gemini ada di `packages/ai`)                |
| `recap`          | rekap, detail, export                                                                                |
| `settings`       | saklar runtime (`app_settings`)                                                                      |
| `shared`         | utilitas **tanpa domain** saja: telepon, teks, jam, id, error dasar                                  |

Lapisan yang memakai nama modul ini: `core/src/<modul>/`, `db/src/schema/<modul>.schema.ts`,
`db/src/repositories/<modul>/`, `services/src/<modul>/`, `apps/*/src/<modul>/`.

### 1.2 Peran setiap paket

| Paket      | Berisi                                                                                                   | Tidak boleh berisi                       |
| ---------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `core`     | tipe, **port** (interface), **rules** (fungsi murni), konstanta, template teks                           | orkestrasi/use case, I/O, dependensi npm |
| `services` | **use case**: alur yang merangkai port + rules + izin, dipanggil CLI/MCP/API/worker                      | definisi port, SQL, framework HTTP       |
| `db`       | skema Drizzle, repository (implementasi port core), client, migrasi, seed                                | aturan bisnis                            |
| `ai`       | implementasi `IntentClassifier` (ONNX, Gemini)                                                           | —                                        |
| `config`   | env (zod), logger                                                                                        | —                                        |
| `apps/*`   | composition root + adapter khusus app (HTTP route, tool MCP, handler job, adapter Baileys, perintah CLI) | aturan bisnis, query database            |

### 1.3 Nama file: `kebab-case.<peran>.ts`

| Akhiran          | Isi                                                                       | Tempat   |
| ---------------- | ------------------------------------------------------------------------- | -------- |
| `.types.ts`      | tipe/entitas, union status                                                | core     |
| `.port.ts`       | interface yang diimplementasikan di luar core                             | core     |
| `.rules.ts`      | fungsi murni aturan bisnis                                                | core     |
| `.constants.ts`  | konstanta (kunci setting, daftar status)                                  | core     |
| `.templates.ts`  | pembentuk teks ke kandidat                                                | core     |
| `.classifier.ts` | implementasi `IntentClassifier`                                           | core, ai |
| `.service.ts`    | use case                                                                  | services |
| `.schema.ts`     | tabel/view Drizzle                                                        | db       |
| `.repository.ts` | implementasi port (termasuk query baca — **tidak ada lagi `.reader.ts`**) | db       |
| `.routes.ts`     | route HTTP                                                                | apps     |
| `.middleware.ts` | middleware HTTP                                                           | apps     |
| `.tools.ts`      | tool MCP                                                                  | apps     |
| `.handler.ts`    | penerima event/job/loop                                                   | apps     |
| `.adapter.ts`    | integrasi pihak ketiga khusus app (Baileys)                               | apps     |
| `.commands.ts`   | perintah CLI                                                              | apps     |
| `.factory.ts`    | perakit objek yang kompleks                                               | apps     |
| `.test.ts`       | tes, **di sebelah** file yang dites                                       | semua    |

Pengecualian (boleh tanpa akhiran): `index.ts` (hanya re-export / composition root app),
`app.ts`, file di folder `shared/`, `bin/`, `http/`, `testing/`, file berawalan `_`, dan file konfigurasi
(`tsup.config.ts`, `drizzle.config.ts`).

Nama kelas: tanpa prefiks teknologi di dalam paketnya sendiri (`InvitationRepository`, bukan `PgInvitationRepository`).
Tidak boleh ada dua file berbasis nama sama di satu paket (mis. dua `auth.ts`, dua `errors.ts`).

---

## 2. Langkah 0 — Baseline (tanpa mengubah kode)

Simpan pembanding di `/tmp/baseline/` (jangan di-commit):

1. Jumlah tes yang lolos per paket (`bun run test`) → `tests.txt`.
2. Spesifikasi OpenAPI: jalankan admin-api (non-production), simpan `GET /api/openapi.json` → `openapi.json`.
3. Daftar tool MCP beserta inputSchema (`tools/list`) → `mcp-tools.json`.
4. `bun run admin --help` dan `--help` tiap perintah → `cli-help.txt`.
5. Pastikan `bun run db:generate` saat ini **tidak menghasilkan migrasi baru** (skema sinkron).

Langkah-langkah berikutnya diverifikasi terhadap baseline ini.

---

## 3. Langkah 1 — `packages/config` & `packages/ai`

| Lama                                 | Baru                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `config/src/index.ts` (env + logger) | `config/src/env.ts`, `config/src/logger.ts`, `config/src/index.ts` (re-export) |
| `ai/src/gemini-intent-classifier.ts` | `ai/src/gemini.classifier.ts`                                                  |
| `ai/src/onnx-intent-classifier.ts`   | `ai/src/onnx.classifier.ts`                                                    |

---

## 4. Langkah 2 — `packages/core` (hanya tipe, port, rules, konstanta, template)

Setiap modul punya `index.ts` yang me-re-export isinya. `core/src/index.ts` hanya me-re-export `index.ts` tiap modul.

| Lama                                                                                                    | Baru                                                                                                 |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `shared/types.ts` → `Viewer`, `Role`                                                                    | `access/access.types.ts`                                                                             |
| `shared/types.ts` → `Uuid`                                                                              | `shared/ids.ts`                                                                                      |
| `shared/types.ts` → `Clock`, `systemClock`                                                              | `shared/clock.ts`                                                                                    |
| `shared/permissions.ts` (+test)                                                                         | `access/permissions.rules.ts` (+`.test.ts`)                                                          |
| `shared/phone.ts` (+test)                                                                               | tetap `shared/phone.ts` (+test)                                                                      |
| `attendance/ports.ts` → tipe `Invitation`, `RsvpChange`                                                 | `attendance/attendance.types.ts`                                                                     |
| `attendance/ports.ts` → interface `InvitationRepository`                                                | `attendance/attendance.port.ts` (ganti nama jadi `InvitationStore`)                                  |
| `attendance/rsvp-state-machine.ts` (+test)                                                              | `attendance/rsvp.rules.ts` (+test) — termasuk `canRecordAttendance`                                  |
| `RSVP_STATUSES`, `RsvpStatus`, `Actor`                                                                  | `attendance/attendance.types.ts`                                                                     |
| `attendance/attendance.service.ts` (+test)                                                              | **pindah ke services** (Langkah 4)                                                                   |
| `channel/channel-provider.ts` → tipe event (`InboundEvent`, `AckEvent`, `ConnectionState`)              | `channels/channels.types.ts`                                                                         |
| `channel/channel-provider.ts` → `ChannelProvider`, `ChannelHandlers`                                    | `channels/channel.port.ts`                                                                           |
| `classification/classifier.ts` → `Intent`, `INTENTS`, `ClassificationInput/Result`, `InvitationContext` | `classification/classification.types.ts`                                                             |
| `classification/classifier.ts` → `IntentClassifier`                                                     | `classification/classifier.port.ts`                                                                  |
| `classification/classifier.ts` → `intentToRsvp`                                                         | `attendance/intent.rules.ts` (attendance boleh bergantung pada classification, **bukan sebaliknya**) |
| `classification/rule-classifier.ts` → `normalizeText`                                                   | `shared/text.ts`                                                                                     |
| `classification/rule-classifier.ts` → `RuleClassifier`                                                  | `classification/rule.classifier.ts`                                                                  |
| `classification/chain-classifier.ts`                                                                    | `classification/chain.classifier.ts`                                                                 |
| `classification/rule-classifier.test.ts`                                                                | pecah: `rule.classifier.test.ts` + `chain.classifier.test.ts`                                        |
| `recap/recap.service.ts` → `RecapFilter`, `RecapRow`, `RecapDetailRow`                                  | `recap/recap.types.ts`                                                                               |
| `recap/recap.service.ts` → `RecapReader`                                                                | `recap/recap.port.ts` (ganti nama jadi `RecapStore`)                                                 |
| `recap/recap.service.ts` → `RecapService`                                                               | **pindah ke services** (Langkah 4)                                                                   |
| `recruitment/messages.ts` (+test)                                                                       | `messaging/candidate-message.templates.ts` (+test) — `formatJakarta` → `shared/datetime.ts`          |
| `settings/settings.ts` → `SETTINGS`                                                                     | `settings/settings.constants.ts`                                                                     |
| `settings/settings.ts` → `SettingsReader`                                                               | `settings/settings.port.ts`                                                                          |
| (interface yang sekarang ada di `services/src/ports.ts`)                                                | port core di modul yang sesuai (`<modul>.port.ts`)                                                   |

Port baru yang dibutuhkan agar app/services tidak bergantung pada tipe `@recap/db`
(nama interface → modul): `OutboxStore`, `MessageStore`, `ConversationStore` → `messaging/messaging.port.ts`;
`ChannelStore`, `WaAuthStore`, `ChannelHealthStore` → `channels/channels.port.ts`;
`RecruiterStore`, `SessionStore`, `AuditLog` → `access/access.port.ts`;
`SlotStore`, `ReviewStore`, `ReminderStore` → `attendance/attendance.port.ts`.
Bentuk method = method repository yang sudah ada (jangan diubah).

Status daftar (`RSVP_STATUSES`, `ROLES`, dll.) **didefinisikan sekali di core**; `db/schema` mengimpornya
dari core (hapus duplikat di `db/src/schema/enums.ts`).

---

## 5. Langkah 3 — `packages/db`

### Skema (verifikasi wajib: `bun run db:generate` → **tidak ada migrasi baru**)

| Lama                                                               | Baru                           |
| ------------------------------------------------------------------ | ------------------------------ |
| `schema/identity.ts` → `recruiters`                                | `schema/access.schema.ts`      |
| tabel `sessions` (dari migrasi 0002, di mana pun sekarang)         | `schema/access.schema.ts`      |
| `schema/operations.ts` → `audit_log`                               | `schema/access.schema.ts`      |
| `schema/identity.ts` → `bots`, `wa_accounts`, `wa_auth_state`      | `schema/channels.schema.ts`    |
| `schema/conversation.ts` → `contacts`, `conversations`, `messages` | `schema/messaging.schema.ts`   |
| `schema/operations.ts` → `outbox`, `reply_templates`               | `schema/messaging.schema.ts`   |
| `schema/recruitment.ts`                                            | `schema/attendance.schema.ts`  |
| `schema/operations.ts` → `app_settings`                            | `schema/settings.schema.ts`    |
| `schema/views.ts` (`v_recap`)                                      | `schema/recap.schema.ts`       |
| `schema/enums.ts`                                                  | dihapus (pakai konstanta core) |
| `schema/_helpers.ts`                                               | tetap                          |

Jangan mengubah **nama** tabel, kolom, constraint, atau index — hanya memindah definisinya.
Jika `db:generate` menghasilkan apa pun, itu tanda ada yang berubah: perbaiki, jangan commit migrasinya.

### Repository — dikelompokkan per modul, satu akhiran

| Lama                                                 | Baru                                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `recruiter.repository.ts` → `findViewerByEmail` dll. | `repositories/access/recruiter.repository.ts`                                             |
| `recruiter.repository.ts` → `audit()`                | `repositories/access/audit.repository.ts`                                                 |
| `session.repository.ts`                              | `repositories/access/session.repository.ts`                                               |
| `channel.repository.ts` → `ChannelRepository`        | `repositories/channels/channel.repository.ts`                                             |
| `channel.repository.ts` → `WaAuthRepository`         | `repositories/channels/wa-auth.repository.ts`                                             |
| `ops.reader.ts` → `botHealth`                        | `repositories/channels/channel-health.repository.ts`                                      |
| `conversation.repository.ts`                         | `repositories/messaging/conversation.repository.ts`                                       |
| `message.repository.ts`                              | `repositories/messaging/message.repository.ts`                                            |
| `outbox.repository.ts`                               | `repositories/messaging/outbox.repository.ts`                                             |
| `invitation.repository.ts`                           | `repositories/attendance/invitation.repository.ts`                                        |
| `recruitment.repository.ts` → `invite`               | gabung ke `repositories/attendance/invitation.repository.ts`                              |
| `recruitment.repository.ts` → `createSlot`           | `repositories/attendance/slot.repository.ts`                                              |
| `reminders.repository.ts`                            | `repositories/attendance/reminder.repository.ts`                                          |
| `ops.reader.ts` → `needsReview`                      | `repositories/attendance/review.repository.ts`                                            |
| `recap.reader.ts`                                    | `repositories/recap/recap.repository.ts`                                                  |
| `settings.repository.ts`                             | `repositories/settings/settings.repository.ts`                                            |
| `cli/migrate.ts`                                     | `bin/migrate.ts` (update script `db:migrate`)                                             |
| `reference/schema.sql`                               | **hapus** — sudah usang (tidak mencakup 0001/0002); penjaganya `test/schema-contract.sql` |

Setiap repository `implements` port core yang sesuai. Hapus prefiks `Pg` dari semua nama kelas.

`createRepositories(db)` mengembalikan objek **berkelompok per modul**:

```ts
{ access: { recruiters, sessions, audit }, channels: { channels, waAuth, health },
  messaging: { conversations, messages, outbox }, attendance: { invitations, slots, reminders, review },
  recap: { recap }, settings: { settings } }
```
Perbarui semua pemakai.

---

## 6. Langkah 4 — `packages/services` (semua use case di sini)

| Lama                                                                                 | Baru                                                                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `core/attendance/attendance.service.ts` (`handleInbound`) (+test)                    | `services/attendance/inbound.service.ts` (+test)                                                      |
| `admin-commands.ts` → `createSlot`, `invite`, `markAttendance`, `setRsvp`            | `services/attendance/invitation.service.ts`                                                           |
| `read-services.ts` / admin-commands → daftar & keputusan needs-review                | `services/attendance/review.service.ts`                                                               |
| `admin-commands.ts` → `createBot`, `moveBotToNumber`                                 | `services/channels/channel.service.ts`                                                                |
| `read-services.ts` → `botHealth`                                                     | `services/channels/channel.service.ts`                                                                |
| `core/recap/recap.service.ts` + `read-services.ts` → rekap, detail, `exportRecapCsv` | `services/recap/recap.service.ts`                                                                     |
| `admin-commands.ts` → `setSetting`                                                   | `services/settings/settings.service.ts`                                                               |
| `auth.ts`                                                                            | `services/access/auth.service.ts`                                                                     |
| `apps/worker/src/reply/reply-router.ts`                                              | `services/messaging/auto-reply.service.ts`                                                            |
| `errors.ts`                                                                          | `services/shared/errors.ts`                                                                           |
| `ports.ts`                                                                           | **hapus** — isinya sudah jadi port di core (Langkah 2)                                                |
| `services.test.ts`                                                                   | pecah ke `*.service.test.ts` di sebelah masing-masing                                                 |
| `apps/admin-api/src/testing/fakes.ts`                                                | `services/testing/fakes.ts`, diekspor lewat subpath `"./testing"` di `package.json` (hanya untuk tes) |

Service hanya bergantung pada **port core** (bukan tipe `@recap/db`). `services/src/index.ts` mengekspor
`createServices(deps)` yang berkelompok per modul, sama seperti repository.

---

## 7. Langkah 5 — `apps/*` (satu commit per app)

Aturan: `src/index.ts` = composition root, **satu-satunya** file app yang boleh mengimpor `@recap/db`
(plus `src/bin/*`). File lain bergantung pada `@recap/services` / port core.

### admin-api

| Lama                            | Baru                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `middleware/csrf.ts`            | `http/csrf.middleware.ts`                                                                                                           |
| `middleware/session.ts`         | `http/session.middleware.ts`                                                                                                        |
| `middleware/require.ts`         | `http/require-permission.middleware.ts`                                                                                             |
| `rate-limit.ts`                 | `http/rate-limit.middleware.ts`                                                                                                     |
| `middleware/errors.ts`          | `http/error.middleware.ts`                                                                                                          |
| `types.ts` (Hono Env/Variables) | `http/context.types.ts`                                                                                                             |
| `router.ts`                     | periksa isinya: jika hanya menggabungkan route → satukan ke `app.ts`; jika lebih → `http/router.ts` (catat di laporan)              |
| `routes/auth.ts`                | `access/auth.routes.ts`                                                                                                             |
| `routes/channels.ts`            | `channels/channels.routes.ts`                                                                                                       |
| `routes/slots.ts`               | `attendance/slots.routes.ts`                                                                                                        |
| `routes/invitations.ts`         | `attendance/invitations.routes.ts`                                                                                                  |
| `routes/review.ts`              | `attendance/review.routes.ts`                                                                                                       |
| `routes/recap.ts`               | `recap/recap.routes.ts`                                                                                                             |
| `routes/settings.ts`            | `settings/settings.routes.ts`                                                                                                       |
| `app.test.ts`                   | pecah: tes per route → `*.routes.test.ts` di sebelahnya; tes lintas-fitur (CSRF, 401, `/docs` di production) tetap di `app.test.ts` |
| `testing/fakes.ts`              | dihapus (pindah ke `@recap/services/testing`)                                                                                       |

### mcp-server

| Lama             | Baru                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| `tools/index.ts` | `recap/recap.tools.ts`, `attendance/review.tools.ts`, `channels/health.tools.ts` (pendaftaran di `index.ts`) |
| `auth.ts`        | `access/token.middleware.ts`                                                                                 |

### wa-gateway

| Lama                          | Baru                                                           |
| ----------------------------- | -------------------------------------------------------------- |
| `baileys/baileys-provider.ts` | `channels/baileys.adapter.ts`                                  |
| `baileys/pg-auth-state.ts`    | `channels/wa-auth-state.adapter.ts` (pakai port `WaAuthStore`) |
| `inbound/inbound-handler.ts`  | `messaging/inbound.handler.ts`                                 |
| `outbox/outbox-sender.ts`     | `messaging/outbox-sender.handler.ts`                           |
| `health.ts`                   | `http/health.ts`                                               |

### worker

| Lama                                              | Baru                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `jobs/classify-message.ts`                        | `classification/classify-message.handler.ts`                                                           |
| job pengingat yang ditulis langsung di `index.ts` | `attendance/h1-reminder.handler.ts`                                                                    |
| `classifier-factory.ts`                           | `classification/classifier.factory.ts`                                                                 |
| `reply/reply-router.ts`                           | dihapus (pindah ke `services/messaging/auto-reply.service.ts`)                                         |
| `migrate.ts`                                      | `bin/migrate.ts` — update `tsup.config.ts` dan `command` service `migrate` di `infra/compose.prod.yml` |

### admin (CLI)

| Lama                        | Baru                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts` (semua perintah) | `index.ts` (composition root + program) + `commands/<modul>.commands.ts` (`access`, `channels`, `attendance`, `settings`, `dev` untuk seed) |
| `prompt.ts`                 | `cli/password-prompt.ts`                                                                                                                    |

---

## 8. Langkah 6 — Penegakan otomatis

Tambahkan ke `.dependency-cruiser.cjs` (severity `error`):

1. `apps-db-only-in-composition-root`: dari `^apps/[^/]+/src/` **kecuali** `src/index.ts` dan `src/bin/` → ke `@recap/db` / `^packages/db/` dilarang.
2. `core-modules-via-index`: dari `^packages/core/src/([^/]+)/` ke `^packages/core/src/(?!$1/)[^/]+/(?!index\.ts$)` dilarang
   (antar-modul core hanya lewat `index.ts` modul tujuan).
3. `classification-not-depends-on-attendance`: `packages/core/src/classification/` → `packages/core/src/attendance/` dilarang.
4. `services-not-imported-by-core-or-db`.
5. `testing-only-in-tests`: impor `@recap/services/testing` hanya dari file `*.test.ts`.

Buat `scripts/check-filenames.ts` (jalan di Node via tsx) yang memeriksa semua `*.ts` di `apps/*/src` dan
`packages/*/src` sesuai tabel akhiran + pengecualian di 1.3, dan gagal bila ada dua file berbasis nama sama
di satu paket. Tambahkan ke script `check` (`bun run lint && bun run typecheck && bun run arch && bun run names && bun run test`).

---

## 9. Langkah 7 — Verifikasi akhir terhadap baseline

Semua harus identik dengan `/tmp/baseline/`:

- jumlah tes lolos **≥ baseline** (tidak ada tes yang hilang; boleh bertambah karena pemecahan file),
- `openapi.json` identik (`diff` kosong),
- daftar tool MCP identik,
- `--help` CLI identik,
- `bun run db:generate` → tidak ada migrasi baru; `bun run db:test` → SEMUA LOLOS.

Bukti grep (harus kosong):

```bash
grep -rln "from '@recap/db'" apps --include=*.ts | grep -v "/src/index.ts$" | grep -v "/src/bin/"
find apps packages -path '*/node_modules' -prune -o -name '*.reader.ts' -print
find packages/services -name 'ports.ts' -o -name '*.port.ts'
grep -rn "class Pg" packages
```

---

## 10. Langkah 8 — Dokumentasi

1. Pindahkan `revisi-01.md` dan file ini ke `docs/tasks/`.
2. Generate ulang `STRUKTUR.md` → `docs/STRUKTUR.md` (pohon semua file yang dilacak git, tanpa `node_modules`/`dist`),
   dan tambahkan script `bun run docs:tree` untuk membuatnya ulang.
3. `README.md`: perbarui bagian struktur folder dengan tabel modul (1.1) dan peran paket (1.2).
4. `docs/adr/README.md`: tambah ADR-15 "Satu kosakata modul lintas lapisan; core tanpa use case; konvensi akhiran file".
5. `CLAUDE.md`: ganti bagian "Aturan arsitektur" dan "Konvensi kode" dengan ringkasan bagian 1 file ini
   (tabel modul, peran paket, tabel akhiran, aturan "hanya index.ts yang impor @recap/db"), supaya file baru
   otomatis mengikuti konvensi.
6. Periksa `.vscode/settings.json`: pertahankan hanya pengaturan proyek (formatter Biome, dsb.); hapus path/preferensi pribadi.

---

## Di luar lingkup

- Mengubah logika, nama endpoint, kontrak API, tool MCP, perintah CLI, atau skema database.
- Menambah fitur atau dependensi baru (kecuali yang dibutuhkan `check-filenames.ts`, sebaiknya tanpa dependensi).

## Laporan akhir

1. Commit per langkah (hash + judul).
2. Penyimpangan dari tabel pemetaan beserta alasannya (termasuk keputusan soal `router.ts`).
3. Hasil verifikasi terhadap baseline (tes sebelum/sesudah, diff OpenAPI, MCP, CLI, db:generate).
4. Pohon struktur final (`docs/STRUKTUR.md`).
