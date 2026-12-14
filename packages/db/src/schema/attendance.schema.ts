import { ACTOR_KINDS, ATTENDANCE_STATUSES, EVENT_FIELDS, RSVP_STATUSES } from '@recap/core';
import { boolean, check, index, numeric, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, ddl, inList, tstz } from './_helpers';
import { recruiters } from './access.schema';
import { bots } from './channels.schema';
import { contacts, messages } from './messaging.schema';

/** Posisi = lowongan. Detail opsional dipakai asisten (kosong → "diinformasikan saat interview"). */
export const positions = pgTable('positions', {
  code: text('code').primaryKey(), // 'A', 'B', ...
  title: text('title').notNull(),
  isOpen: boolean('is_open').notNull().default(true),
  placement: text('placement'),
  salary: text('salary'),
  requirements: text('requirements'),
  workingHours: text('working_hours'),
  benefits: text('benefits'),
  jobDescription: text('job_description'),
  notes: text('notes'),
  updatedAt: tstz('updated_at').notNull().defaultNow(),
});

export const interviewSlots = pgTable(
  'interview_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    positionCode: text('position_code')
      .notNull()
      .references(() => positions.code),
    startsAt: tstz('starts_at').notNull(),
    location: text('location'),
    /**
     * Teks undangan WhatsApp slot ini (alamat & link Maps ditulis langsung di sini); isian
     * {{posisi}}/{{hari_tanggal}}/{{jam}}/{{nama}} diganti saat kirim. Null = template Pengaturan.
     */
    invitationText: text('invitation_text'),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => recruiters.id),
    createdAt: createdAt(),
  },
  (t) => [index('interview_slots_starts').on(t.startsAt)],
);

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id),
    slotId: uuid('slot_id')
      .notNull()
      .references(() => interviewSlots.id),
    /** Klaim kandidat (dari chat). */
    rsvpStatus: text('rsvp_status')
      .$type<(typeof RSVP_STATUSES)[number]>()
      .notNull()
      .default('invited'),
    /** Fakta hari-H — hanya diisi recruiter. */
    attendanceStatus: text('attendance_status').$type<(typeof ATTENDANCE_STATUSES)[number]>(),
    needsReview: boolean('needs_review').notNull().default(false),
    inviteMessageId: uuid('invite_message_id').references(() => messages.id),
    createdAt: createdAt(),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    unique('invitations_contact_id_slot_id_key').on(t.contactId, t.slotId),
    check('invitations_rsvp_status_check', inList('rsvp_status', RSVP_STATUSES)),
    check('invitations_attendance_status_check', inList('attendance_status', ATTENDANCE_STATUSES)),
    index('invitations_slot').on(t.slotId),
    index('invitations_review').on(t.botId).where(ddl('needs_review')),
  ],
);

/** Riwayat append-only setiap perubahan status (audit + data latih ML). */
export const invitationEvents = pgTable(
  'invitation_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id),
    field: text('field').$type<(typeof EVENT_FIELDS)[number]>().notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    actorKind: text('actor_kind').$type<(typeof ACTOR_KINDS)[number]>().notNull(),
    actorId: uuid('actor_id'),
    confidence: numeric('confidence', { precision: 3, scale: 2 }),
    classifier: text('classifier'),
    model: text('model'),
    promptVersion: text('prompt_version'),
    note: text('note'),
    sourceMessageId: uuid('source_message_id').references(() => messages.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('invitation_events_field_check', inList('field', EVENT_FIELDS)),
    check('invitation_events_actor_kind_check', inList('actor_kind', ACTOR_KINDS)),
    index('invitation_events_inv').on(t.invitationId, t.createdAt),
  ],
);
