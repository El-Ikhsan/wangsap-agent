import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export type SettingRow = InferResponseType<typeof api.api.settings.$get, 200>['items'][number];

export const useSettingsQuery = () =>
  useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await unwrap(api.api.settings.$get())).items,
  });

export function useSaveSettingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { key: string; value: boolean | number; botId?: string | undefined }) =>
      unwrap(
        api.api.settings[':key'].$put({
          param: { key: o.key },
          json: { value: o.value, ...(o.botId ? { bot_id: o.botId } : {}) },
        }),
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  });
}
