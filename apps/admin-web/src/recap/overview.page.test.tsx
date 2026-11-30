import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';
import { groupDay } from './overview.page';

describe('Ringkasan', () => {
  it('mengelompokkan status: Belum membalas = invited + no_response', () => {
    const rows = [
      {
        interview_date: 'd',
        position_code: 'A',
        rsvp_status: 'invited',
        attendance_status: null,
        count: 2,
      },
      {
        interview_date: 'd',
        position_code: 'B',
        rsvp_status: 'no_response',
        attendance_status: null,
        count: 1,
      },
      {
        interview_date: 'd',
        position_code: 'A',
        rsvp_status: 'confirmed',
        attendance_status: 'attended',
        count: 4,
      },
      {
        interview_date: 'x',
        position_code: 'A',
        rsvp_status: 'confirmed',
        attendance_status: null,
        count: 9,
      },
    ];
    expect(groupDay(rows, 'd').map((g) => [g.label, g.count])).toEqual([
      ['Hadir/Konfirmasi', 4],
      ['Menolak', 0],
      ['Minta jadwal ulang', 0],
      ['Belum membalas', 3],
    ]);
  });

  it('supervisor: tanpa kartu review (tidak punya izin), status nomor tampil', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('supervisor'),
      'GET /api/recap': { body: { items: [] } },
      'GET /api/channels/health': {
        body: {
          items: [
            {
              bot: 'A',
              status: 'active',
              last_connected_at: null,
              last_error: null,
              in_24h: 0,
              out_24h: 0,
              outbox_failed: 0,
            },
            {
              bot: 'B',
              status: 'pending_qr',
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
    renderApp('/');
    expect(await screen.findByText('Perlu perhatian')).toBeInTheDocument();
    expect(screen.getByText('1 dari 2 nomor aktif')).toBeInTheDocument();
    expect(screen.queryByText('Antrean review')).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/api/review')).toBe(false);
  });
});
