import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, meFor, mockApi, renderApp } from '@/testing/render';

const SLOT = '00000000-0000-4000-8000-000000005107';
const BOT = '00000000-0000-4000-8000-00000000b0a0';

const handlers = () => ({
  'GET /api/auth/me': meFor('recruiter'),
  [`GET /api/slots/${SLOT}/invitations`]: {
    body: {
      slot: {
        id: SLOT,
        position_code: 'A',
        starts_at: '2030-01-02T02:00:00.000Z',
        location: 'Gudang',
      },
      items: [],
    },
  },
  'GET /api/channels': {
    body: {
      items: [
        {
          id: BOT,
          name: 'Bot A',
          owner_name: 'R',
          phone_masked: '+62811****0001',
          status: 'active',
          last_connected_at: null,
          last_error: null,
          in_24h: 0,
          out_24h: 0,
          outbox_failed: 0,
        },
      ],
    },
  },
});

const form = () => screen.getByRole('form', { name: 'Undang kandidat' });

async function chooseBot() {
  await userEvent.click(within(form()).getByLabelText('Bot pengirim'));
  await userEvent.click(await screen.findByRole('option', { name: /Bot A/ }));
}

describe('Undang kandidat', () => {
  it('nomor tidak valid → pesan di form, tanpa request', async () => {
    const { calls } = mockApi(handlers());
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await chooseBot();
    await userEvent.type(within(form()).getByLabelText('Nomor HP kandidat'), '12ab');
    await userEvent.click(within(form()).getByRole('button', { name: /Undang/ }));
    expect(await within(form()).findByText(/Nomor HP tidak valid/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('menampilkan hasil normalisasi sebelum kirim; sukses → toast antrean', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'POST /api/invitations': { status: 201, body: { invitation_id: 'x' } },
    });
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await chooseBot();
    await userEvent.type(within(form()).getByLabelText('Nomor HP kandidat'), '0857-1234-5678');
    expect(within(form()).getByText('Akan dikirim ke +6285712345678')).toBeInTheDocument();
    await userEvent.type(within(form()).getByLabelText('Nama (opsional)'), 'Rina');
    await userEvent.click(within(form()).getByRole('button', { name: /Undang/ }));
    expect(await screen.findByText('Undangan masuk antrean pengiriman')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      bot_id: BOT,
      phone: '0857-1234-5678',
      name: 'Rina',
      slot_id: SLOT,
    });
  });

  it('error validasi server ditampilkan di field', async () => {
    mockApi({
      ...handlers(),
      'POST /api/invitations': {
        status: 400,
        body: {
          error: {
            code: 'validation',
            message: 'input tidak valid',
            details: [{ field: 'phone', message: 'nomor ditolak server' }],
          },
        },
      },
    });
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await chooseBot();
    await userEvent.type(within(form()).getByLabelText('Nomor HP kandidat'), '081234567890');
    await userEvent.click(within(form()).getByRole('button', { name: /Undang/ }));
    expect(await within(form()).findByText('nomor ditolak server')).toBeInTheDocument();
  });

  it('409 → kandidat sudah diundang', async () => {
    mockApi({ ...handlers(), 'POST /api/invitations': apiError(409, 'conflict') });
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await chooseBot();
    await userEvent.type(within(form()).getByLabelText('Nomor HP kandidat'), '081234567890');
    await userEvent.click(within(form()).getByRole('button', { name: /Undang/ }));
    await waitFor(() =>
      expect(
        within(form()).getByText('Kandidat ini sudah diundang ke slot ini'),
      ).toBeInTheDocument(),
    );
  });
});
