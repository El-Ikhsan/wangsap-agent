import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, type ErrorBody, get, IDS, send } from '../testing/test-app';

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
  it('recruiter hanya melihat bot miliknya; admin semua; nomor lengkap', async () => {
    const { app, login } = await buildTestApp();
    const list = async (email: string) => {
      const { cookie } = await login(email);
      const res = await app.request('/api/channels', get(cookie));
      assert.equal(res.status, 200);
      return ((await res.json()) as { items: { id: string; phone: string }[] }).items;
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
    assert.ok(all.every((b) => b.phone.startsWith('+62') && !b.phone.includes('*')));
  });
});

describe('bot baru & penautan WhatsApp', () => {
  it('POST /api/channels: admin → 201; recruiter → 403; nomor dipakai / pemilik sudah punya bot → 409', async () => {
    const { app, login } = await buildTestApp();
    const body = { name: 'Bot Baru', owner_id: IDS.admin, phone: '081299990000' };
    const rec = await login('a@x.test');
    assert.equal((await app.request('/api/channels', send('POST', rec.cookie, body))).status, 403);

    const adm = await login('admin@x.test');
    const ok = await app.request('/api/channels', send('POST', adm.cookie, body));
    assert.equal(ok.status, 201);
    const taken = await app.request(
      '/api/channels',
      send('POST', adm.cookie, { ...body, phone: '081100000000' }),
    );
    assert.equal(taken.status, 409);
    assert.match(((await taken.json()) as ErrorBody).error.message, /sudah dipakai bot "Bot A"/);
    const second = await app.request(
      '/api/channels',
      send('POST', adm.cookie, { ...body, owner_id: IDS.recA, phone: '081299990001' }),
    );
    assert.equal(second.status, 409);
    assert.match(((await second.json()) as ErrorBody).error.message, /satu akun satu bot/);
  });

  it('GET /{botId}/link: pemilik & admin dapat QR (no-store); recruiter lain & supervisor 403', async () => {
    const { app, login } = await buildTestApp();
    const link = async (email: string, bot: string) => {
      const { cookie } = await login(email);
      return app.request(`/api/channels/${bot}/link`, get(cookie));
    };
    const own = await link('a@x.test', IDS.botA);
    assert.equal(own.status, 200);
    assert.equal(own.headers.get('cache-control'), 'no-store');
    const body = (await own.json()) as { link: { qr: string; phone: string } };
    assert.equal(body.link.qr, 'QR-DATA');
    assert.ok(body.link.phone.startsWith('+62') && !body.link.phone.includes('*'));
    assert.equal((await link('admin@x.test', IDS.botB)).status, 200);
    assert.equal((await link('a@x.test', IDS.botB)).status, 403);
    assert.equal((await link('sup@x.test', IDS.botA)).status, 403);
  });

  it('POST /{botId}/relink butuh channel:manage', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const url = `/api/channels/${IDS.botA}/relink`;
    assert.equal((await app.request(url, send('POST', rec.cookie, {}))).status, 403);
    const adm = await login('admin@x.test');
    assert.equal((await app.request(url, send('POST', adm.cookie, {}))).status, 200);
  });
});
