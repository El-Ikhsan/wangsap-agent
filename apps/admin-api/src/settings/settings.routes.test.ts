import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, send } from '../testing/test-app';

describe('pengaturan', () => {
  it('recruiter PUT /api/settings/llm.enabled → 403; admin → 200 dan tercatat di audit', async () => {
    const { app, login, log } = await buildTestApp();
    const rec = await login('a@x.test');
    const r1 = await app.request(
      '/api/settings/llm.enabled',
      send('PUT', rec.cookie, { value: true }),
    );
    assert.equal(r1.status, 403);
    assert.deepEqual(log.settings, []);

    const adm = await login('admin@x.test');
    const r2 = await app.request(
      '/api/settings/llm.enabled',
      send('PUT', adm.cookie, { value: true }),
    );
    assert.equal(r2.status, 200);
    // Repository settings mencatat audit dalam transaksi yang sama, dengan source 'ui'.
    assert.deepEqual(log.settings, [{ key: 'llm.enabled', value: true, source: 'ui' }]);
  });

  it('nilai pengaturan salah tipe / kunci tak dikenal → 400', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('admin@x.test');
    const wrongType = await app.request(
      '/api/settings/llm.enabled',
      send('PUT', cookie, { value: 'ya' }),
    );
    assert.equal(wrongType.status, 400);
    const unknown = await app.request(
      '/api/settings/tidak.ada',
      send('PUT', cookie, { value: true }),
    );
    assert.equal(unknown.status, 400);
  });
});
