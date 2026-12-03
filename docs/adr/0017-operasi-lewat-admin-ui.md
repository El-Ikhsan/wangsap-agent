# ADR-17 — Semua operasi lewat Admin UI; CLI hanya darurat

Tanggal: 2026-12-02 · Status: diterima

## Konteks

Recruiter/admin harus masuk ke terminal atau container untuk menambah bot, melihat QR WhatsApp di log
`wa-gateway`, me-restart gateway setelah menambah nomor, dan mengatur password. Ini menyulitkan
pengguna non-teknis dan rawan salah (QR di log, restart gateway yang dijaga kunci).

## Keputusan

1. **Admin UI adalah satu-satunya antarmuka operasional**: bot (tambah, scan QR, tautkan ulang,
   pindah nomor), pengguna (tambah, role, password, keluarkan sesi), ganti password sendiri, posisi,
   jadwal, undangan, kehadiran, pengaturan.
2. **QR lewat database**: gateway menyimpan QR terbaru di `wa_accounts.qr_code` / `qr_updated_at`;
   `GET /api/channels/{botId}/link` mengembalikannya (`Cache-Control: no-store`, QR > 60 detik dianggap
   basi). Hanya `channel:manage` dan **pemilik bot** yang boleh melihat QR — supervisor tidak, karena QR
   memberi kuasa menautkan perangkat.
3. **Gateway menyamakan diri dengan DB** tiap ±5 detik (`reconcile`): channel hidup baru dijalankan,
   channel yang dipensiunkan dihentikan. Tidak perlu restart setelah menambah bot / pindah nomor.
4. **Tautkan ulang = channel baru, nomor sama** (`ChannelStore.relink`): channel lama `retired`, channel
   baru `pending_qr` dengan auth state kosong, dalam satu transaksi + audit. Dipakai dari UI dan otomatis
   oleh gateway saat WhatsApp mengirim `loggedOut` — tidak ada loop login dengan kredensial mati.
5. **CLI darurat** (`apps/admin`): `user:create-admin` (bootstrap), `user:set-password`,
   `user:revoke-sessions` (pemulihan bila admin terkunci), `seed:dev`. Fitur baru tidak menambah CLI.
6. Admin terakhir tidak bisa diturunkan role-nya (cegah semua orang terkunci di luar).

## Konsekuensi

- Satu query ringan per 5 detik dari gateway; QR tersimpan sebentar di DB (dihapus saat tertaut).
- Riwayat pesan tetap di `bot_id` yang sama setelah tautan ulang; `wa_account_id` lama tetap ada untuk audit.
- Bootstrap server baru tetap butuh satu perintah CLI (`user:create-admin`).
