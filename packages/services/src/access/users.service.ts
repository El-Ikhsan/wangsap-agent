import {
  type AuditLog,
  assertCan,
  can,
  type RecruiterStore,
  ROLES,
  type Role,
  type SessionStore,
  type Viewer,
} from '@recap/core';
import { ConflictError, NotFoundError, type ServiceContext, ValidationError } from '../shared';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from './auth.service';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH)
    throw new ValidationError(`password minimal ${MIN_PASSWORD_LENGTH} karakter`);
}

/**
 * Pengguna Admin UI (users:manage) + ganti password sendiri.
 * Aturan: pengelola pengguna terakhir (users:manage) tidak boleh diturunkan, supaya tidak terkunci.
 */
export function createUsersService(
  deps: { recruiters: RecruiterStore; sessions: SessionStore; audit: AuditLog },
  ctx: ServiceContext,
) {
  /** Jumlah pengguna yang bisa mengelola pengguna (role ditentukan dari PERMISSIONS, bukan nama). */
  async function countManagers() {
    const roles = ROLES.filter((r) => can({ role: r }, 'users:manage'));
    const counts = await Promise.all(roles.map((r) => deps.recruiters.countByRole(r)));
    return counts.reduce((a, b) => a + b, 0);
  }

  /** Validasi & normalisasi nama/email; email tidak boleh dipakai pengguna lain. */
  async function checkProfile(
    id: string,
    o: { name?: string | undefined; email?: string | undefined },
  ) {
    const out: { name?: string; email?: string } = {};
    if (o.name !== undefined) {
      const name = o.name.trim();
      if (!name) throw new ValidationError('nama wajib diisi');
      out.name = name;
    }
    if (o.email !== undefined) {
      const email = o.email.trim().toLowerCase();
      if (!EMAIL.test(email)) throw new ValidationError('email tidak valid');
      const owner = await deps.recruiters.findCredentialsByEmail(email);
      if (owner && owner.viewer.recruiterId !== id)
        throw new ConflictError(`email ${email} sudah dipakai pengguna lain`);
      out.email = email;
    }
    return out;
  }

  async function userOrThrow(id: string) {
    const u = await deps.recruiters.findById(id);
    if (!u) throw new NotFoundError('pengguna tidak ditemukan');
    return u;
  }

  return {
    async list(viewer: Viewer) {
      assertCan(viewer, 'users:manage');
      return deps.recruiters.list();
    },

    async create(
      viewer: Viewer,
      o: { name: string; email: string; role: Role; password?: string | undefined },
    ) {
      assertCan(viewer, 'users:manage');
      const name = o.name.trim();
      const email = o.email.trim().toLowerCase();
      if (!name) throw new ValidationError('nama wajib diisi');
      if (!EMAIL.test(email)) throw new ValidationError('email tidak valid');
      if (await deps.recruiters.findCredentialsByEmail(email))
        throw new ConflictError(`email ${email} sudah terdaftar`);
      if (o.password) checkPassword(o.password);
      const id = await deps.recruiters.create({
        name,
        email,
        role: o.role,
        passwordHash: o.password ? await hashPassword(o.password) : null,
      });
      await ctx.audit(viewer, 'user:create', { userId: id, role: o.role });
      return { id };
    },

    async update(
      viewer: Viewer,
      id: string,
      o: { name?: string | undefined; email?: string | undefined; role?: Role | undefined },
    ) {
      assertCan(viewer, 'users:manage');
      const u = await userOrThrow(id);
      if (
        o.role &&
        o.role !== u.role &&
        can({ role: u.role }, 'users:manage') &&
        !can({ role: o.role }, 'users:manage') &&
        (await countManagers()) <= 1
      ) {
        throw new ConflictError('tidak bisa mengubah role admin terakhir');
      }
      const profile = await checkProfile(id, o);
      await deps.recruiters.update(id, { ...profile, ...(o.role ? { role: o.role } : {}) });
      // Role/email berubah → sesi tetap valid (data user dibaca ulang per request).
      await ctx.audit(viewer, 'user:update', {
        userId: id,
        fields: [...Object.keys(profile), ...(o.role ? ['role'] : [])],
        ...(o.role ? { role: o.role } : {}),
      });
    },

    /** Profil sendiri (nama & email terbaru). */
    async profile(viewer: Viewer) {
      const u = await userOrThrow(viewer.recruiterId);
      return { name: u.name, email: u.email };
    },

    /**
     * Edit profil sendiri (semua role): nama & email. Ganti email (= identitas login) wajib
     * menyertakan password saat ini. Role tidak bisa diubah sendiri.
     */
    async updateOwnProfile(
      viewer: Viewer,
      o: {
        name?: string | undefined;
        email?: string | undefined;
        currentPassword?: string | undefined;
      },
    ) {
      const me = await userOrThrow(viewer.recruiterId);
      const profile = await checkProfile(me.id, o);
      if (profile.email !== undefined && profile.email !== me.email) {
        const hash = await deps.recruiters.passwordHashOf(me.id);
        if (!hash || !o.currentPassword || !(await verifyPassword(o.currentPassword, hash)))
          throw new ValidationError('password saat ini salah — wajib untuk mengganti email');
      }
      await deps.recruiters.update(me.id, profile);
      await ctx.audit(viewer, 'user:update-own-profile', { fields: Object.keys(profile) });
    },

    /** Admin mengatur password pengguna lain; semua sesi pengguna itu dicabut. */
    async setPassword(viewer: Viewer, id: string, password: string) {
      assertCan(viewer, 'users:manage');
      await userOrThrow(id);
      checkPassword(password);
      await deps.recruiters.setPasswordHash(id, await hashPassword(password));
      const revoked = await deps.sessions.revokeAllFor(id);
      await ctx.audit(viewer, 'user:set-password', { userId: id, revokedSessions: revoked });
      return { revokedSessions: revoked };
    },

    async revokeSessions(viewer: Viewer, id: string) {
      assertCan(viewer, 'users:manage');
      await userOrThrow(id);
      const revoked = await deps.sessions.revokeAllFor(id);
      await ctx.audit(viewer, 'user:revoke-sessions', { userId: id, revokedSessions: revoked });
      return { revokedSessions: revoked };
    },

    /** Ganti password sendiri (semua user). Sesi lain dicabut; pemanggil login ulang. */
    async changeOwnPassword(viewer: Viewer, o: { current: string; next: string }) {
      const hash = await deps.recruiters.passwordHashOf(viewer.recruiterId);
      if (!hash || !(await verifyPassword(o.current, hash)))
        throw new ValidationError('password saat ini salah');
      checkPassword(o.next);
      await deps.recruiters.setPasswordHash(viewer.recruiterId, await hashPassword(o.next));
      const revoked = await deps.sessions.revokeAllFor(viewer.recruiterId);
      await ctx.audit(viewer, 'user:change-own-password', { revokedSessions: revoked });
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
