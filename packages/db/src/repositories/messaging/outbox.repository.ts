import type { ClaimedOutbox, OutboxEntry, OutboxStore, UnreadInbound } from '@recap/core';
import { and, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';
import { messages, outbox } from '../../schema';

/**
 * Maksimal satu pesan siap per channel aktif per siklus; aman paralel (SKIP LOCKED).
 * SQL ini diuji langsung di Postgres — sengaja ditulis mentah, bukan query builder.
 */
export const CLAIM_SQL = `
  with ready as (
    select distinct on (wa.id) o.id, wa.id as wa_account_id
      from outbox o
      join conversations cv on cv.id = o.conversation_id
      join wa_accounts wa on wa.bot_id = cv.bot_id and wa.status = 'active'
     where o.status = 'pending' and o.not_before <= now()
     order by wa.id, o.not_before
  ),
  locked as (
    select o.id from outbox o join ready r on r.id = o.id
       for update of o skip locked
  )
  update outbox o
     set status = 'sending', attempts = o.attempts + 1
    from locked l
    join ready r on r.id = l.id
    join conversations cv on true
    join contacts c on c.id = cv.contact_id
   where o.id = l.id and cv.id = o.conversation_id
  returning o.id, o.kind, o.body, o.created_at, o.conversation_id, r.wa_account_id,
            case when c.phone_e164 is not null
                 then substr(c.phone_e164, 2) || '@s.whatsapp.net'
                 else c.wa_lid end as to_jid`;

export class OutboxRepository implements OutboxStore {
  constructor(private readonly db: Db) {}

  async enqueue(o: OutboxEntry): Promise<void> {
    await this.db
      .insert(outbox)
      .values({
        conversationId: o.conversationId,
        kind: o.kind,
        body: o.body,
        templateKey: o.templateKey ?? null,
        idempotencyKey: o.idempotencyKey ?? null,
        ...(o.notBefore ? { notBefore: o.notBefore } : {}),
      })
      .onConflictDoNothing();
  }

  async claimReady(): Promise<ClaimedOutbox[]> {
    return rowsOf<ClaimedOutbox>(await this.db.execute(sql.raw(CLAIM_SQL)));
  }

  async markSent(item: ClaimedOutbox, waMessageId: string) {
    // Balasan recruiter dari browser = balasan manusia (asisten menahan diri, eskalasi selesai).
    const senderKind = item.kind === 'manual' ? 'human' : 'bot';
    await this.db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(messages)
        .values({
          conversationId: item.conversation_id,
          waAccountId: item.wa_account_id,
          waMessageId,
          direction: 'out',
          senderKind,
          type: 'text',
          body: item.body,
          deliveryStatus: 'sent',
          ts: new Date(),
        })
        // Gema pesan sendiri dari Baileys bisa tersimpan duluan sebagai 'human' → koreksi.
        .onConflictDoUpdate({
          target: [messages.waAccountId, messages.waMessageId],
          set: { senderKind },
        })
        .returning({ id: messages.id });
      await tx
        .update(outbox)
        .set({ status: 'sent', messageId: msg?.id ?? null })
        .where(eq(outbox.id, item.id));
    });
  }

  /** Gagal kirim: jadwalkan ulang dengan backoff, atau tandai failed setelah maxAttempts. */
  async markAttemptFailed(id: string, maxAttempts: number) {
    await this.db.execute(sql`
      update outbox
         set status = case when attempts >= ${maxAttempts} then 'failed' else 'pending' end,
             not_before = now() + make_interval(mins => least(attempts * 2, 30))
       where id = ${id}`);
  }

  async markDone(id: string) {
    await this.db.update(outbox).set({ status: 'sent' }).where(eq(outbox.id, id));
  }

  async markCancelled(id: string) {
    await this.db.update(outbox).set({ status: 'cancelled' }).where(eq(outbox.id, id));
  }

  async inboundSince(conversationId: string, since: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'in'),
          gt(messages.ts, since),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async humanReplySince(conversationId: string, since: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.senderKind, 'human'),
          isNotNull(messages.body),
          gt(messages.ts, since),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async unreadInbound(conversationId: string): Promise<UnreadInbound[]> {
    return this.db
      .select({
        id: messages.id,
        waMessageId: messages.waMessageId,
        remoteJid: sql<string | null>`${messages.raw} -> 'key' ->> 'remoteJid'`,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'in'),
          or(isNull(messages.deliveryStatus), sql`${messages.deliveryStatus} <> 'read'`),
          sql`${messages.ts} > now() - interval '3 days'`,
        ),
      )
      .limit(50);
  }

  async markInboundRead(messageIds: string[]) {
    if (messageIds.length === 0) return;
    await this.db
      .update(messages)
      .set({ deliveryStatus: 'read' })
      .where(inArray(messages.id, messageIds));
  }
}
