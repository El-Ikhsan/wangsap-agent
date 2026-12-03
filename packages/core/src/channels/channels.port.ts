import type { Uuid } from '../shared';
import type { BotHealthRow, BotLinkState, BotOverviewRow, LiveAccount } from './channels.types';

/** Port: bot & nomor WA (diimplementasikan packages/db). */
export interface ChannelStore {
  listLiveAccounts(): Promise<LiveAccount[]>;
  recordConnection(
    waAccountId: Uuid,
    s: { state: 'open' } | { state: 'closed'; error: string } | { state: 'qr'; qr: string },
  ): Promise<void>;
  /** Channel hidup (pending_qr/active) milik bot beserta QR terakhirnya; null bila tidak ada. */
  linkState(botId: Uuid): Promise<BotLinkState | null>;
  /**
   * Tautkan ulang nomor yang sama: channel lama dipensiunkan, channel baru (pending_qr, auth state
   * kosong) dibuat dalam satu transaksi. Gateway lalu menutup socket lama & menampilkan QR baru.
   * null bila channel sudah tidak hidup.
   */
  relink(o: {
    waAccountId: Uuid;
    reason: string;
    actorId: Uuid | null;
    source: 'admin' | 'ui' | 'system';
  }): Promise<{ newWaAccountId: Uuid } | null>;
  /** Nama bot yang sedang memakai nomor ini (channel hidup); null bila nomor bebas. */
  botUsingPhone(phoneE164: string): Promise<string | null>;
  /** Pemilik bot; null bila bot tidak ada. Keputusan izin tetap di core (canActOn). */
  ownerOf(botId: Uuid): Promise<Uuid | null>;
  createBot(o: { name: string; ownerId: Uuid; phoneE164: string }): Promise<{
    botId: Uuid;
    waAccountId: Uuid;
  }>;
  /**
   * Pindahkan bot ke nomor baru (nomor lama banned/pensiun). History tetap di bot_id yang sama.
   * Audit dicatat dalam transaksi yang sama.
   */
  moveToNumber(o: {
    botId: Uuid;
    phoneE164: string;
    reason: 'banned' | 'retired';
    actorId: Uuid;
    source?: 'admin' | 'ui';
  }): Promise<{ oldWaAccountId: Uuid; newWaAccountId: Uuid }>;
}

/** Port: auth state WA (nilai sudah terenkripsi oleh pemanggil). */
export interface WaAuthStore {
  get(waAccountId: Uuid, key: string): Promise<Uint8Array | null>;
  put(waAccountId: Uuid, key: string, valueEnc: Uint8Array): Promise<void>;
  delete(waAccountId: Uuid, key: string): Promise<void>;
}

/**
 * Port: kunci eksklusif wa-gateway per database. Hanya pemegang kunci yang boleh membuka koneksi
 * WhatsApp dan memproses outbox — dua gateway untuk nomor yang sama berisiko nomor kena banned,
 * dan klaim outbox berlaku untuk semua nomor sekaligus.
 */
export interface GatewayLock {
  /** true bila kunci didapat (atau sudah dipegang proses ini); false bila dipegang proses lain. */
  tryAcquire(): Promise<boolean>;
  /** Dipanggil sekali bila kunci tidak lagi terjamin (koneksi pemegang kunci putus). */
  onLost(cb: (err: Error) => void): void;
  /** Lepaskan kunci dan tutup koneksinya. */
  release(): Promise<void>;
}

/** Port: kesehatan nomor. ownerId null = semua bot. */
export interface ChannelHealthStore {
  botHealth(ownerId: Uuid | null): Promise<BotHealthRow[]>;
  /** Daftar bot beserta nomor & statistik; ownerId null = semua bot. */
  listBots(ownerId: Uuid | null): Promise<BotOverviewRow[]>;
}
