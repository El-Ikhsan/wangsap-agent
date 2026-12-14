import {
  CONVERSATION_STATES,
  DELIVERY_STATUSES,
  DIRECTIONS,
  MESSAGE_TYPES,
  OUTBOX_KINDS,
  OUTBOX_STATUSES,
  SENDER_KINDS,
} from '@recap/core';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, ddl, inList, NIL_UUID, tstz } from './_helpers';
import { bots, waAccounts } from './channels.schema';

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phoneE164: text('phone_e164').unique(), // null jika hanya LID yang diketahui
    waLid: text('wa_lid').unique(),
    /** Nama TERSIMPAN: diisi recruiter saat mengundang atau disimpan di HP nomor bot. */
    name: text('name'),
    /** Nama profil WhatsApp (pushName) — sering asal; hanya konteks asisten, bukan judul chat. */
    waName: text('wa_name'),
    /** Username WhatsApp (tanpa @), bila WhatsApp menyertakannya. */
    waUsername: text('wa_username'),
    createdAt: createdAt(),
  },
  () => [check('contacts_check', ddl('phone_e164 is not null or wa_lid is not null'))],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id),
    state: text('state').$type<(typeof CONVERSATION_STATES)[number]>().notNull().default('open'),
    escalatedReason: text('escalated_reason'),
    /** Awal eskalasi yang sedang menunggu recruiter (pesan tunggu dikirim sekali per eskalasi). */
    escalatedAt: tstz('escalated_at'),
    /** Eskalasi diteruskan di luar jam kerja (kandidat dibalas otomatis "di luar jam kerja"). */
    escalatedOffHours: boolean('escalated_off_hours').notNull().default(false),
    /** Terakhir recruiter membuka chat ini di Admin UI — untuk notif review "belum dilihat". */
    recruiterSeenAt: tstz('recruiter_seen_at'),
    /** AI dimatikan manual dari dashboard untuk chat ini. */
    agentPausedAt: tstz('agent_paused_at'),
    /** AI diaktifkan lagi — balasan recruiter sebelum waktu ini tidak lagi menonaktifkan AI. */
    agentResumedAt: tstz('agent_resumed_at'),
    /** Recruiter meminta AI langsung membalas pesan kandidat yang menunggu (diambil worker). */
    agentReplyRequestedAt: tstz('agent_reply_requested_at'),
    lastInboundAt: tstz('last_inbound_at'),
    lastOutboundAt: tstz('last_outbound_at'),
  },
  (t) => [
    unique('conversations_bot_id_contact_id_key').on(t.botId, t.contactId),
    check('conversations_state_check', inList('state', CONVERSATION_STATES)),
  ],
);

/** Log mentah semua pesan — sumber kebenaran. */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    waAccountId: uuid('wa_account_id')
      .notNull()
      .references(() => waAccounts.id),
    waMessageId: text('wa_message_id').notNull(),
    direction: text('direction').$type<(typeof DIRECTIONS)[number]>().notNull(),
    senderKind: text('sender_kind').$type<(typeof SENDER_KINDS)[number]>().notNull(),
    type: text('type').$type<(typeof MESSAGE_TYPES)[number]>().notNull().default('text'),
    body: text('body'),
    deliveryStatus: text('delivery_status').$type<(typeof DELIVERY_STATUSES)[number]>(),
    raw: jsonb('raw'),
    ts: tstz('ts').notNull(),
  },
  (t) => [
    // Idempoten saat Baileys mengirim ulang event setelah reconnect.
    unique('messages_wa_account_id_wa_message_id_key').on(t.waAccountId, t.waMessageId),
    check('messages_direction_check', inList('direction', DIRECTIONS)),
    check('messages_sender_kind_check', inList('sender_kind', SENDER_KINDS)),
    check('messages_type_check', inList('type', MESSAGE_TYPES)),
    check('messages_delivery_status_check', inList('delivery_status', DELIVERY_STATUSES)),
    index('messages_conv_ts').on(t.conversationId, t.ts.desc().nullsFirst()),
    index('messages_account_ts').on(t.waAccountId, t.ts.desc().nullsFirst()),
  ],
);

/** Satu-satunya jalur pesan keluar (rate limit, jeda acak, idempoten). */
export const outbox = pgTable(
  'outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    kind: text('kind').$type<(typeof OUTBOX_KINDS)[number]>().notNull(),
    templateKey: text('template_key'),
    body: text('body').notNull(),
    status: text('status').$type<(typeof OUTBOX_STATUSES)[number]>().notNull().default('pending'),
    notBefore: tstz('not_before').notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    messageId: uuid('message_id').references(() => messages.id),
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: createdAt(),
  },
  (t) => [
    check('outbox_kind_check', inList('kind', OUTBOX_KINDS)),
    check('outbox_status_check', inList('status', OUTBOX_STATUSES)),
    index('outbox_ready').on(t.notBefore).where(ddl(`status = 'pending'`)),
  ],
);

export const replyTemplates = pgTable(
  'reply_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(), // judul singkat FAQ: 'lokasi', 'jam', ...
    botId: uuid('bot_id').references(() => bots.id), // null = global
    keywords: text('keywords').array().notNull().default(ddl(`'{}'`)),
    body: text('body').notNull(), // jawaban; boleh berisi {{slot.location}} dsb.
    /** Contoh pertanyaan kandidat (membantu asisten LLM mengenali maksud). */
    question: text('question'),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  () => [
    uniqueIndex('reply_templates_key_scope').on(
      ddl('key'),
      ddl(`coalesce(bot_id, '${NIL_UUID}'::uuid)`),
    ),
  ],
);
