import { toast } from 'sonner';
import { ApiError, errorMessage } from './api';

/** Toast gagal — kecuali 401/403 yang sudah ditangani terpusat (redirect / toast akses). */
export function notifyError(prefix: string, e: unknown) {
  if (e instanceof ApiError && (e.isUnauthorized || e.status === 403)) return;
  toast.error(`${prefix}: ${errorMessage(e)}`);
}

export const notifySuccess = (msg: string) => toast.success(msg);
