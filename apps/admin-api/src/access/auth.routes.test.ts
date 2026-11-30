import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, type ErrorBody, get, send } from '../testing/test-app';

const HOUR = 3600_000;

describe('auth & sesi', () => {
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

  it('production: cookie Secure dengan prefix __Host-', async () => {
    const { login } = await buildTestApp({ nodeEnv: 'production' });
    const { res } = await login('a@x.test');
    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /^__Host-recap_session=/);
    assert.match(setCookie, /Secure/);
  });
});
