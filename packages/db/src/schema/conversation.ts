import { check, index, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, ddl, inList, tstz } from './_helpers';
import {
  CONVERSATION_STATES,
  DELIVERY_STATUSES,
  DIRECTIONS,
  MESSAGE_TYPES,
  SENDER_KINDS,
} from './enums';
import { bots, waAccounts } from './identity';

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phoneE164: text('phone_e164').unique(), // null jika hanya LID yang diketahui
    waLid: text('wa_lid').unique(),
    name: text('name'),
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
