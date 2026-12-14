import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, IDS, send } from '../testing/test-app';

describe('undangan & kehadiran', () => {
  it('recruiter mengundang lewat bot orang lain → 403; bot sendiri → 201', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const body = (bot: string) => ({
      bot_id: bot,
      slot_id: '00000000-0000-4000-8000-000000005107',
      phone: '085712345678',
    });
    assert.equal(
      (await app.request('/api/invitations', send('POST', cookie, body(IDS.botB)))).status,
      403,
    );
    assert.equal(
      (await app.request('/api/invitations', send('POST', cookie, body(IDS.botA)))).status,
      201,
    );
  });

  it('undang banyak nomor: hasil per nomor; bot orang lain → 403', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const body = (bot: string) => ({
      bot_id: bot,
      slot_id: '00000000-0000-4000-8000-000000005107',
      recipients: [{ phone: '085712345678' }, { phone: 'abc' }, { phone: '0857 1234 5678' }],
    });
    assert.equal(
      (await app.request('/api/invitations/batch', send('POST', cookie, body(IDS.botB)))).status,
      403,
    );
    const res = await app.request('/api/invitations/batch', send('POST', cookie, body(IDS.botA)));
    assert.equal(res.status, 200);
    assert.deepEqual(
      ((await res.json()) as { items: { status: string }[] }).items.map((i) => i.status),
      ['invited', 'invalid', 'already_invited'],
    );
  });

  it('review "status sudah benar": recruiter lain 403, pemilik 200 + audit rsvp:keep', async () => {
    const { app, login, log } = await buildTestApp();
    const other = await login('b@x.test');
    assert.equal(
      (await app.request(`/api/review/${IDS.invA}/keep`, send('POST', other.cookie, {}))).status,
      403,
    );
    const { cookie } = await login('a@x.test');
    const res = await app.request(`/api/review/${IDS.invA}/keep`, send('POST', cookie, {}));
    assert.equal(res.status, 200);
    assert.ok(log.audits.some((a) => a.action === 'rsvp:keep'));
  });

  it('aksi tulis lain tercatat di audit dengan source ui', async () => {
    const { app, login, log } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const res = await app.request(
      `/api/invitations/${IDS.invA}/attendance`,
      send('POST', cookie, { status: 'attended' }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(
      log.audits.map((a) => `${a.source}:${a.action}`),
      ['ui:auth:login', 'ui:attendance:mark'],
    );
  });

  it('jadwal ulang: isi salah satu (400), bot orang lain 403, pemilik 201', async () => {
    const { app, login } = await buildTestApp();
    const mine = await login('a@x.test');
    const other = await login('b@x.test');
    const path = `/api/invitations/${IDS.invA}/reschedule`;
    const at = { starts_at: '2099-01-05T09:00:00+07:00' };
    assert.equal((await app.request(path, send('POST', mine.cookie, {}))).status, 400);
    assert.equal(
      (await app.request(path, send('POST', mine.cookie, { ...at, slot_id: IDS.slot }))).status,
      400,
    );
    assert.equal((await app.request(path, send('POST', other.cookie, at))).status, 403);
    const res = await app.request(path, send('POST', mine.cookie, at));
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { invitation_id: 'inv-new', slot_id: 'slot-1' });
  });
});
