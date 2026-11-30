import type { AppType } from '@recap/admin-api/client';
import { type ClientResponse, hc } from 'hono/client';

/**
 * Klien Hono RPC. Tipe request/response langsung dari admin-api (`import type` saja).
 * Rute admin-api sudah berawalan `/api`, jadi base URL = origin halaman (same-origin:
 * cookie sesi HttpOnly terkirim otomatis, tidak ada token di JS).
 */
export const api = hc<AppType>(globalThis.location?.origin ?? 'http://localhost', {
  fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, credentials: 'same-origin' }),
});

export interface FieldIssue {
  field: string;
  message: string;
}

/** Error dari kontrak `{ error: { code, message, details? } }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: FieldIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Sesi habis / belum login (bukan "password salah" saat login). */
  get isUnauthorized() {
    return this.status === 401 && this.code !== 'invalid_credentials';
  }
}

async function toApiError(res: Response | ClientResponse<unknown>): Promise<ApiError> {
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string; details?: FieldIssue[] };
    };
    const e = body.error;
    if (e?.code)
      return new ApiError(res.status, e.code, e.message ?? 'terjadi kesalahan', e.details);
  } catch {
    // body bukan JSON
  }
  return new ApiError(res.status, 'http_error', `permintaan gagal (HTTP ${res.status})`);
}

type Success<R> =
  R extends ClientResponse<infer T, infer S, infer _F> ? (S extends 200 | 201 ? T : never) : never;

/** Tunggu respons RPC: 2xx → body JSON bertipe; selain itu lempar ApiError. */
export async function unwrap<R extends ClientResponse<unknown, number, string>>(
  p: Promise<R>,
): Promise<Success<R>> {
  let res: R;
  try {
    res = await p;
  } catch {
    throw new ApiError(0, 'network', 'tidak bisa terhubung ke server');
  }
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as Success<R>;
}

/** Detail field dari error validasi (400) → { field: pesan } untuk ditampilkan di form. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || e.status !== 400) return {};
  return Object.fromEntries(e.details.map((d) => [d.field, d.message]));
}

/** Pesan yang aman ditampilkan ke user. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return 'Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.';
    if (e.status === 403) return 'Anda tidak punya akses';
    if (e.status === 429) return 'Terlalu banyak percobaan, coba lagi dalam beberapa menit';
    if (e.status >= 500) return 'Terjadi kesalahan di server. Coba lagi sebentar lagi.';
    return e.message;
  }
  return 'Terjadi kesalahan tak terduga';
}
