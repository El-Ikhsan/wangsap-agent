import { fileURLToPath } from 'node:url';
import { runMigrations } from '../run-migrations';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL belum di-set');

const folder =
  process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL('../../migrations', import.meta.url));
await runMigrations(url, folder);
console.log(`Migrasi selesai (${folder})`);
