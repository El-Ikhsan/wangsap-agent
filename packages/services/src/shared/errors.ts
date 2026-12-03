/**
 * Error use case yang dipetakan seragam oleh adapter (CLI → pesan, API → status HTTP).
 * Izin ditolak memakai PermissionDeniedError dari @recap/core.
 */
export class NotFoundError extends Error {
  override name = 'NotFoundError';
}

export class ValidationError extends Error {
  override name = 'ValidationError';
}

/** Bentrok dengan data yang sudah ada (mis. nomor sudah dipakai bot lain) → 409. */
export class ConflictError extends Error {
  override name = 'ConflictError';
}
