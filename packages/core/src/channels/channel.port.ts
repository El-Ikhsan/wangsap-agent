import type { Uuid } from '../shared';
import type { AckEvent, ConnectionState, InboundEvent } from './channels.types';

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
