import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export type Bot = InferResponseType<typeof api.api.channels.$get, 200>['items'][number];
export type BotHealth = InferResponseType<
  typeof api.api.channels.health.$get,
  200
>['items'][number];

/** Bot yang boleh dilihat (scope dari server) — halaman Nomor WA & dropdown bot. */
export const useBotsQuery = (opts: { refetchInterval?: number; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['channels', 'list'],
    queryFn: async () => (await unwrap(api.api.channels.$get())).items,
    ...opts,
  });

export const useBotHealthQuery = (opts: { refetchInterval?: number; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['channels', 'health'],
    queryFn: async () => (await unwrap(api.api.channels.health.$get())).items,
    ...opts,
  });

export function useMoveNumberMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { botId: string; phone: string; reason: 'banned' | 'retired' }) =>
      unwrap(
        api.api.channels[':botId']['move-number'].$post({
          param: { botId: o.botId },
          json: { phone: o.phone, reason: o.reason },
        }),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['channels'] }),
  });
}

export type BotLink = NonNullable<
  InferResponseType<(typeof api.api.channels)[':botId']['link']['$get'], 200>['link']
>;

/**
 * Status penautan + QR. Dipoll tiap 2 detik selama dialog terbuka (QR berganti ±20 detik);
 * berhenti sendiri setelah nomor terhubung.
 */
export const useBotLinkQuery = (botId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['channels', 'link', botId],
    queryFn: async () =>
      (await unwrap(api.api.channels[':botId'].link.$get({ param: { botId } }))).link,
    enabled,
    gcTime: 0, // QR = kredensial sementara; jangan disimpan di cache setelah dialog ditutup
    refetchInterval: (q) => (q.state.data?.status === 'active' ? false : 2_000),
  });

export function useCreateBotMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { name: string; owner_id: string; phone: string }) =>
      unwrap(api.api.channels.$post({ json: o })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['channels'] }),
  });
}

export function useRelinkMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (botId: string) =>
      unwrap(api.api.channels[':botId'].relink.$post({ param: { botId } })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['channels'] }),
  });
}
