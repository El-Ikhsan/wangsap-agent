import { pino } from 'pino';
import type { Env } from './env';

export function createLogger(service: string, level: Env['LOG_LEVEL']) {
  return pino({
    name: service,
    level,
    // Jangan pernah log isi pesan/nomor lengkap di level info ke atas.
    redact: ['*.phone_e164', '*.body', '*.text', 'req.headers.authorization'],
  });
}

export type Logger = ReturnType<typeof createLogger>;
