# Migrasi (dihasilkan drizzle-kit)

Folder ini diisi oleh `bun run db:generate` dari skema di `src/schema/`. Jangan edit file `meta/`.

Alur setiap perubahan skema:

1. Ubah file di `src/schema/`.
2. `bun run db:generate --name <deskripsi_singkat>` → file `NNNN_<nama>.sql` baru.
3. **Review SQL-nya** (bandingkan dengan skema di `src/schema/*.schema.ts`; jalankan `bun run db:test`).
4. `bun run db:migrate`, lalu `bun run db:test` (uji kontrak skema).
5. Commit skema + file migrasi bersama.

Perubahan yang tidak bisa diekspresikan di skema (mis. backfill data):
`bun run db:generate --custom --name <nama>` lalu isi SQL-nya manual.

Jangan pakai `drizzle-kit push` selain untuk eksperimen di database lokal sekali pakai.
