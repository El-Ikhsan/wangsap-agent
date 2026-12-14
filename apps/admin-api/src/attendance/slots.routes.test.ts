import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, get, IDS, send } from '../testing/test-app';

type SlotInvitations = {
  slot: { id: string };
  items: { invitation_id: string; bot_id: string; phone: string }[];
};

describe('slot & posisi', () => {
  it('GET /slots/:id/invitations: recruiter tidak melihat undangan di bot orang lain', async () => {
    const { app, login } = await buildTestApp();
    const read = async (email: string) => {
      const { cookie } = await login(email);
      const res = await app.request(`/api/slots/${IDS.slot}/invitations`, get(cookie));
      assert.equal(res.status, 200);
      return (await res.json()) as SlotInvitations;
    };
    const a = await read('a@x.test');
    assert.equal(a.slot.id, IDS.slot);
    assert.deepEqual(
      a.items.map((i) => i.bot_id),
      [IDS.botA],
    );
    const adm = await read('admin@x.test');
    assert.deepEqual(
      adm.items.map((i) => i.bot_id),
      [IDS.botA, IDS.botB],
    );
    assert.ok(adm.items.every((i) => i.phone.startsWith('+62') && !i.phone.includes('*')));
  });

  it('slot tidak dikenal → 404; supervisor → 403', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('admin@x.test');
    const missing = await app.request(
      '/api/slots/00000000-0000-4000-8000-00000000dead/invitations',
      get(cookie),
    );
    assert.equal(missing.status, 404);
    const sup = await login('sup@x.test');
    const res = await app.request(`/api/slots/${IDS.slot}/invitations`, get(sup.cookie));
    assert.equal(res.status, 403);
  });

  it('GET /slots: jumlah undangan hanya dari bot dalam scope + filter posisi', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const res = await app.request(
      '/api/slots?date_from=2026-11-01&date_to=2026-11-30',
      get(cookie),
    );
    const body = (await res.json()) as {
      items: { invitation_counts: Record<string, number> }[];
    };
    assert.equal(body.items[0]?.invitation_counts.confirmed, 1);
    assert.equal(body.items[0]?.invitation_counts.invited, 0);
    const other = await app.request(
      '/api/slots?date_from=2026-11-01&date_to=2026-11-30&position=B',
      get(cookie),
    );
    assert.deepEqual(((await other.json()) as { items: unknown[] }).items, []);
  });

  it('POST /slots: recruiter membuat slot (201, audit); supervisor 403; jam tanpa zona 400', async () => {
    const { app, login, log } = await buildTestApp();
    const body = { position_code: 'A', starts_at: '2030-01-02T09:00:00+07:00', location: 'Lobby' };
    const sup = await login('sup@x.test');
    assert.equal((await app.request('/api/slots', send('POST', sup.cookie, body))).status, 403);
    const { cookie } = await login('a@x.test');
    const res = await app.request('/api/slots', send('POST', cookie, body));
    assert.equal(res.status, 201);
    assert.ok(((await res.json()) as { id: string }).id);
    assert.ok(log.audits.some((a) => a.source === 'ui' && a.action.startsWith('slot')));
    const bad = await app.request(
      '/api/slots',
      send('POST', cookie, { ...body, starts_at: 'besok jam 9' }),
    );
    assert.equal(bad.status, 400);
  });

  it('GET /positions untuk supervisor juga (dropdown rekap)', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('sup@x.test');
    const res = await app.request('/api/positions', get(cookie));
    assert.equal(res.status, 200);
    assert.equal(((await res.json()) as { items: unknown[] }).items.length, 2);
  });
});
