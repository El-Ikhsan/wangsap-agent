import type { MiddlewareHandler } from 'hono';
import { ApiError } from './error.middleware';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF: request pengubah data wajib membawa header Origin yang ada di daftar izin.
 * Browser selalu mengirim Origin untuk request lintas situs & fetch POST, jadi request
 * tanpa Origin (atau dari origin lain) ditolak. Dilengkapi cookie SameSite=Lax.
 */
export const csrf =
  (allowedOrigins: readonly string[]): MiddlewareHandler =>
  async (c, next) => {
    if (UNSAFE.has(c.req.method)) {
      const origin = c.req.header('origin');
      if (!origin || !allowedOrigins.includes(origin)) {
        throw new ApiError(403, 'forbidden', 'origin tidak diizinkan');
      }
    }
    await next();
  };
