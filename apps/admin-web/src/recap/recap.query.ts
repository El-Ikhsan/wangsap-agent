import { useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export interface RecapFilter {
  date_from: string;
  date_to: string;
  position?: string | undefined;
  bot_id?: string | undefined;
}

export type RecapCount = InferResponseType<typeof api.api.recap.$get, 200>['items'][number];
export type RecapDetail = InferResponseType<
  typeof api.api.recap.details.$get,
  200
>['items'][number];

/** Hanya kirim filter yang terisi. */
export const recapQuery = (f: RecapFilter) => ({
  date_from: f.date_from,
  date_to: f.date_to,
  ...(f.position ? { position: f.position } : {}),
  ...(f.bot_id ? { bot_id: f.bot_id } : {}),
});

export const useRecapCountsQuery = (
  f: RecapFilter,
  opts: { refetchInterval?: number; enabled?: boolean } = {},
) =>
  useQuery({
    queryKey: ['recap', 'counts', recapQuery(f)],
    queryFn: async () => (await unwrap(api.api.recap.$get({ query: recapQuery(f) }))).items,
    ...opts,
  });

export const useRecapDetailsQuery = (f: RecapFilter, opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['recap', 'details', recapQuery(f)],
    queryFn: async () => (await unwrap(api.api.recap.details.$get({ query: recapQuery(f) }))).items,
    ...opts,
  });

/** URL unduhan CSV (same-origin; cookie sesi ikut terkirim). Mengikuti filter aktif. */
export const exportCsvUrl = (f: RecapFilter) => {
  const url = api.api.recap['export.csv'].$url({ query: recapQuery(f) });
  return url.pathname + url.search;
};
