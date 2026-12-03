import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { meFor, mockApi, renderApp } from '@/testing/render';

const users = {
  body: {
    items: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'User admin',
        email: 'admin@x.test',
        role: 'admin',
        has_password: true,
        created_at: '2026-11-01T00:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8000-0000000000a1',
        name: 'Rina',
        email: 'rina@x.test',
        role: 'recruiter',
        has_password: false,
        created_at: '2026-11-02T00:00:00.000Z',
      },
    ],
  },
};

describe('Pengguna', () => {
  it('recruiter tidak bisa membuka halaman pengguna', async () => {
    mockApi({ 'GET /api/auth/me': meFor('recruiter') });
    renderApp('/users');
    expect(await screen.findByText(/tidak punya akses/i)).toBeInTheDocument();
  });

  it('admin melihat daftar & menambah pengguna', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/users': users,
      'POST /api/users': { status: 201, body: { id: 'x' } },
    });
    renderApp('/users');
    expect(await screen.findByText('Rina')).toBeInTheDocument();
    expect(screen.getByText('belum bisa login')).toBeInTheDocument();
    expect(screen.getByText('Anda')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Tambah pengguna/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Nama'), 'Sari');
    await userEvent.type(within(dialog).getByLabelText('Email'), 'sari@x.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        name: 'Sari',
        email: 'sari@x.test',
        role: 'recruiter',
      }),
    );
  });

  it('admin mengedit nama & email pengguna; email bentrok tampil di field', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': meFor('admin'),
      'GET /api/users': users,
      [`PATCH /api/users/${users.body.items[1]?.id}`]: (c) =>
        (c.body as { email?: string }).email === 'dipakai@x.test'
          ? { status: 409, body: { error: { code: 'conflict', message: 'email sudah dipakai' } } }
          : { body: { ok: true } },
    });
    renderApp('/users');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Rina' }));
    const dialog = await screen.findByRole('dialog');
    const email = within(dialog).getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'dipakai@x.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await within(dialog).findByText('email sudah dipakai')).toBeInTheDocument();

    await userEvent.clear(email);
    await userEvent.type(email, 'rina.baru@x.test');
    await userEvent.clear(within(dialog).getByLabelText('Nama'));
    await userEvent.type(within(dialog).getByLabelText('Nama'), 'Rina S');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toEqual({
        name: 'Rina S',
        email: 'rina.baru@x.test',
      }),
    );
  });
});

describe('Profil saya (menu akun)', () => {
  it('ganti nama tanpa password; ganti email meminta password saat ini', async () => {
    const me = meFor('recruiter', 'Rina');
    const { calls } = mockApi({
      'GET /api/auth/me': me,
      'GET /api/recap': { body: { items: [] } },
      'PATCH /api/auth/me': (c) => ({ body: { ...me.body, ...(c.body as object) } }),
    });
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Menu akun' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Edit profil/ }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Nama');
    await waitFor(() => expect(name).toHaveValue('Rina'));
    expect(within(dialog).queryByLabelText('Password saat ini')).not.toBeInTheDocument();

    const email = within(dialog).getByLabelText('Email (untuk login)');
    await userEvent.clear(email);
    await userEvent.type(email, 'rina@baru.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(
      await within(dialog).findByText('Wajib diisi untuk mengganti email'),
    ).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText('Password saat ini'), 'rahasia-123');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        email: 'rina@baru.test',
        current_password: 'rahasia-123',
      }),
    );
  });
});
