# ADR-18 — Asisten WhatsApp: FAQ + jadwal, pesan tunggu manusiawi, data ke Gemini

Tanggal: 2026-12-02 · Status: diterima (menggantikan sebagian ADR-10 soal data ke LLM)

## Konteks

Bot hanya merekap RSVP dan menjawab sedikit pertanyaan lewat kata kunci; pesan lain diam saja.
Pemilik produk ingin bot bekerja seperti asisten: memahami seluruh chat, menjawab dari FAQ yang
diatur manual, dan bila perlu recruiter, membalas dengan bahasa manusia ("saya cek dulu, nanti saya
kabari" / "di luar jam kerja, besok saya cek") agar kandidat tetap merasa dihargai.

## Keputusan

1. **Satu akun = satu bot WhatsApp** (index unik `bots_owner_unique` + cek di `createBot`).
2. **Profil asisten per bot + default global** di `app_settings['agent.profile']`
   (`AgentProfile`: aktif, nama pengirim, perusahaan, gaya bahasa, hari & jam kerja WIB, dua pesan
   tunggu). Diatur di halaman **Asisten** oleh admin (global & semua bot) atau pemilik bot.
3. **FAQ** = tabel `reply_templates` (+ `question`, `updated_at`), global atau per bot; FAQ bot menimpa
   FAQ global berjudul sama. Placeholder `{{slot.location}}`, `{{slot.starts_at}}`, `{{slot.position}}`.
4. **Alur** (worker): pesan masuk → klasifikasi RSVP seperti biasa → job `agent-reply` 8 detik
   kemudian (pesan beruntun digabung: hanya pesan terakhir yang diproses) → `AgentReplyService`:
   - asisten mati → tidak membalas; pertanyaan dicatat sebagai eskalasi;
   - recruiter membalas manual < `reply.human_hold_minutes` → dengan LLM, asisten hanya menjawab
     yang pasti dari profil/FAQ/jadwal (status "recruiter aktif" di konteks); yang perlu recruiter
     dicatat diam-diam tanpa pesan tunggu dan chat tidak dibuka. Tanpa LLM → diam. Gateway
     membatalkan balasan asisten yang keduluan balasan recruiter (`outbox.status='cancelled'`);
   - LLM ON → `AgentResponder` (Gemini) memutuskan `reply | escalate | none`;
     LLM OFF / gagal → kata kunci FAQ, pertanyaan lain → eskalasi, selain itu diam;
   - eskalasi → `conversations.state='escalated'` + ringkasan; **pesan tunggu dikirim sekali** per
     eskalasi (sampai ada balasan recruiter sesudah `escalated_at`).
     Dengan LLM, bila eskalasi masih menunggu dan kandidat menagih/bertanya lagi, asisten mengirim
     kalimat menenangkan yang bervariasi (status eskalasi ikut di konteks); alasan baru ditambahkan
     ke `escalated_reason`. Tanpa LLM pesan tunggu tetap sekali per eskalasi.
   - Semua balasan lewat `outbox` (`kind='agent'`) dengan jeda 10–60 detik seperti orang mengetik.
   - Seperti orang: chat **dibuka dulu** — item outbox `kind='read'` 3–15 detik sesudah diproses
     (read receipt untuk pesan masuk yang belum dibaca, `messages.delivery_status='read'`), lalu
     status "sedang mengetik" 2–9 detik sebelum balasan terkirim. Tidak dibuka bila asisten mati
     atau recruiter sedang menangani (biar recruiter yang membuka).
   - Nama perusahaan & nama pengirim dari profil termasuk fakta yang boleh dijawab.
5. **Jawaban hanya dari FAQ & data jadwal.** Prompt melarang mengarang; perubahan status tetap hanya
   lewat `decideRsvpTransition()` (asisten tidak mengubah RSVP). Teks FAQ & pesan tunggu profil adalah
   **acuan isi**: dengan LLM, asisten menulis ulang dengan variasi kalimat (fakta tetap persis) dan
   tidak mengulang kalimat yang sudah dipakai di riwayat; tanpa LLM teks dikirim apa adanya.
   Panggilan Gemini: timeout 12 detik per percobaan, maks. 3 percobaan untuk error sementara
   (timeout, 429, 5xx) — server Gemini kadang menggantung saat sibuk.
6. **Jujur soal bot**: asisten tidak mengaku manusia. Bila kandidat bertanya apakah dibalas bot/AI,
   percakapan dieskalasikan ke recruiter.
7. **Data ke LLM**: nama kandidat, isi chat (30 pesan terakhir), FAQ, dan data jadwal **boleh** dikirim
   ke Gemini (disetujui pemilik produk 2026-12-02). **Nomor telepon tidak pernah dikirim.** Saklar
   `llm.enabled` memerlukan konfirmasi di UI. Gemini dipakai dulu; multi-provider menyusul di balik
   port `AgentResponder`.
8. Saklar lama `reply.auto_enabled` dihapus (digantikan `agent.profile.enabled`).

## Konsekuensi

- Kandidat mendapat jawaban/ack cepat sepanjang waktu; pertanyaan sulit tetap ditangani recruiter.
- Kualitas jawaban bergantung pada kelengkapan FAQ. Biaya Gemini per pesan masuk saat LLM ON.
- Berikutnya: halaman Percakapan (inbox, balas dari browser, selesaikan eskalasi) dan draf undangan
  dari pesan yang diketik recruiter manual (selalu konfirmasi recruiter).
