import type { BotLinkState, ChannelStore, LiveAccount } from '@recap/core';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../client';
import { auditLog, bots, waAccounts } from '../../schema';

const LIVE = ['active', 'pending_qr'] as const;

export class ChannelRepository implements ChannelStore {
  constructor(private readonly db: Db) {}

  async listLiveAccounts(): Promise<LiveAccount[]> {
    return this.db
      .select({ id: waAccounts.id, botId: waAccounts.botId, phoneE164: waAccounts.phoneE164 })
      .from(waAccounts)
      .where(inArray(waAccounts.status, [...LIVE]));
  }

  async recordConnection(
    waAccountId: string,
    s: { state: 'open' } | { state: 'closed'; error: string } | { state: 'qr'; qr: string },
  ) {
    const set =
      s.state === 'open'
        ? {
            status: 'active' as const,
            lastConnectedAt: new Date(),
            lastError: null,
            qrCode: null,
            qrUpdatedAt: null,
          }
        : s.state === 'qr'
          ? { qrCode: s.qr, qrUpdatedAt: new Date() }
          : { lastError: s.error };
    // Hanya channel hidup: socket lama yang masih menutup tidak boleh menimpa channel pensiun.
    await this.db
      .update(waAccounts)
      .set(set)
      .where(and(eq(waAccounts.id, waAccountId), inArray(waAccounts.status, [...LIVE])));
  }

  async linkState(botId: string): Promise<BotLinkState | null> {
    const [row] = await this.db
      .select({
        waAccountId: waAccounts.id,
        status: waAccounts.status,
        phoneE164: waAccounts.phoneE164,
        qr: waAccounts.qrCode,
        qrUpdatedAt: waAccounts.qrUpdatedAt,
        lastConnectedAt: waAccounts.lastConnectedAt,
        lastError: waAccounts.lastError,
      })
      .from(waAccounts)
      .where(and(eq(waAccounts.botId, botId), inArray(waAccounts.status, [...LIVE])))
      .orderBy(desc(waAccounts.createdAt))
      .limit(1);
    return row ?? null;
  }

  async relink(o: {
    waAccountId: string;
    reason: string;
    actorId: string | null;
    source: 'admin' | 'ui' | 'system';
  }) {
    return this.db.transaction(async (tx) => {
      const [old] = await tx
        .update(waAccounts)
        .set({ status: 'retired', retiredAt: new Date(), lastError: o.reason, qrCode: null })
        .where(and(eq(waAccounts.id, o.waAccountId), inArray(waAccounts.status, [...LIVE])))
        .returning({ botId: waAccounts.botId, phoneE164: waAccounts.phoneE164 });
      if (!old) return null;

      const [acc] = await tx
        .insert(waAccounts)
        .values({ botId: old.botId, phoneE164: old.phoneE164, status: 'pending_qr' })
        .returning({ id: waAccounts.id });

      await tx.insert(auditLog).values({
        recruiterId: o.actorId,
        source: o.source,
        action: 'bot:relink',
        params: { botId: old.botId, oldWaAccountId: o.waAccountId, reason: o.reason },
      });
      return { newWaAccountId: acc!.id };
    });
  }

  async botUsingPhone(phoneE164: string): Promise<string | null> {
    const [row] = await this.db
      .select({ name: bots.name })
      .from(waAccounts)
      .innerJoin(bots, eq(bots.id, waAccounts.botId))
      .where(and(eq(waAccounts.phoneE164, phoneE164), inArray(waAccounts.status, [...LIVE])));
    return row?.name ?? null;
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
