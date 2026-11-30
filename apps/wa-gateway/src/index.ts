/**
 * wa-gateway — composition root.
 * Tugas: menjaga koneksi 10 nomor, menyimpan pesan masuk/keluar, mengirim dari outbox.
 * TIDAK mengklasifikasi atau membalas sendiri (itu tugas worker).
 */
import { createLogger, loadEnv } from '@recap/config';
import { createDb, createRepositories } from '@recap/db';
import { PgBoss } from 'pg-boss';
import { BaileysProvider } from './channels/baileys.adapter';
import { startHealthServer } from './http/health';
import { InboundHandler } from './messaging/inbound.handler';
import { OutboxSender } from './messaging/outbox-sender.handler';

const env = loadEnv();
const log = createLogger('wa-gateway', env.LOG_LEVEL);
if (!env.WA_AUTH_ENC_KEY) throw new Error('WA_AUTH_ENC_KEY wajib diisi');

const { db, close } = createDb(env.DATABASE_URL, { appName: 'wa-gateway' });
const repos = createRepositories(db);
const boss = new PgBoss(env.DATABASE_URL);
await boss.start();

const provider = new BaileysProvider(
  repos.channels.waAuth,
  Buffer.from(env.WA_AUTH_ENC_KEY, 'base64'),
  log,
);
const inbound = new InboundHandler(
  { messages: repos.messaging.messages, channels: repos.channels.channels },
  boss,
  log,
);
const outbox = new OutboxSender(repos.messaging.outbox, provider, log);

const accounts = await repos.channels.channels.listLiveAccounts();
for (const acc of accounts) {
  await provider.start(acc.id, inbound.handlers());
  log.info({ waAccountId: acc.id }, 'channel dimulai');
}

outbox.start();
const health = startHealthServer(Number(process.env.GATEWAY_HEALTH_PORT ?? 3101), provider);

async function shutdown(signal: string) {
  log.info({ signal }, 'shutdown');
  outbox.stop();
  for (const acc of accounts) await provider.stop(acc.id);
  health.close();
  await boss.stop();
  await close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
