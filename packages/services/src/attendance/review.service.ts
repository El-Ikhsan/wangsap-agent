import { type NeedsReviewRow, ownerScope, type ReviewStore, type Viewer } from '@recap/core';

/** Bentuk untuk MCP/LLM: TANPA nama & nomor kandidat. */
const withoutContact = (r: NeedsReviewRow) => ({
  invitation_id: r.invitation_id,
  position_code: r.position_code,
  starts_at: r.starts_at,
  rsvp_status: r.rsvp_status,
  last_message: r.last_message,
});

/** Antrean review manual (needs_review). Scope dari Viewer (review:own/all). */
export function createReviewService(deps: { review: ReviewStore }) {
  return {
    /** Tanpa data kontak — aman untuk MCP (output dibaca LLM). */
    listNeedsReview: async (viewer: Viewer, limit: number) =>
      (await deps.review.needsReview(ownerScope(viewer, 'review'), limit)).map(withoutContact),

    /** Dengan nama & nomor tersamar — hanya untuk UI recruiter (Admin API). */
    reviewQueue: async (viewer: Viewer, limit: number) =>
      deps.review.needsReview(ownerScope(viewer, 'review'), limit),
  };
}

export type ReviewService = ReturnType<typeof createReviewService>;
