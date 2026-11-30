import type { AckEvent, InboundEvent } from '../channels';
import type { Uuid } from '../shared';
import type {
  ClaimedOutbox,
  MessageForClassification,
  OutboxEntry,
  ReplyTemplate,
  SavedInbound,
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
  escalate(conversationId: Uuid, reason: string): Promise<void>;
  /** True jika recruiter membalas manual dari HP dalam N menit terakhir. */
  hasRecentHumanReply(conversationId: Uuid, minutes: number): Promise<boolean>;
  upcomingSlot(conversationId: Uuid): Promise<UpcomingSlot | null>;
  /** Template khusus bot didahulukan dari template global. */
  templatesFor(botId: Uuid): Promise<ReplyTemplate[]>;
}
