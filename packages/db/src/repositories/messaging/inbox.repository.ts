import {
  type ChatMessage,
  type ChatSender,
  type ConversationDetail,
  type ConversationInvitation,
  type InboxRow,
  type InboxStore,
  type MessageType,
  maskPhone,
} from '@recap/core';
import { sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';

type Ts = Date | string;
const toDate = (v: Ts) => (v instanceof Date ? v : new Date(v));
const toDateOrNull = (v: Ts | null) => (v === null ? null : toDate(v));

const senderOf = (kind: string): ChatSender =>
  kind === 'contact' ? 'candidate' : kind === 'bot' ? 'assistant' : 'recruiter';

interface RawRow {
  conversation_id: string;
  bot_id: string;
  bot_name: string;
  owner_id: string;
  contact_name: string | null;
  phone_e164: string | null;
  state: string;
  escalated_at: Ts | null;
  escalated_reason: string | null;
  human_after_escalation: boolean;
  last_body: string | null;
  last_type: MessageType | null;
  last_sender: string | null;
  last_ts: Ts | null;
  last_in_ts: Ts | null;
  last_out_ts: Ts | null;
  unread: number | string;
  needs_review: boolean;
}

/**
 * Satu baris per percakapan + pesan terakhir, waktu masuk/keluar terakhir, jumlah belum dibaca,
 * eskalasi yang masih menunggu, dan flag review. Skala kecil (≤10 bot) → subquery lateral cukup.
 */
const ROW_SQL = sql`
  select cv.id as conversation_id, cv.bot_id, b.name as bot_name, b.owner_id,
         c.name as contact_name, c.phone_e164,
         cv.state, cv.escalated_at, cv.escalated_reason,
         exists (select 1 from messages m
                  where m.conversation_id = cv.id and m.sender_kind = 'human'
                    and m.body is not null and m.ts > cv.escalated_at) as human_after_escalation,
         lm.body as last_body, lm.type as last_type, lm.sender_kind as last_sender, lm.ts as last_ts,
         (select max(m.ts) from messages m
           where m.conversation_id = cv.id and m.direction = 'in') as last_in_ts,
         (select max(m.ts) from messages m
           where m.conversation_id = cv.id and m.direction = 'out' and m.body is not null) as last_out_ts,
         (select count(*) from messages m
           where m.conversation_id = cv.id and m.direction = 'in'
             and m.delivery_status is distinct from 'read') as unread,
         exists (select 1 from invitations i
                  where i.bot_id = cv.bot_id and i.contact_id = cv.contact_id
                    and i.needs_review) as needs_review
    from conversations cv
    join bots b on b.id = cv.bot_id
    join contacts c on c.id = cv.contact_id
    left join lateral (
      select m.body, m.type, m.sender_kind, m.ts from messages m
       where m.conversation_id = cv.id
         and (m.body is not null or m.direction = 'in')
       order by m.ts desc limit 1
    ) lm on true`;

function toRow(r: RawRow): InboxRow {
  const pending = r.state === 'escalated' && r.escalated_at !== null && !r.human_after_escalation;
  return {
    conversationId: r.conversation_id,
    botId: r.bot_id,
    botName: r.bot_name,
    ownerId: r.owner_id,
    contactName: r.contact_name,
    phoneMasked: r.phone_e164 ? maskPhone(r.phone_e164) : '(LID)',
    lastMessage:
      r.last_ts && r.last_sender
        ? {
            text: r.last_body,
            type: r.last_type ?? 'other',
            from: senderOf(r.last_sender),
            at: toDate(r.last_ts),
          }
        : null,
    lastInboundAt: toDateOrNull(r.last_in_ts),
    lastOutboundAt: toDateOrNull(r.last_out_ts),
    unread: Number(r.unread),
    escalation:
      pending && r.escalated_at
        ? { since: toDate(r.escalated_at), reason: r.escalated_reason }
        : null,
    needsReview: r.needs_review,
  };
}

/** Kotak masuk recruiter. Nomor kandidat selalu tersamar. */
export class InboxRepository implements InboxStore {
  constructor(private readonly db: Db) {}

  async list(ownerId: string | null, limit: number): Promise<InboxRow[]> {
    const rows = rowsOf<RawRow>(
      await this.db.execute(sql`
        ${ROW_SQL}
         where lm.ts is not null
           and (${ownerId}::uuid is null or b.owner_id = ${ownerId}::uuid)
         order by lm.ts desc
         limit ${limit}`),
    );
    return rows.map(toRow);
  }

  async detail(conversationId: string, messageLimit: number): Promise<ConversationDetail | null> {
    const [raw] = rowsOf<RawRow>(
      await this.db.execute(sql`${ROW_SQL} where cv.id = ${conversationId}::uuid`),
    );
    if (!raw) return null;

    const msgs = rowsOf<{
      id: string;
      sender_kind: string;
      type: MessageType;
      body: string | null;
      ts: Ts;
      status: string | null;
    }>(
      await this.db.execute(sql`
        select * from (
          select m.id, m.sender_kind, m.type, m.body, m.ts,
                 case when m.direction = 'out' then m.delivery_status end as status
            from messages m
           where m.conversation_id = ${conversationId}::uuid
             and (m.body is not null or m.direction = 'in')
          union all
          -- pesan keluar yang masih antre (mis. balasan recruiter dari browser)
          select o.id, case when o.kind = 'manual' then 'human' else 'bot' end, 'text', o.body,
                 greatest(o.not_before, o.created_at), 'pending'
            from outbox o
           where o.conversation_id = ${conversationId}::uuid
             and o.status in ('pending', 'sending') and o.kind <> 'read'
           order by ts desc
           limit ${messageLimit}
        ) x order by ts asc`),
    );
    const messages: ChatMessage[] = msgs.map((m) => ({
      id: m.id,
      from: senderOf(m.sender_kind),
      type: m.type,
      text: m.body,
      at: toDate(m.ts),
      status: m.status,
    }));

    const invs = rowsOf<{
      invitation_id: string;
      position_code: string;
      position_title: string | null;
      starts_at: Ts;
      location: string | null;
      rsvp_status: string;
      needs_review: boolean;
    }>(
      await this.db.execute(sql`
        select i.id as invitation_id, s.position_code, p.title as position_title, s.starts_at,
               s.location, i.rsvp_status, i.needs_review
          from conversations cv
          join invitations i on i.bot_id = cv.bot_id and i.contact_id = cv.contact_id
          join interview_slots s on s.id = i.slot_id
          left join positions p on p.code = s.position_code
         where cv.id = ${conversationId}::uuid
         order by s.starts_at desc
         limit 10`),
    );
    const invitations: ConversationInvitation[] = invs.map((i) => ({
      invitationId: i.invitation_id,
      positionCode: i.position_code,
      positionTitle: i.position_title,
      startsAt: toDate(i.starts_at),
      location: i.location,
      rsvpStatus: i.rsvp_status,
      needsReview: i.needs_review,
    }));

    return { row: toRow(raw), messages, invitations };
  }

  async resolve(conversationId: string): Promise<void> {
    await this.db.execute(sql`
      update conversations set state = 'open'
       where id = ${conversationId}::uuid and state = 'escalated'`);
  }
}
