import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTestApp, get, IDS, send } from '../testing/test-app';

type Item = { conversation_id: string; no_response: boolean; escalation: unknown };

describe('/api/conversations', () => {
  it('recruiter melihat chat bot sendiri; admin semua; supervisor 403', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    let res = await app.request('/api/conversations', get(rec.cookie));
    assert.equal(res.status, 200);
    let items = ((await res.json()) as { items: Item[] }).items;
    assert.deepEqual(
      items.map((i) => i.conversation_id),
      [IDS.convA],
    );
    assert.equal(
      (await app.request(`/api/conversations/${IDS.convB}`, get(rec.cookie))).status,
      403,
    );

    const adm = await login('admin@x.test');
    res = await app.request('/api/conversations?filter=no_response', get(adm.cookie));
    items = ((await res.json()) as { items: Item[] }).items;
    assert.deepEqual(
      items.map((i) => [i.conversation_id, i.no_response]),
      [[IDS.convB, true]],
    );
    res = await app.request('/api/conversations/summary', get(adm.cookie));
    assert.deepEqual(await res.json(), {
      attention: 1,
      no_response: 1,
      unseen: 1,
      ai_off: 0,
    });

    const sup = await login('sup@x.test');
    assert.equal((await app.request('/api/conversations', get(sup.cookie))).status, 403);
  });

  it('balas dari browser → masuk antrean, eskalasi selesai; teks kosong 400', async () => {
    const { app, login, log } = await buildTestApp();
    const rec = await login('a@x.test');
    const url = `/api/conversations/${IDS.convA}/reply`;
    const client_id = '00000000-0000-4000-8000-00000000c1d0';
    assert.equal(
      (await app.request(url, send('POST', rec.cookie, { text: '  ', client_id }))).status,
      400,
    );
    const res = await app.request(
      url,
      send('POST', rec.cookie, { text: 'Gaji dijelaskan saat interview ya Kak', client_id }),
    );
    assert.equal(res.status, 200);
    assert.equal(log.outbox.length, 1);
    const detail = (await (
      await app.request(`/api/conversations/${IDS.convA}`, get(rec.cookie))
    ).json()) as { conversation: Item; messages: { from: string; status: string | null }[] };
    assert.equal(detail.conversation.escalation, null);
    assert.deepEqual(detail.messages.at(-1), {
      ...detail.messages.at(-1),
      from: 'recruiter',
      status: 'pending',
    });
  });

  it('label review + notif belum dilihat hilang setelah chat dibuka', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const res = await app.request('/api/conversations', get(rec.cookie));
    const [item] = ((await res.json()) as { items: (Item & { review: string; unseen: boolean })[] })
      .items;
    assert.equal(item?.review, 'unanswered');
    assert.equal(item?.unseen, true);
    const seen = await app.request(
      `/api/conversations/${IDS.convA}/seen`,
      send('POST', rec.cookie, {}),
    );
    assert.equal(seen.status, 200);
    const s = await app.request('/api/conversations/summary', get(rec.cookie));
    assert.equal(((await s.json()) as { unseen: number }).unseen, 0);
  });

  it('AI nonaktif sesudah balas dari browser; tombol aktifkan lagi', async () => {
    const { app, login } = await buildTestApp();
    const rec = await login('a@x.test');
    const client_id = '00000000-0000-4000-8000-00000000c1d1';
    await app.request(
      `/api/conversations/${IDS.convA}/reply`,
      send('POST', rec.cookie, { text: 'Halo', client_id }),
    );
    const paused = (await (
      await app.request(`/api/conversations?filter=ai_off`, get(rec.cookie))
    ).json()) as { items: { conversation_id: string; ai_paused: boolean }[] };
    assert.deepEqual(
      paused.items.map((i) => [i.conversation_id, i.ai_paused]),
      [[IDS.convA, true]],
    );
    const on = await app.request(
      `/api/conversations/${IDS.convA}/agent`,
      send('POST', rec.cookie, { enabled: true }),
    );
    assert.equal(on.status, 200);
    const s = await app.request('/api/conversations/summary', get(rec.cookie));
    assert.equal(((await s.json()) as { ai_off: number }).ai_off, 0);
  });

  it('tandai selesai', async () => {
    const { app, login } = await buildTestApp();
    const adm = await login('admin@x.test');
    const res = await app.request(
      `/api/conversations/${IDS.convA}/resolve`,
      send('POST', adm.cookie, {}),
    );
    assert.equal(res.status, 200);
    const s = await app.request('/api/conversations/summary', get(adm.cookie));
    assert.equal(((await s.json()) as { attention: number }).attention, 0);
  });
});
