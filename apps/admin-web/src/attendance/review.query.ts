import type { RsvpStatus } from '@recap/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { rsvpLabel } from '@/components/status-badge.component';
import { api, unwrap } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';

export const REVIEW_LIMIT = 100;
const reviewKey = ['review', REVIEW_LIMIT] as const;

export type ReviewItem = InferResponseType<typeof api.api.review.$get, 200>['items'][number];

export const useReviewQuery = (opts: { refetchInterval?: number; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: reviewKey,
    queryFn: async () =>
      (await unwrap(api.api.review.$get({ query: { limit: String(REVIEW_LIMIT) } }))).items,
    ...opts,
  });

export interface Decision {
  invitationId: string;
  to: RsvpStatus;
  reason?: string | undefined;
}

/**
 * Keputusan review. Optimistic: kartu langsung hilang; bila API gagal, daftar dikembalikan.
 */
export function useReviewDecisionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: Decision) =>
      unwrap(
        api.api.review[':invitationId'].decision.$post({
          param: { invitationId: d.invitationId },
          json: { to: d.to, ...(d.reason?.trim() ? { reason: d.reason.trim() } : {}) },
        }),
      ),
    onMutate: async (d) => {
      await qc.cancelQueries({ queryKey: reviewKey });
      const previous = qc.getQueryData<ReviewItem[]>(reviewKey);
      qc.setQueryData<ReviewItem[]>(reviewKey, (items) =>
        items?.filter((i) => i.invitation_id !== d.invitationId),
      );
      return { previous };
    },
    onError: (e, _d, ctx) => {
      if (ctx?.previous) qc.setQueryData(reviewKey, ctx.previous);
      notifyError('Gagal menyimpan keputusan', e);
    },
    onSuccess: (_r, d) => {
      notifySuccess(`Status diubah menjadi "${rsvpLabel(d.to)}"`);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['review'] });
      void qc.invalidateQueries({ queryKey: ['recap'] });
      void qc.invalidateQueries({ queryKey: ['slots'] });
      void qc.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}

/**
 * "Status sudah benar": review selesai tanpa mengubah status RSVP.
 * Optimistic seperti keputusan review: kartu langsung hilang.
 */
export function useKeepRsvpMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      unwrap(api.api.review[':invitationId'].keep.$post({ param: { invitationId } })),
    onMutate: async (invitationId) => {
      await qc.cancelQueries({ queryKey: reviewKey });
      const previous = qc.getQueryData<ReviewItem[]>(reviewKey);
      qc.setQueryData<ReviewItem[]>(reviewKey, (items) =>
        items?.filter((i) => i.invitation_id !== invitationId),
      );
      return { previous };
    },
    onError: (e, _id, ctx) => {
      if (ctx?.previous) qc.setQueryData(reviewKey, ctx.previous);
      notifyError('Gagal menandai selesai', e);
    },
    onSuccess: () => notifySuccess('Review selesai, status tidak diubah'),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['review'] });
      void qc.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}
