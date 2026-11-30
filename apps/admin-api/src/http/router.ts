import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from './context.types';
import { ErrorSchema, validationHook } from './error.middleware';

/** Router dengan hook validasi seragam (error zod → 400 + detail field). */
export const newRouter = () => new OpenAPIHono<AppEnv>({ defaultHook: validationHook });

/** Cookie sesi; didaftarkan di app.ts sebagai security scheme OpenAPI. */
export const secured = [{ cookieAuth: [] }];

const err = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
});

/** Respons error standar untuk dokumentasi. */
export const errors = {
  400: err('Input tidak valid'),
  401: err('Belum login / sesi kedaluwarsa'),
  403: err('Tidak punya izin / origin tidak diizinkan'),
  404: err('Tidak ditemukan'),
  409: err('Konflik data'),
} as const;

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

export const jsonBody = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});

// ---------- Skema bersama ----------

export const DateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'format tanggal YYYY-MM-DD')
  // Round-trip: tolak tanggal yang "digeser" JS (mis. 2026-02-30 → 2026-03-02).
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'tanggal tidak valid')
  .openapi({ example: '2026-12-01' });

export const UuidParam = z.uuid('harus UUID');

export const OkSchema = z.object({ ok: z.literal(true) }).openapi('Ok');

export const iso = (d: Date) => d.toISOString();
