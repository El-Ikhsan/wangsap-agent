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
