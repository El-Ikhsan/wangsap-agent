import type { RsvpStatus } from '@recap/core';
import { useState } from 'react';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { RSVP_LABEL } from '@/components/status-badge.component';
import { ReasonDialog } from './reason-dialog.component';
import { useKeepRsvpMutation, useReviewDecisionMutation, useReviewQuery } from './review.query';
import { ReviewCard } from './review-card.component';

interface Pending {
  invitationId: string;
  from: string;
  to: RsvpStatus;
}

/** Antrean review — mobile-first (dipakai recruiter dari HP). */
export function ReviewPage() {
  const review = useReviewQuery();
  const decide = useReviewDecisionMutation();
  const keep = useKeepRsvpMutation();
  const [pending, setPending] = useState<Pending | null>(null);

  return (
    <>
      <PageHeader
        title="Antrean Review"
        description="Balasan kandidat yang tidak bisa dipastikan otomatis. Putuskan statusnya."
      />
      {review.isPending ? (
        <LoadingState rows={3} label="Memuat antrean…" />
      ) : review.isError ? (
        <ErrorState error={review.error} onRetry={() => review.refetch()} />
      ) : review.data.length === 0 ? (
        <EmptyState title="Antrean kosong" description="Semua balasan sudah ditangani. 🎉" />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" aria-label="Antrean review">
          {review.data.map((item) => (
            <li key={item.invitation_id}>
              <ReviewCard
                item={item}
                onKeep={() => keep.mutate(item.invitation_id)}
                onDecide={(to, needsReason) => {
                  if (needsReason) {
                    setPending({ invitationId: item.invitation_id, from: item.rsvp_status, to });
                  } else {
                    decide.mutate({ invitationId: item.invitation_id, to });
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <ReasonDialog
        open={pending !== null}
        title={pending ? `Ubah ke "${RSVP_LABEL[pending.to].label}"?` : ''}
        description={
          pending
            ? `Perubahan dari "${RSVP_LABEL[pending.from as RsvpStatus]?.label ?? pending.from}" ini di luar alur normal (mis. membalik penolakan kandidat). Tuliskan alasannya — tercatat di riwayat.`
            : ''
        }
        onCancel={() => setPending(null)}
        onSubmit={(reason) => {
          if (pending)
            decide.mutate({ invitationId: pending.invitationId, to: pending.to, reason });
          setPending(null);
        }}
      />
    </>
  );
}
