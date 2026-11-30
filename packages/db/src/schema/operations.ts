import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, ddl, inList, NIL_UUID, tstz } from './_helpers';
import { conversations, messages } from './conversation';
import { AUDIT_SOURCES, OUTBOX_KINDS, OUTBOX_STATUSES } from './enums';
import { bots, recruiters } from './identity';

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
    key: text('key').notNull(), // 'lokasi', 'jam', ...
    botId: uuid('bot_id').references(() => bots.id), // null = global
    keywords: text('keywords').array().notNull().default(ddl(`'{}'`)),
    body: text('body').notNull(), // boleh berisi {{slot.location}} dsb.
  },
  () => [
    uniqueIndex('reply_templates_key_scope').on(
      ddl('key'),
      ddl(`coalesce(bot_id, '${NIL_UUID}'::uuid)`),
    ),
  ],
);

/** Saklar runtime (llm.enabled, ml.enabled, ...); per-bot menimpa global. */
export const appSettings = pgTable(
  'app_settings',
  {
    key: text('key').notNull(),
    botId: uuid('bot_id').references(() => bots.id), // null = global
    value: jsonb('value').notNull(),
    updatedBy: uuid('updated_by').references(() => recruiters.id),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  () => [
    uniqueIndex('app_settings_key_scope').on(
      ddl('key'),
      ddl(`coalesce(bot_id, '${NIL_UUID}'::uuid)`),
    ),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    recruiterId: uuid('recruiter_id').references(() => recruiters.id),
    source: text('source').$type<(typeof AUDIT_SOURCES)[number]>().notNull(),
    action: text('action').notNull(),
    params: jsonb('params'),
    createdAt: createdAt(),
  },
  (t) => [
    check('audit_log_source_check', inList('source', AUDIT_SOURCES)),
    index('audit_log_created').on(t.createdAt.desc().nullsFirst()),
  ],
);
