import type {
  AckEvent,
  InboundEvent,
  MessageForClassification,
  MessageStore,
  SavedInbound,
} from '@recap/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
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

      const contact = await resolveContact(tx, identity);
      // Nama profil WhatsApp mengisi kontak yang belum bernama (nama dari recruiter tidak ditimpa).
      const pushName = e.fromMe ? null : e.pushName?.trim().slice(0, 100);
      if (pushName)
        await tx
          .update(contacts)
          .set({ name: pushName })
          .where(and(eq(contacts.id, contact!.id), isNull(contacts.name)));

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

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Cari kontak lewat nomor, lalu lewat LID; lengkapi kolom yang masih kosong; buat baru bila belum ada.
 * Kandidat diundang lewat nomor, tetapi balasannya bisa datang dari alamat LID — keduanya harus
 * berujung di kontak yang sama, kalau tidak balasan tidak tersambung ke undangan.
 */
async function resolveContact(
  tx: Tx,
  identity: { phoneE164: string | null; lid: string | null },
  retry = true,
): Promise<{ id: string }> {
  const { phoneE164, lid } = identity;
  const [byPhone] = phoneE164
    ? await tx
        .select({ id: contacts.id, waLid: contacts.waLid })
        .from(contacts)
        .where(eq(contacts.phoneE164, phoneE164))
    : [];
  const [byLid] = lid
    ? await tx
        .select({ id: contacts.id, phoneE164: contacts.phoneE164 })
        .from(contacts)
        .where(eq(contacts.waLid, lid))
    : [];

  if (byPhone) {
    // LID hanya dilekatkan bila belum dipegang kontak lain (kontak LID-saja yang lama dibiarkan).
    if (lid && !byPhone.waLid && !byLid) {
      await tx.update(contacts).set({ waLid: lid }).where(eq(contacts.id, byPhone.id));
    }
    return { id: byPhone.id };
  }
  if (byLid) {
    if (phoneE164 && !byLid.phoneE164) {
      await tx.update(contacts).set({ phoneE164 }).where(eq(contacts.id, byLid.id));
    }
    return { id: byLid.id };
  }

  const [created] = await tx
    .insert(contacts)
    .values({ phoneE164, waLid: lid })
    .onConflictDoNothing()
    .returning({ id: contacts.id });
  if (created) return created;
  // Kontak baru saja dibuat transaksi lain → baca ulang sekali.
  if (retry) return resolveContact(tx, identity, false);
  throw new Error('gagal menentukan kontak');
}
