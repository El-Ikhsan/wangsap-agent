import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermissionDeniedError } from '@recap/core';
import { createServices } from '../index';
import { NotFoundError, ValidationError } from '../shared';
import { inMemoryDeps, recordingDeps, VIEWERS } from '../testing/fakes';

const ids = {
  recA: '00000000-0000-4000-8000-0000000000a1',
  recB: '00000000-0000-4000-8000-0000000000b1',
  botA: '00000000-0000-4000-8000-00000000b0a0',
  botB: '00000000-0000-4000-8000-00000000b0b0',
  invA: '00000000-0000-4000-8000-0000000001a0',
  slot: '00000000-0000-4000-8000-000000005107',
  convA: '00000000-0000-4000-8000-0000000c0a00',
  convB: '00000000-0000-4000-8000-0000000c0b00',
};
const admin = { recruiterId: '00000000-0000-4000-8000-00000000000a', role: 'admin' } as const;
const recA = { recruiterId: ids.recA, role: 'recruiter' } as const;
const NOW = new Date('2026-12-01T03:00:00Z');

function fixture() {
  const { deps, log } = inMemoryDeps({ users: [], ids, clock: { now: () => NOW } });
  return {
    inbox: createServices(deps, { source: 'ui', clock: { now: () => NOW } }).messaging.inbox,
    log,
  };
}

describe('InboxService', () => {
  it('recruiter hanya melihat chat bot sendiri; supervisor ditolak', async () => {
    const { inbox } = fixture();
    assert.deepEqual(
      (await inbox.list(recA, 'all')).map((r) => r.conversationId),
      [ids.convA],
    );
    assert.equal((await inbox.list(admin, 'all')).length, 2);
    const { services } = recordingDeps('ui');
    await assert.rejects(
      services.messaging.inbox.list(VIEWERS.supervisor, 'all'),
      PermissionDeniedError,
    );
    await assert.rejects(inbox.detail(recA, ids.convB), PermissionDeniedError);
    await assert.rejects(inbox.detail(admin, ids.botA), NotFoundError);
  });

  it('filter perlu tindakan & tidak merespons; ringkasan untuk badge', async () => {
    const { inbox } = fixture();
    assert.deepEqual(
      (await inbox.list(admin, 'attention')).map((r) => r.conversationId),
      [ids.convA],
    );
    const quiet = await inbox.list(admin, 'no_response');
    assert.deepEqual(
      quiet.map((r) => [r.conversationId, r.noResponse]),
      [[ids.convB, true]],
    );
    assert.deepEqual(await inbox.summary(admin), { attention: 1, noResponse: 1 });
  });

  it('balas dari browser: lewat outbox (manual), idempoten, eskalasi selesai, isi tidak diaudit', async () => {
    const { inbox, log } = fixture();
    await inbox.reply(recA, ids.convA, '  Gaji dijelaskan saat interview ya Kak  ', 'k1');
    await inbox.reply(recA, ids.convA, 'Gaji dijelaskan saat interview ya Kak', 'k1');
    assert.equal(log.outbox.length, 1);
    assert.equal(log.outbox[0]?.kind, 'manual');
    assert.equal(log.outbox[0]?.body, 'Gaji dijelaskan saat interview ya Kak');
    assert.equal((await inbox.detail(recA, ids.convA)).row.escalation, null);
    const audit = log.audits.find((a) => a.action === 'messaging:reply');
    assert.ok(audit);
    assert.doesNotMatch(JSON.stringify(log.audits), /Gaji/);
  });

  it('pesan kosong / chat orang lain ditolak', async () => {
    const { inbox, log } = fixture();
    await assert.rejects(inbox.reply(recA, ids.convA, '   ', 'k2'), ValidationError);
    await assert.rejects(inbox.reply(recA, ids.convB, 'halo', 'k3'), PermissionDeniedError);
    assert.equal(log.outbox.length, 0);
  });

  it('tandai selesai', async () => {
    const { inbox } = fixture();
    await inbox.resolve(admin, ids.convA);
    assert.deepEqual(await inbox.summary(admin), { attention: 0, noResponse: 1 });
  });
});
