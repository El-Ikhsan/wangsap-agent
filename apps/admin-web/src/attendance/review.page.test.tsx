import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, meFor, mockApi, renderApp } from '@/testing/render';

const INV_1 = '00000000-0000-4000-8000-0000000001a0';
const INV_2 = '00000000-0000-4000-8000-0000000001b0';

const CONV = '00000000-0000-4000-8000-0000000c0a00';

const item = (id: string, rsvp: string, name: string, msg: string) => ({
  invitation_id: id,
  conversation_id: id === INV_1 ? CONV : null,
  position_code: 'A',
  starts_at: '2026-12-02T02:00:00.000Z',
  rsvp_status: rsvp,
  last_message: msg,
  contact_name: name,
  phone_masked: '+62857****0001',
});

const queue = () => ({
  body: {
    items: [
      item(INV_1, 'declined', 'Rina', 'maaf kemarin salah, saya <script>bisa</script> datang'),
      item(INV_2, 'invited', 'Budi', 'mungkin'),
    ],
  },
});

const card = (name: string) => screen.getByText(name).closest('li') as HTMLElement;

describe('Antrean Review', () => {
  it('pesan kandidat tampil sebagai teks biasa', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), 'GET /api/review': queue() });
    renderApp('/review');
    expect(
      await screen.findByText('maaf kemarin salah, saya <script>bisa</script> datang'),
    ).toBeInTheDocument();
    expect(document.querySelector('blockquote script')).toBeNull();
  });

  it('tombol "Buka chat" menuju percakapan kandidat (hanya bila ada chat)', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), 'GET /api/review': queue() });
    renderApp('/review');
    await screen.findByText('Rina');
    expect(within(card('Rina')).getByRole('link', { name: /Buka chat/ })).toHaveAttribute(
      'href',
      `/conversations/${CONV}`,
    );
    expect(within(card('Budi')).queryByRole('link', { name: /Buka chat/ })).toBeNull();
  });

  it('membalik penolakan wajib alasan; alasan terkirim ke API', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/review': queue(),
      [`POST /api/review/${INV_1}/decision`]: { body: { ok: true } },
    });
    renderApp('/review');
    await screen.findByText('Rina');
    await userEvent.click(within(card('Rina')).getByRole('button', { name: /Konfirmasi hadir/ }));

    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan keputusan' }));
    expect(await within(dialog).findByText(/Alasan wajib diisi/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.type(within(dialog).getByLabelText('Alasan'), 'Sudah ditelepon, jadi datang');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan keputusan' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      to: 'confirmed',
      reason: 'Sudah ditelepon, jadi datang',
    });
  });

  it('transisi normal tanpa dialog; status sama → tombol nonaktif', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/review': queue(),
      [`POST /api/review/${INV_2}/decision`]: { body: { ok: true } },
    });
    renderApp('/review');
    await screen.findByText('Budi');
    expect(within(card('Rina')).getByRole('button', { name: /Menolak/ })).toBeDisabled();
    await userEvent.click(within(card('Budi')).getByRole('button', { name: /Menolak/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ to: 'declined' }),
    );
  });

  it('"Status sudah benar" menyelesaikan review tanpa mengubah status', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/review': queue(),
      [`POST /api/review/${INV_1}/keep`]: { body: { ok: true } },
    });
    renderApp('/review');
    await screen.findByText('Rina');
    await userEvent.click(within(card('Rina')).getByRole('button', { name: /Status sudah benar/ }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith(`/${INV_1}/keep`))).toBe(
        true,
      ),
    );
    expect(calls.some((c) => c.path.endsWith('/decision'))).toBe(false);
  });

  it('optimistic: kartu hilang, lalu kembali + toast bila API gagal', async () => {
    let fail: (() => void) | undefined;
    const gate = new Promise<void>((r) => {
      fail = r;
    });
    mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/review': queue(),
    });
    // Respons keputusan ditahan sampai kartu terbukti hilang, lalu gagal (500).
    const fetchMock = globalThis.fetch as unknown as {
      mockImplementation: (
        fn: (i: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
      ) => void;
      getMockImplementation: () => (i: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    };
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.method === 'POST') {
        await gate;
        return new Response(JSON.stringify(apiError(500, 'internal').body), { status: 500 });
      }
      return base(input, init);
    });

    renderApp('/review');
    await screen.findByText('Budi');
    await userEvent.click(within(card('Budi')).getByRole('button', { name: /Menolak/ }));
    await waitFor(() => expect(screen.queryByText('Budi')).not.toBeInTheDocument());
    fail?.();
    expect(await screen.findByText('Budi')).toBeInTheDocument();
    expect(await screen.findByText(/Gagal menyimpan keputusan/)).toBeInTheDocument();
  });

  it('antrean kosong → status kosong', async () => {
    mockApi({ 'GET /api/auth/me': meFor('admin'), 'GET /api/review': { body: { items: [] } } });
    renderApp('/review');
    expect(await screen.findByText('Antrean kosong')).toBeInTheDocument();
  });
});
