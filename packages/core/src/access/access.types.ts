import type { Uuid } from '../shared';

/** Role = data. Menambah role: satu baris di sini + PERMISSIONS (permissions.rules.ts) + migrasi CHECK. */
export const ROLES = ['recruiter', 'admin', 'supervisor'] as const;
export type Role = (typeof ROLES)[number];

/** Siapa yang sedang meminta data — dipakai untuk scoping otorisasi. */
export interface Viewer {
  recruiterId: Uuid;
  role: Role;
}

/** Asal aksi di audit_log. */
export const AUDIT_SOURCES = ['mcp', 'admin', 'ui', 'system'] as const;
export type AuditSource = (typeof AUDIT_SOURCES)[number];

export interface AuditEntry {
  recruiterId: string | null;
  source: AuditSource;
  action: string;
  params?: unknown;
}

/** Data login: viewer + hash password (null = belum bisa login ke Admin UI). */
export interface RecruiterCredentials {
  viewer: Viewer;
  name: string;
  email: string;
  passwordHash: string | null;
}

export interface SessionRecord {
  viewer: Viewer;
  name: string;
  email: string;
  expiresAt: Date;
  lastSeenAt: Date;
}

/** Satu pengguna Admin UI untuk halaman Pengguna (tanpa hash password). */
export interface UserRow {
  id: Uuid;
  name: string;
  email: string;
  role: Role;
  /** false = belum bisa login (password belum diset). */
  hasPassword: boolean;
  createdAt: Date;
}
