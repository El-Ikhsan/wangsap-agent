import type {
  AgentConversation,
  AgentTurn,
  ConversationStore,
  ReplyTemplate,
  UpcomingSlot,
} from '@recap/core';
import { and, asc, desc, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';
import {
  contacts,
  conversations,
  interviewSlots,
  invitations,
  messages,
  positions,
  replyTemplates,
} from '../../schema';

export class ConversationRepository implements ConversationStore {
  constructor(private readonly db: Db) {}

  /**
   * Eskalasi "masih menunggu" = state escalated & belum ada pesan teks recruiter sesudah
   * escalated_at. Bila menunggu: hanya alasan yang diperbarui; bila tidak: eskalasi baru.
   */
  async escalate(conversationId: string, reason: string) {
    const [row] = rowsOf<{ already_pending: boolean }>(
      await this.db.execute(sql`
        with prev as (
          select c.id,
                 c.state = 'escalated' and c.escalated_at is not null and not exists (
                   select 1 from messages m
                    where m.conversation_id = c.id and m.sender_kind = 'human'
                      and m.body is not null and m.ts > c.escalated_at
                 ) as pending
            from conversations c
           where c.id = ${conversationId}
             for update
        )
        update conversations c
           set state = 'escalated',
               -- masih menunggu: alasan baru ditambahkan (tanpa duplikat), bukan menimpa
               escalated_reason = case
                 when prev.pending and c.escalated_reason is not null
                   then case when position(${reason} in c.escalated_reason) > 0 then c.escalated_reason
                             else left(c.escalated_reason || '; ' || ${reason}, 500) end
                 else ${reason} end,
               escalated_at = case when prev.pending then c.escalated_at else now() end
          from prev
         where c.id = prev.id
        returning prev.pending as already_pending`),
    );
    return { alreadyPending: Boolean(row?.already_pending) };
  }

  async latestInboundId(conversationId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.direction, 'in')))
      .orderBy(desc(messages.ts))
      .limit(1);
    return row?.id ?? null;
  }

  async agentConversation(
    conversationId: string,
    historyLimit: number,
  ): Promise<AgentConversation | null> {
    const [conv] = await this.db
      .select({
        botId: conversations.botId,
        contactId: conversations.contactId,
        name: contacts.name,
        state: conversations.state,
        escalatedAt: conversations.escalatedAt,
        escalatedReason: conversations.escalatedReason,
      })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(eq(conversations.id, conversationId));
    if (!conv) return null;

    const recent = await this.db
      .select({
        direction: messages.direction,
        senderKind: messages.senderKind,
        body: messages.body,
        ts: messages.ts,
      })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), isNotNull(messages.body)))
      .orderBy(desc(messages.ts))
      .limit(historyLimit);
    const history: AgentTurn[] = recent.reverse().map((m) => ({
      from:
        m.senderKind === 'contact'
          ? 'candidate'
          : m.senderKind === 'bot'
            ? 'assistant'
            : 'recruiter',
      text: m.body ?? '',
      at: m.ts,
    }));

    // Undangan terdekat yang belum lewat; bila tidak ada, yang terakhir dalam 3 hari ke belakang.
    const [inv] = await this.db
      .select({
        positionCode: interviewSlots.positionCode,
        positionTitle: positions.title,
        startsAt: interviewSlots.startsAt,
        location: interviewSlots.location,
        rsvpStatus: invitations.rsvpStatus,
        needsReview: invitations.needsReview,
      })
      .from(invitations)
      .innerJoin(interviewSlots, eq(interviewSlots.id, invitations.slotId))
      .leftJoin(positions, eq(positions.code, interviewSlots.positionCode))
      .where(
        and(
          eq(invitations.botId, conv.botId),
          eq(invitations.contactId, conv.contactId),
          gt(interviewSlots.startsAt, sql`now() - interval '3 days'`),
        ),
      )
      .orderBy(sql`${interviewSlots.startsAt} < now()`, asc(interviewSlots.startsAt))
      .limit(1);

    // Eskalasi masih menunggu bila belum ada balasan recruiter sesudah escalated_at.
    const since = conv.state === 'escalated' ? conv.escalatedAt : null;
    const pending =
      since && !history.some((t) => t.from === 'recruiter' && t.at.getTime() > since.getTime());

    return {
      conversationId,
      botId: conv.botId,
      candidateName: conv.name,
      history,
      invitation: inv ?? null,
      pendingEscalation: pending && since ? { since, reason: conv.escalatedReason ?? null } : null,
    };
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
          // Pesan sistem tanpa teks (sinkronisasi saat menautkan perangkat) tidak dihitung.
          isNotNull(messages.body),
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
        question: replyTemplates.question,
      })
      .from(replyTemplates)
      .where(or(eq(replyTemplates.botId, botId), isNull(replyTemplates.botId)))
      .orderBy(desc(sql`${replyTemplates.botId} is not null`));
  }
}
