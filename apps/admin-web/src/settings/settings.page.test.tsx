import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const handlers = () => ({
  'GET /api/auth/me': meFor('admin'),
  'GET /api/channels': { body: { items: [] } },
  'GET /api/settings': {
    body: {
      items: [
        {
          key: 'classifier.min_confidence',
          bot_id: null,
          value: 0.85,
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
    },
  },
  'PUT /api/settings/classifier.min_confidence': { body: { ok: true } },
  'PUT /api/settings/llm.enabled': { body: { ok: true } },
});

const card = (title: string) =>
  screen.getByText(title).closest('[data-slot="card"]') as HTMLElement;

describe('Pengaturan', () => {
  it('tanpa settings:manage → 403 dan tidak memanggil API pengaturan', async () => {
    for (const role of ['recruiter', 'supervisor'] as const) {
      const { calls } = mockApi({ 'GET /api/auth/me': meFor(role) });
      const { unmount } = renderApp('/settings');
      expect(await screen.findByRole('heading', { name: /403/ })).toBeInTheDocument();
      expect(calls.some((c) => c.path === '/api/settings')).toBe(false);
      unmount();
    }
  });

  it('angka di luar rentang ditolak di form; nilai valid tersimpan', async () => {
    const { calls } = mockApi(handlers());
    renderApp('/settings');
    await screen.findByText('Batas keyakinan klasifikasi');
    const c = card('Batas keyakinan klasifikasi');
    const input = within(c).getByLabelText('Global (semua bot)');
    expect(input).toHaveValue(0.85);

    await userEvent.clear(input);
    await userEvent.type(input, '1.5');
    await userEvent.click(within(c).getByRole('button', { name: 'Simpan' }));
    expect(await within(c).findByText('Maksimal 1')).toBeInTheDocument();
    expect(calls.some((x) => x.method === 'PUT')).toBe(false);

    await userEvent.clear(input);
    await userEvent.type(input, '0.3');
    await userEvent.click(within(c).getByRole('button', { name: 'Simpan' }));
    expect(await within(c).findByText('Minimal 0.5')).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, '0.95');
    await userEvent.click(within(c).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.find((x) => x.method === 'PUT')?.body).toEqual({ value: 0.95 }),
    );
  });

  it('jeda manual: 0–240 menit', async () => {
    const { calls } = mockApi(handlers());
    renderApp('/settings');
    await screen.findByText('Jeda setelah recruiter membalas manual');
    const c = card('Jeda setelah recruiter membalas manual');
    const input = within(c).getByLabelText('Global (semua bot)');
    expect(input).toHaveValue(30); // nilai bawaan core
    expect(within(c).getByText('nilai bawaan')).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, '241');
    await userEvent.click(within(c).getByRole('button', { name: 'Simpan' }));
    expect(await within(c).findByText('Maksimal 240')).toBeInTheDocument();
    expect(calls.some((x) => x.method === 'PUT')).toBe(false);
  });

  it('saklar Gemini meminta konfirmasi (data dikirim ke Google) sebelum disimpan', async () => {
    const { calls } = mockApi(handlers());
    renderApp('/settings');
    await screen.findByText('Klasifikasi dengan Gemini (AI Google)');
    const c = card('Klasifikasi dengan Gemini (AI Google)');
    await userEvent.click(within(c).getByRole('switch'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('dikirim ke Google');
    expect(calls.some((x) => x.method === 'PUT')).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ya, aktifkan' }));
    await waitFor(() =>
      expect(calls.find((x) => x.method === 'PUT')).toMatchObject({
        path: '/api/settings/llm.enabled',
        body: { value: true },
      }),
    );
  });
});
