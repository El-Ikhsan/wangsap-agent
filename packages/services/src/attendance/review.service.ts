import { ownerScope, type ReviewStore, type Viewer } from '@recap/core';

/** Antrean review manual (needs_review). Scope dari Viewer (review:own/all). */
export function createReviewService(deps: { review: ReviewStore }) {
  return {
    listNeedsReview: async (viewer: Viewer, limit: number) =>
      deps.review.needsReview(ownerScope(viewer, 'review'), limit),
  };
}

export type ReviewService = ReturnType<typeof createReviewService>;
