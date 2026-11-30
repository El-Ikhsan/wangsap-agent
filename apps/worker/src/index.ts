/**
 * worker — composition root.
 * Menjalankan job: klasifikasi pesan masuk, pengingat H-1, dan (nanti) job lain.
 */
import { createLogger, loadEnv } from '@recap/config';
import { systemClock } from '@recap/core';
import { createDb, createRepositories } from '@recap/db';
import { AutoReplyService, InboundService } from '@recap/services';
import { PgBoss } from 'pg-boss';
import { h1ReminderHandler } from './attendance/h1-reminder.handler';
import { buildClassifier } from './classification/classifier.factory';
import {
  type ClassifyJob,
  classifyMessageHandler,
} from './classification/classify-message.handler';

const CLASSIFY_QUEUE = 'classify-message';
const REMINDER_QUEUE = 'send-reminders';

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
const replies = new AutoReplyService(repos.messaging, repos.settings.settings, log);

const boss = new PgBoss(env.DATABASE_URL);
boss.on('error', (e) => log.error({ err: e }, 'pg-boss error'));
await boss.start();
await boss.createQueue(CLASSIFY_QUEUE);
await boss.createQueue(REMINDER_QUEUE);

const classify = classifyMessageHandler({
  messages: repos.messaging.messages,
  attendance,
  replies,
  log,
});
await boss.work<ClassifyJob>(CLASSIFY_QUEUE, async (jobs) => {
  for (const job of jobs) await classify(job.data);
});

// Pengingat H-1 setiap hari 07:00 WIB.
await boss.schedule(REMINDER_QUEUE, '0 7 * * *', null, { tz: 'Asia/Jakarta' });
const remind = h1ReminderHandler({ reminders: repos.attendance.reminders, log });
await boss.work(REMINDER_QUEUE, async () => {
  await remind();
});

log.info('worker siap');

async function shutdown() {
  await boss.stop();
  await close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
