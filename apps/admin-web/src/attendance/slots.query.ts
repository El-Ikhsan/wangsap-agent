import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export interface SlotFilter {
  date_from: string;
  date_to: string;
  position?: string | undefined;
}

export type Slot = InferResponseType<typeof api.api.slots.$get, 200>['items'][number];
export type SlotDetail = InferResponseType<
  (typeof api.api.slots)[':id']['invitations']['$get'],
  200
>;
export type SlotInvitation = SlotDetail['items'][number];

const slotQuery = (f: SlotFilter) => ({
  date_from: f.date_from,
  date_to: f.date_to,
  ...(f.position ? { position: f.position } : {}),
});

export const useSlotsQuery = (f: SlotFilter) =>
  useQuery({
    queryKey: ['slots', 'list', slotQuery(f)],
    queryFn: async () => (await unwrap(api.api.slots.$get({ query: slotQuery(f) }))).items,
  });

export const slotDetailKey = (id: string) => ['slots', 'detail', id] as const;

export const useSlotDetailQuery = (id: string) =>
  useQuery({
    queryKey: slotDetailKey(id),
    queryFn: () => unwrap(api.api.slots[':id'].invitations.$get({ param: { id } })),
  });

export function useCreateSlotMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { position_code: string; starts_at: string; location?: string }) =>
      unwrap(api.api.slots.$post({ json: body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['slots'] }),
  });
}

export function useInviteMutation(slotId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { bot_id: string; phone: string; name?: string }) =>
      unwrap(api.api.invitations.$post({ json: { ...body, slot_id: slotId } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['slots'] });
      void qc.invalidateQueries({ queryKey: ['recap'] });
    },
  });
}

export function useAttendanceMutation(slotId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { invitationId: string; status: 'attended' | 'no_show' }) =>
      unwrap(
        api.api.invitations[':id'].attendance.$post({
          param: { id: o.invitationId },
          json: { status: o.status },
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: slotDetailKey(slotId) });
      void qc.invalidateQueries({ queryKey: ['recap'] });
    },
  });
}
