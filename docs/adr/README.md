# Architecture Decision Records

Keputusan lengkap beserta alasannya ada di dokumen desain "Desain Arsitektur: Recruiter Recap Bot (WA + MCP)".
Ringkasan yang ditegakkan di kode:

| ADR | Keputusan                                                              | Ditegakkan oleh                                                                                 |
| --- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 01  | `bot_id` = identitas, nomor WA = channel                               | Skema `bots` / `wa_accounts`, unique parsial satu channel hidup                                 |
| 02  | Modular monolith, satu Postgres, queue di Postgres                     | `pg-boss`, `compose.prod.yml`                                                                   |
| 03  | Aturan bisnis hanya di `packages/core`                                 | `.dependency-cruiser.cjs` (`bun run arch`)                                                      |
| 04  | Klasifikasi intent terhadap undangan aktif                             | `InboundService.handleInbound` (`packages/services`)                                            |
| 05  | RSVP ≠ kehadiran                                                       | Kolom terpisah; `attendance:mark` hanya recruiter                                               |
| 06  | State machine + riwayat append-only                                    | `attendance/rsvp.rules.ts`, tabel `invitation_events`                                           |
| 07  | Semua pesan keluar lewat outbox                                        | `OutboxSender` satu-satunya pemanggil `sendText`                                                |
| 08  | Channel diabstraksikan                                                 | Port `ChannelProvider`                                                                          |
| 09  | Operasi admin tidak diekspos ke LLM                                    | Tidak ada tool tulis di `apps/mcp-server`                                                       |
| 10  | Klasifikasi berantai: aturan → ML ringan → LLM (saklar)                | `ChainClassifier`, `app_settings`                                                               |
| 11  | Drizzle ORM; semua akses DB hanya lewat repository di `packages/db`    | `bun run arch` (apps dilarang impor `drizzle-orm`/`pg`/skema), uji kontrak skema di CI          |
| 12  | Izin terpusat `can()` di core; role = data, bukan percabangan kode     | `access/permissions.rules.ts` (`PERMISSIONS`), tes izin per role                                |
| 13  | Admin API Hono + OpenAPI dari zod; Swagger hanya di non-production     | `apps/admin-api` (`@hono/zod-openapi`), tes `/api/docs` di production → 404                     |
| 14  | Lapisan `packages/services` untuk use case bersama CLI/MCP/API         | `createServices()`; aturan `services-*` di `bun run arch`                                       |
| 15  | Satu kosakata modul lintas lapisan; core tanpa use case; akhiran       | `bun run arch` + `bun run names` — [0015](0015-modul-lintas-lapisan.md)                         |
| 16  | Admin UI React + Vite, Hono RPC, SPA di Caddy, cookie same-origin      | `apps/admin-web`, aturan `admin-web-*` di `bun run arch` — [0016](0016-admin-ui-react-vite.md)  |
| 17  | Semua operasi lewat Admin UI (termasuk scan QR); CLI hanya darurat     | `wa_accounts.qr_code`, reconcile gateway, `apps/admin` — [0017](0017-operasi-lewat-admin-ui.md) |
| 18  | Asisten WhatsApp: FAQ + jadwal, pesan tunggu manusiawi, data ke Gemini | `AgentReplyService`, `agent.profile`, satu akun satu bot — [0018](0018-asisten-whatsapp.md)     |
| 19  | Percakapan: kotak masuk, balas dari browser lewat nomor bot            | `InboxService`, `/conversations`, outbox `manual` — [0019](0019-percakapan-kotak-masuk.md)      |

ADR baru: tambahkan file `NNNN-judul.md` (konteks, keputusan, konsekuensi) dan baris di tabel ini.
