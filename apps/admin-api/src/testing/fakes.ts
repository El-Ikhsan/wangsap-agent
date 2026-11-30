import type { Clock, RecapRow, SessionRecord, Viewer } from '@recap/core';
import { createServices, hashPassword, type ServiceRepos } from '@recap/services';
import { createApp } from '../app';
import { LoginRateLimiter } from '../rate-limit';
import type { AppDeps } from '../types';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'rahasia-panjang-123';

export const IDS = {
  admin: '00000000-0000-4000-8000-00000000000a',
  recA: '00000000-0000-4000-8000-0000000000a1',
  recB: '00000000-0000-4000-8000-0000000000b1',
  sup: '00000000-0000-4000-8000-0000000000c1',
  botA: '00000000-0000-4000-8000-00000000b0a0',
  botB: '00000000-0000-4000-8000-00000000b0b0',
  invA: '00000000-0000-4000-8000-0000000001a0',
} as const;

type User = { viewer: Viewer; name: string; email: string; passwordHash: string | null };

let sharedHash: Promise<string> | undefined;

/** Clock yang bisa dimajukan dari tes. */
export class TestClock implements Clock {
  constructor(public t = new Date('2026-12-01T03:00:00Z')) {}
  now() {
    return this.t;
  }
  advance(ms: number) {
    this.t = new Date(this.t.getTime() + ms);
  }
}

/**
 * App lengkap dengan services & auth ASLI di atas repository in-memory.
 * Mencatat audit, perubahan settings, dan owner scope yang diminta reader rekap.
 */
