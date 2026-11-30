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
});
