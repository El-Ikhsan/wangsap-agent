import type { Permission } from '@recap/core';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useNavigate } from 'react-router';
import { api, unwrap } from '@/lib/api';

export type Me = InferResponseType<typeof api.api.auth.me.$get, 200>;

export const meQuery = queryOptions({
  queryKey: ['auth', 'me'] as const,
  queryFn: () => unwrap(api.api.auth.me.$get()),
  staleTime: 5 * 60_000,
});

export const useMeQuery = () => useQuery(meQuery);

/** Punya salah satu izin? (hanya untuk menyembunyikan UI — server tetap penegak utama). */
export const hasAny = (me: Pick<Me, 'permissions'> | undefined, perms: readonly Permission[]) =>
  !!me && perms.some((p) => me.permissions.includes(p));

/** Izin user aktif (dari cache /auth/me). */
export function usePermission(...perms: Permission[]) {
  const { data } = useMeQuery();
  return hasAny(data, perms);
}

export function useLoginMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      unwrap(api.api.auth.login.$post({ json: body })),
    onSuccess: (me) => {
      qc.clear();
      qc.setQueryData(meQuery.queryKey, me);
    },
  });
}

/** Logout: cabut sesi di server, bersihkan seluruh cache, kembali ke /login. */
export function useLogoutMutation() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => unwrap(api.api.auth.logout.$post()),
    // Pindah dulu (agar query halaman tidak langsung fetch ulang), baru hapus cache.
    onSettled: async () => {
      await navigate('/login', { replace: true });
      qc.clear();
    },
  });
}

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin',
  recruiter: 'Recruiter',
  supervisor: 'Supervisor',
};

/** Edit profil sendiri; cache /auth/me langsung diganti dengan profil terbaru. */
export function useUpdateProfileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { name?: string; email?: string; current_password?: string }) =>
      unwrap(api.api.auth.me.$patch({ json: o })),
    onSuccess: (me) => {
      qc.setQueryData(meQuery.queryKey, me);
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
  });
}
