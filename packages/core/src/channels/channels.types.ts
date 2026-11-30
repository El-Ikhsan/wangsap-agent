import type { Uuid } from '../shared';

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

/** Provider channel & status nomor WA (disimpan sebagai text + CHECK di DB). */
export const PROVIDERS = ['baileys', 'cloud_api'] as const;
export type Provider = (typeof PROVIDERS)[number];
export const WA_STATUSES = ['pending_qr', 'active', 'banned', 'retired'] as const;
export type WaStatus = (typeof WA_STATUSES)[number];

/** Channel hidup (pending_qr/active) yang dijalankan gateway. */
export interface LiveAccount {
  id: Uuid;
  botId: Uuid;
  phoneE164: string;
}

/** Kesehatan satu nomor bot (untuk dashboard/MCP). */
export interface BotHealthRow {
  bot: string;
  status: string;
  last_connected_at: Date | null;
  last_error: string | null;
  in_24h: number;
  out_24h: number;
  outbox_failed: number;
}

/** Ringkasan satu bot untuk halaman Nomor WhatsApp & dropdown (nomor sudah tersamar). */
export interface BotOverviewRow {
  id: Uuid;
  name: string;
  ownerName: string;
  /** Nomor aktif/pending terakhir; null bila semua nomor sudah dipensiunkan. */
  phoneMasked: string | null;
  status: WaStatus | null;
  lastConnectedAt: Date | null;
  lastError: string | null;
  in24h: number;
  out24h: number;
  outboxFailed: number;
}
