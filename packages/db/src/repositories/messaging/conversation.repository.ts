import type { ConversationStore, ReplyTemplate, UpcomingSlot } from '@recap/core';
import { and, asc, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { conversations, interviewSlots, invitations, messages, replyTemplates } from '../../schema';

export class ConversationRepository implements ConversationStore {
  constructor(private readonly db: Db) {}

  async escalate(conversationId: string, reason: string) {
    await this.db
      .update(conversations)
      .set({ state: 'escalated', escalatedReason: reason })
      .where(eq(conversations.id, conversationId));
  }

  /** True jika recruiter membalas manual dari HP dalam N menit terakhir. */
  async hasRecentHumanReply(conversationId: string, minutes: number): Promise<boolean> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.senderKind, 'human'),
          gt(messages.ts, sql`now() - make_interval(mins => ${minutes})`),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /** Jadwal terdekat yang belum lewat untuk percakapan ini (data untuk template jawaban). */
  async upcomingSlot(conversationId: string): Promise<UpcomingSlot | null> {
    const [row] = await this.db
      .select({
        startsAt: interviewSlots.startsAt,
        location: interviewSlots.location,
        positionCode: interviewSlots.positionCode,
      })
      .from(conversations)
      .innerJoin(
        invitations,
        and(
          eq(invitations.contactId, conversations.contactId),
          eq(invitations.botId, conversations.botId),
        ),
      )
      .innerJoin(interviewSlots, eq(interviewSlots.id, invitations.slotId))
      .where(and(eq(conversations.id, conversationId), gt(interviewSlots.startsAt, new Date())))
      .orderBy(asc(interviewSlots.startsAt))
      .limit(1);
    return row ?? null;
  }

  /** Template khusus bot didahulukan dari template global. */
  async templatesFor(botId: string): Promise<ReplyTemplate[]> {
    return this.db
      .select({
        key: replyTemplates.key,
        keywords: replyTemplates.keywords,
        body: replyTemplates.body,
      })
      .from(replyTemplates)
      .where(or(eq(replyTemplates.botId, botId), isNull(replyTemplates.botId)))
      .orderBy(desc(sql`${replyTemplates.botId} is not null`));
  }
}
