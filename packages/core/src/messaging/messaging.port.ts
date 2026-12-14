import type { AckEvent, InboundEvent } from '../channels';
import type { Uuid } from '../shared';
import type {
  AgentContext,
  AgentConversation,
  AgentDecision,
  AgentReplyRequest,
  ClaimedOutbox,
  ConversationDetail,
  FaqEntry,
  InboxRow,
  MessageForClassification,
  OutboxEntry,
  ReplyTemplate,
  SavedInbound,
  UnreadInbound,
  UpcomingSlot,
} from './messaging.types';

/** Port: satu-satunya jalur pesan keluar (diimplementasikan packages/db). */
export interface OutboxStore {
  enqueue(o: OutboxEntry): Promise<void>;
  /** Klaim pesan siap kirim (maks. satu per channel aktif per siklus). */
  claimReady(): Promise<ClaimedOutbox[]>;
  markSent(item: ClaimedOutbox, waMessageId: string): Promise<void>;
  /** Gagal kirim: jadwalkan ulang dengan backoff, atau tandai failed setelah maxAttempts. */
  markAttemptFailed(id: Uuid, maxAttempts: number): Promise<void>;
  /** Item tanpa pesan (kind 'read') selesai diproses. */
  markDone(id: Uuid): Promise<void>;
  /** Dibatalkan (mis. balasan asisten keduluan balasan recruiter). */
  markCancelled(id: Uuid): Promise<void>;
  /** Kandidat mengirim pesan baru di percakapan ini sesudah `since`? */
  inboundSince(conversationId: Uuid, since: Date): Promise<boolean>;
  /** Recruiter mengirim pesan berisi teks di percakapan ini sesudah `since`? */
  humanReplySince(conversationId: Uuid, since: Date): Promise<boolean>;
  /** Pesan masuk percakapan ini (3 hari terakhir) yang belum dibaca. */
  unreadInbound(conversationId: Uuid): Promise<UnreadInbound[]>;
  markInboundRead(messageIds: Uuid[]): Promise<void>;
}

/** Port: log pesan. */
export interface MessageStore {
  /** Simpan event channel secara idempoten; null jika pesan sudah pernah tersimpan. */
  saveInbound(
    e: InboundEvent,
    identity: { phoneE164: string | null; lid: string | null },
  ): Promise<SavedInbound | null>;
  updateDelivery(e: AckEvent): Promise<void>;
  getForClassification(messageId: Uuid): Promise<MessageForClassification | null>;
  /**
   * Perbarui kontak yang SUDAH ADA (cocok nomor atau LID) dari buku alamat nomor bot:
   * nama tersimpan (bila ada) & username WhatsApp. Kontak baru tidak dibuat.
   */
  updateSavedContacts(
    items: {
      phoneE164: string | null;
      lid: string | null;
      savedName: string | null;
      username: string | null;
    }[],
  ): Promise<void>;
}

/** Port: percakapan & template balasan. */
export interface ConversationStore {
  /**
   * Tandai perlu recruiter (review). `alreadyPending` = sudah tereskalasi dan belum ditangani
   * (belum ada balasan recruiter sesudahnya) → pesan tunggu tidak dikirim lagi.
   * `offHours` = kandidat dibalas pesan "di luar jam kerja" (label review di Admin UI).
   */
  escalate(
    conversationId: Uuid,
    reason: string,
    opts?: { offHours?: boolean },
  ): Promise<{ alreadyPending: boolean }>;
  /** Pesan masuk (dari kandidat) terbaru di percakapan — untuk menggabungkan pesan beruntun. */
  latestInboundId(conversationId: Uuid): Promise<Uuid | null>;
  /**
   * True bila recruiter (web/HP) sudah membalas teks SESUDAH pesan ini — mis. dibalas dari HP
   * saat service mati, lalu pesan lama baru diproses ketika service hidup lagi.
   */
  recruiterRepliedAfter(conversationId: Uuid, messageId: Uuid): Promise<boolean>;
  /** Riwayat teks terakhir + nama kandidat + undangan terdekat. */
  agentConversation(conversationId: Uuid, historyLimit: number): Promise<AgentConversation | null>;
  /**
   * Awal AI nonaktif di chat ini: balasan recruiter terakhir (web/HP) sesudah kandidat menulis,
   * atau "Matikan AI" — yang terjadi sesudah terakhir diaktifkan lagi. null = AI aktif.
   */
  agentPausedSince(conversationId: Uuid): Promise<Date | null>;
  /**
   * Ambil (sekali saja) permintaan "AI balas pesan terakhir" dari Admin UI. Hanya chat yang pesan
   * terakhirnya dari kandidat yang dikembalikan; permintaan lain dibuang.
   */
  claimAgentReplyRequests(limit: number): Promise<AgentReplyRequest[]>;
  upcomingSlot(conversationId: Uuid): Promise<UpcomingSlot | null>;
  /** Template khusus bot didahulukan dari template global. */
  templatesFor(botId: Uuid): Promise<ReplyTemplate[]>;
}

/** Port: FAQ yang dikelola dari Admin UI (tabel reply_templates). */
export interface FaqStore {
  /** botId null = FAQ global saja; selain itu FAQ bot tersebut saja (tanpa global). */
  list(botId: Uuid | null): Promise<FaqEntry[]>;
  get(id: Uuid): Promise<FaqEntry | null>;
  /** Judul (key) unik per cakupan → bentrok dipetakan ke 409 oleh adapter. */
  create(o: Omit<FaqEntry, 'id' | 'updatedAt'>): Promise<Uuid>;
  update(id: Uuid, o: Omit<FaqEntry, 'id' | 'updatedAt' | 'botId'>): Promise<void>;
  delete(id: Uuid): Promise<void>;
}

/** Port: "otak" asisten (LLM). Implementasi di packages/ai. */
export interface AgentResponder {
  readonly name: string;
  readonly model: string;
  respond(ctx: AgentContext): Promise<AgentDecision>;
}

/** Port: kotak masuk recruiter (halaman Percakapan). */
export interface InboxStore {
  /** Percakapan yang punya pesan, terbaru dulu. `ownerId` null = semua bot. */
  list(ownerId: Uuid | null, limit: number): Promise<InboxRow[]>;
  detail(conversationId: Uuid, messageLimit: number): Promise<ConversationDetail | null>;
  /** Eskalasi selesai ditangani → percakapan kembali 'open'. */
  resolve(conversationId: Uuid): Promise<void>;
  /** Matikan (paused=true) / aktifkan lagi (false) balasan AI untuk chat ini. */
  setAgentPaused(conversationId: Uuid, paused: boolean): Promise<void>;
  /** Minta AI langsung membalas pesan kandidat yang belum dibalas (dikerjakan worker). */
  requestAgentReply(conversationId: Uuid): Promise<void>;
  /** Recruiter membuka chat ini di Admin UI (notif "belum dilihat" hilang). */
  markSeen(conversationId: Uuid): Promise<void>;
}
