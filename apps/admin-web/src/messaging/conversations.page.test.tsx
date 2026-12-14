import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { jakartaYmd } from '@/lib/format';
import { meFor, mockApi, renderApp } from '@/testing/render';

const CONV_A = '00000000-0000-4000-8000-0000000c0a00';
const CONV_B = '00000000-0000-4000-8000-0000000c0b00';
const INV = '00000000-0000-4000-8000-0000000001a0';

const item = (o: Record<string, unknown>) => ({
  conversation_id: CONV_A,
  bot_id: 'b1',
  bot_name: 'Bot Rin',
  contact_name: 'Rina',
  contact_username: null,
  phone: '+6285700000001',
  last_message: {
    text: 'gajinya berapa kak?',
    type: 'text',
    from: 'candidate',
    at: new Date().toISOString(),
  },
  last_inbound_at: null,
  last_outbound_at: null,
  unread: 2,
  escalation: {
    since: '2026-12-02T03:00:00.000Z',
    reason: 'Kandidat menanyakan gaji',
    off_hours: false,
  },
  needs_review: false,
  review: 'unanswered',
  unseen: true,
  seen_at: null,
  ai_paused: false,
  ai_resumes_at: null,
  no_response: false,
  ...o,
});

const quiet = item({
  conversation_id: CONV_B,
  contact_name: null,
  phone: '+6281200000002',
  last_message: {
    text: 'Halo, Anda diundang…',
    type: 'text',
    from: 'assistant',
    at: '2026-11-29T02:00:00.000Z',
  },
  unread: 0,
  escalation: null,
  review: null,
  unseen: false,
  no_response: true,
});

const detail = {
  conversation: item({}),
  messages: [
    {
      id: 'm1',
      from: 'assistant',
      type: 'text',
      text: 'Halo Rina, Anda diundang interview',
      at: '2026-12-02T02:00:00.000Z',
      status: 'read',
    },
    {
      id: 'm2',
      from: 'candidate',
      type: 'text',
      text: 'gajinya berapa kak? <b>x</b>',
      at: '2026-12-02T02:59:00.000Z',
      status: null,
    },
    {
      id: 'm3',
      from: 'candidate',
      type: 'sticker',
      text: null,
      at: '2026-12-02T03:00:00.000Z',
      status: null,
    },
  ],
  invitations: [
    {
      invitation_id: INV,
      position_code: 'A',
      position_title: 'Staff Gudang',
      starts_at: '2026-12-04T02:00:00.000Z',
      location: 'Gudang 1',
      rsvp_status: 'invited',
      needs_review: true,
    },
  ],
};

const api = (extra: Record<string, unknown> = {}) =>
  mockApi({
    'GET /api/auth/me': meFor('recruiter'),
    'GET /api/conversations': (c: { search: string }) => ({
      body: { items: c.search.includes('filter=all') ? [item({}), quiet] : [item({})] },
    }),
    'GET /api/conversations/summary': {
      body: { attention: 1, no_response: 1, unseen: 1, ai_off: 0 },
    },
    [`POST /api/conversations/${CONV_A}/seen`]: { body: { ok: true } },
    [`GET /api/conversations/${CONV_A}`]: { body: detail },
    ...extra,
  } as Parameters<typeof mockApi>[0]);

