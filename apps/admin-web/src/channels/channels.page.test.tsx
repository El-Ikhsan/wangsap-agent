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
        name: 'Bot A',
        owner_name: 'Rina',
        phone_masked: '+62811****0001',
        status: 'banned',
        last_connected_at: '2026-11-29T01:00:00.000Z',
        last_error: 'logged out',
        in_24h: 3,
        out_24h: 5,
        outbox_failed: 2,
      },
    ],
  },
};

describe('Nomor WhatsApp', () => {
  it('recruiter melihat status tanpa tombol pindah nomor', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), 'GET /api/channels': bots });
    renderApp('/channels');
    expect(await screen.findByText('Bot A')).toBeInTheDocument();
    expect(screen.getByText('Diblokir')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pindah nomor/ })).not.toBeInTheDocument();
  });

  it('admin: pindah nomor dua langkah, lalu instruksi restart & scan QR', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/channels': bots,
      [`POST /api/channels/${BOT}/move-number`]: {
        body: { old_wa_account_id: 'a', new_wa_account_id: 'b' },
      },
    });
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: /Pindah nomor/ }));
    const step1 = await screen.findByRole('dialog');
    expect(step1).toHaveTextContent('dinonaktifkan');
    expect(step1).toHaveTextContent('scan QR');
    await userEvent.click(within(step1).getByRole('button', { name: 'Lanjut' }));

    const step2 = await screen.findByRole('dialog');
    await userEvent.type(within(step2).getByLabelText('Nomor baru'), '081299990000');
    expect(within(step2).getByText('Nomor baru: +6281299990000')).toBeInTheDocument();
    await userEvent.click(within(step2).getByRole('button', { name: /Ya, pindahkan/ }));

    expect(
      await screen.findByText(/Restart wa-gateway lalu scan QR dari terminal/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        phone: '081299990000',
        reason: 'banned',
      }),
    );
  });
});
