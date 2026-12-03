import type { Clock } from '@recap/core';
import { createServices, hashPassword } from '@recap/services';
import { type FakeUser, inMemoryDeps } from '@recap/services/testing';
import { createApp } from '../app';
import type { AppDeps } from '../http/context.types';
import { LoginRateLimiter } from '../http/rate-limit.middleware';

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
  slot: '00000000-0000-4000-8000-000000005107',
  convA: '00000000-0000-4000-8000-0000000c0a00',
  convB: '00000000-0000-4000-8000-0000000c0b00',
} as const;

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

  const users: FakeUser[] = [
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
  const { deps, log } = inMemoryDeps({ users, ids: IDS, clock });

  const app = createApp({
    services: createServices(deps, { clock, source: 'ui' }),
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

// ---------- Helper request untuk tes ----------

export const get = (cookie: string) => ({ headers: { Cookie: cookie } });
export const send = (
  method: string,
  cookie: string,
  body: unknown,
  origin: string | null = ORIGIN,
) => ({
  method,
  headers: {
    Cookie: cookie,
    'Content-Type': 'application/json',
    ...(origin ? { Origin: origin } : {}),
  },
  body: JSON.stringify(body),
});

export type ErrorBody = { error: { code: string; message: string; details?: { field: string }[] } };
