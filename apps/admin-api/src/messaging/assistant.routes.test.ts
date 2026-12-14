import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, get, IDS, send } from '../testing/test-app';

const profile = {
  enabled: true,
  sender_name: 'Sari',
  company: 'PT Contoh',
  style: 'Sopan, panggil Kak',
  work_days: [1, 2, 3, 4, 5],
  work_start: '08:00',
  work_end: '17:00',
  holding_in_hours: 'Saya cek dulu ya Kak.',
  holding_off_hours: 'Di luar jam kerja, {{hari_kerja_berikutnya}} saya cek ya Kak.',
};

describe('/api/assistant', () => {
  it('pemilik bot menyimpan profil botnya; default global hanya admin', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const q = `?bot_id=${IDS.botA}`;
    let res = await app.request(`/api/assistant/profile${q}`, get(rec.cookie));
    assert.equal(((await res.json()) as { source: string }).source, 'default');
    res = await app.request(`/api/assistant/profile${q}`, send('PUT', rec.cookie, profile));
    assert.equal(res.status, 200);
    res = await app.request(`/api/assistant/profile${q}`, get(rec.cookie));
    const body = (await res.json()) as { source: string; profile: { sender_name: string } };
    assert.equal(body.source, 'bot');
    assert.equal(body.profile.sender_name, 'Sari');
    assert.equal(
      (await app.request('/api/assistant/profile', send('PUT', rec.cookie, profile))).status,
      403,
    );
    assert.equal(
      (await app.request(`/api/assistant/profile?bot_id=${IDS.botB}`, get(rec.cookie))).status,
      403,
    );
  });

  it('saklar global (admin) ikut mematikan profil khusus bot; recruiter ditolak', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const adm = await login('admin@x.test');
    const q = `?bot_id=${IDS.botA}`;
    await app.request(`/api/assistant/profile${q}`, send('PUT', rec.cookie, profile));
    let res = await app.request('/api/assistant/profile', get(adm.cookie));
    assert.equal(((await res.json()) as { bot_overrides: number }).bot_overrides, 1);
    assert.equal(
      (await app.request('/api/assistant/enabled', send('PUT', rec.cookie, { enabled: false })))
        .status,
      403,
    );
    res = await app.request('/api/assistant/enabled', send('PUT', adm.cookie, { enabled: false }));
    assert.deepEqual(await res.json(), { enabled: false, bots_updated: 1 });
    res = await app.request(`/api/assistant/profile${q}`, get(rec.cookie));
    const body = (await res.json()) as { profile: { enabled: boolean; sender_name: string } };
    assert.equal(body.profile.enabled, false);
    assert.equal(body.profile.sender_name, 'Sari');
  });

  it('jam terbalik → 400', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const res = await app.request(
      `/api/assistant/profile?bot_id=${IDS.botA}`,
      send('PUT', rec.cookie, { ...profile, work_start: '18:00' }),
    );
    assert.equal(res.status, 400);
  });

  it('FAQ: tambah, judul ganda 409, ubah, hapus', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const url = `/api/assistant/faq?bot_id=${IDS.botA}`;
    const faq = { key: 'Lokasi', keywords: ['alamat'], body: 'Jl. Contoh 1' };
    const created = await app.request(url, send('POST', rec.cookie, faq));
    assert.equal(created.status, 201);
    const { id } = (await created.json()) as { id: string };
    assert.equal((await app.request(url, send('POST', rec.cookie, faq))).status, 409);
    const put = await app.request(
      `/api/assistant/faq/${id}`,
      send('PUT', rec.cookie, { ...faq, body: 'Jl. Baru' }),
    );
    assert.equal(put.status, 200);
    const list = (await (await app.request(url, get(rec.cookie))).json()) as {
      items: { body: string }[];
    };
    assert.equal(list.items[0]?.body, 'Jl. Baru');
    assert.equal(
      (await app.request(`/api/assistant/faq/${id}`, send('DELETE', rec.cookie, {}))).status,
      200,
    );
  });
});
