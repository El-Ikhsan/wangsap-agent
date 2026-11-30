import type { Uuid } from '../shared';
import type { AuditEntry, RecruiterCredentials, SessionRecord, Viewer } from './access.types';

/** Port: data recruiter (diimplementasikan packages/db). */
export interface RecruiterStore {
  findViewerByEmail(email: string): Promise<Viewer | null>;
  /** Untuk login: viewer + hash password. */
  findCredentialsByEmail(email: string): Promise<RecruiterCredentials | null>;
  setPasswordHash(recruiterId: Uuid, passwordHash: string): Promise<void>;
}

/** Port: sesi Admin UI. `idHash` = SHA-256 token (token mentah tidak pernah sampai ke DB). */
export interface SessionStore {
  create(o: {
    idHash: string;
    recruiterId: Uuid;
    expiresAt: Date;
    userAgent?: string;
  }): Promise<void>;
  /** Sesi yang belum kedaluwarsa pada `now`, beserta role recruiter TERKINI. */
  findValid(idHash: string, now: Date): Promise<SessionRecord | null>;
  /** Perpanjang sesi (sliding expiration). */
  touch(idHash: string, now: Date, expiresAt: Date): Promise<void>;
  revoke(idHash: string): Promise<void>;
  /** Cabut semua sesi milik recruiter; mengembalikan jumlah sesi yang dicabut. */
  revokeAllFor(recruiterId: Uuid): Promise<number>;
  purgeExpired(now: Date): Promise<number>;
}

/** Port: catatan audit (append-only). */
export interface AuditLog {
  audit(entry: AuditEntry): Promise<void>;
}
