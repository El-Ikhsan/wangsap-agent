import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { contacts, conversations, interviewSlots, invitations, outbox } from '../schema';

export class RecruitmentRepository {
  constructor(private readonly db: Db) {}

  async createSlot(o: {
    positionCode: string;
    startsAt: Date;
    location?: string | null;
    createdBy?: string;
  }) {
    const [row] = await this.db
      .insert(interviewSlots)
      .values({
        positionCode: o.positionCode,
        startsAt: o.startsAt,
        location: o.location ?? null,
        createdBy: o.createdBy ?? null,
      })
      .returning({ id: interviewSlots.id });
    return row!;
  }

  /** Slot dengan tanggal (Asia/Jakarta) dalam rentang [dateFrom, dateTo], urut waktu. */
  async listSlots(o: { dateFrom: string; dateTo: string }) {
    return this.db
      .select({
        id: interviewSlots.id,
        positionCode: interviewSlots.positionCode,
        startsAt: interviewSlots.startsAt,
        location: interviewSlots.location,
      })
      .from(interviewSlots)
      .where(
        sql`(${interviewSlots.startsAt} at time zone 'Asia/Jakarta')::date between ${o.dateFrom}::date and ${o.dateTo}::date`,
      )
      .orderBy(asc(interviewSlots.startsAt));
  }

  /**
   * Buat undangan + antrekan pesan undangan ke outbox dalam satu transaksi.
   * `renderMessage` disediakan pemanggil supaya teks undangan tidak hidup di lapisan DB.
   */
  async invite(o: {
    botId: string;
    slotId: string;
    phoneE164: string;
    name?: string;
    renderMessage: (slot: {
      positionCode: string;
      startsAt: Date;
      location: string | null;
    }) => string;
  }) {
    return this.db.transaction(async (tx) => {
      const [slot] = await tx
        .select({
          positionCode: interviewSlots.positionCode,
          startsAt: interviewSlots.startsAt,
          location: interviewSlots.location,
        })
        .from(interviewSlots)
        .where(eq(interviewSlots.id, o.slotId));
      if (!slot) throw new Error(`slot ${o.slotId} tidak ditemukan`);

      const [contact] = await tx
        .insert(contacts)
        .values({ phoneE164: o.phoneE164, name: o.name ?? null })
        .onConflictDoUpdate({
          target: contacts.phoneE164,
          set: { name: sql`coalesce(excluded.name, ${contacts.name})` },
        })
        .returning({ id: contacts.id });

      const [conv] = await tx
        .insert(conversations)
        .values({ botId: o.botId, contactId: contact!.id })
        .onConflictDoUpdate({
          target: [conversations.botId, conversations.contactId],
          set: { state: 'open' },
        })
        .returning({ id: conversations.id });

      const [inv] = await tx
        .insert(invitations)
        .values({ botId: o.botId, contactId: contact!.id, slotId: o.slotId })
        .returning({ id: invitations.id });

      await tx.insert(outbox).values({
        conversationId: conv!.id,
        kind: 'invitation',
        body: o.renderMessage(slot),
        idempotencyKey: `invite:${inv!.id}`,
      });
      return { invitationId: inv!.id };
    });
  }
}
