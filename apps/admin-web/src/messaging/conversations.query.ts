import type { InboxFilter } from '@recap/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useEffect, useRef } from 'react';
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
    // Dipakai notif "review belum dilihat" di seluruh halaman → cukup sering.
    refetchInterval: 15_000,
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

/** Aktifkan lagi / matikan balasan AI untuk satu chat. */
export function useAgentToggleMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { enabled: boolean; replyNow?: boolean }) =>
      unwrap(
        api.api.conversations[':id'].agent.$post({
          param: { id },
          json: { enabled: v.enabled, ...(v.replyNow ? { reply_now: true } : {}) },
        }),
      ),
    onSettled: () => refreshInbox(qc),
  });
}

export function useResolveMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.api.conversations[':id'].resolve.$post({ param: { id } })),
    // Selesai juga menutup review undangan kandidat ini → antrean review ikut diperbarui.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['review'] });
      return refreshInbox(qc);
    },
  });
}

/**
 * Chat sedang dibuka & ada pesan/review yang belum dilihat → tandai dilihat (notif & gelembung
 * hijau hilang). Hanya di Admin UI — tidak mengirim read receipt ke WhatsApp.
 * Pesan baru yang masuk saat chat terbuka ikut ditandai pada polling berikutnya.
 * `key` (pesan/eskalasi terakhir) mencegah permintaan berulang sebelum data diperbarui.
 */
export function useMarkSeen(id: string, pending: boolean | undefined, key: string) {
  const qc = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: () => unwrap(api.api.conversations[':id'].seen.$post({ param: { id } })),
    onSettled: () => refreshInbox(qc),
  });
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!pending || done.current === key) return;
    done.current = key;
    mutate();
  }, [pending, key, mutate]);
}
