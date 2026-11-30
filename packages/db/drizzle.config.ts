import { defineConfig } from 'drizzle-kit';

// Muat .env root untuk `drizzle-kit studio` (generate tidak butuh koneksi DB).
try {
  process.loadEnvFile('../../.env');
} catch {
  /* .env opsional: di CI DATABASE_URL datang dari environment */
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  // Tampilkan SQL & minta konfirmasi untuk perubahan berisiko (rename/drop).
  strict: true,
  verbose: true,
});
