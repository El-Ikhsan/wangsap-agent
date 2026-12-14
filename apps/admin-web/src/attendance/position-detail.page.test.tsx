import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const DETAILS = {
  placement: null,
  salary: null,
  requirements: null,
  working_hours: null,
  benefits: null,
  job_description: null,
  notes: null,
};
const SLOT_ID = '00000000-0000-4000-8000-000000005108';

const counts = (o: Partial<Record<string, number>> = {}) => ({
  invited: 0,
  confirmed: 0,
  declined: 0,
  reschedule_requested: 0,
  no_response: 0,
  ...o,
});

const handlers = (role: 'admin' | 'recruiter' | 'supervisor' = 'recruiter') => ({
  'GET /api/auth/me': meFor(role),
  'GET /api/channels': { body: { items: [] } },
  'GET /api/positions': {
    body: {
      items: [
        { code: 'BB', title: 'Concierge / Bell Boy', is_open: true, details: DETAILS },
        { code: 'OLD', title: 'Lowongan Lama', is_open: false, details: DETAILS },
      ],
    },
  },
  'GET /api/slots': { body: { items: [] } },
  'GET /api/recap': { body: { items: [] } },
  'GET /api/recap/details': { body: { items: [] } },
});

/** Pilih jam lewat popup TimePicker. */
async function pickTime(label: string, hh: string, mm: string) {
  await userEvent.click(screen.getByLabelText(label));
  await userEvent.click(
    within(await screen.findByRole('list', { name: 'Jam' })).getByRole('button', { name: hh }),
  );
  await userEvent.click(
    within(screen.getByRole('list', { name: 'Menit' })).getByRole('button', { name: mm }),
  );
}

