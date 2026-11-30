import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
/** Transaksi Drizzle; repository menerima Db atau Tx supaya bisa dirangkai dalam satu transaksi. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export interface DbHandle {
  db: Db;
  close(): Promise<void>;
}

export function createDb(
  databaseUrl: string,
  opts: { max?: number; appName?: string } = {},
): DbHandle {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: opts.max ?? 10,
    application_name: opts.appName ?? 'recruiter-recap',
  });
  return { db: drizzle({ client: pool, schema }), close: () => pool.end() };
}

/** db.execute() mengembalikan QueryResult (node-postgres); ambil baris dengan aman. */
export function rowsOf<T>(res: unknown): T[] {
  if (Array.isArray(res)) return res as T[];
  return ((res as { rows?: T[] }).rows ?? []) as T[];
}
