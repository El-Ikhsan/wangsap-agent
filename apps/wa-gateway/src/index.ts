/**
 * wa-gateway — composition root.
 * Tugas: menjaga koneksi 10 nomor, menyimpan pesan masuk/keluar, mengirim dari outbox.
 * TIDAK mengklasifikasi atau membalas sendiri (itu tugas worker).
 *
 * Urutan start sengaja ketat supaya TIDAK PERNAH ada dua gateway yang membuka nomor yang sama:
 *   1. port health (gateway kedua di mesin yang sama langsung gagal di sini),
 *   2. kunci eksklusif di Postgres (gateway kedua dari mesin/container mana pun berhenti di sini),
 *   3. baru setelah itu koneksi WhatsApp & outbox.
 */
import type { Server } from 'node:http';
import { createLogger, loadEnv } from '@recap/config';
import type { LiveAccount } from '@recap/core';
import { createDb, createRepositories, GatewayLockRepository } from '@recap/db';
import { PgBoss } from 'pg-boss';
import { BaileysProvider } from './channels/baileys.adapter';
import { acquireGatewayLock } from './channels/gateway-lock.handler';
import { startHealthServer } from './http/health';
import { InboundHandler } from './messaging/inbound.handler';
import { OutboxSender } from './messaging/outbox-sender.handler';

const env = loadEnv();
const log = createLogger('wa-gateway', env.LOG_LEVEL);
if (!env.WA_AUTH_ENC_KEY) throw new Error('WA_AUTH_ENC_KEY wajib diisi');
const healthPort = Number(process.env.GATEWAY_HEALTH_PORT ?? 3101);
const RECONCILE_MS = 5_000;

const { db, close } = createDb(env.DATABASE_URL, { appName: 'wa-gateway' });
const repos = createRepositories(db);
const provider = new BaileysProvider(
  repos.channels.waAuth,
  Buffer.from(env.WA_AUTH_ENC_KEY, 'base64'),
  log,
);

// 1. Port health dulu.
let health: Server;
try {
  health = await startHealthServer(healthPort, provider);
} catch (e) {
  log.error(
    { err: e, port: healthPort },
    'port health sudah dipakai — kemungkinan wa-gateway lain masih jalan. Berhenti tanpa membuka WhatsApp.',
  );
  await close();
  process.exit(1);
}

// 2. Kunci eksklusif.
const lock = new GatewayLockRepository(env.DATABASE_URL);
if (!(await acquireGatewayLock(lock, log))) {
  log.error(
    'kunci wa-gateway dipegang proses lain (terminal/mesin/container lain). Berhenti tanpa membuka WhatsApp.',
  );
  await lock.release();
  health.close();
  await close();
  process.exit(1);
}

// 3. WhatsApp & outbox.
const boss = new PgBoss(env.DATABASE_URL);
const inbound = new InboundHandler(
  { messages: repos.messaging.messages, channels: repos.channels.channels },
  boss,
  log,
);
const outbox = new OutboxSender(repos.messaging.outbox, provider, log);
let shuttingDown = false;
let reconcileTimer: NodeJS.Timeout | undefined;

async function shutdown(reason: string, exitCode: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ reason }, 'shutdown');
  // Putuskan WhatsApp lebih dulu, kunci dilepas paling akhir.
  clearTimeout(reconcileTimer);
  outbox.stop();
  for (const id of provider.runningIds()) await provider.stop(id).catch(() => undefined);
  health.close();
  await boss.stop().catch(() => undefined);
  await close().catch(() => undefined);
  await lock.release();
  process.exit(exitCode);
}

lock.onLost((err) => {
  log.error(
    { err },
    'koneksi kunci wa-gateway putus — kunci tidak terjamin lagi, semua koneksi WhatsApp dihentikan',
  );
  void shutdown('kunci hilang', 1);
});
process.on('SIGTERM', () => void shutdown('SIGTERM', 0));
process.on('SIGINT', () => void shutdown('SIGINT', 0));

/**
 * Samakan channel yang berjalan dengan DB tiap beberapa detik: bot baru / nomor baru / tautan ulang
 * dari Admin UI langsung dijalankan (tanpa restart), channel yang dipensiunkan dihentikan.
 */
async function reconcile(live: LiveAccount[]) {
  const liveIds = new Set(live.map((a) => a.id));
  for (const id of provider.runningIds()) {
    if (shuttingDown) return;
    if (!liveIds.has(id)) {
      await provider.stop(id);
      log.info({ waAccountId: id }, 'channel dihentikan (tidak aktif lagi)');
    }
  }
  const running = new Set(provider.runningIds());
  for (const acc of live) {
    if (shuttingDown) return;
    if (!running.has(acc.id)) {
      await provider.start(acc.id, inbound.handlers());
      log.info({ waAccountId: acc.id }, 'channel dimulai');
    }
  }
}

function scheduleReconcile() {
  reconcileTimer = setTimeout(() => {
    repos.channels.channels
      .listLiveAccounts()
      .then(reconcile)
      .catch((err) => log.error({ err }, 'gagal menyamakan daftar channel'))
      .finally(() => {
        if (!shuttingDown) scheduleReconcile();
      });
  }, RECONCILE_MS);
}

await boss.start();
await reconcile(await repos.channels.channels.listLiveAccounts());
if (!shuttingDown) {
  outbox.start();
  scheduleReconcile();
}
