import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RecapService } from '../recap/recap.service';
import {
  assertCan,
  assertCanActOn,
  can,
  canActOn,
  hasScope,
  ownerScope,
  PERMISSIONS,
  type Permission,
  PermissionDeniedError,
  type ScopedResource,
} from './permissions';
import type { Role, Viewer } from './types';

const ALL_PERMISSIONS: Permission[] = [
  'recap:own',
  'recap:all',
  'review:own',
  'review:all',
  'invite:own',
  'invite:all',
  'attendance:own',
  'attendance:all',
  'health:own',
  'health:all',
  'export:all',
  'channel:manage',
  'settings:manage',
  'users:manage',
];

const recruiter: Viewer = { recruiterId: 'r1', role: 'recruiter' };
const otherRecruiter: Viewer = { recruiterId: 'r2', role: 'recruiter' };
const admin: Viewer = { recruiterId: 'a1', role: 'admin' };
const supervisor: Viewer = { recruiterId: 's1', role: 'supervisor' };

describe('matriks izin per role', () => {
  const expected: Record<Role, Permission[]> = {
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
    supervisor: ['recap:all', 'health:all', 'export:all'],
  };

  for (const role of Object.keys(expected) as Role[]) {
    it(`${role}: tepat izin yang ditentukan`, () => {
      for (const p of ALL_PERMISSIONS) {
        assert.equal(can({ role }, p), expected[role].includes(p), `${role} → ${p}`);
      }
    });
  }

  it('setiap role di PERMISSIONS tercakup tes', () => {
    assert.deepEqual(Object.keys(PERMISSIONS).sort(), Object.keys(expected).sort());
  });

  it('assertCan melempar PermissionDeniedError', () => {
    assert.throws(() => assertCan(recruiter, 'settings:manage'), PermissionDeniedError);
    assert.doesNotThrow(() => assertCan(admin, 'settings:manage'));
  });
});

describe('ownerScope', () => {
  it('admin → null (semua bot) untuk semua sumber', () => {
    for (const r of ['recap', 'review', 'invite', 'attendance', 'health'] as ScopedResource[]) {
      assert.equal(ownerScope(admin, r), null);
    }
  });

  it('recruiter → recruiterId sendiri', () => {
    assert.equal(ownerScope(recruiter, 'recap'), 'r1');
    assert.equal(ownerScope(recruiter, 'health'), 'r1');
  });

  it('supervisor → null untuk recap/health, ditolak untuk review/invite/attendance', () => {
    assert.equal(ownerScope(supervisor, 'recap'), null);
    assert.equal(ownerScope(supervisor, 'health'), null);
    for (const r of ['review', 'invite', 'attendance'] as ScopedResource[]) {
      assert.throws(() => ownerScope(supervisor, r), PermissionDeniedError);
      assert.equal(hasScope(supervisor, r), false);
    }
  });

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

describe('kepemilikan bot (canActOn)', () => {
  const botOfR1 = 'r1';

  it('recruiter boleh bertindak pada bot miliknya', () => {
    for (const r of ['invite', 'attendance', 'review'] as ScopedResource[]) {
      assert.equal(canActOn(recruiter, r, botOfR1), true);
    }
  });

  it('recruiter mencoba bot recruiter lain → ditolak', () => {
    for (const r of ['invite', 'attendance', 'review'] as ScopedResource[]) {
      assert.equal(canActOn(otherRecruiter, r, botOfR1), false);
      assert.throws(() => assertCanActOn(otherRecruiter, r, botOfR1), PermissionDeniedError);
    }
  });

  it('admin boleh bertindak pada bot siapa pun', () => {
    assert.equal(canActOn(admin, 'attendance', botOfR1), true);
  });

  it('supervisor tidak boleh mengubah apa pun, termasuk bot sendiri', () => {
    for (const r of ['invite', 'attendance', 'review'] as ScopedResource[]) {
      assert.equal(canActOn(supervisor, r, 's1'), false);
    }
  });
});
