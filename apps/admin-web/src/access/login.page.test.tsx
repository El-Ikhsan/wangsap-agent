import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, meFor, mockApi, renderApp } from '@/testing/render';
import { safeNext } from './login.page';

const fill = async () => {
  await userEvent.type(await screen.findByLabelText('Email'), 'a@x.test');
  await userEvent.type(screen.getByLabelText('Password'), 'rahasia-panjang');
  await userEvent.click(screen.getByRole('button', { name: /Masuk/ }));
};

describe('login', () => {
  it('sukses → ke halaman `next`', async () => {
    const { calls } = mockApi({
      'POST /api/auth/login': meFor('recruiter'),
      'GET /api/auth/me': meFor('recruiter'),
    });
    const { router } = renderApp('/login?next=%2Fconversations');
    await fill();
    await waitFor(() => expect(router.state.location.pathname).toBe('/conversations'));
    expect(calls[0]?.body).toEqual({ email: 'a@x.test', password: 'rahasia-panjang' });
  });

  it('gagal → pesan generik, tetap di /login', async () => {
    mockApi({ 'POST /api/auth/login': apiError(401, 'invalid_credentials', 'x') });
    const { router } = renderApp('/login');
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent('Email atau password salah');
    expect(router.state.location.pathname).toBe('/login');
  });

  it('429 → pesan khusus', async () => {
    mockApi({ 'POST /api/auth/login': apiError(429, 'rate_limited') });
    renderApp('/login');
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Terlalu banyak percobaan, coba lagi dalam beberapa menit',
    );
  });

  it('next hanya path internal', () => {
    expect(safeNext('/recap?x=1')).toBe('/recap?x=1');
    expect(safeNext('//evil.test')).toBe('/');
    expect(safeNext('https://evil.test')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});
