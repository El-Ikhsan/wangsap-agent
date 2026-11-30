import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, IDS, send } from '../testing/test-app';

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
