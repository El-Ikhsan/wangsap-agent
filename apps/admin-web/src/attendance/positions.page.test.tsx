import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const DETAILS = {
  placement: 'Surabaya',
  salary: null,
  requirements: null,
  working_hours: null,
  benefits: null,
  job_description: null,
  notes: null,
};

const handlers = () => ({
  'GET /api/auth/me': meFor('admin'),
  'GET /api/channels': { body: { items: [] } },
  'GET /api/slots': { body: { items: [] } },
  'GET /api/recap': { body: { items: [] } },
  'GET /api/recap/details': { body: { items: [] } },
  'GET /api/positions': {
    body: { items: [{ code: 'BB', title: 'Bell Boy', is_open: true, details: DETAILS }] },
  },
  'PUT /api/positions': {
    body: { code: 'BB', title: 'Bell Boy', is_open: false, details: DETAILS },
  },
});

const PERIOD = '?date_from=2030-01-01&date_to=2030-01-07';

describe('Daftar lowongan', () => {
  it('angka per lowongan dari rekap & slot pada periode; nama membuka halaman lowongan', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'GET /api/recap': {
        body: {
          items: [
            {
              interview_date: '2030-01-02',
              position_code: 'BB',
              rsvp_status: 'confirmed',
              attendance_status: 'attended',
              count: 2,
            },
            {
              interview_date: '2030-01-02',
              position_code: 'BB',
              rsvp_status: 'invited',
              attendance_status: null,
              count: 3,
            },
          ],
        },
      },
      'GET /api/slots': {
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000005101',
              position_code: 'BB',
              starts_at: '2030-01-02T02:00:00.000Z',
              location: null,
              invitation_counts: {
                invited: 3,
                confirmed: 2,
                declined: 0,
                reschedule_requested: 0,
                no_response: 0,
              },
            },
          ],
        },
      },
    });
    renderApp(`/positions${PERIOD}`);
    const table = await screen.findByRole('table', { name: 'Daftar lowongan' });
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    await waitFor(() =>
      expect(
        within(row)
          .getAllByRole('cell')
          .map((c) => c.textContent),
      ).toEqual(['Bell Boy', 'Dibuka', '1', '5', '2', '3', '0', '2', '']),
    );
    expect(within(row).getByRole('link', { name: 'Bell Boy' })).toHaveAttribute(
      'href',
      `/positions/BB${PERIOD}`,
    );
    const recap = calls.find((c) => c.path === '/api/recap');
    expect(new URLSearchParams(recap?.search).get('date_from')).toBe('2030-01-01');
  });

  it('lowongan baru cukup judul (kode dibuat server) → langsung ke halaman lowongan', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'PUT /api/positions': {
        body: {
          code: 'CLEANING-SERVICE',
          title: 'Cleaning Service',
          is_open: true,
          details: DETAILS,
        },
      },
    });
    const { router } = renderApp('/positions');
    await userEvent.click(await screen.findByRole('button', { name: /Buat lowongan/ }));
    const form = await screen.findByRole('form', { name: 'Form lowongan' });
    await userEvent.click(within(form).getByRole('button', { name: 'Simpan lowongan' }));
    expect(await within(form).findByText('Judul wajib diisi')).toBeInTheDocument();
    expect(within(form).queryByLabelText('Kode')).not.toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText('Judul posisi'), 'Cleaning Service');
    await userEvent.click(within(form).getByRole('button', { name: 'Simpan lowongan' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({
        title: 'Cleaning Service',
        is_open: true,
        details: { placement: null, salary: null },
      }),
    );
    expect(calls.find((c) => c.method === 'PUT')?.body).not.toHaveProperty('code');
    await waitFor(() => expect(router.state.location.pathname).toBe('/positions/CLEANING-SERVICE'));
  });

  it('menu ⋮ baris → Undang kandidat: pilih slot mendatang lowongan itu, lalu kirim', async () => {
    const SLOT = '00000000-0000-4000-8000-000000005101';
    const { calls } = mockApi({
      ...handlers(),
      'GET /api/channels': {
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-00000000b0a0',
              name: 'Bot A',
              owner_name: 'Rina',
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
      'GET /api/slots': {
        body: {
          items: [
            {
              id: SLOT,
              position_code: 'BB',
              starts_at: '2099-01-02T02:00:00.000Z',
              location: 'Lobby hotel',
              invitation_counts: {
                invited: 0,
                confirmed: 0,
                declined: 0,
                reschedule_requested: 0,
                no_response: 0,
              },
            },
          ],
        },
      },
      'POST /api/invitations/batch': {
        body: { items: [{ phone: '+6281234567890', status: 'invited' }] },
      },
    });
    renderApp('/positions');
    await userEvent.click(await screen.findByRole('button', { name: 'Aksi lowongan Bell Boy' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Undang kandidat/ }));
    const form = await screen.findByRole('form', { name: 'Undang kandidat' });
    // Satu-satunya slot mendatang langsung terpilih.
    expect(within(form).getByLabelText('Slot interview')).toHaveTextContent(/Lobby hotel/);
    // Satu-satunya bot langsung terpilih.
    await waitFor(() =>
      expect(within(form).getByLabelText('Bot pengirim')).toHaveTextContent('Bot A'),
    );
    await userEvent.type(within(form).getByLabelText('Nomor kandidat'), '081234567890{Enter}');
    await userEvent.click(within(form).getByRole('button', { name: 'Undang' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
        slot_id: SLOT,
        recipients: [{ phone: '+6281234567890' }],
      }),
    );
    const slotsCall = calls.findLast((c) => c.path === '/api/slots');
    expect(new URLSearchParams(slotsCall?.search).get('position')).toBe('BB');
  }, 20_000);

  it('Undang kandidat tanpa slot mendatang → arahkan ke Buat slot', async () => {
    mockApi(handlers());
    renderApp('/positions/BB');
    await userEvent.click(await screen.findByRole('button', { name: /Undang kandidat/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Belum ada slot mendatang')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: /Buat slot/ }));
    expect(
      await screen.findByRole('heading', { name: /Buat slot interview · Bell Boy/ }),
    ).toBeInTheDocument();
  });

  it('recruiter: tanpa tombol buat lowongan', async () => {
    mockApi({ ...handlers(), 'GET /api/auth/me': meFor('recruiter') });
    renderApp('/positions');
    expect(await screen.findByRole('link', { name: 'Bell Boy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buat lowongan/ })).not.toBeInTheDocument();
  });

  it('filter status & cari', async () => {
    mockApi({
      ...handlers(),
      'GET /api/positions': {
        body: {
          items: [
            { code: 'BB', title: 'Bell Boy', is_open: true, details: DETAILS },
            { code: 'CS', title: 'Cleaning Service', is_open: false, details: DETAILS },
          ],
        },
      },
    });
    renderApp('/positions');
    const table = await screen.findByRole('table', { name: 'Daftar lowongan' });
    await userEvent.click(screen.getByLabelText('Status'));
    await userEvent.click(await screen.findByRole('option', { name: 'Ditutup' }));
    expect(within(table).queryByText('Bell Boy')).not.toBeInTheDocument();
    expect(within(table).getByText('Cleaning Service')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Cari'), 'bell');
    expect(
      await within(table).findByText('Tidak ada lowongan yang cocok dengan filter.'),
    ).toBeInTheDocument();
  }, 20_000);

  it('URL lama /recap & /slots dialihkan ke Lowongan', async () => {
    mockApi(handlers());
    const { router } = renderApp('/recap?date_from=2030-01-01');
    await waitFor(() => expect(router.state.location.pathname).toBe('/positions'));
  });
});

describe('Ubah lowongan (dari halaman lowongan)', () => {
  it('detail opsional: kolom kosong dikirim null, isian dipertahankan, status bisa ditutup', async () => {
    const { calls } = mockApi(handlers());
    renderApp('/positions/BB?tab=info');
    expect(await screen.findByText('Surabaya', { selector: 'dd' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Ubah/ }));
    const form = await screen.findByRole('form', { name: 'Form lowongan' });
    await userEvent.type(within(form).getByLabelText('Gaji (opsional)'), 'Rp185.000 per hari');
    await userEvent.click(within(form).getByRole('switch'));
    await userEvent.click(within(form).getByRole('button', { name: 'Simpan lowongan' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      code: 'BB',
      title: 'Bell Boy',
      is_open: false,
      details: { ...DETAILS, salary: 'Rp185.000 per hari' },
    });
  });
});
