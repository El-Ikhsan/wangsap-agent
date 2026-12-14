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
   - _(Revisi 2026-12-07, menggantikan `reply.human_hold_minutes`)_ **AI nonaktif per chat**:
     begitu recruiter membalas manual (dashboard atau langsung dari WhatsApp) sesudah kandidat
     menulis, atau mematikannya dari dashboard, asisten diam total di chat itu — tidak membalas,
     tidak membuka chat; pertanyaan hanya ditandai review — sampai tombol **Aktifkan AI** ditekan
     atau otomatis sesudah `agent.auto_resume_hours` jam (bawaan 6, per bot; 0 = hanya manual)
     tanpa balasan manual baru (`conversations.agent_paused_at` / `agent_resumed_at`, awal nonaktif
     di `_agent-paused.ts`, aturan `agentPauseState`). Bila pesan terakhir dari kandidat, recruiter
     bisa memilih **Aktifkan & balas pesan terakhir**: admin-api mengisi
     `conversations.agent_reply_requested_at`, worker mengambilnya (±3 detik) dan menjalankan job
     asisten untuk pesan kandidat terakhir. Aktif otomatis tidak membalas pesan lama. Gateway
     tetap membatalkan balasan asisten yang keduluan balasan recruiter (`outbox.status='cancelled'`);
   - LLM ON → `AgentResponder` (Gemini) memutuskan `reply | escalate | none`;
     LLM OFF / gagal → kata kunci FAQ, pertanyaan lain → eskalasi, selain itu diam;
   - eskalasi (= **review** untuk recruiter) → `conversations.state='escalated'` + ringkasan.
     _(Revisi 2026-12-07)_ **Jam kerja: asisten diam** — tidak ada pesan tunggu ("dicek dulu"),
     chat tidak dibuka (tetap belum dibaca di HP recruiter); label Admin UI "Review · belum dibalas".
     **Di luar jam kerja:** kandidat dibalas pesan "di luar jam kerja" (`holdingOffHours`, sekali per
     eskalasi; dengan LLM boleh kalimat menenangkan bervariasi bila kandidat menagih) dan
     `escalated_off_hours=true` → label "Review · di luar jam kerja". Alasan baru ditambahkan ke
     `escalated_reason`.
   - Notif ala WhatsApp: `conversations.recruiter_seen_at` diisi saat chat dibuka di Admin UI
     (`POST /api/conversations/{id}/seen`); review dengan pesan/eskalasi sesudahnya = "belum dilihat"
     (`isUnseenReview`) → badge hijau di menu, titik/jumlah hijau di daftar, "(n)" di judul tab, toast.
     Chat yang dibuka recruiter di HP ikut dianggap dilihat: receipt "read-self" (pasif, tanpa pesan
     keluar) untuk pesan masuk → `recruiter_seen_at`. Membuka chat di web TIDAK mengirim read receipt.
     Balasan recruiter (dari web maupun langsung dari WhatsApp di HP, `sender_kind='human'`) juga
     dihitung "sudah dilihat", dan otomatis menutup label review eskalasi (eskalasi menunggu =
     belum ada balasan manusia sesudah `escalated_at`).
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