export async function buildTestApp(o: { nodeEnv?: AppDeps['config']['nodeEnv'] } = {}) {
  sharedHash ??= hashPassword(PASSWORD);
  const hash = await sharedHash;
  const clock = new TestClock();

  const users: User[] = [
    {
      viewer: { recruiterId: IDS.admin, role: 'admin' },
      name: 'Admin',
      email: 'admin@x.test',
      passwordHash: hash,
    },
    {
      viewer: { recruiterId: IDS.recA, role: 'recruiter' },
      name: 'Rec A',
      email: 'a@x.test',
      passwordHash: hash,
    },
    {
      viewer: { recruiterId: IDS.recB, role: 'recruiter' },
      name: 'Rec B',
      email: 'b@x.test',
      passwordHash: hash,
    },
    {
      viewer: { recruiterId: IDS.sup, role: 'supervisor' },
      name: 'Sup',
      email: 'sup@x.test',
      passwordHash: hash,
    },
  ];
  const byEmail = (e: string) => users.find((u) => u.email === e);
  const botOwner = new Map<string, string>([
    [IDS.botA, IDS.recA],
    [IDS.botB, IDS.recB],
  ]);
  const sessions = new Map<string, { recruiterId: string; expiresAt: Date; lastSeenAt: Date }>();
  const recapRows: (RecapRow & { botId: string; ownerId: string })[] = [
    {
      interviewDate: '2026-12-02',
      positionCode: 'A',
      rsvpStatus: 'confirmed',
      attendanceStatus: null,
      count: 3,
      botId: IDS.botA,
      ownerId: IDS.recA,
    },
    {
      interviewDate: '2026-12-02',
      positionCode: 'B',
      rsvpStatus: 'invited',
      attendanceStatus: null,
      count: 5,
      botId: IDS.botB,
      ownerId: IDS.recB,
    },
  ];

  const log = {
    audits: [] as { recruiterId: string | null; source: string; action: string }[],
    settings: [] as { key: string; value: unknown; source: string | undefined }[],
    recapOwners: [] as (string | null)[],
    errors: [] as unknown[],
  };

  const repos: ServiceRepos = {
    access: {
      recruiters: {
        findViewerByEmail: async (e) => byEmail(e)?.viewer ?? null,
        findCredentialsByEmail: async (e) => byEmail(e) ?? null,
        setPasswordHash: async (id, h) => {
          const u = users.find((x) => x.viewer.recruiterId === id);
          if (u) u.passwordHash = h;
        },
      },
      sessions: {
        create: async (s) => {
          sessions.set(s.idHash, {
            recruiterId: s.recruiterId,
            expiresAt: s.expiresAt,
            lastSeenAt: clock.now(),
          });
        },
        findValid: async (idHash, now): Promise<SessionRecord | null> => {
          const s = sessions.get(idHash);
          const u = s && users.find((x) => x.viewer.recruiterId === s.recruiterId);
          if (!s || !u || s.expiresAt <= now) return null;
          return {
            viewer: u.viewer,
            name: u.name,
            email: u.email,
            expiresAt: s.expiresAt,
            lastSeenAt: s.lastSeenAt,
          };
        },
        touch: async (idHash, now, expiresAt) => {
          const s = sessions.get(idHash);
          if (s) Object.assign(s, { lastSeenAt: now, expiresAt });
        },
        revoke: async (idHash) => {
          sessions.delete(idHash);
        },
        revokeAllFor: async (id) => {
          let n = 0;
          for (const [k, s] of sessions) if (s.recruiterId === id && sessions.delete(k)) n++;
          return n;
        },
        purgeExpired: async () => 0,
      },
      audit: {
        audit: async (a) => {
          log.audits.push({ recruiterId: a.recruiterId, source: a.source, action: a.action });
        },
      },
    },
    channels: {
      channels: {
        ownerOf: async (botId) => botOwner.get(botId) ?? null,
        createBot: async () => ({ botId: 'x', waAccountId: 'y' }),
        moveToNumber: async () => ({ oldWaAccountId: 'old', newWaAccountId: 'new' }),
      },
      health: { botHealth: async () => [] },
    },
    attendance: {
      invitations: {
        ownerOf: async (id) => (id === IDS.invA ? IDS.recA : null),
        getById: async (id) =>
          id === IDS.invA
            ? {
                rsvpStatus: 'invited',
                attendanceStatus: null,
                startsAt: new Date('2026-11-30T02:00:00Z'),
              }
            : null,
        recordAttendance: async () => {},
        applyRsvpChange: async () => {},
        findActive: async () => null,
        markNeedsReview: async () => {},
        invite: async () => ({ invitationId: 'inv-new' }),
      },
      slots: {
        createSlot: async () => ({ id: 'slot-1' }),
        listSlots: async () => [],
      },
      review: { needsReview: async () => [] },
    },
    settings: {
      settings: {
        get: async (_k, fallback) => fallback,
        set: async (s) => {
          log.settings.push({ key: s.key, value: s.value, source: s.source });
        },
        list: async () => [],
      },
    },
    recap: {
      recap: {
        counts: async (f, ownerId) => {
          log.recapOwners.push(ownerId);
          return recapRows
            .filter((r) => (!ownerId || r.ownerId === ownerId) && (!f.botId || r.botId === f.botId))
            .map(({ botId: _b, ownerId: _o, ...r }) => r);
        },
        details: async (_f, ownerId) => {
          log.recapOwners.push(ownerId);
          return [
            {
              contactName: 'Rina',
              phoneMasked: '+62857****0001',
              positionCode: 'A',
              startsAt: new Date('2026-12-02T02:00:00Z'),
              rsvpStatus: 'confirmed',
              attendanceStatus: null,
              needsReview: false,
            },
          ];
        },
      },
    },
  };

  const app = createApp({
    services: createServices(repos, { clock, source: 'ui' }),
    config: { nodeEnv: o.nodeEnv ?? 'test', allowedOrigins: [ORIGIN] },
    clientIp: () => '203.0.113.7',
    loginLimiter: new LoginRateLimiter(5, 15 * 60_000, clock),
    logError: (err) => log.errors.push(err),
  });

  /** Login dan kembalikan header Cookie untuk request berikutnya. */
  const login = async (email: string, password = PASSWORD) => {
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ email, password }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    return { res, cookie };
  };

  return { app, clock, log, login, users };
}
