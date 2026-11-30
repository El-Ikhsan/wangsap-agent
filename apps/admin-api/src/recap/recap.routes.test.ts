import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, type ErrorBody, get, IDS } from '../testing/test-app';

describe('rekap: scope & validasi', () => {
  it('recruiter meminta rekap bot orang lain → hanya data miliknya (kosong)', async () => {
    const { app, login, log } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const res = await app.request(
      `/api/recap?date_from=2026-12-01&date_to=2026-12-31&bot_id=${IDS.botB}`,
      get(cookie),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(((await res.json()) as { items: unknown[] }).items, []);
    assert.deepEqual(log.recapOwners, [IDS.recA]);

    const own = await app.request(
      '/api/recap?date_from=2026-12-01&date_to=2026-12-31',
      get(cookie),
    );
    const items = ((await own.json()) as { items: { position_code: string }[] }).items;
    assert.deepEqual(
      items.map((i) => i.position_code),
      ['A'],
    );
  });

  it('tanggal salah format → 400 dengan detail field', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const res = await app.request(
      '/api/recap?date_from=01-12-2026&date_to=2026-12-31',
      get(cookie),
    );
    assert.equal(res.status, 400);
    const body = (await res.json()) as ErrorBody;
    assert.equal(body.error.code, 'validation');
    assert.ok(body.error.details?.some((d) => d.field === 'date_from'));
  });

  it('tanggal yang tidak ada (2026-02-30) → 400', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const res = await app.request(
      '/api/recap?date_from=2026-02-30&date_to=2026-03-31',
      get(cookie),
    );
    assert.equal(res.status, 400);
  });

  it('recruiter ekspor CSV → 403', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const q = 'date_from=2026-12-01&date_to=2026-12-31';
    assert.equal((await app.request(`/api/recap/export.csv?${q}`, get(cookie))).status, 403);
  });
});
