import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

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
const numbers = () => within(form()).getByLabelText('Nomor kandidat');
const chips = () =>
  within(within(form()).getByRole('list', { name: 'Nomor tujuan' }))
    .queryAllByRole('listitem')
    .map((li) => li.textContent);

describe('Undang banyak nomor', () => {
  it('bot satu-satunya terpilih otomatis; koma → chip; nomor salah tetap di kolom', async () => {
    const { calls } = mockApi(handlers());
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await waitFor(() =>
      expect(within(form()).getByLabelText('Bot pengirim')).toHaveTextContent('Bot A'),
    );

    await userEvent.type(numbers(), '0857-1234-5678, 12ab, 0812 0000 0001,');
    expect(chips()).toEqual(['+6285712345678', '+6281200000001']);
    expect(within(form()).getByRole('alert')).toHaveTextContent('Nomor tidak valid: 12ab');
    expect(numbers()).toHaveValue('12ab, ');

    // Satu nomor tanpa koma: Enter langsung memasukkannya (bukan mengirim form).
    await userEvent.clear(numbers());
    await userEvent.type(numbers(), '081300000002{Enter}');
    expect(chips()).toHaveLength(3);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.click(within(form()).getByRole('button', { name: 'Hapus +6285712345678' }));
    expect(chips()).toEqual(['+6281200000001', '+6281300000002']);
    // Backspace di kolom kosong menghapus chip terakhir.
    await userEvent.type(numbers(), '{Backspace}');
    expect(chips()).toEqual(['+6281200000001']);
  });

  it('pilih dari chat WhatsApp bot (centang = masuk daftar, dengan nama)', async () => {
    mockApi({
      ...handlers(),
      'GET /api/conversations': {
        body: {
          items: [
            { bot_id: BOT, phone: '+6285700000001', contact_name: 'Rina', contact_username: null },
            { bot_id: BOT, phone: null, contact_name: 'Hanya LID', contact_username: null },
            {
              bot_id: 'bot-lain',
              phone: '+6285700000009',
              contact_name: 'Bot lain',
              contact_username: null,
            },
          ],
        },
      },
    });
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await userEvent.click(within(form()).getByRole('button', { name: /Pilih dari chat/ }));
    const list = await screen.findByRole('list', { name: 'Chat WhatsApp' });
    await within(list).findByText('Rina');
    expect(within(list).queryByText('Hanya LID')).not.toBeInTheDocument();
    expect(within(list).queryByText('Bot lain')).not.toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: /Rina/ }));
    expect(within(list).getByRole('button', { name: /Rina/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(chips()).toEqual(['+6285700000001· Rina']);
  });

  it('kosong → pesan di form tanpa request; kirim → hasil per nomor, yang gagal tetap', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'POST /api/invitations/batch': {
        body: {
          items: [
            { phone: '+6285712345678', status: 'invited' },
            { phone: '+6281200000001', status: 'already_invited' },
            { phone: '+6281300000002', status: 'failed' },
          ],
        },
      },
    });
    renderApp(`/slots/${SLOT}`);
    await screen.findByText('Belum ada kandidat diundang');
    await userEvent.click(within(form()).getByRole('button', { name: /^Undang/ }));
    expect(await within(form()).findByText('Tambahkan minimal satu nomor')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.type(numbers(), '085712345678,081200000001,081300000002,');
    await userEvent.click(within(form()).getByRole('button', { name: 'Undang 3 nomor' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        slot_id: SLOT,
        bot_id: BOT,
        recipients: [
          { phone: '+6285712345678' },
          { phone: '+6281200000001' },
          { phone: '+6281300000002' },
        ],
      }),
    );
    expect(
      await screen.findByText(
        '1 undangan masuk antrean pengiriman · 1 sudah pernah diundang ke slot ini · 1 gagal',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(chips()).toEqual(['+6281300000002']));
  });
});
