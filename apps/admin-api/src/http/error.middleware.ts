import { z } from '@hono/zod-openapi';
import { PermissionDeniedError } from '@recap/core';
import { ConflictError, NotFoundError, ValidationError } from '@recap/services';
import type { Context, ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodError } from 'zod';

export type ErrorCode =
  | 'unauthorized'
  | 'invalid_credentials'
  | 'forbidden'
  | 'not_found'
  | 'validation'
  | 'conflict'
  | 'rate_limited'
  | 'payload_too_large'
  | 'internal';

export interface FieldIssue {
  field: string;
  message: string;
}

/** Format error seragam: { error: { code, message, details? } }. */
export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'forbidden' }),
      message: z.string(),
      details: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
    }),
  })
  .openapi('Error');

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: ErrorCode,
    message: string,
    readonly details?: FieldIssue[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const errorJson = (c: Context, e: ApiError) =>
  c.json(
    { error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } },
    e.status,
  );

export const zodIssues = (err: ZodError): FieldIssue[] =>
  err.issues.map((i) => ({ field: i.path.map(String).join('.') || '(body)', message: i.message }));

/** Hook validasi zod-openapi: semua error input → 400 dengan detail per field. */
export const validationHook = (
  result: { success: true } | { success: false; error: ZodError },
  c: Context,
) => {
  if (!result.success) {
    return errorJson(
      c,
      new ApiError(400, 'validation', 'input tidak valid', zodIssues(result.error)),
    );
  }
};

/** Kode SQLSTATE dari error driver (bisa dibungkus Drizzle di `cause`). */
function sqlState(e: unknown): string | undefined {
  for (let cur = e, depth = 0; cur && typeof cur === 'object' && depth < 3; depth++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Petakan error use case → respons HTTP. Error tak dikenal → 500 tanpa membocorkan detail. */
export function toApiError(e: unknown): ApiError | null {
  if (e instanceof ApiError) return e;
  if (e instanceof PermissionDeniedError) return new ApiError(403, 'forbidden', e.message);
  if (e instanceof NotFoundError) return new ApiError(404, 'not_found', e.message);
  if (e instanceof ValidationError) return new ApiError(400, 'validation', e.message);
  if (e instanceof ConflictError) return new ApiError(409, 'conflict', e.message);
  if (e instanceof HTTPException) {
    if (e.status === 413) return new ApiError(413, 'payload_too_large', 'body terlalu besar');
    if (e.status === 400) return new ApiError(400, 'validation', 'body tidak valid');
  }
  if (e instanceof Error && e.name === 'OptimisticLockError') {
    return new ApiError(409, 'conflict', 'data berubah bersamaan, coba lagi');
  }
  switch (sqlState(e)) {
    case '23505':
      return new ApiError(409, 'conflict', 'data sudah ada');
    case '23503':
      return new ApiError(400, 'validation', 'data rujukan tidak ditemukan');
    case '23514':
    case '22P02':
      return new ApiError(400, 'validation', 'nilai tidak valid');
  }
  return null;
}

export const onError =
  (logError: (err: unknown, msg: string) => void): ErrorHandler =>
  (e, c) => {
    const mapped = toApiError(e);
    if (mapped) return errorJson(c, mapped);
    logError(e, 'admin-api: error tak tertangani');
    return errorJson(c, new ApiError(500, 'internal', 'terjadi kesalahan di server'));
  };
