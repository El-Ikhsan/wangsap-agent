import type { RecruiterCredentials, RecruiterStore, Viewer } from '@recap/core';
import { eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { recruiters } from '../../schema';

export class RecruiterRepository implements RecruiterStore {
  constructor(private readonly db: Db) {}

  async findViewerByEmail(email: string): Promise<Viewer | null> {
    const [r] = await this.db
      .select({ id: recruiters.id, role: recruiters.role })
      .from(recruiters)
      .where(eq(recruiters.email, email));
    return r ? { recruiterId: r.id, role: r.role } : null;
  }

  /** Untuk login: viewer + hash password (null = belum diset). */
  async findCredentialsByEmail(email: string): Promise<RecruiterCredentials | null> {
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
}
