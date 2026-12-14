# ADR-19 — Percakapan: kotak masuk recruiter, balas dari browser lewat nomor bot

Tanggal: 2026-12-03 · Status: diterima

## Konteks

Antrean Review hanya menampilkan satu pesan terakhir dan tombol status RSVP, dan eskalasi dari
asisten (ADR-18) tidak terlihat sama sekali di UI. Recruiter harus mencari chat kandidat di HP bot.
Alternatif yang dipertimbangkan: tombol `wa.me` ke chat kandidat.

## Keputusan

1. Halaman **Percakapan** (`/conversations`, izin `review:own/all`): daftar chat (perlu tindakan
   dulu), isi chat seperti WhatsApp, ringkasan eskalasi, keputusan RSVP di tempat, kotak balas.
   Badge jumlah "perlu tindakan" di menu. Antrean Review mendapat tombol **Buka chat**.
2. **Balas dari browser lewat outbox** (`kind='manual'`), terkirim dari nomor bot dan tercatat
   `sender_kind='human'` — sama seperti recruiter membalas dari HP: AI di chat itu nonaktif sampai
   diaktifkan lagi (tab **AI nonaktif**, tombol **Aktifkan AI**; ADR-18), eskalasi selesai, riwayat lengkap tersimpan. Idempoten lewat
   `client_id` dari UI. Isi balasan tidak dicatat di audit.
3. **Tidak memakai `wa.me`**: membuka WhatsApp di perangkat recruiter (bisa nomor pribadi → kandidat
   melihat dua nomor, asisten tidak tahu sudah dibalas), tidak bisa untuk kontak LID, dan membuka
   nomor lengkap di halaman (melanggar aturan nomor tersamar).
4. **"Tidak merespons >24 jam"** dihitung saat dibaca (`isNoResponse()` di core): pesan keluar
   terakhir berisi teks belum dibalas kandidat ≥ 24 jam. Tidak disimpan → hilang sendiri begitu
   kandidat membalas. Tidak ada label permanen "lambat merespons".
5. Nama kontak diisi dari nama profil WhatsApp (`pushName`) bila belum bernama; nama dari recruiter
   tidak ditimpa.

## Konsekuensi

- Kotak masuk dihitung dari `messages` dengan subquery (cukup untuk ≤10 bot); bila skala naik,
  tambahkan kolom ringkasan di `conversations`.
- UI memperbarui daftar tiap 10 detik dan isi chat tiap 5 detik (polling, tanpa infrastruktur baru).

## Pembaruan 2026-12-14

Halaman **Antrean Review** dihapus dari menu: semua keputusannya (status RSVP, jadwal ulang,
"Selesai") sudah ada di Percakapan dengan konteks chat lengkap. Route `/review` dialihkan ke
`/conversations`. API `/api/review` & tool MCP `list_needs_review` tetap ada.
