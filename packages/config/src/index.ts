import { pino } from 'pino';
import { z } from 'zod';

/** Semua env divalidasi saat start: salah konfigurasi = gagal cepat, bukan error di tengah jalan. */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  TZ_BUSINESS: z.string().default('Asia/Jakarta'),
  DATABASE_URL: z.string().url(),
  WA_AUTH_ENC_KEY: z.string().optional(),
  MCP_PORT: z.coerce.number().int().default(3100),
  MCP_DEV_TOKENS: z.string().optional(),
  ADMIN_API_PORT: z.coerce.number().int().default(3200),
  /** Origin yang boleh mengirim request pengubah data (CSRF). Dipisah koma. */
  ADMIN_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    )
    .pipe(z.array(z.string().url())),
  CLASSIFIER_ONNX_PATH: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    console.error('Konfigurasi env tidak valid:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}

export function createLogger(service: string, level: Env['LOG_LEVEL']) {
  return pino({
    name: service,
    level,
    // Jangan pernah log isi pesan/nomor lengkap di level info ke atas.
    redact: ['*.phone_e164', '*.body', '*.text', 'req.headers.authorization'],
  });
}

export type Logger = ReturnType<typeof createLogger>;
