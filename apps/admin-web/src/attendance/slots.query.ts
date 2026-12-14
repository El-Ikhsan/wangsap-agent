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

export const useSlotsQuery = (f: SlotFilter, opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['slots', 'list', slotQuery(f)],
    queryFn: async () => (await unwrap(api.api.slots.$get({ query: slotQuery(f) }))).items,
    ...opts,
  });

export const slotDetailKey = (id: string) => ['slots', 'detail', id] as const;

/** Template undangan bawaan (isi awal "Pesan undangan"). */
export const useInvitationTemplateQuery = (opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['slots', 'invitation-template'],
    queryFn: async () => (await unwrap(api.api.slots['invitation-template'].$get())).template,
    staleTime: 5 * 60_000,
    ...opts,
  });

export const useSlotDetailQuery = (id: string) =>
  useQuery({
    queryKey: slotDetailKey(id),
    queryFn: () => unwrap(api.api.slots[':id'].invitations.$get({ param: { id } })),
  });

export function useCreateSlotMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { position_code: string; starts_at: string; invitation_text: string }) =>
      unwrap(api.api.slots.$post({ json: body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['slots'] }),
  });
}

/** Kontak yang pernah chatting dengan bot (punya nomor) — untuk memilih tujuan undangan. */
export interface ChatContact {
  bot_id: string;
  phone: string;
  name: string;
}

export const useChatContactsQuery = (opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['conversations', 'contacts'],
    queryFn: async (): Promise<ChatContact[]> =>
      (
        await unwrap(api.api.conversations.$get({ query: { filter: 'all', limit: '200' } }))
      ).items.flatMap((c) =>
        c.phone
          ? [
              {
                bot_id: c.bot_id,
                phone: c.phone,
                name: c.contact_name ?? (c.contact_username ? `@${c.contact_username}` : c.phone),
              },
            ]
          : [],
      ),
    staleTime: 60_000,
    ...opts,
  });

export type InviteResult = InferResponseType<
  (typeof api.api.invitations)['batch']['$post'],
  200
>['items'][number];

/** Undang banyak nomor sekaligus; hasil per nomor. */
export function useInviteManyMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      slot_id: string;
      bot_id: string;
      recipients: { phone: string; name?: string }[];
    }) => (await unwrap(api.api.invitations.batch.$post({ json: body }))).items,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['slots'] });
      void qc.invalidateQueries({ queryKey: ['recap'] });
    },
  });
}

export function useInviteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { slot_id: string; bot_id: string; phone: string; name?: string }) =>
      unwrap(api.api.invitations.$post({ json: body })),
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

/** Isian jadwal ulang: slot yang ada, atau jadwal baru (+ lowongan lain bila dipindah). */
export type RescheduleInput = { invitationId: string } & (
  | { slot_id: string }
  | { starts_at: string; position?: string }
);

/** Jadwal ulang: undang ke slot lain (slot_id) atau jadwal baru (starts_at); undangan baru dikirim. */
export function useRescheduleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ invitationId, ...json }: RescheduleInput) =>
      unwrap(
        api.api.invitations[':id'].reschedule.$post({
          param: { id: invitationId },
          // Semua isian diteruskan apa adanya (termasuk `position` untuk pindah lowongan).
          json,
        }),
      ),
    onSuccess: () => {
      for (const key of ['slots', 'recap', 'review', 'conversations'])
        void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}
