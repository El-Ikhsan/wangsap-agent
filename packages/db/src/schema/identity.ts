import { check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { bytea, createdAt, ddl, inList, tstz } from './_helpers';
import { PROVIDERS, ROLES, WA_STATUSES } from './enums';

export const recruiters = pgTable(
  'recruiters',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    role: text('role').$type<(typeof ROLES)[number]>().notNull().default('recruiter'),
    /** scrypt (format `scrypt$N$r$p$salt$hash`); null = belum bisa login ke Admin UI. */
    passwordHash: text('password_hash'),
    createdAt: createdAt(),
  },
  () => [check('recruiters_role_check', inList('role', ROLES))],
);

/**
 * Sesi login Admin UI. Yang disimpan hanya SHA-256 dari token; token mentah hanya ada di cookie,
 * sehingga bocornya tabel ini tidak memberi akses login.
 */
export const sessions = pgTable(
  'sessions',
  {
    idHash: text('id_hash').primaryKey(),
    recruiterId: uuid('recruiter_id')
      .notNull()
      .references(() => recruiters.id),
    createdAt: createdAt(),
    expiresAt: tstz('expires_at').notNull(),
    lastSeenAt: tstz('last_seen_at').notNull().defaultNow(),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('sessions_recruiter_id').on(t.recruiterId),
    index('sessions_expires_at').on(t.expiresAt),
  ],
);

/** Identitas permanen bot. Semua history menempel ke sini, bukan ke nomor. */
export const bots = pgTable('bots', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  ownerId: uuid('owner_id')
    .notNull()
    .references(() => recruiters.id),
  createdAt: createdAt(),
});

/** Channel (nomor WA) yang bisa berganti. */
export const waAccounts = pgTable(
  'wa_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botId: uuid('bot_id')
      .notNull()
      .references(() => bots.id),
    provider: text('provider').$type<(typeof PROVIDERS)[number]>().notNull().default('baileys'),
    phoneE164: text('phone_e164').notNull(),
    status: text('status').$type<(typeof WA_STATUSES)[number]>().notNull().default('pending_qr'),
    lastConnectedAt: tstz('last_connected_at'),
    lastError: text('last_error'),
    createdAt: createdAt(),
    retiredAt: tstz('retired_at'),
  },
  () => [
    check('wa_accounts_provider_check', inList('provider', PROVIDERS)),
    check('wa_accounts_status_check', inList('status', WA_STATUSES)),
    check('wa_accounts_phone_e164_check', ddl(`phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'`)),
    // Maksimal satu channel hidup per bot, dan satu nomor hidup hanya di satu bot.
    uniqueIndex('wa_accounts_one_live_per_bot')
      .on(ddl('bot_id'))
      .where(ddl(`status in ('pending_qr', 'active')`)),
    uniqueIndex('wa_accounts_phone_live')
      .on(ddl('phone_e164'))
      .where(ddl(`status in ('pending_qr', 'active')`)),
  ],
);

/** Auth state Baileys, terenkripsi di aplikasi (AES-256-GCM). */
export const waAuthState = pgTable(
  'wa_auth_state',
  {
    waAccountId: uuid('wa_account_id')
      .notNull()
      .references(() => waAccounts.id),
    key: text('key').notNull(),
    valueEnc: bytea('value_enc').notNull(),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.waAccountId, t.key] })],
);
