import type { Uuid } from '../shared';
import type { Role, Viewer } from './access.types';

/**
 * Izin terpusat. Role = data (peta di bawah), bukan percabangan kode.
 * Menambah role baru cukup satu baris di PERMISSIONS (+ ROLES di skema DB).
 *
 * Konvensi: `<sumber>:own` = hanya bot milik sendiri, `<sumber>:all` = semua bot.
 */
export type Permission =
  | 'recap:own'
  | 'recap:all'
  | 'review:own'
  | 'review:all'
  | 'invite:own'
  | 'invite:all'
  | 'attendance:own'
  | 'attendance:all'
  | 'health:own'
  | 'health:all'
  | 'export:all'
  | 'channel:manage'
  | 'settings:manage'
  | 'users:manage';

/** Sumber data yang dibatasi per pemilik bot (punya varian `:own` dan `:all`). */
export type ScopedResource = 'recap' | 'review' | 'invite' | 'attendance' | 'health';

export const PERMISSIONS: Record<Role, readonly Permission[]> = {
  recruiter: ['recap:own', 'review:own', 'invite:own', 'attendance:own', 'health:own'],
  admin: [
    'recap:all',
    'review:all',
    'invite:all',
    'attendance:all',
    'health:all',
    'export:all',
    'channel:manage',
    'settings:manage',
    'users:manage',
  ],
  // Hanya lihat: rekap, kesehatan nomor, dan ekspor untuk semua bot.
  supervisor: ['recap:all', 'health:all', 'export:all'],
};

/** Ditolak karena izin — pemanggil (CLI/MCP/API) memetakan ke pesan/403. */
export class PermissionDeniedError extends Error {
  constructor(readonly permission: Permission | ScopedResource) {
    super(`akses ditolak: butuh izin ${permission}`);
    this.name = 'PermissionDeniedError';
  }
}

export function can(viewer: Pick<Viewer, 'role'>, permission: Permission): boolean {
  return PERMISSIONS[viewer.role].includes(permission);
}

/** Lempar PermissionDeniedError bila viewer tidak punya izin. */
export function assertCan(viewer: Pick<Viewer, 'role'>, permission: Permission): void {
  if (!can(viewer, permission)) throw new PermissionDeniedError(permission);
}

/** Viewer punya akses ke sumber ini dalam bentuk apa pun (`:own` atau `:all`). */
export function hasScope(viewer: Pick<Viewer, 'role'>, resource: ScopedResource): boolean {
  return can(viewer, `${resource}:all`) || can(viewer, `${resource}:own`);
}

/**
 * Batas data untuk query baca: `null` = semua bot (`:all`),
 * `recruiterId` = hanya bot milik viewer (`:own`). Tanpa keduanya → PermissionDeniedError.
 */
export function ownerScope(viewer: Viewer, resource: ScopedResource): Uuid | null {
  if (can(viewer, `${resource}:all`)) return null;
  if (can(viewer, `${resource}:own`)) return viewer.recruiterId;
  throw new PermissionDeniedError(resource);
}

/**
 * Boleh bertindak pada bot dengan pemilik `botOwnerId`?
 * `:all` → selalu boleh; `:own` → hanya bila bot milik viewer sendiri.
 */
export function canActOn(viewer: Viewer, resource: ScopedResource, botOwnerId: Uuid): boolean {
  if (can(viewer, `${resource}:all`)) return true;
  return can(viewer, `${resource}:own`) && botOwnerId === viewer.recruiterId;
}

export function assertCanActOn(viewer: Viewer, resource: ScopedResource, botOwnerId: Uuid): void {
  if (!canActOn(viewer, resource, botOwnerId)) throw new PermissionDeniedError(resource);
}
