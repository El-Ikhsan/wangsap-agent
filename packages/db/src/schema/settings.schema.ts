import { jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ddl, NIL_UUID, tstz } from './_helpers';
import { recruiters } from './access.schema';
import { bots } from './channels.schema';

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
