import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, IDS, ORIGIN } from './testing/fakes';

const HOUR = 3600_000;

const get = (cookie: string) => ({ headers: { Cookie: cookie } });
const send = (method: string, cookie: string, body: unknown, origin: string | null = ORIGIN) => ({
  method,
  headers: {
    Cookie: cookie,
    'Content-Type': 'application/json',
    ...(origin ? { Origin: origin } : {}),
  },
  body: JSON.stringify(body),
});

type ErrorBody = { error: { code: string; message: string; details?: { field: string }[] } };

describe('auth & sesi', () => {
  it('tanpa cookie → 401 dengan format error seragam', async () => {
    const { app } = await buildTestApp();
    for (const path of ['/api/auth/me', '/api/recap?date_from=2026-12-01&date_to=2026-12-31']) {
      const res = await app.request(path);
      assert.equal(res.status, 401, path);
      const body = (await res.json()) as ErrorBody;
      assert.equal(body.error.code, 'unauthorized');
    }
  });

  it('login → cookie HttpOnly SameSite=Lax; /me mengembalikan izin', async () => {
    const { app, login } = await buildTestApp();
    const { res, cookie } = await login('a@x.test');
    assert.equal(res.status, 200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Max-Age=43200/);
    assert.doesNotMatch(setCookie, /Secure/); // non-production

    const me = await app.request('/api/auth/me', get(cookie));
    assert.equal(me.status, 200);
    const body = (await me.json()) as { role: string; permissions: string[] };
    assert.equal(body.role, 'recruiter');
    assert.ok(body.permissions.includes('recap:own'));
  });

  it('cookie kedaluwarsa → 401', async () => {
    const { app, login, clock } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    clock.advance(12 * HOUR + 1);
    const res = await app.request('/api/auth/me', get(cookie));
    assert.equal(res.status, 401);
  });

  it('sesi sliding: aktif tiap < 12 jam tetap valid', async () => {
    const { app, login, clock } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    clock.advance(11 * HOUR);
    const r1 = await app.request('/api/auth/me', get(cookie));
    assert.equal(r1.status, 200);
    assert.match(r1.headers.get('set-cookie') ?? '', /Max-Age=43200/); // cookie diperpanjang
    clock.advance(11 * HOUR);
    assert.equal((await app.request('/api/auth/me', get(cookie))).status, 200);
  });

  it('logout mencabut sesi', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const out = await app.request('/api/auth/logout', send('POST', cookie, {}));
    assert.equal(out.status, 200);
    assert.equal((await app.request('/api/auth/me', get(cookie))).status, 401);
  });

  it('login gagal: pesan generik, sama untuk email tak dikenal & password salah', async () => {
    const { login } = await buildTestApp();
    const wrongPw = (await (await login('a@x.test', 'salah-sekali')).res.json()) as ErrorBody;
    const noUser = (await (await login('tidak-ada@x.test', 'salah')).res.json()) as ErrorBody;
    assert.equal(wrongPw.error.message, 'email atau password salah');
    assert.deepEqual(noUser, wrongPw);
  });

  it('6× login gagal → 429 (password benar pun tetap ditolak sementara)', async () => {
    const { login, clock } = await buildTestApp();
    for (let i = 0; i < 5; i++) {
      assert.equal((await login('a@x.test', `salah-${i}`)).res.status, 401, `percobaan ${i + 1}`);
    }
    const sixth = await login('a@x.test', 'salah-6');
    assert.equal(sixth.res.status, 429);
    assert.equal(((await sixth.res.json()) as ErrorBody).error.code, 'rate_limited');
    assert.equal((await login('a@x.test')).res.status, 429);
    // Email lain dari IP yang sama tidak ikut terblokir; setelah 15 menit dibuka lagi.
    assert.equal((await login('b@x.test')).res.status, 200);
    clock.advance(15 * 60_000 + 1);
    assert.equal((await login('a@x.test')).res.status, 200);
  });
});

describe('CSRF', () => {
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
});

describe('izin & scope', () => {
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

  it('recruiter ekspor CSV → 403; move-number butuh channel:manage', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const q = 'date_from=2026-12-01&date_to=2026-12-31';
    assert.equal((await app.request(`/api/recap/export.csv?${q}`, get(cookie))).status, 403);
    const mv = await app.request(
      `/api/channels/${IDS.botA}/move-number`,
      send('POST', cookie, { phone: '081299990000' }),
    );
    assert.equal(mv.status, 403);
  });
});

describe('validasi & dokumentasi', () => {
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

  it('production: cookie Secure dengan prefix __Host-', async () => {
    const { login } = await buildTestApp({ nodeEnv: 'production' });
    const { res } = await login('a@x.test');
    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /^__Host-recap_session=/);
    assert.match(setCookie, /Secure/);
  });

  it('/healthz tanpa auth', async () => {
    const { app } = await buildTestApp();
    const res = await app.request('/healthz');
    assert.equal(res.status, 200);
  });
});