describe('Halaman lowongan: buat slot → undang', () => {
  it('belum ada slot → langkah 2 aktif; buat slot (jam WIB) lalu langsung ke halaman slot', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'POST /api/slots': { status: 201, body: { id: SLOT_ID } },
      'GET /api/slots/invitation-template': {
        body: { template: 'Posisi *{{posisi}}* {{hari_tanggal}}\nTempat : [alamat lengkap]' },
      },
      [`GET /api/slots/${SLOT_ID}/invitations`]: {
        body: {
          slot: {
            id: SLOT_ID,
            position_code: 'BB',
            starts_at: '2030-01-15T03:30:00.000Z',
            location: 'Lobby hotel',
          },
          items: [],
        },
      },
    });
    const { router } = renderApp('/positions/BB');
    expect(
      await screen.findByRole('heading', { name: 'Concierge / Bell Boy' }),
    ).toBeInTheDocument();
    const steps = await screen.findByRole('list', { name: 'Langkah' });
    expect(within(steps).getByText('Buat slot interview').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    // Slot hanya diminta untuk posisi ini.
    const slotsCall = calls.find((c) => c.path === '/api/slots');
    expect(new URLSearchParams(slotsCall?.search).get('position')).toBe('BB');

    await userEvent.click(screen.getByRole('button', { name: /Buat slot/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByLabelText('Tanggal'));
    await userEvent.click(await screen.findByRole('button', { name: /bulan berikutnya|next/i }));
    const day = (await screen.findAllByRole('gridcell', { name: /15/ }))[0] as HTMLElement;
    await userEvent.click(within(day).getByRole('button'));
    await pickTime('Jam (WIB)', '10', '30');
    expect(within(dialog).getByLabelText('Jam (WIB)')).toHaveTextContent('10.30');
    // Satu kolom pesan, terisi dari template; penanda alamat wajib diganti dulu.
    const text = within(dialog).getByLabelText('Pesan undangan') as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toContain('Tempat : [alamat lengkap]'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan slot' }));
    expect(await within(dialog).findByText('Ganti [alamat lengkap] dulu')).toBeInTheDocument();
    await userEvent.clear(text);
    await userEvent.type(text, 'Posisi *{{{{posisi}}* di Lobby hotel https://maps.app.goo.gl/abc');
    await userEvent.click(within(dialog).getByText('Pratinjau pesan'));
    expect(
      within(dialog).getByText(/Posisi \*Concierge \/ Bell Boy\* di Lobby hotel/),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan slot' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const body = calls.find((c) => c.method === 'POST')?.body as Record<string, string>;
    expect(body.position_code).toBe('BB');
    expect(body.invitation_text).toBe(
      'Posisi *{{posisi}}* di Lobby hotel https://maps.app.goo.gl/abc',
    );
    expect(body.starts_at).toMatch(/^\d{4}-\d{2}-15T10:30:00\+07:00$/);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/slots/${SLOT_ID}`));
    expect(await screen.findByRole('form', { name: 'Undang kandidat' })).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Jejak navigasi' });
    expect(within(crumbs).getByRole('link', { name: 'Concierge / Bell Boy' })).toHaveAttribute(
      'href',
      '/positions/BB',
    );
  }, 20_000);

  it('lowongan ditutup → tombol Buat slot nonaktif', async () => {
    mockApi(handlers());
    renderApp('/positions/OLD');
    expect(await screen.findByRole('button', { name: /Buat slot/ })).toBeDisabled();
    expect(screen.getByText(/slot baru tidak bisa dibuat/)).toBeInTheDocument();
  });

  it('ringkasan angka & tabel slot; klik jadwal → halaman slot', async () => {
    mockApi({
      ...handlers(),
      'GET /api/recap': {
        body: {
          items: [
            {
              interview_date: '2030-01-02',
              position_code: 'BB',
              rsvp_status: 'confirmed',
              attendance_status: null,
              count: 3,
            },
            {
              interview_date: '2030-01-02',
              position_code: 'BB',
              rsvp_status: 'invited',
              attendance_status: null,
              count: 2,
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
              location: 'Lobby hotel',
              invitation_counts: counts({ invited: 2, confirmed: 1 }),
            },
            {
              id: '00000000-0000-4000-8000-000000005102',
              position_code: 'BB',
              starts_at: '2030-01-03T02:00:00.000Z',
              location: 'Gudang 1',
              invitation_counts: counts({ confirmed: 2 }),
            },
            {
              // Semua kandidatnya sudah dipindah jadwal → disembunyikan.
              id: '00000000-0000-4000-8000-000000005103',
              position_code: 'BB',
              starts_at: '2030-01-04T02:00:00.000Z',
              location: 'Gudang 1',
              invitation_counts: counts({ rescheduled: 1 }),
            },
          ],
        },
      },
    });
    renderApp('/positions/BB');
    const strip = await screen.findByLabelText('Ringkasan lowongan');
    await waitFor(() =>
      expect(within(strip).getByText('Diundang').nextSibling).toHaveTextContent('5'),
    );
    expect(within(strip).getByText('Belum jawab').nextSibling).toHaveTextContent('2');
    // Semua langkah selesai → panduan disembunyikan.
    expect(screen.queryByRole('list', { name: 'Langkah' })).not.toBeInTheDocument();

    const table = await screen.findByRole('table', { name: 'Daftar slot' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(/1 slot lama disembunyikan/)).toBeInTheDocument();
    expect(within(table).getAllByRole('link')[0]).toHaveAttribute(
      'href',
      '/slots/00000000-0000-4000-8000-000000005101',
    );
    await userEvent.click(screen.getByLabelText('Undangan'));
    await userEvent.click(await screen.findByRole('option', { name: 'Ada yang belum jawab' }));
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getAllByRole('link')[0]).toHaveAttribute(
      'href',
      '/slots/00000000-0000-4000-8000-000000005101',
    );
  }, 20_000);

  it('tab Kandidat: detail rekap posisi ini; tab tersimpan di URL', async () => {
    const { calls } = mockApi({
      ...handlers(),
      'GET /api/recap/details': {
        body: {
          items: [
            {
              contact_name: '<b>Rina</b>',
              phone: '+62857000000001',
              position_code: 'BB',
              starts_at: '2030-01-02T02:00:00.000Z',
              rsvp_status: 'confirmed',
              attendance_status: null,
              needs_review: true,
            },
          ],
        },
      },
    });
    const { router } = renderApp('/positions/BB?date_from=2030-01-01&date_to=2030-01-05');
    await userEvent.click(await screen.findByRole('tab', { name: 'Kandidat' }));
    const table = await screen.findByRole('table', { name: 'Daftar kandidat' });
    // Nama tampil sebagai teks (bukan HTML).
    expect(within(table).getByText('<b>Rina</b>')).toBeInTheDocument();
    expect(within(table).getByText('Perlu dicek')).toBeInTheDocument();
    const q = new URLSearchParams(calls.findLast((c) => c.path === '/api/recap/details')?.search);
    expect(q.get('position')).toBe('BB');
    expect(q.get('date_from')).toBe('2030-01-01');
    expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('candidates');
  });

  it('supervisor: hanya Kandidat & Info, tanpa buat slot; export CSV mengikuti posisi', async () => {
    const { calls } = mockApi(handlers('supervisor'));
    renderApp('/positions/BB');
    const tabs = await screen.findByRole('tablist', { name: 'Bagian lowongan' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Kandidat', 'Info lowongan']);
    expect(screen.queryByRole('button', { name: /Buat slot/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Export CSV/ }).getAttribute('href')).toContain(
      'position=BB',
    );
    expect(calls.some((c) => c.path === '/api/slots')).toBe(false);
  });

  it('lowongan tidak dikenal → pesan tidak ditemukan', async () => {
    mockApi(handlers());
    renderApp('/positions/XX');
    expect(await screen.findByText('Lowongan tidak ditemukan')).toBeInTheDocument();
  });
});
