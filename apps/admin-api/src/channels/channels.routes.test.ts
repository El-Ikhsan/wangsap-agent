import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, get, IDS, send } from '../testing/test-app';

describe('channels', () => {
  it('move-number butuh channel:manage (recruiter → 403)', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const mv = await app.request(
      `/api/channels/${IDS.botA}/move-number`,
      send('POST', cookie, { phone: '081299990000' }),
    );
    assert.equal(mv.status, 403);
  });
});

describe('GET /api/channels', () => {
  it('recruiter hanya melihat bot miliknya; admin semua; nomor tersamar', async () => {
    const { app, login } = await buildTestApp();
    const list = async (email: string) => {
      const { cookie } = await login(email);
      const res = await app.request('/api/channels', get(cookie));
      assert.equal(res.status, 200);
      return ((await res.json()) as { items: { id: string; phone_masked: string }[] }).items;
    };
    assert.deepEqual(
      (await list('a@x.test')).map((b) => b.id),
      [IDS.botA],
    );
    const all = await list('admin@x.test');
    assert.deepEqual(
      all.map((b) => b.id),
      [IDS.botA, IDS.botB],
    );
    assert.ok(all.every((b) => b.phone_masked.includes('****')));
  });
});
