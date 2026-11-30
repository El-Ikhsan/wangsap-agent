import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, type ErrorBody, get, ORIGIN, send } from './testing/test-app';

describe('lintas fitur: auth, CSRF, izin', () => {
  it('tanpa cookie → 401 dengan format error seragam', async () => {
    const { app } = await buildTestApp();
    for (const path of ['/api/auth/me', '/api/recap?date_from=2026-12-01&date_to=2026-12-31']) {
      const res = await app.request(path);
      assert.equal(res.status, 401, path);
      const body = (await res.json()) as ErrorBody;
      assert.equal(body.error.code, 'unauthorized');
    }
  });

  it('POST tanpa Origin / Origin asing → 403', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('admin@x.test');
    for (const origin of [null, 'https://evil.example']) {
      const res = await app.request(
        '/api/settings/llm.enabled',
        send('PUT', cookie, { value: true }, origin),
      );
      assert.equal(res.status, 403, `origin=${origin}`);
      assert.equal(((await res.json()) as ErrorBody).error.code, 'forbidden');
    }
    // Login juga dilindungi.
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ email: 'admin@x.test', password: 'x' }),
    });
    assert.equal(res.status, 403);
  });

  it('GET tidak butuh Origin', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    assert.equal((await app.request('/api/auth/me', get(cookie))).status, 200);
  });

  it('supervisor: rekap & ekspor CSV boleh, review & tulis ditolak', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('sup@x.test');
    const q = 'date_from=2026-12-01&date_to=2026-12-31';
    assert.equal((await app.request(`/api/recap?${q}`, get(cookie))).status, 200);
    const csv = await app.request(`/api/recap/export.csv?${q}`, get(cookie));
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    assert.match(await csv.text(), /^nama,nomor,posisi/);
    assert.equal((await app.request('/api/review', get(cookie))).status, 403);
    const slot = await app.request(
      '/api/slots',
      send('POST', cookie, { position_code: 'A', starts_at: '2026-12-03T09:00:00+07:00' }),
    );
    assert.equal(slot.status, 403);
  });
});

describe('lintas fitur: error & dokumentasi', () => {
  it('body JSON tidak valid → 400, bukan 500', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('admin@x.test');
    const res = await app.request('/api/slots', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', Origin: ORIGIN },
      body: '{bukan json',
    });
    assert.equal(res.status, 400);
  });

  it('/api/docs & openapi.json aktif di non-production', async () => {
    const { app } = await buildTestApp({ nodeEnv: 'development' });
    assert.equal((await app.request('/api/docs')).status, 200);
    const spec = await app.request('/api/openapi.json');
    assert.equal(spec.status, 200);
    const doc = (await spec.json()) as { paths: Record<string, unknown> };
    assert.ok(doc.paths['/api/recap']);
    assert.ok(doc.paths['/api/settings/{key}']);
  });

  it('/api/docs & openapi.json di NODE_ENV=production → 404', async () => {
    const { app } = await buildTestApp({ nodeEnv: 'production' });
    assert.equal((await app.request('/api/docs')).status, 404);
    assert.equal((await app.request('/api/openapi.json')).status, 404);
  });

  it('/healthz tanpa auth', async () => {
    const { app } = await buildTestApp();
    const res = await app.request('/healthz');
    assert.equal(res.status, 200);
  });
});
