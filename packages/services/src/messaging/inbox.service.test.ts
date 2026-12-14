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
    assert.deepEqual(await inbox.summary(admin), {
      attention: 1,
      noResponse: 1,
      unseen: 1,
      aiOff: 0,
    });
  });

  it('balas dari browser: lewat outbox (manual), idempoten, eskalasi selesai, isi tidak diaudit', async () => {
    const { inbox, log } = fixture();
    await inbox.reply(recA, ids.convA, '  Gaji dijelaskan saat interview ya Kak  ', 'k1');
    await inbox.reply(recA, ids.convA, 'Gaji dijelaskan saat interview ya Kak', 'k1');
    assert.equal(log.outbox.length, 1);
    assert.equal(log.outbox[0]?.kind, 'manual');
    assert.equal(log.outbox[0]?.body, 'Gaji dijelaskan saat interview ya Kak');
    assert.equal((await inbox.detail(recA, ids.convA)).row.escalation, null);
    assert.equal((await inbox.detail(recA, ids.convA)).row.agentPaused, true, 'AI nonaktif');
    assert.ok((await inbox.detail(recA, ids.convA)).row.aiResumesAt, 'aktif lagi otomatis');
    const audit = log.audits.find((a) => a.action === 'messaging:reply');
    assert.ok(audit);
    assert.doesNotMatch(JSON.stringify(log.audits), /Gaji/);
  });

  it('aktifkan AI + balas sekarang: permintaan dicatat untuk worker; tanpa itu tidak', async () => {
    const { inbox, log } = fixture();
    await inbox.setAgent(recA, ids.convA, true);
    assert.deepEqual(log.replyRequests, []);
    await inbox.setAgent(recA, ids.convA, true, true);
    assert.deepEqual(log.replyRequests, [ids.convA]);
    await inbox.setAgent(recA, ids.convA, false, true);
    assert.deepEqual(log.replyRequests, [ids.convA]);
  });

  it('pesan kosong / chat orang lain ditolak', async () => {
    const { inbox, log } = fixture();
    await assert.rejects(inbox.reply(recA, ids.convA, '   ', 'k2'), ValidationError);
    await assert.rejects(inbox.reply(recA, ids.convB, 'halo', 'k3'), PermissionDeniedError);
    assert.equal(log.outbox.length, 0);
  });

  it('selesai: eskalasi ditutup DAN review undangan selesai (status RSVP tetap)', async () => {
    const { inbox, log } = fixture();
    assert.equal((await inbox.detail(admin, ids.convA)).row.needsReview, true);
    await inbox.resolve(admin, ids.convA);
    const d = await inbox.detail(admin, ids.convA);
    assert.equal(d.row.escalation, null);
    assert.equal(d.row.needsReview, false);
    assert.deepEqual(await inbox.summary(admin), {
      attention: 0,
      noResponse: 1,
      unseen: 0,
      aiOff: 0,
    });
    assert.ok(log.audits.some((a) => a.action === 'rsvp:keep'));
    // Idempoten: klik kedua tidak mencatat ulang.
    await inbox.resolve(admin, ids.convA);
    assert.equal(log.audits.filter((a) => a.action === 'rsvp:keep').length, 1);
  });
});
