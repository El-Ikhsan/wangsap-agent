import type { Uuid } from '../shared';
import type {
  AuditEntry,
  RecruiterCredentials,
  Role,
  SessionRecord,
  UserRow,
  Viewer,
} from './access.types';

/** Port: data recruiter (diimplementasikan packages/db). */
export interface RecruiterStore {
  findViewerByEmail(email: string): Promise<Viewer | null>;
  /** Untuk login: viewer + hash password. */
  findCredentialsByEmail(email: string): Promise<RecruiterCredentials | null>;
  setPasswordHash(recruiterId: Uuid, passwordHash: string): Promise<void>;
  /** Hash password milik recruiter (untuk ganti password sendiri); undefined bila tidak ada. */
  passwordHashOf(recruiterId: Uuid): Promise<string | null | undefined>;
  list(): Promise<UserRow[]>;
  findById(recruiterId: Uuid): Promise<UserRow | null>;
  /** Email sudah dipakai → error unik dari DB (dipetakan ke 409 oleh adapter). */
  create(o: {
    name: string;
    email: string;
    role: Role;
    passwordHash: string | null;
  }): Promise<Uuid>;
  /** Email bentrok dengan pengguna lain → error unik dari DB (dipetakan ke 409 oleh adapter). */
  update(recruiterId: Uuid, o: { name?: string; email?: string; role?: Role }): Promise<void>;
  countByRole(role: Role): Promise<number>;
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