describe('Percakapan', () => {
  it('daftar review berlabel + badge "belum dilihat"; tab Semua', async () => {
    api();
    renderApp('/conversations');
    const list = await screen.findByRole('list', { name: 'Daftar percakapan' });
    expect(within(list).getByText('Rina')).toBeInTheDocument();
    expect(within(list).getByText('Review · belum dibalas')).toBeInTheDocument();
    expect(within(list).getByText('2 belum dibaca')).toBeInTheDocument();
    expect((await screen.findAllByText('1 review belum dilihat')).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.title).toBe('(1) Recruiter Recap'));

    expect(screen.queryByRole('tab', { name: /Tidak merespons/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Semua' }));
    // Nama belum diketahui → nomor tersamar; pratinjau pesan bot diberi awalan.
    expect(await screen.findByText('+6281200000002')).toBeInTheDocument();
    expect(screen.queryByText(/Tidak merespons >24 jam/)).not.toBeInTheDocument();
    expect(screen.getByText('Asisten: Halo, Anda diundang…')).toBeInTheDocument();
  });

  it('isi chat: teks biasa, label pengirim, ringkasan eskalasi, media', async () => {
    api();
    renderApp(`/conversations/${CONV_A}`);
    const chat = await screen.findByRole('list', { name: 'Isi percakapan' });
    expect(within(chat).getByText('gajinya berapa kak? <b>x</b>')).toBeInTheDocument();
    expect(chat.querySelector('b')).toBeNull();
    expect(within(chat).getByText('Asisten')).toBeInTheDocument();
    expect(within(chat).getByText('Stiker')).toBeInTheDocument();
    expect(within(chat).getByLabelText('Sudah dibaca')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Kandidat menanyakan gaji');
    expect(screen.getByRole('status')).toHaveTextContent('Review · belum dibalas');
    // Ringkasan asisten terpotong "…" → klik untuk membaca lengkap, klik lagi untuk meringkas.
    const summary = within(screen.getByRole('status')).getByRole('button', {
      name: /Kandidat menanyakan gaji/,
    });
    expect(summary).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(summary);
    expect(summary).toHaveAttribute('aria-expanded', 'true');
  });

  it('label review di luar jam kerja; chat dibuka → ditandai sudah dilihat', async () => {
    const off = {
      ...detail,
      conversation: item({
        review: 'off_hours',
        escalation: { since: '2026-12-02T14:00:00.000Z', reason: 'tanya gaji', off_hours: true },
      }),
    };
    const { calls } = api({ [`GET /api/conversations/${CONV_A}`]: { body: off } });
    renderApp(`/conversations/${CONV_A}`);
    expect(await screen.findByText('Review · di luar jam kerja')).toBeInTheDocument();
    expect(screen.getByText(/dibalas otomatis/)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/seen'))).toBe(true));
  });

  it('balas dari browser: Enter mengirim dengan client_id, kotak dikosongkan', async () => {
    const { calls } = api({
      [`POST /api/conversations/${CONV_A}/reply`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    const box = await screen.findByRole('textbox', { name: 'Tulis balasan' });
    await userEvent.type(box, 'Gaji dijelaskan saat interview ya Kak{Enter}');
    await waitFor(() => expect(box).toHaveValue(''));
    const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/reply'));
    expect(post?.body).toMatchObject({ text: 'Gaji dijelaskan saat interview ya Kak' });
    const body = post?.body as { client_id?: string } | undefined;
    expect(body?.client_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('selesai dari chat: satu tombol menutup eskalasi & review', async () => {
    const { calls } = api({
      [`POST /api/conversations/${CONV_A}/resolve`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Selesai' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/resolve'))).toBe(true));
    // Ubah status RSVP tidak ditampilkan sebagai deretan tombol.
    expect(screen.queryByRole('button', { name: 'Konfirmasi hadir' })).not.toBeInTheDocument();
  });

  it('ubah status RSVP lewat menu "Ubah status"', async () => {
    const { calls } = api({
      [`POST /api/review/${INV}/decision`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: /Ubah status/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Konfirmasi hadir' }));
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({ to: 'confirmed' }),
    );
  });

  it('minta jadwal ulang: "Ubah jadwal" isi tanggal & jam → undangan baru dikirim', async () => {
    const { calls } = api({
      [`GET /api/conversations/${CONV_A}`]: {
        body: {
          ...detail,
          invitations: [
            { ...detail.invitations[0], rsvp_status: 'reschedule_requested', needs_review: false },
          ],
        },
      },
      [`POST /api/invitations/${INV}/reschedule`]: {
        status: 201,
        body: { invitation_id: 'new', slot_id: 'slot' },
      },
    });
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Ubah jadwal' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Tanggal' }));
    // Hari pertama di kalender yang sesudah hari ini.
    const today = jakartaYmd();
    const day = [...document.querySelectorAll<HTMLElement>('[data-day]')].find(
      (d) => (d.dataset.day ?? '') > today,
    );
    await userEvent.click(day?.querySelector('button') as HTMLElement);
    await userEvent.click(within(dialog).getByRole('button', { name: /Kirim undangan/ }));
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/reschedule'))?.body).toEqual({
        starts_at: `${day?.dataset.day}T09:00:00+07:00`,
      }),
    );
  });

  it('jadwal ulang ke jadwal baru: tanggal wajib diisi', async () => {
    api();
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Ubah jadwal' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /Kirim undangan/ }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Pilih tanggal');
  });

  it('diundang lagi: hanya undangan berjalan yang tampil, label lama di "Undangan lain"', async () => {
    const old = {
      ...detail.invitations[0],
      invitation_id: '00000000-0000-4000-8000-0000000001b0',
      starts_at: '2026-12-11T02:00:00.000Z',
      rsvp_status: 'confirmed',
      needs_review: false,
    };
    const next = {
      ...detail.invitations[0],
      position_title: 'Cleaning Service',
      starts_at: '2099-12-23T03:00:00.000Z',
      rsvp_status: 'invited',
      needs_review: false,
    };
    api({
      [`GET /api/conversations/${CONV_A}`]: { body: { ...detail, invitations: [next, old] } },
    });
    renderApp(`/conversations/${CONV_A}`);
    const section = await screen.findByRole('region', { name: 'Undangan' });
    expect(within(section).getByText('Belum membalas')).toBeInTheDocument();
    expect(within(section).queryByText('Konfirmasi hadir')).not.toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: /Undangan lain \(1\)/ }));
    expect(within(section).getByText('Konfirmasi hadir')).toBeInTheDocument();
  });

  it('judul chat: nama tersimpan → @username → nomor', async () => {
    mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/conversations': {
        body: {
          items: [
            item({ contact_name: null, contact_username: 'rina.kerja' }),
            item({ conversation_id: CONV_B, contact_name: null, phone: '+6281200000002' }),
          ],
        },
      },
      'GET /api/conversations/summary': {
        body: { attention: 2, no_response: 0, unseen: 0, ai_off: 0 },
      },
    } as Parameters<typeof mockApi>[0]);
    renderApp('/conversations');
    const list = await screen.findByRole('list', { name: 'Daftar percakapan' });
    expect(within(list).getByText('@rina.kerja')).toBeInTheDocument();
    expect(within(list).getByText('+6281200000002')).toBeInTheDocument();
  });

  it('AI nonaktif: label di header + tombol Aktifkan AI', async () => {
    const paused = {
      ...detail,
      // Pesan terakhir dari bot → tidak ada yang menunggu dibalas: satu tombol saja.
      messages: detail.messages.slice(0, 1),
      conversation: item({ ai_paused: true, ai_resumes_at: '2030-01-01T09:30:00.000Z' }),
    };
    const { calls } = api({
      [`GET /api/conversations/${CONV_A}`]: { body: paused },
      [`POST /api/conversations/${CONV_A}/agent`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    expect(await screen.findByText(/aktif lagi otomatis/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Aktifkan AI' }));
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/agent'))?.body).toEqual({ enabled: true }),
    );
  });

  it('AI nonaktif + kandidat menunggu: "Aktifkan & balas pesan terakhir"', async () => {
    const paused = { ...detail, conversation: item({ ai_paused: true }) };
    const { calls } = api({
      [`GET /api/conversations/${CONV_A}`]: { body: paused },
      [`POST /api/conversations/${CONV_A}/agent`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: /Aktifkan AI/ }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Aktifkan & balas pesan terakhir' }),
    );
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/agent'))?.body).toEqual({
        enabled: true,
        reply_now: true,
      }),
    );
  });

  it('tab "AI nonaktif" tersedia', async () => {
    api();
    renderApp('/conversations');
    expect(await screen.findByRole('tab', { name: /AI nonaktif/ })).toBeInTheDocument();
  });

  it('supervisor tidak punya menu Percakapan → 403', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp('/conversations');
    expect(await screen.findByRole('heading', { name: /403/ })).toBeInTheDocument();
  });
});
