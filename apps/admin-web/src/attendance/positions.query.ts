import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** Daftar posisi (dropdown filter & form slot). Jarang berubah. */
export const usePositionsQuery = () =>
  useQuery({
    queryKey: ['positions'],
    queryFn: async () => (await unwrap(api.api.positions.$get())).items,
    staleTime: 10 * 60_000,
  });

export function useSavePositionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { code: string; title: string }) => unwrap(api.api.positions.$put({ json: p })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['positions'] }),
  });
}
