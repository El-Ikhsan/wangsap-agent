import type { Uuid } from '../shared';

/** Event standar dari channel apa pun (Baileys hari ini, Cloud API nanti). */
export interface InboundEvent {
  waAccountId: Uuid;
  waMessageId: string;
  fromJid: string;
  /**
   * JID alternatif lawan bicara. WhatsApp kini sering mengirim dari alamat LID (`…@lid`) dan menaruh
   * JID nomor telepon (`…@s.whatsapp.net`) di sini — atau sebaliknya.
   */
  altJid?: string | null;
  /** Pesan yang diketik recruiter langsung dari HP (fromMe). */
  fromMe: boolean;
  type: 'text' | 'image' | 'document' | 'audio' | 'location' | 'sticker' | 'other';
  text: string | null;
  /** Nama profil WhatsApp pengirim (hanya pesan masuk) — sering tidak relevan, bukan judul chat. */
  pushName?: string | null;
  /** Username WhatsApp (@…) lawan bicara, bila WhatsApp menyertakannya. */
  username?: string | null;
  timestamp: Date;
  raw: unknown;
}

/**
 * Kontak dari buku alamat nomor bot (sinkron WhatsApp): nama yang DISIMPAN di HP bot
 * dan/atau username WhatsApp. Hanya memperbarui kontak yang sudah ada.
 */
export interface ContactEvent {
  waAccountId: Uuid;
  jids: string[];
  savedName: string | null;
  username: string | null;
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

/** Status penautan nomor bot untuk dialog "Hubungkan WhatsApp" di Admin UI. */
export interface BotLinkState {
  waAccountId: Uuid;
  status: WaStatus;
  phoneE164: string;
  /** QR terakhir dari gateway; null bila sudah tertaut atau gateway belum membuatnya. */
  qr: string | null;
  qrUpdatedAt: Date | null;
  lastConnectedAt: Date | null;
  lastError: string | null;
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
  ownerId: Uuid;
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
