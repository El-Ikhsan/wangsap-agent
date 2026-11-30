import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

/**
 * Menjalankan migrasi SQL hasil `drizzle-kit generate` (folder packages/db/migrations).
 * Dipakai di dev (`bun run db:migrate`) dan production (service `migrate` di compose)
 * — production tidak butuh drizzle-kit.
 */
export async function runMigrations(databaseUrl: string, migrationsFolder: string) {
  const { db, close } = createDb(databaseUrl, { max: 1, appName: 'migrate' });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}
