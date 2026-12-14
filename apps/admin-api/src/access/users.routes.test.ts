import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, type ErrorBody, get, IDS, PASSWORD, send } from '../testing/test-app';

describe('/api/users', () => {
  it('hanya admin (users:manage); recruiter → 403', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    assert.equal((await app.request('/api/users', get(rec.cookie))).status, 403);
    const adm = await login('admin@x.test');
    const res = await app.request('/api/users', get(adm.cookie));
    assert.equal(res.status, 200);
    const { items } = (await res.json()) as { items: { email: string; has_password: boolean }[] };
    assert.equal(items.length, 4);
    assert.ok(items.every((u) => !('password_hash' in u)));
  });

  it('tambah pengguna lalu dia bisa login; email ganda → 409', async () => {
    const { app, login } = await buildTestApp();
    const adm = await login('admin@x.test');
    const body = { name: 'Sari', email: 'sari@x.test', role: 'recruiter', password: PASSWORD };
    assert.equal((await app.request('/api/users', send('POST', adm.cookie, body))).status, 201);
    assert.equal((await app.request('/api/users', send('POST', adm.cookie, body))).status, 409);
    assert.equal((await login('sari@x.test')).res.status, 200);
  });

  it('admin terakhir tidak bisa diturunkan → 409', async () => {
    const { app, login } = await buildTestApp();
    const adm = await login('admin@x.test');
    const res = await app.request(
      `/api/users/${IDS.admin}`,
      send('PATCH', adm.cookie, { role: 'recruiter' }),
    );
    assert.equal(res.status, 409);
    assert.match(((await res.json()) as ErrorBody).error.message, /admin terakhir/);
  });

  it('admin mengatur password pengguna → sesi lama pengguna itu dicabut', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const adm = await login('admin@x.test');
    const res = await app.request(
      `/api/users/${IDS.recA}/password`,
      send('POST', adm.cookie, { password: 'password-baru-123' }),
    );
    assert.equal(res.status, 200);
    assert.equal((await app.request('/api/auth/me', get(rec.cookie))).status, 401);
    assert.equal((await login('a@x.test', 'password-baru-123')).res.status, 200);
  });
});

describe('POST /api/auth/password', () => {
  it('password lama salah → 400; benar → sesi dicabut, login dengan password baru', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const wrong = await app.request(
      '/api/auth/password',
      send('POST', cookie, { current_password: 'salah', new_password: 'password-baru-123' }),
    );
    assert.equal(wrong.status, 400);
    const ok = await app.request(
      '/api/auth/password',
      send('POST', cookie, { current_password: PASSWORD, new_password: 'password-baru-123' }),
    );
    assert.equal(ok.status, 200);
    assert.equal((await app.request('/api/auth/me', get(cookie))).status, 401);
    assert.equal((await login('a@x.test', 'password-baru-123')).res.status, 200);
  });
});

describe('PUT /api/positions', () => {
  it('admin menambah posisi (kode jadi huruf besar); recruiter → 403', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const body = { code: 'c', title: 'Kasir' };
    assert.equal((await app.request('/api/positions', send('PUT', rec.cookie, body))).status, 403);
    const adm = await login('admin@x.test');
    const res = await app.request('/api/positions', send('PUT', adm.cookie, body));
    assert.deepEqual(await res.json(), {
      code: 'C',
      title: 'Kasir',
      is_open: true,
      details: {
        placement: null,
        salary: null,
        requirements: null,
        working_hours: null,
        benefits: null,
        job_description: null,
        notes: null,
      },
    });
    // Detail opsional: yang dikirim disimpan, yang tidak dikirim tetap, "" = dikosongkan.
    const upd = await app.request(
      '/api/positions',
      send('PUT', adm.cookie, { ...body, details: { salary: 'Rp185.000/hari', placement: '' } }),
    );
    const saved = (await upd.json()) as { details: Record<string, string | null> };
    assert.equal(saved.details.salary, 'Rp185.000/hari');
    assert.equal(saved.details.placement, null);
    const again = await app.request(
      '/api/positions',
      send('PUT', adm.cookie, { ...body, is_open: false }),
    );
    const closed = (await again.json()) as { is_open: boolean; details: Record<string, unknown> };
    assert.equal(closed.is_open, false);
    assert.equal(closed.details.salary, 'Rp185.000/hari');
    const list = (await (await app.request('/api/positions', get(adm.cookie))).json()) as {
      items: { code: string }[];
    };
    assert.deepEqual(
      list.items.map((p) => p.code),
      ['A', 'B', 'C'],
    );
  });
});

describe('edit profil', () => {
  it('admin mengubah nama & email pengguna; pengguna login dengan email baru', async () => {
    const { app, login } = await buildTestApp();
    const adm = await login('admin@x.test');
    const res = await app.request(
      `/api/users/${IDS.recA}`,
      send('PATCH', adm.cookie, { name: 'Rina', email: 'rina@x.test' }),
    );
    assert.equal(res.status, 200);
    assert.equal((await login('rina@x.test')).res.status, 200);
    const dup = await app.request(
      `/api/users/${IDS.recA}`,
      send('PATCH', adm.cookie, { email: 'b@x.test' }),
    );
    assert.equal(dup.status, 409);
  });

  it('PATCH /api/auth/me: nama bebas; email butuh password; /me ikut berubah', async () => {
    const { app, login } = await buildTestApp();
    const { cookie } = await login('a@x.test');
    const name = await app.request('/api/auth/me', send('PATCH', cookie, { name: 'Nama Baru' }));
    assert.equal(name.status, 200);
    assert.equal(((await name.json()) as { name: string }).name, 'Nama Baru');

    const noPw = await app.request('/api/auth/me', send('PATCH', cookie, { email: 'baru@x.test' }));
    assert.equal(noPw.status, 400);
    const ok = await app.request(
      '/api/auth/me',
      send('PATCH', cookie, { email: 'baru@x.test', current_password: PASSWORD }),
    );
    assert.equal(ok.status, 200);
    const me = (await (await app.request('/api/auth/me', get(cookie))).json()) as {
      email: string;
      name: string;
    };
    assert.deepEqual([me.name, me.email], ['Nama Baru', 'baru@x.test']);
  });
});
