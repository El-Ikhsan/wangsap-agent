import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const BOT = '00000000-0000-4000-8000-00000000b0a0';
const bots = {
  body: {
    items: [
      {
        id: BOT,
        name: 'Bot Rina',
        owner_id: 'r1',
        owner_name: 'Rina',
        phone_masked: '+62812****0001',
        status: 'active',
        last_connected_at: null,
        last_error: null,
        in_24h: 0,
        out_24h: 0,
        outbox_failed: 0,
      },
    ],
  },
};
const profile = {
  enabled: false,
  sender_name: 'Tim Rekrutmen',
  company: '',
  style: 'Sopan',
  work_days: [1, 2, 3, 4, 5],
  work_start: '08:00',
  work_end: '17:00',
  holding_in_hours: 'Saya cek dulu ya Kak.',
  holding_off_hours: 'Di luar jam kerja, {{hari_kerja_berikutnya}} saya cek ya Kak.',
};

describe('Asisten', () => {
  it('recruiter langsung mengatur botnya: profil default global, simpan jam kerja & nyalakan', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'global' } },
      'PUT /api/assistant/profile': (c) => ({ body: c.body }),
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    expect(await screen.findByText('Memakai default global')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Pilih bot' })).not.toBeInTheDocument();
    expect(screen.getByText('Belum ada FAQ')).toBeInTheDocument();
    // Pratinjau pesan di luar jam kerja dengan placeholder terisi.
    expect(
      screen.getByText(/Di luar jam kerja, (besok|hari \w+) saya cek ya Kak\./),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Asisten membalas otomatis'));
    await userEvent.click(screen.getByRole('button', { name: 'Sab' }));
    const end = screen.getByLabelText('Jam selesai');
    await userEvent.clear(end);
    await userEvent.type(end, '16:00');
    await userEvent.click(screen.getByRole('button', { name: 'Simpan profil' }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.search).toBe(`?bot_id=${BOT}`);
      expect(put?.body).toMatchObject({
        enabled: true,
        work_days: [1, 2, 3, 4, 5, 6],
        work_end: '16:00',
      });
    });
  });

  it('jam selesai sebelum jam mulai ditolak di form', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'bot' } },
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    const end = await screen.findByLabelText('Jam selesai');
    await userEvent.clear(end);
    await userEvent.type(end, '07:00');
    await userEvent.click(screen.getByRole('button', { name: 'Simpan profil' }));
    expect(await screen.findByText('Jam selesai harus setelah jam mulai')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('tambah FAQ dengan kata kunci dipisah koma', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'bot' } },
      'GET /api/assistant/faq': { body: { items: [] } },
      'POST /api/assistant/faq': { status: 201, body: { id: 'f1' } },
    });
    renderApp('/assistant');
    await userEvent.click(await screen.findByRole('button', { name: /Tambah FAQ/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Judul'), 'Lokasi');
    await userEvent.type(within(dialog).getByLabelText(/Kata kunci/), 'alamat, maps');
    await userEvent.type(within(dialog).getByLabelText('Jawaban (acuan isi)'), 'Jl. Contoh 1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        key: 'Lokasi',
        question: null,
        keywords: ['alamat', 'maps'],
        body: 'Jl. Contoh 1',
      }),
    );
  });

  it('supervisor tidak punya akses', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp('/assistant');
    expect(await screen.findByText(/tidak punya akses/i)).toBeInTheDocument();
  });
});
