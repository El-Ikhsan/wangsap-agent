import type { RecruiterCredentials, RecruiterStore, Role, UserRow, Viewer } from '@recap/core';
import { asc, count, eq, sql } from 'drizzle-orm';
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

  async passwordHashOf(recruiterId: string) {
    const [r] = await this.db
      .select({ h: recruiters.passwordHash })
      .from(recruiters)
      .where(eq(recruiters.id, recruiterId));
    return r ? r.h : undefined;
  }

  private readonly userCols = {
    id: recruiters.id,
    name: recruiters.name,
    email: recruiters.email,
    role: recruiters.role,
    hasPassword: sql<boolean>`${recruiters.passwordHash} is not null`,
    createdAt: recruiters.createdAt,
  };

  async list(): Promise<UserRow[]> {
    return this.db.select(this.userCols).from(recruiters).orderBy(asc(recruiters.name));
  }

  async findById(recruiterId: string): Promise<UserRow | null> {
    const [r] = await this.db
      .select(this.userCols)
      .from(recruiters)
      .where(eq(recruiters.id, recruiterId));
    return r ?? null;
  }

  async create(o: { name: string; email: string; role: Role; passwordHash: string | null }) {
    const [r] = await this.db.insert(recruiters).values(o).returning({ id: recruiters.id });
    return r!.id;
  }

  async update(recruiterId: string, o: { name?: string; email?: string; role?: Role }) {
    if (o.name === undefined && o.email === undefined && o.role === undefined) return;
    await this.db.update(recruiters).set(o).where(eq(recruiters.id, recruiterId));
  }

  async countByRole(role: Role) {
    const [r] = await this.db
      .select({ n: count() })
      .from(recruiters)
      .where(eq(recruiters.role, role));
    return r?.n ?? 0;
  }
}
