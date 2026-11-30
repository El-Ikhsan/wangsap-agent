import type { AuditEntry, AuditLog } from '@recap/core';
import type { Db } from '../../client';
import { auditLog } from '../../schema';

/** Catatan audit append-only (siapa melakukan apa, dari mana). */
export class AuditRepository implements AuditLog {
  constructor(private readonly db: Db) {}

  async audit(o: AuditEntry): Promise<void> {
    await this.db.insert(auditLog).values({
      recruiterId: o.recruiterId,
      source: o.source,
      action: o.action,
      params: (o.params ?? null) as object | null,
    });
  }
}
