import type { Uuid } from '../shared';
import type { BotHealthRow, BotOverviewRow, LiveAccount } from './channels.types';

/** Port: bot & nomor WA (diimplementasikan packages/db). */
export interface ChannelStore {
  listLiveAccounts(): Promise<LiveAccount[]>;
  recordConnection(
    waAccountId: Uuid,
    s: { state: 'open' } | { state: 'closed'; error: string },
  ): Promise<void>;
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

/** Port: kesehatan nomor. ownerId null = semua bot. */
export interface ChannelHealthStore {
  botHealth(ownerId: Uuid | null): Promise<BotHealthRow[]>;
  /** Daftar bot beserta nomor & statistik; ownerId null = semua bot. */
  listBots(ownerId: Uuid | null): Promise<BotOverviewRow[]>;
}
