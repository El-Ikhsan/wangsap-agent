import type { Viewer } from '@recap/core';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { Db } from '../client';
import { recruiters, sessions } from '../schema';

export interface SessionRecord {
  viewer: Viewer;
  name: string;
  email: string;
  expiresAt: Date;
  lastSeenAt: Date;
}

/** Sesi Admin UI. `idHash` = SHA-256 token (token mentah tidak pernah sampai ke DB). */
export class SessionRepository {
  constructor(private readonly db: Db) {}

  async create(o: { idHash: string; recruiterId: string; expiresAt: Date; userAgent?: string }) {
    await this.db.insert(sessions).values({
      idHash: o.idHash,
      recruiterId: o.recruiterId,
      expiresAt: o.expiresAt,
      userAgent: o.userAgent ?? null,
    });
  }

  /** Sesi yang belum kedaluwarsa pada `now`, beserta role recruiter TERKINI. */
  async findValid(idHash: string, now: Date): Promise<SessionRecord | null> {
    const [row] = await this.db
      .select({
        recruiterId: recruiters.id,
        role: recruiters.role,
        name: recruiters.name,
        email: recruiters.email,
        expiresAt: sessions.expiresAt,
        lastSeenAt: sessions.lastSeenAt,
      })
      .from(sessions)
      .innerJoin(recruiters, eq(recruiters.id, sessions.recruiterId))
      .where(and(eq(sessions.idHash, idHash), gt(sessions.expiresAt, now)));
    if (!row) return null;
    return {
      viewer: { recruiterId: row.recruiterId, role: row.role },
      name: row.name,
      email: row.email,
      expiresAt: row.expiresAt,
      lastSeenAt: row.lastSeenAt,
    };
  }

  /** Perpanjang sesi (sliding expiration). */
  async touch(idHash: string, now: Date, expiresAt: Date) {
    await this.db
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt })
      .where(eq(sessions.idHash, idHash));
  }

  async revoke(idHash: string) {
    await this.db.delete(sessions).where(eq(sessions.idHash, idHash));
  }

  /** Cabut semua sesi milik recruiter; mengembalikan jumlah sesi yang dicabut. */
  async revokeAllFor(recruiterId: string): Promise<number> {
    const rows = await this.db
      .delete(sessions)
      .where(eq(sessions.recruiterId, recruiterId))
      .returning({ idHash: sessions.idHash });
    return rows.length;
  }

  async purgeExpired(now: Date): Promise<number> {
    const rows = await this.db
      .delete(sessions)
      .where(lte(sessions.expiresAt, now))
      .returning({ idHash: sessions.idHash });
    return rows.length;
  }
}
