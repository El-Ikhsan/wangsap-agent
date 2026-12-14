import type {
  AgentConversation,
  AgentReplyRequest,
  AgentTurn,
  ConversationStore,
  ReplyTemplate,
  UpcomingSlot,
} from '@recap/core';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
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
import { AGENT_PAUSED_SINCE_SQL } from './_agent-paused';
import { escalationAnsweredSql } from './_escalation-answered';

const ATTACHMENT_TYPES = ['image', 'document', 'audio', 'location'] as const;

export class ConversationRepository implements ConversationStore {
  constructor(private readonly db: Db) {}

  /**
   * Eskalasi "masih menunggu" = state escalated & belum dijawab recruiter
   * (`escalationAnsweredSql`). Bila menunggu: hanya alasan yang diperbarui; bila tidak: eskalasi baru.
   */
  async escalate(conversationId: string, reason: string, opts?: { offHours?: boolean }) {
    const offHours = opts?.offHours ?? false;
    const [row] = rowsOf<{ already_pending: boolean }>(
      await this.db.execute(sql`
        with prev as (
          select c.id,
                 c.state = 'escalated' and c.escalated_at is not null
                   and not ${escalationAnsweredSql('c')} as pending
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
               escalated_at = case when prev.pending then c.escalated_at else now() end,
               -- sekali kandidat dibalas "di luar jam kerja", label itu bertahan sampai ditangani
               escalated_off_hours = case when prev.pending then c.escalated_off_hours or ${offHours}::boolean
                                          else ${offHours}::boolean end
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

  async recruiterRepliedAfter(conversationId: string, messageId: string): Promise<boolean> {
    const [row] = rowsOf<{ answered: boolean }>(
      await this.db.execute(sql`
        select exists (
          select 1 from messages h, messages m
           where m.id = ${messageId}::uuid and h.conversation_id = ${conversationId}::uuid
             and h.sender_kind = 'human' and h.body is not null and h.ts > m.ts
        ) as answered`),
    );
    return row?.answered ?? false;
  }

  async agentConversation(
    conversationId: string,
    historyLimit: number,
  ): Promise<AgentConversation | null> {
    const [conv] = await this.db
      .select({
        botId: conversations.botId,
        contactId: conversations.contactId,
        // Nama tersimpan dulu; nama profil WhatsApp sebagai cadangan untuk asisten.
        name: sql<string | null>`coalesce(${contacts.name}, ${contacts.waName})`,
        state: conversations.state,
        escalatedAt: conversations.escalatedAt,
        escalatedReason: conversations.escalatedReason,
        escalatedOffHours: conversations.escalatedOffHours,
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
        type: messages.type,
        fileName: sql<string | null>`coalesce(
          ${messages.raw} #>> '{message,documentMessage,fileName}',
          ${messages.raw} #>> '{message,documentWithCaptionMessage,message,documentMessage,fileName}'
        )`,
        ts: messages.ts,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          // Lampiran tanpa keterangan tetap masuk riwayat agar asisten tahu CV/berkas sudah dikirim.
          or(isNotNull(messages.body), inArray(messages.type, [...ATTACHMENT_TYPES])),
        ),
      )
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
      ...(m.type === 'text' ? {} : { attachment: { kind: m.type, fileName: m.fileName } }),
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
          ne(invitations.rsvpStatus, 'rescheduled'),
          gt(interviewSlots.startsAt, sql`now() - interval '3 days'`),
        ),
      )
      .orderBy(sql`${interviewSlots.startsAt} < now()`, asc(interviewSlots.startsAt))
      .limit(1);

    // Eskalasi masih menunggu bila belum dijawab recruiter: tidak ada balasan recruiter sesudah
    // pesan kandidat terakhir sebelum escalated_at (sama dengan `escalationAnsweredSql`).
    const since = conv.state === 'escalated' ? conv.escalatedAt : null;
    let pending = false;
    if (since) {
      const trigger = history.findLast((t) => t.from === 'candidate' && t.at <= since)?.at ?? since;
      pending = !history.some((t) => t.from === 'recruiter' && t.text && t.at > trigger);
    }

    return {
      conversationId,
      botId: conv.botId,
      candidateName: conv.name,
      history,
      invitation: inv ?? null,
      pendingEscalation:
        pending && since
          ? { since, reason: conv.escalatedReason ?? null, offHours: conv.escalatedOffHours }
          : null,
    };
  }

  /** True jika recruiter membalas manual dari HP dalam N menit terakhir. */
  async agentPausedSince(conversationId: string): Promise<Date | null> {
    const [row] = rowsOf<{ since: Date | string | null }>(
      await this.db.execute(sql`
        select ${AGENT_PAUSED_SINCE_SQL} as since from conversations cv
         where cv.id = ${conversationId}::uuid`),
    );
    return row?.since ? new Date(row.since) : null;
  }

  async claimAgentReplyRequests(limit: number): Promise<AgentReplyRequest[]> {
    // Klaim + kosongkan dalam satu pernyataan (skip locked) → tiap permintaan diproses sekali.
    const rows = rowsOf<{
      conversation_id: string;
      bot_id: string;
      message_id: string;
      body: string | null;
    }>(
      await this.db.execute(sql`
        with k as (
          update conversations c set agent_reply_requested_at = null
           where c.id in (select id from conversations
                           where agent_reply_requested_at is not null
                           order by agent_reply_requested_at
                           limit ${limit} for update skip locked)
          returning c.id, c.bot_id)
        select k.id as conversation_id, k.bot_id, m.id as message_id, m.body
          from k
          cross join lateral (select id, body, direction from messages
                               where conversation_id = k.id
                               order by ts desc limit 1) m
         where m.direction = 'in'`),
    );
    return rows.map((r) => ({
      conversationId: r.conversation_id,
      botId: r.bot_id,
      messageId: r.message_id,
      text: r.body,
    }));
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
      .where(
        and(
          eq(conversations.id, conversationId),
          ne(invitations.rsvpStatus, 'rescheduled'),
          gt(interviewSlots.startsAt, new Date()),
        ),
      )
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
