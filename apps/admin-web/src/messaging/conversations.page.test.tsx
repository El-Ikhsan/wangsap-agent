import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const CONV_A = '00000000-0000-4000-8000-0000000c0a00';
const CONV_B = '00000000-0000-4000-8000-0000000c0b00';
const INV = '00000000-0000-4000-8000-0000000001a0';

const item = (o: Record<string, unknown>) => ({
  conversation_id: CONV_A,
  bot_id: 'b1',
  bot_name: 'Bot Rin',
  contact_name: 'Rina',
  phone_masked: '+62857****0001',
  last_message: {
    text: 'gajinya berapa kak?',
    type: 'text',
    from: 'candidate',
    at: new Date().toISOString(),
  },
  last_inbound_at: null,
  last_outbound_at: null,
  unread: 2,
  escalation: { since: '2026-12-02T03:00:00.000Z', reason: 'Kandidat menanyakan gaji' },
  needs_review: false,
  no_response: false,
  ...o,
});

const quiet = item({
  conversation_id: CONV_B,
  contact_name: null,
  phone_masked: '+62812****0002',
  last_message: {
    text: 'Halo, Anda diundang…',
    type: 'text',
    from: 'assistant',
    at: '2026-11-29T02:00:00.000Z',
  },
  unread: 0,
  escalation: null,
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
      body: { items: c.search.includes('no_response') ? [quiet] : [item({})] },
    }),
    'GET /api/conversations/summary': { body: { attention: 1, no_response: 1 } },
    [`GET /api/conversations/${CONV_A}`]: { body: detail },
    ...extra,
  } as Parameters<typeof mockApi>[0]);

describe('Percakapan', () => {
  it('daftar "Perlu tindakan" + badge menu; filter tidak merespons', async () => {
    api();
    renderApp('/conversations');
    const list = await screen.findByRole('list', { name: 'Daftar percakapan' });
    expect(within(list).getByText('Rina')).toBeInTheDocument();
    expect(within(list).getByText('Diteruskan asisten')).toBeInTheDocument();
    expect(within(list).getByText('2 belum dibaca')).toBeInTheDocument();
    expect((await screen.findAllByText('1 perlu tindakan')).length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole('tab', { name: /Tidak merespons/ }));
    expect(await screen.findByText('Tidak merespons >24 jam')).toBeInTheDocument();
    // Nama belum diketahui → nomor tersamar; pratinjau pesan bot diberi awalan.
    expect(screen.getByText('+62812****0002')).toBeInTheDocument();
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

  it('tandai selesai & putuskan RSVP langsung dari chat', async () => {
    const { calls } = api({
      [`POST /api/conversations/${CONV_A}/resolve`]: { body: { ok: true } },
      [`POST /api/review/${INV}/decision`]: { body: { ok: true } },
    });
    renderApp(`/conversations/${CONV_A}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Tandai selesai' }));
    await userEvent.click(screen.getByRole('button', { name: 'Konfirmasi hadir' }));
    await waitFor(() => {
      expect(calls.some((c) => c.path.endsWith('/resolve'))).toBe(true);
      expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({ to: 'confirmed' });
    });
  });

  it('supervisor tidak punya menu Percakapan → 403', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp('/conversations');
    expect(await screen.findByRole('heading', { name: /403/ })).toBeInTheDocument();
  });
});
