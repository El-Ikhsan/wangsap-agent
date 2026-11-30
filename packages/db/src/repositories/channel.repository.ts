import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../client';
import { auditLog, bots, waAccounts, waAuthState } from '../schema';

const LIVE = ['active', 'pending_qr'] as const;

export class ChannelRepository {
  constructor(private readonly db: Db) {}

  listLiveAccounts() {
    return this.db
      .select({ id: waAccounts.id, botId: waAccounts.botId, phoneE164: waAccounts.phoneE164 })
      .from(waAccounts)
      .where(inArray(waAccounts.status, [...LIVE]));
  }

  async recordConnection(
    waAccountId: string,
    s: { state: 'open' } | { state: 'closed'; error: string },
  ) {
    await this.db
      .update(waAccounts)
      .set(
        s.state === 'open'
          ? { status: 'active', lastConnectedAt: new Date(), lastError: null }
          : { lastError: s.error },
      )
      .where(eq(waAccounts.id, waAccountId));
  }

  /** Pemilik bot; null bila bot tidak ada. Keputusan izin tetap di core (canActOn). */
  async ownerOf(botId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ ownerId: bots.ownerId })
      .from(bots)
      .where(eq(bots.id, botId));
    return row?.ownerId ?? null;
  }

  async createBot(o: { name: string; ownerId: string; phoneE164: string }) {
    return this.db.transaction(async (tx) => {
      const [bot] = await tx
        .insert(bots)
        .values({ name: o.name, ownerId: o.ownerId })
        .returning({ id: bots.id });
      const [acc] = await tx
        .insert(waAccounts)
        .values({ botId: bot!.id, phoneE164: o.phoneE164, status: 'pending_qr' })
        .returning({ id: waAccounts.id });
      return { botId: bot!.id, waAccountId: acc!.id };
    });
  }

  /**
   * Pindahkan bot ke nomor baru (nomor lama banned/pensiun).
   * History tetap di bot_id yang sama; outbox pending otomatis terkirim lewat nomor baru.
   */
  async moveToNumber(o: {
    botId: string;
    phoneE164: string;
    reason: 'banned' | 'retired';
    actorId: string;
    source?: 'admin' | 'ui';
  }) {
    return this.db.transaction(async (tx) => {
      const closed = await tx
        .update(waAccounts)
        .set({ status: o.reason, retiredAt: new Date() })
        .where(and(eq(waAccounts.botId, o.botId), inArray(waAccounts.status, [...LIVE])))
        .returning({ id: waAccounts.id });
      if (closed.length !== 1) throw new Error('bot tidak punya tepat satu channel aktif');

      const [acc] = await tx
        .insert(waAccounts)
        .values({ botId: o.botId, phoneE164: o.phoneE164, status: 'pending_qr' })
        .returning({ id: waAccounts.id });

      await tx.insert(auditLog).values({
        recruiterId: o.actorId,
        source: o.source ?? 'admin',
        action: 'bot:move-number',
        params: {
          botId: o.botId,
          phone: o.phoneE164,
          reason: o.reason,
          oldWaAccountId: closed[0]!.id,
        },
      });
      return { oldWaAccountId: closed[0]!.id, newWaAccountId: acc!.id };
    });
  }
}

/** Penyimpanan auth state Baileys (nilai sudah terenkripsi oleh pemanggil). */
export class WaAuthRepository {
  constructor(private readonly db: Db) {}

  async get(waAccountId: string, key: string): Promise<Buffer | null> {
    const [row] = await this.db
      .select({ v: waAuthState.valueEnc })
      .from(waAuthState)
      .where(and(eq(waAuthState.waAccountId, waAccountId), eq(waAuthState.key, key)));
    return row?.v ?? null;
  }

  async put(waAccountId: string, key: string, valueEnc: Buffer) {
    await this.db
      .insert(waAuthState)
      .values({ waAccountId, key, valueEnc, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [waAuthState.waAccountId, waAuthState.key],
        set: { valueEnc, updatedAt: new Date() },
      });
  }

  async delete(waAccountId: string, key: string) {
    await this.db
      .delete(waAuthState)
      .where(and(eq(waAuthState.waAccountId, waAccountId), eq(waAuthState.key, key)));
  }
}
