import type { Uuid } from '../shared';
import type { AckEvent, ConnectionState, ContactEvent, InboundEvent } from './channels.types';

export interface ChannelHandlers {
  onInbound(e: InboundEvent): Promise<void>;
  onAck(e: AckEvent): Promise<void>;
  /** Kontak tersimpan / username dari sinkron WhatsApp. */
  onContacts(items: ContactEvent[]): Promise<void>;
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
  /** `typingMs` > 0 → tampilkan status "sedang mengetik" selama itu sebelum mengirim. */
  sendText(
    waAccountId: Uuid,
    toJid: string,
    text: string,
    opts?: { typingMs?: number },
  ): Promise<{ waMessageId: string }>;
  /** Kirim read receipt (centang biru) untuk pesan masuk. */
  markRead(waAccountId: Uuid, keys: { remoteJid: string; id: string }[]): Promise<void>;
}
