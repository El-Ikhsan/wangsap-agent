import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_AGENT_PROFILE, PermissionDeniedError } from '@recap/core';
import { createServices } from '../index';
import { ConflictError, ValidationError } from '../shared';
import { inMemoryDeps, recordingDeps, VIEWERS } from '../testing/fakes';

const { recruiterA, admin, supervisor } = VIEWERS;

describe('AssistantService: izin', () => {
  it('default global hanya admin; profil bot untuk admin & pemiliknya', async () => {
    const { services } = recordingDeps('ui');
    const a = services.messaging.assistant;
    await assert.rejects(a.getProfile(recruiterA, null), PermissionDeniedError);
    await assert.rejects(a.getProfile(recruiterA, 'bot-B'), PermissionDeniedError);
    await assert.rejects(a.getProfile(supervisor, 'bot-A'), PermissionDeniedError);
    assert.equal((await a.getProfile(recruiterA, 'bot-A')).source, 'default');
    assert.equal((await a.getProfile(admin, null)).source, 'default');
  });
});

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
const viewers = {
  admin: { recruiterId: '00000000-0000-4000-8000-00000000000a', role: 'admin' },
  recA: { recruiterId: ids.recA, role: 'recruiter' },
  recB: { recruiterId: ids.recB, role: 'recruiter' },
} as const;

function inMemoryFixture() {
  const { deps } = inMemoryDeps({ users: [], ids });
  return { services: createServices(deps, { source: 'ui' }), ids, viewers };
}

describe('AssistantService: profil (per bot + default global)', () => {
  it('bot memakai global sampai punya profil sendiri; reset kembali ke global', async () => {
    const { services, ids, viewers } = inMemoryFixture();
    const a = services.messaging.assistant;
    await a.saveProfile(viewers.admin, null, { ...DEFAULT_AGENT_PROFILE, workEnd: '16:00' });
    let r = await a.getProfile(viewers.recA, ids.botA);
    assert.equal(r.source, 'global');
    assert.equal(r.profile.workEnd, '16:00');

    await a.saveProfile(viewers.recA, ids.botA, { ...DEFAULT_AGENT_PROFILE, senderName: 'Sari' });
    r = await a.getProfile(viewers.recA, ids.botA);
    assert.equal(r.source, 'bot');
    assert.equal(r.profile.senderName, 'Sari');

    await a.resetProfile(viewers.recA, ids.botA);
    assert.equal((await a.getProfile(viewers.recA, ids.botA)).source, 'global');
  });

  it('saklar global ikut mengubah profil khusus bot; saklar bot hanya bot itu', async () => {
    const { services, ids, viewers } = inMemoryFixture();
    const a = services.messaging.assistant;
    const on = { ...DEFAULT_AGENT_PROFILE, enabled: true };
    await a.saveProfile(viewers.admin, null, on);
    await a.saveProfile(viewers.recA, ids.botA, { ...on, senderName: 'Sari' });
    assert.equal((await a.getProfile(viewers.admin, null)).botOverrides, 1);
    assert.equal((await a.getProfile(viewers.recA, ids.botA)).botOverrides, 0);

    assert.deepEqual(await a.setEnabled(viewers.admin, null, false), { botsUpdated: 1 });
    assert.equal((await a.getProfile(viewers.admin, null)).profile.enabled, false);
    const botA = await a.getProfile(viewers.recA, ids.botA);
    assert.equal(botA.profile.enabled, false);
    assert.equal(botA.profile.senderName, 'Sari'); // isian lain tetap

    // Saklar bot yang memakai global → jadi profil khusus bot, global tidak berubah.
    await a.setEnabled(viewers.recB, ids.botB, true);
    const botB = await a.getProfile(viewers.recB, ids.botB);
    assert.equal(botB.source, 'bot');
    assert.equal(botB.profile.enabled, true);
    assert.equal((await a.getProfile(viewers.admin, null)).profile.enabled, false);
    await assert.rejects(a.setEnabled(viewers.recA, null, true), PermissionDeniedError);
  });

  it('profil tidak valid → ValidationError', async () => {
    const { services, ids, viewers } = inMemoryFixture();
    await assert.rejects(
      services.messaging.assistant.saveProfile(viewers.recA, ids.botA, {
        ...DEFAULT_AGENT_PROFILE,
        workStart: '18:00',
      }),
      ValidationError,
    );
  });
});

describe('AssistantService: FAQ', () => {
  it('CRUD FAQ bot; judul ganda → Conflict; kata kunci dinormalisasi; recruiter lain ditolak', async () => {
    const { services, ids, viewers } = inMemoryFixture();
    const a = services.messaging.assistant;
    const { id } = await a.createFaq(viewers.recA, ids.botA, {
      key: 'Lokasi',
      question: 'Alamat kantornya di mana?',
      keywords: ['Alamat!!', 'lokasi', ''],
      body: 'Kantor kami di Jl. Contoh 1.',
    });
    const [f] = await a.listFaq(viewers.recA, ids.botA);
    assert.deepEqual(f?.keywords, ['alamat', 'lokasi']);
    await assert.rejects(
      a.createFaq(viewers.recA, ids.botA, { key: 'lokasi', keywords: [], body: 'x' }),
      ConflictError,
    );
    await assert.rejects(a.deleteFaq(viewers.recB, id), PermissionDeniedError);
    await a.updateFaq(viewers.recA, id, {
      key: 'Lokasi',
      keywords: [],
      body: 'Pindah ke Jl. Baru.',
    });
    assert.equal((await a.listFaq(viewers.recA, ids.botA))[0]?.body, 'Pindah ke Jl. Baru.');
    await a.deleteFaq(viewers.recA, id);
    assert.equal((await a.listFaq(viewers.recA, ids.botA)).length, 0);
  });
});
