/**
 * Entry migrasi untuk production (dibundel bersama worker):
 *   docker compose -f infra/compose.prod.yml run --rm migrate
 */
import { loadEnv } from '@recap/config';
import { runMigrations } from '@recap/db';

const env = loadEnv();
const folder = process.env.MIGRATIONS_DIR ?? 'packages/db/migrations';
await runMigrations(env.DATABASE_URL, folder);
console.log(`Migrasi selesai (${folder})`);
