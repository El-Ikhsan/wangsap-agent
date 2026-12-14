/**
 * worker — composition root.
 * Menjalankan job: klasifikasi pesan masuk, asisten WhatsApp, dan pengingat H-1.
 */

import { GeminiAgentResponder } from '@recap/ai';
import { createLogger, loadEnv } from '@recap/config';
import { systemClock } from '@recap/core';
import { createDb, createRepositories } from '@recap/db';
import { type AgentReplyJob, AgentReplyService, InboundService } from '@recap/services';
import { PgBoss } from 'pg-boss';
import { h1ReminderHandler } from './attendance/h1-reminder.handler';
import { buildClassifier } from './classification/classifier.factory';
import {
  type ClassifyJob,
  classifyMessageHandler,
} from './classification/classify-message.handler';
import { agentReplyHandler } from './messaging/agent-reply.handler';
import { agentReplyRequestHandler } from './messaging/agent-reply-request.handler';

const CLASSIFY_QUEUE = 'classify-message';
const REMINDER_QUEUE = 'send-reminders';
const AGENT_QUEUE = 'agent-reply';
/** Tunggu sebentar sebelum asisten membaca chat, agar pesan beruntun digabung. */
const AGENT_DEBOUNCE_SECONDS = 8;
/** Seberapa sering permintaan "AI balas sekarang" dari Admin UI dicek. */
const REPLY_REQUEST_POLL_MS = 3_000;

const env = loadEnv();
const log = createLogger('worker', env.LOG_LEVEL);
const { db, close } = createDb(env.DATABASE_URL, { appName: 'worker' });
const repos = createRepositories(db);

const { chain, minConfidence } = await buildClassifier(env, repos.settings.settings, log);
const attendance = new InboundService({
  invitations: repos.attendance.invitations,
  classifier: chain,
  clock: systemClock,
  minConfidence,
});
const agent = new AgentReplyService({
  conversations: repos.messaging.conversations,
  outbox: repos.messaging.outbox,
  positions: repos.attendance.slots,
  settings: repos.settings.settings,
  responder:
    env.GEMINI_API_KEY && env.GEMINI_MODEL
      ? new GeminiAgentResponder(env.GEMINI_API_KEY, env.GEMINI_MODEL)
      : null,
  clock: systemClock,
  log,
});

const boss = new PgBoss(env.DATABASE_URL);
boss.on('error', (e) => log.error({ err: e }, 'pg-boss error'));
await boss.start();
await boss.createQueue(CLASSIFY_QUEUE);
await boss.createQueue(REMINDER_QUEUE);
await boss.createQueue(AGENT_QUEUE);

const classify = classifyMessageHandler({
  messages: repos.messaging.messages,
  attendance,
  scheduleAgent: async (job) => {
    await boss.send(AGENT_QUEUE, job, {
      startAfter: AGENT_DEBOUNCE_SECONDS,
      singletonKey: job.messageId,
      retryLimit: 2,
    });
  },
  log,
});
await boss.work<ClassifyJob>(CLASSIFY_QUEUE, async (jobs) => {
  for (const job of jobs) await classify(job.data);
});

const reply = agentReplyHandler({ agent, log });
await boss.work<AgentReplyJob>(AGENT_QUEUE, async (jobs) => {
  for (const job of jobs) await reply(job.data);
});

// "Aktifkan AI & balas pesan terakhir" dari Admin UI → dicek tiap beberapa detik.
const replyRequests = agentReplyRequestHandler({
  conversations: repos.messaging.conversations,
  scheduleAgent: async (job) => {
    // singletonKey berbeda dari job pesan masuk (yang sudah selesai) agar tidak ditolak.
    await boss.send(AGENT_QUEUE, job, {
      singletonKey: `request:${job.messageId}:${Date.now()}`,
      retryLimit: 2,
    });
  },
  log,
});
let polling = false;
const replyRequestTimer = setInterval(() => {
  if (polling) return;
  polling = true;
  replyRequests()
    .catch((e) => log.error({ err: e }, 'gagal memproses permintaan balas AI'))
    .finally(() => {
      polling = false;
    });
}, REPLY_REQUEST_POLL_MS);

// Pengingat H-1 setiap hari 07:00 WIB.
await boss.schedule(REMINDER_QUEUE, '0 7 * * *', null, { tz: 'Asia/Jakarta' });
const remind = h1ReminderHandler({ reminders: repos.attendance.reminders, log });
await boss.work(REMINDER_QUEUE, async () => {
  await remind();
});

log.info('worker siap');

async function shutdown() {
  clearInterval(replyRequestTimer);
  await boss.stop();
  await close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
