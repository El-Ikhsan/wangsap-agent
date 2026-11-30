import type { Uuid } from '../shared';

/** Daftar status (disimpan sebagai text + CHECK di DB). */
export const CONVERSATION_STATES = ['open', 'escalated', 'closed'] as const;
export const DIRECTIONS = ['in', 'out'] as const;
export const SENDER_KINDS = ['contact', 'bot', 'human'] as const;
export const MESSAGE_TYPES = [
  'text',
  'image',
  'document',
  'audio',
  'location',
  'sticker',
  'other',
] as const;
export const DELIVERY_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed'] as const;
export const OUTBOX_KINDS = ['invitation', 'reminder', 'template', 'agent', 'manual'] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];
export const OUTBOX_STATUSES = ['pending', 'sending', 'sent', 'failed', 'cancelled'] as const;

/** Hasil penyimpanan pesan masuk (null di port = duplikat). */
export interface SavedInbound {
  messageId: Uuid;
  botId: Uuid;
  contactId: Uuid;
  conversationId: Uuid;
}

/** Pesan outbox yang sudah diklaim untuk dikirim (baris SQL mentah, snake_case). */
export interface ClaimedOutbox {
  id: Uuid;
  body: string;
  conversation_id: Uuid;
  wa_account_id: Uuid;
  to_jid: string;
}

export interface OutboxEntry {
  conversationId: Uuid;
  kind: OutboxKind;
  body: string;
  templateKey?: string;
  idempotencyKey?: string;
  notBefore?: Date;
}

export interface MessageForClassification {
  id: Uuid;
  body: string | null;
  conversationId: Uuid;
}

export interface ReplyTemplate {
  key: string;
  keywords: string[];
  body: string;
}

/** Jadwal terdekat untuk percakapan (data pengisi template jawaban). */
export interface UpcomingSlot {
  startsAt: Date;
  location: string | null;
  positionCode: string;
}
