import { AUDIT_SOURCES, ROLES } from '@recap/core';
import { bigint, check, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, inList, tstz } from './_helpers';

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
