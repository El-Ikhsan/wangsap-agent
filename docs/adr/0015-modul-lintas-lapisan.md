# ADR-15 — Satu kosakata modul lintas lapisan; core tanpa use case; konvensi akhiran file

Status: diterima (2026-11-30). Rincian pelaksanaan: `docs/tasks/revisi-02-struktur.md`.

## Konteks

Sesudah revisi-01 (role supervisor, `packages/services`, Admin API) satu konsep punya nama berbeda di
setiap lapisan: `recruitment` di skema, `RecruitmentRepository` + `OpsReader` di db, `admin-commands` dan
`read-services` di services, `routes/` dan `middleware/` di admin-api. Use case (`AttendanceService`,
`RecapService`) masih tinggal di `packages/core` bersama aturan murni. Mencari "semua kode tentang undangan"
berarti menebak nama di lima tempat, dan file baru tidak punya pola yang jelas.

## Keputusan

1. **Delapan modul dengan nama yang sama di setiap lapisan**: `access`, `channels`, `messaging`,
   `attendance`, `classification`, `recap`, `settings`, `shared` — di `core/src/<modul>/`,
   `db/src/schema/<modul>.schema.ts`, `db/src/repositories/<modul>/`, `services/src/<modul>/`,
   `apps/*/src/<modul>/`.
2. **Peran paket tegas**: `core` hanya tipe, port, rules, konstanta, template (tanpa use case, I/O, npm);
   `services` berisi use case dan hanya bergantung pada port core; `db` mengimplementasikan port;
   apps = composition root + adapter. Di apps, hanya `src/index.ts` dan `src/bin/*` yang mengimpor `@recap/db`.
3. **Nama file `kebab-case.<peran>.ts`** (`.types`, `.port`, `.rules`, `.service`, `.repository`,
   `.routes`, `.handler`, …) dengan daftar pengecualian kecil (`index.ts`, `app.ts`, folder `shared/`,
   `bin/`, `http/`, `testing/`, `cli/`). Tidak ada dua file bernama sama dalam satu paket.
4. **Penegakan otomatis**: aturan dependency-cruiser (`bun run arch`) dan `scripts/check-filenames.ts`
   (`bun run names`), keduanya bagian dari `bun run check` dan CI.

## Konsekuensi

- Fitur baru: tentukan modulnya, lalu nama file & lokasinya di setiap lapisan sudah pasti.
- Port core (`InvitationStore`, `OutboxStore`, …) membuat services bisa dites dengan port palsu
  (`@recap/services/testing`) tanpa database.
- Biaya: lebih banyak file kecil dan `index.ts`; impor antar-modul core wajib lewat `index.ts` modul tujuan.
- Menambah modul ke-9 berarti memperbarui tabel modul (CLAUDE.md, README) — sengaja, agar tetap disadari.
