import type { Role } from '@recap/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export type User = InferResponseType<typeof api.api.users.$get, 200>['items'][number];

export const useUsersQuery = (opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['users'],
    queryFn: async () => (await unwrap(api.api.users.$get())).items,
    ...opts,
  });

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { name: string; email: string; role: Role; password?: string }) =>
      unwrap(api.api.users.$post({ json: o })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUpdateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { id: string; name?: string; email?: string; role?: Role }) =>
      unwrap(
        api.api.users[':id'].$patch({
          param: { id: o.id },
          json: {
            ...(o.name !== undefined ? { name: o.name } : {}),
            ...(o.email !== undefined ? { email: o.email } : {}),
            ...(o.role ? { role: o.role } : {}),
          },
        }),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useSetUserPasswordMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { id: string; password: string }) =>
      unwrap(
        api.api.users[':id'].password.$post({
          param: { id: o.id },
          json: { password: o.password },
        }),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useRevokeSessionsMutation() {
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.api.users[':id']['revoke-sessions'].$post({ param: { id } })),
  });
}
