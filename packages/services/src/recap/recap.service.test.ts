import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Viewer } from '@recap/core';
import { RecapService } from './recap.service';

const recruiter: Viewer = { recruiterId: 'r1', role: 'recruiter' };
const admin: Viewer = { recruiterId: 'a1', role: 'admin' };
const supervisor: Viewer = { recruiterId: 's1', role: 'supervisor' };

describe('RecapService', () => {
  it('RecapService meneruskan scope dari viewer', async () => {
    const seen: (string | null)[] = [];
    const svc = new RecapService({
      counts: async (_f, ownerId) => {
        seen.push(ownerId);
        return [];
      },
      details: async () => [],
    });
    const f = { dateFrom: '2026-12-01', dateTo: '2026-12-01', botId: 'bot-milik-r2' };
    await svc.counts(recruiter, f);
    await svc.counts(admin, f);
    await svc.counts(supervisor, f);
    assert.deepEqual(seen, ['r1', null, null]);
  });
});
