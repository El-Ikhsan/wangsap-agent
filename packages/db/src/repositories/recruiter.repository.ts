import type { Viewer } from '@recap/core';
import { eq } from 'drizzle-orm';
import type { Db } from '../client';
import { auditLog, recruiters } from '../schema';

export class RecruiterRepository {
  constructor(private readonly db: Db) {}

  async findViewerByEmail(email: string): Promise<Viewer | null> {
    const [r] = await this.db
      .select({ id: recruiters.id, role: recruiters.role })
      .from(recruiters)
      .where(eq(recruiters.email, email));
    return r ? { recruiterId: r.id, role: r.role } : null;
  }

  async audit(o: {
    recruiterId: string | null;
    source: 'mcp' | 'admin' | 'ui' | 'system';
    action: string;
    params?: unknown;
  }) {
    await this.db.insert(auditLog).values({
      recruiterId: o.recruiterId,
      source: o.source,
      action: o.action,
      params: (o.params ?? null) as object | null,
    });
  }
}
