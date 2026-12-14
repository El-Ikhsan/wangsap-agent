import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export type PositionItem = InferResponseType<typeof api.api.positions.$get, 200>['items'][number];
export type SavePosition = InferRequestType<typeof api.api.positions.$put>['json'];

/** URL halaman lowongan. */
export const positionPath = (code: string) => `/positions/${encodeURIComponent(code)}`;

/** Judul lowongan dari kodenya (kode hanya dipakai di dalam sistem, tidak ditampilkan). */
export function usePositionTitle() {
  const { data } = usePositionsQuery();
  return (code: string) => data?.find((p) => p.code === code)?.title ?? code;
}

/** Daftar posisi = lowongan (dropdown filter, form slot, kartu lowongan). Jarang berubah. */
export const usePositionsQuery = () =>
  useQuery({
    queryKey: ['positions'],
    queryFn: async () => (await unwrap(api.api.positions.$get())).items,
    staleTime: 10 * 60_000,
  });

export function useSavePositionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: SavePosition) => unwrap(api.api.positions.$put({ json: p })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['positions'] }),
  });
}
