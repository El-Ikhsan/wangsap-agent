import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import {
  type AuditLog,
  type Clock,
  type RecruiterStore,
  type SessionStore,
  systemClock,
  type Viewer,
} from '@recap/core';
import { NotFoundError, ValidationError } from '../shared';

// ---------- Password (scrypt, tanpa dependensi native) ----------

const SCRYPT = { N: 1 << 15, r: 8, p: 1, keyLen: 64 } as const;
const MAXMEM = 128 * 1024 * 1024;

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLen: number,
  o: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLen, { ...o, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** Format: `scrypt$N$r$p$<salt base64>$<hash base64>` — parameter ikut disimpan agar bisa dinaikkan. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.keyLen, SCRYPT);
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !n || !r || !p || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Hash dummy: dipakai saat email tidak dikenal supaya waktu respons tidak membocorkan akun. */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
};

export const MIN_PASSWORD_LENGTH = 10;

// ---------- Sesi ----------

export const SESSION_TTL_MS = 12 * 3600_000;
/** Perpanjang sesi paling sering sekali per menit (hemat tulis ke DB). */
const TOUCH_INTERVAL_MS = 60_000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface AuthenticatedSession {
  viewer: Viewer;
  name: string;
  email: string;
  expiresAt: Date;
  /** true bila masa berlaku baru saja diperpanjang → adapter memperbarui cookie. */
  refreshed: boolean;
}

export function createAuthService(
  deps: { recruiters: RecruiterStore; sessions: SessionStore; audit: AuditLog },
  opts: { clock?: Clock; ttlMs?: number } = {},
) {
  const clock = opts.clock ?? systemClock;
  const ttlMs = opts.ttlMs ?? SESSION_TTL_MS;

  return {
    /**
     * Login email + password. Gagal (email tak dikenal, password belum diset, salah)
     * selalu `null` — pemanggil menampilkan pesan generik.
     */
    async login(o: { email: string; password: string; userAgent?: string }): Promise<{
      token: string;
      viewer: Viewer;
      name: string;
      email: string;
      expiresAt: Date;
    } | null> {
      const cred = await deps.recruiters.findCredentialsByEmail(o.email.trim());
      if (!cred?.passwordHash) {
        await verifyPassword(o.password, await getDummyHash());
        return null;
      }
      if (!(await verifyPassword(o.password, cred.passwordHash))) return null;

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(clock.now().getTime() + ttlMs);
      await deps.sessions.create({
        idHash: hashToken(token),
        recruiterId: cred.viewer.recruiterId,
        expiresAt,
        ...(o.userAgent ? { userAgent: o.userAgent.slice(0, 300) } : {}),
      });
      await deps.audit.audit({
        recruiterId: cred.viewer.recruiterId,
        source: 'ui',
        action: 'auth:login',
      });
      return { token, viewer: cred.viewer, name: cred.name, email: cred.email, expiresAt };
    },

    /** Token cookie → sesi valid (sliding 12 jam), atau null bila tidak ada/kedaluwarsa. */
    async authenticate(token: string | undefined): Promise<AuthenticatedSession | null> {
      if (!token) return null;
      const now = clock.now();
      const idHash = hashToken(token);
      const s = await deps.sessions.findValid(idHash, now);
      if (!s) return null;
      if (now.getTime() - s.lastSeenAt.getTime() < TOUCH_INTERVAL_MS) {
        return {
          viewer: s.viewer,
          name: s.name,
          email: s.email,
          expiresAt: s.expiresAt,
          refreshed: false,
        };
      }
      const expiresAt = new Date(now.getTime() + ttlMs);
      await deps.sessions.touch(idHash, now, expiresAt);
      return { viewer: s.viewer, name: s.name, email: s.email, expiresAt, refreshed: true };
    },

    async logout(token: string, viewer: Viewer) {
      await deps.sessions.revoke(hashToken(token));
      await deps.audit.audit({
        recruiterId: viewer.recruiterId,
        source: 'ui',
        action: 'auth:logout',
      });
    },

    /** Operator (CLI): set/reset password, lalu cabut semua sesi lama user tersebut. */
    async setPassword(email: string, password: string) {
      if (password.length < MIN_PASSWORD_LENGTH)
        throw new ValidationError(`password minimal ${MIN_PASSWORD_LENGTH} karakter`);
      const cred = await deps.recruiters.findCredentialsByEmail(email.trim());
      if (!cred) throw new NotFoundError(`recruiter ${email} tidak ditemukan`);
      await deps.recruiters.setPasswordHash(cred.viewer.recruiterId, await hashPassword(password));
      const revoked = await deps.sessions.revokeAllFor(cred.viewer.recruiterId);
      await deps.audit.audit({
        recruiterId: cred.viewer.recruiterId,
        source: 'admin',
        action: 'user:set-password',
        params: { revokedSessions: revoked },
      });
      return { revokedSessions: revoked };
    },

    /** Operator (CLI): cabut semua sesi user tanpa mengubah password. */
    async revokeAllSessions(email: string) {
      const cred = await deps.recruiters.findCredentialsByEmail(email.trim());
      if (!cred) throw new NotFoundError(`recruiter ${email} tidak ditemukan`);
      const revoked = await deps.sessions.revokeAllFor(cred.viewer.recruiterId);
      await deps.audit.audit({
        recruiterId: cred.viewer.recruiterId,
        source: 'admin',
        action: 'user:revoke-sessions',
        params: { revokedSessions: revoked },
      });
      return { revokedSessions: revoked };
    },

    /**
     * Operator (CLI darurat): buat admin pertama. Email yang sudah ada ditolak — untuk akun
     * yang sudah ada pakai setPassword.
     */
    async createAdmin(o: { name: string; email: string; password: string }) {
      const email = o.email.trim().toLowerCase();
      if (await deps.recruiters.findCredentialsByEmail(email))
        throw new ValidationError(`${email} sudah terdaftar — pakai user:set-password`);
      if (o.password.length < MIN_PASSWORD_LENGTH)
        throw new ValidationError(`password minimal ${MIN_PASSWORD_LENGTH} karakter`);
      const id = await deps.recruiters.create({
        name: o.name.trim() || email,
        email,
        role: 'admin',
        passwordHash: await hashPassword(o.password),
      });
      await deps.audit.audit({ recruiterId: id, source: 'admin', action: 'user:create-admin' });
      return { id, email };
    },

    purgeExpired: () => deps.sessions.purgeExpired(clock.now()),
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
