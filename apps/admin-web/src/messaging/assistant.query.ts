import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

/** null = default global (admin). */
export type Scope = string | null;

export type ProfileResponse = InferResponseType<typeof api.api.assistant.profile.$get, 200>;
export type AgentProfileApi = ProfileResponse['profile'];
export type Faq = InferResponseType<typeof api.api.assistant.faq.$get, 200>['items'][number];
export type FaqInput = InferRequestType<typeof api.api.assistant.faq.$post>['json'];

const q = (scope: Scope) => (scope ? { bot_id: scope } : {});
const key = (scope: Scope) => scope ?? 'global';

export const useAgentProfileQuery = (scope: Scope) =>
  useQuery({
    queryKey: ['assistant', 'profile', key(scope)],
    queryFn: () => unwrap(api.api.assistant.profile.$get({ query: q(scope) })),
  });

export function useSaveAgentProfileMutation(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: AgentProfileApi) =>
      unwrap(api.api.assistant.profile.$put({ query: q(scope), json: p })),
    // Default global ikut memengaruhi profil bot yang belum punya profil sendiri.
    onSettled: () => qc.invalidateQueries({ queryKey: ['assistant', 'profile'] }),
  });
}

/** Saklar aktif/nonaktif (langsung tersimpan). Global ikut mengubah profil khusus semua bot. */
export function useSetAgentEnabledMutation(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      unwrap(api.api.assistant.enabled.$put({ query: q(scope), json: { enabled } })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['assistant', 'profile'] }),
  });
}

export function useResetAgentProfileMutation(botId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.api.assistant.profile.$delete({ query: { bot_id: botId } })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['assistant', 'profile'] }),
  });
}

export const useFaqQuery = (scope: Scope) =>
  useQuery({
    queryKey: ['assistant', 'faq', key(scope)],
    queryFn: async () => (await unwrap(api.api.assistant.faq.$get({ query: q(scope) }))).items,
  });

export function useSaveFaqMutation(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (o: { id?: string; json: FaqInput }): Promise<void> => {
      if (o.id)
        await unwrap(api.api.assistant.faq[':id'].$put({ param: { id: o.id }, json: o.json }));
      else await unwrap(api.api.assistant.faq.$post({ query: q(scope), json: o.json }));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['assistant', 'faq', key(scope)] }),
  });
}

export function useDeleteFaqMutation(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.api.assistant.faq[':id'].$delete({ param: { id } })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['assistant', 'faq', key(scope)] }),
  });
}
