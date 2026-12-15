import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, meFor, mockApi, renderApp } from '@/testing/render';

const BOT = '00000000-0000-4000-8000-00000000b0a0';
const bots = {
  body: {
    items: [
      {
        id: BOT,
        name: 'Bot Rina',
        owner_id: 'r1',
        owner_name: 'Rina',
        phone: '+62812000000001',
        status: 'active',
        last_connected_at: null,
        last_error: null,
        in_24h: 0,
        out_24h: 0,
        outbox_failed: 0,
      },
    ],
  },
};
const profile = {
  enabled: false,
  sender_name: 'Tim Rekrutmen',
  company: '',
  style: 'Sopan',
  work_days: [1, 2, 3, 4, 5],
  work_start: '08:00',
  work_end: '17:00',
  holding_in_hours: 'Saya cek dulu ya Kak.',
  holding_off_hours: 'Di luar jam kerja, {{hari_kerja_berikutnya}} saya cek ya Kak.',
};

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

describe('Asisten', () => {
  it('recruiter langsung mengatur botnya: profil default global, simpan jam kerja & nyalakan', async () => {
    let enabled = false;
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': () => ({
        body: { profile: { ...profile, enabled }, source: 'global', bot_overrides: 0 },
      }),
      'PUT /api/assistant/profile': (c) => ({ body: c.body }),
      'PUT /api/assistant/enabled': () => {
        enabled = true;
        return { body: { enabled: true, bots_updated: 0 } };
      },
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    expect(await screen.findByText('Memakai default global')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Pilih bot' })).not.toBeInTheDocument();
    expect(screen.getByText('Belum ada FAQ')).toBeInTheDocument();
    // Pratinjau pesan di luar jam kerja dengan placeholder terisi.
    expect(
      screen.getByText(/Di luar jam kerja, (besok|hari \w+) saya cek ya Kak\./),
    ).toBeInTheDocument();

    // Mode baca: tidak ada isian sampai tombol Edit diklik.
    expect(screen.queryByLabelText('Nama pengirim')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sab' }));
    // Saklar langsung tersimpan tanpa "Simpan", tanpa membawa isian yang belum disimpan.
    await userEvent.click(screen.getByLabelText('Asisten membalas otomatis'));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.path).toBe('/api/assistant/enabled');
      expect(put?.search).toBe(`?bot_id=${BOT}`);
      expect(put?.body).toEqual({ enabled: true });
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(); // bot sendiri: tanpa konfirmasi
    await pickTime('Jam selesai', '16', '00');
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT' && c.path === '/api/assistant/profile');
      expect(put?.body).toMatchObject({
        enabled: true,
        work_days: [1, 2, 3, 4, 5, 6],
        work_end: '16:00',
      });
    });
    // Sesudah tersimpan kembali ke mode baca.
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('Batal membuang perubahan profil tanpa menyimpan', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'bot', bot_overrides: 0 } },
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await userEvent.type(screen.getByLabelText('Nama pengirim'), ' X');
    await userEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.getByText('Tim Rekrutmen')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Nama pengirim')).toHaveValue('Tim Rekrutmen');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('mematikan asisten langsung tersimpan; gagal → saklar kembali', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': {
        body: { profile: { ...profile, enabled: true }, source: 'bot', bot_overrides: 0 },
      },
      'PUT /api/assistant/enabled': apiError(500, 'internal'),
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    const sw = await screen.findByLabelText('Asisten membalas otomatis');
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ enabled: false }),
    );
    await waitFor(() => expect(screen.getByLabelText('Asisten membalas otomatis')).toBeChecked());
  });

  it('admin: saklar global minta konfirmasi & menyebut bot berprofil khusus', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': {
        body: { profile: { ...profile, enabled: true }, source: 'global', bot_overrides: 2 },
      },
      'PUT /api/assistant/enabled': { body: { enabled: false, bots_updated: 2 } },
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    await userEvent.click(await screen.findByLabelText('Asisten membalas otomatis'));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Nonaktifkan asisten untuk semua bot?')).toBeInTheDocument();
    expect(within(dialog).getByText(/2 bot dengan profil khusus juga ikut/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    // Batal → tidak ada yang tersimpan, saklar tetap aktif.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(screen.getByLabelText('Asisten membalas otomatis')).toBeChecked();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.click(screen.getByLabelText('Asisten membalas otomatis'));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Nonaktifkan' }),
    );
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.path).toBe('/api/assistant/enabled');
      expect(put?.search).toBe('');
      expect(put?.body).toEqual({ enabled: false });
    });
  });

  it('jam selesai sebelum jam mulai ditolak di form', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'bot', bot_overrides: 0 } },
      'GET /api/assistant/faq': { body: { items: [] } },
    });
    renderApp('/assistant');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await pickTime('Jam selesai', '07', '00');
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Jam selesai harus setelah jam mulai')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('tambah FAQ dengan kata kunci dipisah koma', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'bot', bot_overrides: 0 } },
      'GET /api/assistant/faq': { body: { items: [] } },
      'POST /api/assistant/faq': { status: 201, body: { id: 'f1' } },
    });
    renderApp('/assistant');
    await userEvent.click(await screen.findByRole('button', { name: /Tambah FAQ/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Judul'), 'Lokasi');
    await userEvent.type(within(dialog).getByLabelText(/Kata kunci/), 'alamat, maps');
    await userEvent.type(within(dialog).getByLabelText('Jawaban'), 'Jl. Contoh 1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        key: 'Lokasi',
        question: null,
        keywords: ['alamat', 'maps'],
        body: 'Jl. Contoh 1',
      }),
    );
  });

  it('FAQ bertopik lowongan ditandai "Diatur di form lowongan"', async () => {
    const faq = (id: string, key: string, topic: string | null) => ({
      id,
      bot_id: BOT,
      key,
      question: null,
      keywords: [],
      body: 'x',
      updated_at: '2026-12-01T00:00:00Z',
      position_topic: topic,
    });
    mockApi({
      'GET /api/auth/me': meFor('recruiter'),
      'GET /api/channels': bots,
      'GET /api/assistant/profile': { body: { profile, source: 'global', bot_overrides: 0 } },
      'GET /api/assistant/faq': {
        body: { items: [faq('f1', 'gaji', 'salary'), faq('f2', 'dress code', null)] },
      },
    });
    renderApp('/assistant');
    const gaji = (await screen.findByText('gaji')).closest('li') as HTMLElement;
    expect(within(gaji).getByText('Diatur di form lowongan')).toBeInTheDocument();
    const dress = screen.getByText('dress code').closest('li') as HTMLElement;
    expect(within(dress).queryByText('Diatur di form lowongan')).not.toBeInTheDocument();
  });

  it('supervisor tidak punya akses', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp('/assistant');
    expect(await screen.findByText(/tidak punya akses/i)).toBeInTheDocument();
  });
});
