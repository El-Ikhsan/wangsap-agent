import type { AckEvent, InboundEvent } from '../channels';
import type { Uuid } from '../shared';
import type {
  AgentContext,
  AgentConversation,
  AgentDecision,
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
}

/** Port: percakapan & template balasan. */
export interface ConversationStore {
  /**
   * Tandai perlu recruiter. `alreadyPending` = sudah tereskalasi dan belum ditangani
   * (belum ada balasan recruiter sesudahnya) → pesan tunggu tidak dikirim lagi.
   */
  escalate(conversationId: Uuid, reason: string): Promise<{ alreadyPending: boolean }>;
  /** Pesan masuk (dari kandidat) terbaru di percakapan — untuk menggabungkan pesan beruntun. */
  latestInboundId(conversationId: Uuid): Promise<Uuid | null>;
  /** Riwayat teks terakhir + nama kandidat + undangan terdekat. */
  agentConversation(conversationId: Uuid, historyLimit: number): Promise<AgentConversation | null>;
  /** True jika recruiter membalas manual dari HP dalam N menit terakhir. */
  hasRecentHumanReply(conversationId: Uuid, minutes: number): Promise<boolean>;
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
}
