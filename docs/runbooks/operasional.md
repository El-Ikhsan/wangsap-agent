# Runbook operasional

## Memberi akses Admin UI ke user baru

Admin UI: `https://<DOMAIN>/` (dev: `http://localhost:5173`). Akun dibuat lewat database + CLI
(manajemen user dari UI belum ada).

1. Tambah recruiter (role: `recruiter`, `supervisor`, atau `admin`; user/DB sesuai `.env.production`):

   ```bash
   docker compose -f infra/compose.prod.yml exec -T postgres \
     psql -U recap -d recap \
     -c "insert into recruiters (name, email, role) values ('Sari', 'sari@perusahaan.co.id', 'recruiter')"
   ```

2. Set password (diminta lewat prompt, min. 10 karakter):
   `bun run admin user:set-password --email sari@perusahaan.co.id`
   (seperti perintah CLI lain di runbook ini: dari checkout repo dengan `DATABASE_URL` mengarah ke
   database tujuan).
3. Bila recruiter punya nomor bot sendiri: `bot:create --owner <email>` (lihat bagian berikutnya).
4. Kirim alamat UI ke user; minta login dan cek menu yang muncul sesuai role
   (tabel izin: README → "Admin UI").

Mencabut akses: `bun run admin user:revoke-sessions --email <email>` (paksa logout), lalu reset password
ke nilai acak atau ubah role. Lupa password: ulangi langkah 2 (semua sesi lama otomatis dicabut).

## Menambah nomor/bot baru

1. `bun run admin bot:create --name "Bot Sari" --owner sari@example.com --phone 0812xxxxxxx`
2. Restart `wa-gateway` → QR muncul di log.
3. Di HP recruiter: WhatsApp → Perangkat tertaut → Tautkan perangkat → scan QR.
4. Cek: `get_bot_health` (MCP) atau `curl localhost:3101/healthz` → status `open`.

## Nomor kena banned / logout

Gejala: log `nomor logout/banned`, `last_error` berisi `logged_out`, alert channel putus,
Admin UI → Nomor WhatsApp menampilkan status merah.

1. Siapkan nomor baru (SIM baru, WhatsApp terpasang di HP).
2. Admin UI → Nomor WhatsApp → **Pindah nomor** (butuh izin `channel:manage`), atau CLI:
   `bun run admin bot:move-number --bot <bot_id> --phone 0813xxxxxxx --reason banned --by admin@example.com`
3. Restart `wa-gateway`, scan QR untuk nomor baru.
4. Pesan di outbox yang tertunda otomatis terkirim lewat nomor baru. History & rekap tidak berubah.
5. Kabari kandidat aktif bahwa nomor recruiter berganti (opsional, lewat undangan ulang).

## Menyalakan / mematikan Gemini

Admin UI → Pengaturan → "Klasifikasi dengan Gemini" (global atau khusus satu bot), atau CLI:

```bash
bun run admin settings:set --key llm.enabled --value true  --by admin@example.com   # ON global
bun run admin settings:set --key llm.enabled --value false --bot <bot_id> --by admin@example.com  # OFF untuk satu bot
```

Berlaku dalam ±10 detik tanpa restart.

## Antrean `needs_review` menumpuk

1. Lihat daftar di Admin UI → Percakapan, tab **Perlu tindakan** (label "Review · konfirmasi
   kehadiran"), atau MCP `list_needs_review`.
2. Putuskan dari menu **Status** di kepala chat, atau CLI: `bun run admin rsvp:set --invitation <id> --to confirmed --by sari@example.com --reason "..."`
3. Keputusan ini otomatis menjadi data latih untuk model ML berikutnya.

## Restore backup

```bash
rclone copy recap-backup:recruiter-recap/recap-YYYYMMDD-HHMM.dump .
docker compose -f infra/compose.prod.yml stop wa-gateway worker mcp-server
docker compose -f infra/compose.prod.yml exec -T postgres \
  sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < recap-YYYYMMDD-HHMM.dump
docker compose -f infra/compose.prod.yml start wa-gateway worker mcp-server
```

Uji restore ke database terpisah minimal sebulan sekali.
