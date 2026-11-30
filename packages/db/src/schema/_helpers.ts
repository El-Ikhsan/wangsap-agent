import { sql } from 'drizzle-orm';
import { customType, timestamp } from 'drizzle-orm/pg-core';

/**
 * Fragmen DDL (check, where, ekspresi index) ditulis sebagai SQL literal lewat sql.raw
 * supaya hasil `drizzle-kit generate` persis dan mudah direview.
 */
export const ddl = (s: string) => sql.raw(s);

/** CHECK (<kolom> IN ('a','b',...)) */
export const inList = (column: string, values: readonly string[]) =>
  ddl(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`);

export const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
export const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/** UUID nol, dipakai agar NULL bot_id (= global) ikut unik di index ekspresi. */
export const NIL_UUID = '00000000-0000-0000-0000-000000000000';
