import type { InboxFilter } from '@recap/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { api, unwrap } from '@/lib/api';

export type InboxItem = InferResponseType<typeof api.api.conversations.$get, 200>['items'][number];
export type ConversationDetail = InferResponseType<
  (typeof api.api.conversations)[':id']['$get'],
  200
>;
export type ChatMessage = ConversationDetail['messages'][number];

/** Kotak masuk diperbarui berkala — pesan WhatsApp datang kapan saja. */
const LIST_POLL_MS = 10_000;
const THREAD_POLL_MS = 5_000;

export const useInboxQuery = (filter: InboxFilter) =>
  useQuery({
    queryKey: ['conversations', 'list', filter],
    queryFn: async () =>
      (await unwrap(api.api.conversations.$get({ query: { filter, limit: '100' } }))).items,
    refetchInterval: LIST_POLL_MS,
  });

export const useInboxSummaryQuery = () =>
  useQuery({
    queryKey: ['conversations', 'summary'],
    queryFn: () => unwrap(api.api.conversations.summary.$get()),
    refetchInterval: 30_000,
  });

export const useConversationQuery = (id: string) =>
  useQuery({
    queryKey: ['conversations', 'detail', id],
    queryFn: () => unwrap(api.api.conversations[':id'].$get({ param: { id } })),
    refetchInterval: THREAD_POLL_MS,
  });

const refreshInbox = (qc: ReturnType<typeof useQueryClient>) =>
  qc.invalidateQueries({ queryKey: ['conversations'] });

/** Balas dari browser. `client_id` baru per pesan → klik ganda/retry tidak mengirim dua kali. */
export function useReplyMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (o: { text: string; clientId: string }) =>
      unwrap(
        api.api.conversations[':id'].reply.$post({
          param: { id },
          json: { text: o.text, client_id: o.clientId },
        }),
      ),
    onSettled: () => refreshInbox(qc),
  });
}

export function useResolveMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.api.conversations[':id'].resolve.$post({ param: { id } })),
    onSettled: () => refreshInbox(qc),
  });
}
