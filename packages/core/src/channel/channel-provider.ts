import type { Uuid } from '../shared/types';

/** Event standar dari channel apa pun (Baileys hari ini, Cloud API nanti). */
export interface InboundEvent {
  waAccountId: Uuid;
  waMessageId: string;
  fromJid: string;
  /** Pesan yang diketik recruiter langsung dari HP (fromMe). */
  fromMe: boolean;
  type: 'text' | 'image' | 'document' | 'audio' | 'location' | 'sticker' | 'other';
  text: string | null;
  timestamp: Date;
  raw: unknown;
}

export interface AckEvent {
  waAccountId: Uuid;
  waMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
}

export type ConnectionState =
  | { state: 'qr'; qr: string }
  | { state: 'open' }
  | { state: 'closed'; reason: string; loggedOut: boolean };

export interface ChannelHandlers {
  onInbound(e: InboundEvent): Promise<void>;
  onAck(e: AckEvent): Promise<void>;
  onConnection(waAccountId: Uuid, s: ConnectionState): Promise<void>;
}

/**
 * Port channel WhatsApp. Ganti Baileys → WhatsApp Cloud API cukup dengan
 * implementasi baru dari interface ini; core dan worker tidak berubah.
 */
export interface ChannelProvider {
  readonly kind: 'baileys' | 'cloud_api';
  start(waAccountId: Uuid, handlers: ChannelHandlers): Promise<void>;
  stop(waAccountId: Uuid): Promise<void>;
  sendText(waAccountId: Uuid, toJid: string, text: string): Promise<{ waMessageId: string }>;
}
