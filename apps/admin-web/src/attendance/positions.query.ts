import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** Daftar posisi (dropdown filter & form slot). Jarang berubah. */
export const usePositionsQuery = () =>
  useQuery({
    queryKey: ['positions'],
    queryFn: async () => (await unwrap(api.api.positions.$get())).items,
    staleTime: 10 * 60_000,
  });
