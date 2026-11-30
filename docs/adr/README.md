# Architecture Decision Records

Keputusan lengkap beserta alasannya ada di dokumen desain "Desain Arsitektur: Recruiter Recap Bot (WA + MCP)".
Ringkasan yang ditegakkan di kode:

| ADR | Keputusan                                                           | Ditegakkan oleh                                                                        |
| --- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 01  | `bot_id` = identitas, nomor WA = channel                            | Skema `bots` / `wa_accounts`, unique parsial satu channel hidup                        |
| 02  | Modular monolith, satu Postgres, queue di Postgres                  | `pg-boss`, `compose.prod.yml`                                                          |
| 03  | Logika bisnis hanya di `packages/core`                              | `.dependency-cruiser.cjs` (`bun run arch`)                                             |
| 04  | Klasifikasi intent terhadap undangan aktif                          | `AttendanceService.handleInbound`                                                      |
| 05  | RSVP ≠ kehadiran                                                    | Kolom terpisah; `attendance:mark` hanya recruiter                                      |
| 06  | State machine + riwayat append-only                                 | `rsvp-state-machine.ts`, tabel `invitation_events`                                     |
| 07  | Semua pesan keluar lewat outbox                                     | `OutboxSender` satu-satunya pemanggil `sendText`                                       |
| 08  | Channel diabstraksikan                                              | Port `ChannelProvider`                                                                 |
| 09  | Operasi admin tidak diekspos ke LLM                                 | Tidak ada tool tulis di `apps/mcp-server`                                              |
| 10  | Klasifikasi berantai: aturan → ML ringan → LLM (saklar)             | `ChainClassifier`, `app_settings`                                                      |
| 11  | Drizzle ORM; semua akses DB hanya lewat repository di `packages/db` | `bun run arch` (apps dilarang impor `drizzle-orm`/`pg`/skema), uji kontrak skema di CI |

ADR baru: tambahkan file `NNNN-judul.md` (konteks, keputusan, konsekuensi) dan baris di tabel ini.
