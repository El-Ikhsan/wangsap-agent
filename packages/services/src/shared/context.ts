import {
  type AuditLog,
  type AuditSource,
  type Clock,
  normalizePhone,
  systemClock,
  type Viewer,
} from '@recap/core';
import { ValidationError } from './errors';

/** Asal aksi tulis lewat services: CLI operator = 'admin', Admin UI/API = 'ui'. */
export type ServiceSource = Extract<AuditSource, 'admin' | 'ui'>;

export interface ServiceOptions {
  clock?: Clock;
  source?: ServiceSource;
}

/** Hal yang sama untuk semua use case tulis: jam, asal aksi, pencatat audit. */
export interface ServiceContext {
  clock: Clock;
  source: ServiceSource;
  audit(viewer: Viewer, action: string, params: Record<string, unknown>): Promise<void>;
}

export function serviceContext(audit: AuditLog, opts: ServiceOptions = {}): ServiceContext {
  const source = opts.source ?? 'admin';
  return {
    clock: opts.clock ?? systemClock,
    source,
    audit: (viewer, action, params) =>
      audit.audit({ recruiterId: viewer.recruiterId, source, action, params }),
  };
}

/** Normalisasi nomor ke E.164 atau tolak dengan ValidationError. */
export function phoneOrThrow(raw: string): string {
  const p = normalizePhone(raw);
  if (!p) throw new ValidationError(`nomor tidak valid: ${raw}`);
  return p;
}
