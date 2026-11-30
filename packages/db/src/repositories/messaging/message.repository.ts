import type {
  AckEvent,
  InboundEvent,
  MessageForClassification,
  MessageStore,
  SavedInbound,
} from '@recap/core';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { contacts, conversations, messages, waAccounts } from '../../schema';

export class MessageRepository implements MessageStore {
  constructor(private readonly db: Db) {}

  /**
   * Simpan event channel secara idempoten (kontak, percakapan, pesan) dalam satu transaksi.
   * Mengembalikan null jika pesan sudah pernah tersimpan (redeliver setelah reconnect).
   */
  async saveInbound(e: InboundEvent, identity: { phoneE164: string | null; lid: string | null }) {
    if (!identity.phoneE164 && !identity.lid) throw new Error('kontak tanpa nomor maupun LID');

    return this.db.transaction(async (tx): Promise<SavedInbound | null> => {
      const [account] = await tx
        .select({ botId: waAccounts.botId })
        .from(waAccounts)
        .where(eq(waAccounts.id, e.waAccountId));
      if (!account) throw new Error(`wa_account ${e.waAccountId} tidak ditemukan`);

      const [contact] = identity.phoneE164
        ? await tx
            .insert(contacts)
            .values({ phoneE164: identity.phoneE164, waLid: identity.lid })
            .onConflictDoUpdate({
              target: contacts.phoneE164,
              set: { waLid: sql`coalesce(${contacts.waLid}, excluded.wa_lid)` },
            })
            .returning({ id: contacts.id })
        : await tx
            .insert(contacts)
            .values({ waLid: identity.lid })
            .onConflictDoUpdate({ target: contacts.waLid, set: { waLid: sql`excluded.wa_lid` } })
            .returning({ id: contacts.id });

      const [conv] = await tx
        .insert(conversations)
        .values({ botId: account.botId, contactId: contact!.id })
        .onConflictDoUpdate({
          target: [conversations.botId, conversations.contactId],
          set: { state: sql`${conversations.state}` }, // no-op agar RETURNING tetap mengembalikan id
        })
        .returning({ id: conversations.id });

      const [msg] = await tx
        .insert(messages)
        .values({
          conversationId: conv!.id,
          waAccountId: e.waAccountId,
          waMessageId: e.waMessageId,
          direction: e.fromMe ? 'out' : 'in',
          // fromMe dari HP = diketik recruiter; pesan bot sudah dicatat oleh outbox (konflik → diabaikan)
          senderKind: e.fromMe ? 'human' : 'contact',
          type: e.type,
          body: e.text,
          raw: e.raw as object,
          ts: e.timestamp,
        })
        .onConflictDoNothing({ target: [messages.waAccountId, messages.waMessageId] })
        .returning({ id: messages.id });

      if (!msg) return null;

      await tx
        .update(conversations)
        .set(e.fromMe ? { lastOutboundAt: e.timestamp } : { lastInboundAt: e.timestamp })
        .where(eq(conversations.id, conv!.id));

      return {
        messageId: msg.id,
        botId: account.botId,
        contactId: contact!.id,
        conversationId: conv!.id,
      };
    });
  }

  async updateDelivery(e: AckEvent) {
    await this.db
      .update(messages)
      .set({ deliveryStatus: e.status })
      .where(and(eq(messages.waAccountId, e.waAccountId), eq(messages.waMessageId, e.waMessageId)));
  }

  async getForClassification(messageId: string): Promise<MessageForClassification | null> {
    const [row] = await this.db
      .select({ id: messages.id, body: messages.body, conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, messageId));
    return row ?? null;
  }
}
