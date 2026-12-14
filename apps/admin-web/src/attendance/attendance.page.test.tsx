import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';
import { matchesSearch } from './attendance.page';

const SLOT = '00000000-0000-4000-8000-000000005107';
const INV = '00000000-0000-4000-8000-0000000001a0';

const detail = (startsAt: Date) => ({
  [`GET /api/slots/${SLOT}/invitations`]: {
    body: {
      slot: { id: SLOT, position_code: 'A', starts_at: startsAt.toISOString(), location: null },
      items: [
        {
          invitation_id: INV,
          bot_id: 'b',
          bot_name: 'Bot A',
          contact_name: 'Rina',
          phone: '+62857000000001',
          rsvp_status: 'confirmed',
          attendance_status: null,
          needs_review: false,
        },
        {
          invitation_id: '00000000-0000-4000-8000-0000000001b0',
          bot_id: 'b',
          bot_name: 'Bot A',
          contact_name: 'Budi',
          phone: '+62812000004321',
          rsvp_status: 'invited',
          attendance_status: null,
          needs_review: false,
        },
        {
          // Sudah dipindah jadwal → tidak tampil di daftar kehadiran.
          invitation_id: '00000000-0000-4000-8000-0000000001c0',
          bot_id: 'b',
          bot_name: 'Bot A',
          contact_name: 'Sari Pindah',
          phone: '+62812000009999',
          rsvp_status: 'rescheduled',
          attendance_status: null,
          needs_review: false,
        },
      ],
    },
  },
});

describe('Kehadiran hari-H', () => {
  it('sebelum jadwal: tombol nonaktif + info jam mulai', async () => {
    const start = new Date(Date.now() + 3 * 3600_000);
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), ...detail(start) });
    renderApp(`/slots/${SLOT}/attendance`);
    expect(await screen.findByText(/Bisa diisi mulai pukul/)).toBeInTheDocument();
    for (const b of screen.getAllByRole('button', { name: /Hadir|Tidak datang/ })) {
      expect(b).toBeDisabled();
    }
  });

  it('saat/sesudah jadwal: tombol aktif, kirim status', async () => {
    const start = new Date(Date.now() - 60_000);
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      ...detail(start),
      [`POST /api/invitations/${INV}/attendance`]: { body: { ok: true } },
    });
    renderApp(`/slots/${SLOT}/attendance`);
    const rina = (await screen.findByText('Rina')).closest('li') as HTMLElement;
    expect(screen.queryByText(/Bisa diisi mulai pukul/)).not.toBeInTheDocument();
    expect(screen.queryByText('Sari Pindah')).not.toBeInTheDocument();
    expect(screen.getByText(/0\/2 tercatat/)).toBeInTheDocument();
    await userEvent.click(within(rina).getByRole('button', { name: /Hadir/ }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ status: 'attended' }),
    );
  });

  it('pencarian nama / 4 digit terakhir', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter'), ...detail(new Date()) });
    renderApp(`/slots/${SLOT}/attendance`);
    await screen.findByText('Rina');
    await userEvent.type(screen.getByLabelText(/Cari nama/), '4321');
    expect(screen.queryByText('Rina')).not.toBeInTheDocument();
    expect(screen.getByText('Budi')).toBeInTheDocument();
    expect(matchesSearch({ contact_name: 'Rina Wati', phone: 'x0001' }, 'wati')).toBe(true);
  });

  it('supervisor tidak boleh membuka halaman kehadiran', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp(`/slots/${SLOT}/attendance`);
    expect(await screen.findByRole('heading', { name: /403/ })).toBeInTheDocument();
  });
});
