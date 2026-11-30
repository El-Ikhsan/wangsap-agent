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

  /** Untuk login: viewer + hash password (null = belum diset). */
  async findCredentialsByEmail(email: string): Promise<{
    viewer: Viewer;
    name: string;
    email: string;
    passwordHash: string | null;
  } | null> {
    const [r] = await this.db
      .select({
        id: recruiters.id,
        role: recruiters.role,
        name: recruiters.name,
        email: recruiters.email,
        passwordHash: recruiters.passwordHash,
      })
      .from(recruiters)
      .where(eq(recruiters.email, email));
    return r
      ? {
          viewer: { recruiterId: r.id, role: r.role },
          name: r.name,
          email: r.email,
          passwordHash: r.passwordHash,
        }
      : null;
  }

  async setPasswordHash(recruiterId: string, passwordHash: string) {
    await this.db.update(recruiters).set({ passwordHash }).where(eq(recruiters.id, recruiterId));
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
