import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const BOT_A = '00000000-0000-4000-8000-00000000b0a0';

const handlers = (role: 'admin' | 'recruiter' = 'admin') => ({
  'GET /api/auth/me': meFor(role),
  'GET /api/positions': {
    body: {
      items: [
        { code: 'A', title: 'Staff Gudang' },
        { code: 'B', title: 'Admin' },
      ],
    },
  },
  'GET /api/channels': {
    body: {
      items: [
        {
          id: BOT_A,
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
  'GET /api/recap': {
    body: {
      items: [
        {
          interview_date: '2026-12-02',
          position_code: 'A',
          rsvp_status: 'confirmed',
          attendance_status: null,
          count: 3,
        },
        {
          interview_date: '2026-12-02',
          position_code: 'A',
          rsvp_status: 'declined',
          attendance_status: null,
          count: 1,
        },
      ],
    },
  },
  'GET /api/recap/details': {
    body: {
      items: [
        {
          contact_name: '<b>Rina</b>',
          phone_masked: '+62857****0001',
          position_code: 'A',
          starts_at: '2026-12-02T02:00:00.000Z',
          rsvp_status: 'confirmed',
          attendance_status: null,
          needs_review: true,
        },
      ],
    },
  },
});

const lastQuery = (calls: { path: string; search: string }[], path: string) =>
  new URLSearchParams(calls.filter((c) => c.path === path).at(-1)?.search ?? '');

describe('Rekap', () => {
  it('filter dari URL dipakai untuk request; perubahan filter ditulis ke URL', async () => {
    const { calls } = mockApi(handlers());
    const { router } = renderApp('/recap?date_from=2026-12-01&date_to=2026-12-05&position=A');
    await screen.findByRole('heading', { name: 'Ringkasan' });
    await waitFor(() => expect(lastQuery(calls, '/api/recap').get('position')).toBe('A'));
    expect(lastQuery(calls, '/api/recap').get('date_from')).toBe('2026-12-01');
    expect(lastQuery(calls, '/api/recap/details').get('date_to')).toBe('2026-12-05');

    await userEvent.click(screen.getByLabelText('Bot'));
    await userEvent.click(await screen.findByRole('option', { name: 'Bot A' }));

    await waitFor(() =>
      expect(new URLSearchParams(router.state.location.search).get('bot_id')).toBe(BOT_A),
    );
    const sp = new URLSearchParams(router.state.location.search);
    expect(sp.get('position')).toBe('A');
    expect(sp.get('date_from')).toBe('2026-12-01');
    await waitFor(() => expect(lastQuery(calls, '/api/recap').get('bot_id')).toBe(BOT_A));
    // Link export mengikuti filter aktif.
    const href = screen.getByRole('link', { name: /Export CSV/ }).getAttribute('href') ?? '';
    expect(href).toContain('/api/recap/export.csv?');
    expect(href).toContain(`bot_id=${BOT_A}`);
  });

  it('tanpa filter di URL → default hari ini s/d +7 hari', async () => {
    const { calls } = mockApi(handlers());
    renderApp('/recap');
    await waitFor(() => expect(lastQuery(calls, '/api/recap').get('date_from')).toBeTruthy());
    const q = lastQuery(calls, '/api/recap');
    const from = new Date(`${q.get('date_from')}T00:00:00Z`).getTime();
    const to = new Date(`${q.get('date_to')}T00:00:00Z`).getTime();
    expect((to - from) / 86_400_000).toBe(7);
  });

  it('tabel ringkasan & detail; nama dirender sebagai teks; export hanya untuk export:all', async () => {
    mockApi(handlers('recruiter'));
    renderApp('/recap?date_from=2026-12-01&date_to=2026-12-05');
    const table = await screen.findByRole('table', { name: 'Daftar kandidat' });
    expect(within(table).getByText('<b>Rina</b>')).toBeInTheDocument();
    expect(within(table).getByText('Perlu dicek')).toBeInTheDocument();
    const summary = screen.getByRole('table', { name: 'Ringkasan per tanggal dan posisi' });
    expect(within(summary).getByText('4')).toBeInTheDocument(); // total 3 + 1
    expect(screen.queryByRole('link', { name: /Export CSV/ })).not.toBeInTheDocument();
  });

  it('data kosong → status kosong yang jelas', async () => {
    mockApi({
      ...handlers(),
      'GET /api/recap': { body: { items: [] } },
      'GET /api/recap/details': { body: { items: [] } },
    });
    renderApp('/recap');
    expect(await screen.findByText('Tidak ada interview pada rentang ini')).toBeInTheDocument();
  });
});
