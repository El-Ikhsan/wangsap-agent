/**
 * admin-api — composition root: env, db, repositories, services, HTTP server.
 * Di production berada di belakang Caddy (HTTPS) pada /api/*; tidak membuka port ke internet.
 */
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { createLogger, loadEnv } from '@recap/config';
import { createDb, createRepositories } from '@recap/db';
import { createServices } from '@recap/services';
import type { Context } from 'hono';
import { createApp } from './app';
import { LoginRateLimiter } from './http/rate-limit.middleware';

const env = loadEnv();
const log = createLogger('admin-api', env.LOG_LEVEL);
const { db, close } = createDb(env.DATABASE_URL, { max: 5, appName: 'admin-api' });
const services = createServices(createRepositories(db), { source: 'ui' });

/**
 * Production: IP dari X-Forwarded-For yang ditulis Caddy (admin-api tidak terekspos langsung).
 * Development: alamat socket — X-Forwarded-For dari klien tidak dipercaya.
 */
const clientIp = (c: Context): string => {
  if (env.NODE_ENV === 'production') {
    const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (xff) return xff;
  }
  return getConnInfo(c).remote.address ?? 'unknown';
};

const app = createApp({
  services,
  config: { nodeEnv: env.NODE_ENV, allowedOrigins: env.ADMIN_ALLOWED_ORIGINS },
  clientIp,
  loginLimiter: new LoginRateLimiter(),
  logError: (err, msg) => log.error({ err }, msg),
});

const server = serve({ fetch: app.fetch, port: env.ADMIN_API_PORT }, (info) => {
  log.info(
    { port: info.port, docs: env.NODE_ENV !== 'production' },
    env.NODE_ENV !== 'production'
      ? `Admin API siap — Swagger: http://localhost:${info.port}/api/docs`
      : 'Admin API siap',
  );
});

// Bersihkan sesi kedaluwarsa tiap jam.
const purge = setInterval(() => {
  services.access.auth
    .purgeExpired()
    .then((n) => n && log.info({ n }, 'sesi kedaluwarsa dihapus'))
    .catch((err) => log.error({ err }, 'gagal menghapus sesi kedaluwarsa'));
}, 3600_000);
purge.unref();

const shutdown = () => {
  log.info('admin-api berhenti');
  clearInterval(purge);
  server.close(() => {
    void close().finally(() => process.exit(0));
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
