import { sql } from 'drizzle-orm';
import { boolean, date, pgView, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** View rekap: tanggal interview sudah dihitung di zona Asia/Jakarta. */
export const vRecap = pgView('v_recap', {
  invitationId: uuid('invitation_id').notNull(),
  botId: uuid('bot_id').notNull(),
  recruiterId: uuid('recruiter_id').notNull(),
  positionCode: text('position_code').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  interviewDate: date('interview_date', { mode: 'string' }).notNull(),
  contactName: text('contact_name'),
  phoneE164: text('phone_e164'),
  rsvpStatus: text('rsvp_status').notNull(),
  attendanceStatus: text('attendance_status'),
  needsReview: boolean('needs_review').notNull(),
}).as(sql`
  select i.id as invitation_id, i.bot_id, b.owner_id as recruiter_id,
         s.position_code, s.starts_at,
         (s.starts_at at time zone 'Asia/Jakarta')::date as interview_date,
         c.name as contact_name, c.phone_e164,
         i.rsvp_status, i.attendance_status, i.needs_review
    from invitations i
    join interview_slots s on s.id = i.slot_id
    join contacts c on c.id = i.contact_id
    join bots b on b.id = i.bot_id
`);
