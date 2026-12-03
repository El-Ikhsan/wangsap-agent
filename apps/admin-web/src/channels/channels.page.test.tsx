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

const OWNER = '00000000-0000-4000-8000-0000000000a1';
const pendingBots = {
  body: { items: [{ ...bots.body.items[0], status: 'pending_qr', last_error: null }] },
};
const linkPending = {
  status: 'pending_qr',
  phone_masked: '+62812****0000',
  qr: '2@abc,def,ghi',
  qr_updated_at: '2026-12-01T03:00:00.000Z',
  last_connected_at: null,
  last_error: null,
};

describe('Nomor WhatsApp', () => {
  it('recruiter melihat status tanpa tombol pindah nomor', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), 'GET /api/channels': bots });
    renderApp('/channels');
    expect(await screen.findByText('Bot A')).toBeInTheDocument();
    expect(screen.getByText('Diblokir')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pindah nomor/ })).not.toBeInTheDocument();
  });

  it('admin: pindah nomor dua langkah, lalu QR nomor baru tampil di dialog', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/channels': bots,
      [`POST /api/channels/${BOT}/move-number`]: {
        body: { old_wa_account_id: 'a', new_wa_account_id: 'b' },
      },
      [`GET /api/channels/${BOT}/link`]: { body: { link: linkPending } },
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

    expect(await screen.findByAltText(/Kode QR untuk menautkan nomor/)).toBeInTheDocument();
    expect(screen.queryByText(/terminal/i)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        phone: '081299990000',
        reason: 'banned',
      }),
    );
  });

  it('pemilik bot (recruiter) bisa scan QR; supervisor tidak melihat tombolnya', async () => {
    mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': pendingBots,
      [`GET /api/channels/${BOT}/link`]: { body: { link: linkPending } },
    });
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: /Scan QR/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByAltText(/Kode QR/)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Perangkat tertaut');
  });

  it('supervisor tidak bisa scan QR maupun menambah bot', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor'), 'GET /api/channels': pendingBots });
    renderApp('/channels');
    expect(await screen.findByText('Bot A')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Scan QR/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah bot/ })).not.toBeInTheDocument();
  });

  it('admin menambah bot → dialog QR terbuka → "terhubung" setelah scan', async () => {
    let linked = false;
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/channels': { body: { items: [] } },
      'GET /api/users': {
        body: {
          items: [
            {
              id: OWNER,
              name: 'Rina',
              email: 'rina@x.test',
              role: 'recruiter',
              has_password: true,
              created_at: '2026-11-01T00:00:00.000Z',
            },
          ],
        },
      },
      'POST /api/channels': { status: 201, body: { bot_id: BOT } },
      [`GET /api/channels/${BOT}/link`]: () => ({
        body: { link: linked ? { ...linkPending, status: 'active', qr: null } : linkPending },
      }),
    });
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: /Tambah bot/ }));
    const form = await screen.findByRole('dialog');
    await userEvent.type(within(form).getByLabelText('Nama bot'), 'Bot Rina');
    await userEvent.click(within(form).getByLabelText('Pemilik (recruiter)'));
    await userEvent.click(await screen.findByRole('option', { name: /Rina/ }));
    await userEvent.type(within(form).getByLabelText('Nomor WhatsApp bot'), '081299990000');
    await userEvent.click(within(form).getByRole('button', { name: /Simpan & scan QR/ }));

    expect(await screen.findByAltText(/Kode QR/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'Bot Rina',
      owner_id: OWNER,
      phone: '081299990000',
    });
    linked = true;
    expect(await screen.findByText(/sudah terhubung/, {}, { timeout: 4000 })).toBeInTheDocument();
  });
});
