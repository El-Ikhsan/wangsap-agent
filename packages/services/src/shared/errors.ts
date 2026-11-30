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
