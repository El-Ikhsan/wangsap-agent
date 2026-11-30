import { eq, sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../client';
import { messages, type OutboxKind, outbox } from '../schema';

export interface ClaimedOutbox {
  id: string;
  body: string;
  conversation_id: string;
  wa_account_id: string;
  to_jid: string;
}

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
  returning o.id, o.body, o.conversation_id, r.wa_account_id,
            case when c.phone_e164 is not null
                 then substr(c.phone_e164, 2) || '@s.whatsapp.net'
                 else c.wa_lid end as to_jid`;

export class OutboxRepository {
  constructor(private readonly db: Db) {}

  async enqueue(o: {
    conversationId: string;
    kind: OutboxKind;
    body: string;
    templateKey?: string;
    idempotencyKey?: string;
    notBefore?: Date;
  }) {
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
    await this.db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(messages)
        .values({
          conversationId: item.conversation_id,
          waAccountId: item.wa_account_id,
          waMessageId,
          direction: 'out',
          senderKind: 'bot',
          type: 'text',
          body: item.body,
          deliveryStatus: 'sent',
          ts: new Date(),
        })
        .onConflictDoNothing({ target: [messages.waAccountId, messages.waMessageId] })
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
}
