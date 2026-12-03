import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, meFor, mockApi, renderApp } from '@/testing/render';

const menuLabels = async () => {
  const nav = await screen.findAllByRole('navigation', { name: 'Menu utama' });
  return within(nav[0] as HTMLElement)
    .getAllByRole('link')
    .map((a) => a.textContent);
};

describe('menu sesuai izin', () => {
  it('admin melihat semua menu', async () => {
    mockApi({ 'GET /api/auth/me': meFor('admin') });
    renderApp('/settings');
    expect(await menuLabels()).toEqual([
      'Ringkasan',
      'Rekap',
      'Percakapan',
      'Antrean Review',
      'Jadwal & Undangan',
      'Nomor WhatsApp',
      'Asisten',
      'Pengguna',
      'Pengaturan',
    ]);
  });

  it('recruiter tidak melihat Pengaturan', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter') });
    renderApp('/');
    expect(await menuLabels()).toEqual([
      'Ringkasan',
      'Rekap',
      'Percakapan',
      'Antrean Review',
      'Jadwal & Undangan',
      'Nomor WhatsApp',
      'Asisten',
    ]);
  });

  it('supervisor hanya rekap & nomor WA; route terlarang → 403', async () => {
    mockApi({ 'GET /api/auth/me': meFor('supervisor') });
    renderApp('/review');
    expect(await menuLabels()).toEqual(['Ringkasan', 'Rekap', 'Nomor WhatsApp']);
    expect(screen.getByRole('heading', { name: /403/ })).toBeInTheDocument();
  });

  it('header menampilkan nama & role', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter', 'Rina Recruiter') });
    renderApp('/');
    expect(await screen.findByText('Rina Recruiter')).toBeInTheDocument();
    expect(screen.getByText('Recruiter')).toBeInTheDocument();
  });
});

describe('sesi', () => {
  it('401 dari API → ke /login dengan next', async () => {
    mockApi({ 'GET /api/auth/me': apiError(401, 'unauthorized') });
    const { router } = renderApp('/recap?date_from=2026-12-01');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe(
      '/recap?date_from=2026-12-01',
    );
  });

  it('logout memanggil API, membersihkan cache, kembali ke /login', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'POST /api/auth/logout': { body: { ok: true } },
    });
    const { router, queryClient } = renderApp('/');
    await screen.findAllByRole('navigation', { name: 'Menu utama' });
    expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Menu akun' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Keluar/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/auth/logout')).toBe(true);
    await screen.findByRole('button', { name: /Masuk/ });
    await waitFor(() => expect(queryClient.getQueryData(['auth', 'me'])).toBeUndefined());
  });
});
