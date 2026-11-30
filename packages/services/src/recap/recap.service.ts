import { ownerScope, type RecapFilter, type RecapStore, type Uuid, type Viewer } from '@recap/core';

/** Rekap: scope ditentukan server dari Viewer (izin recap:all / recap:own), bukan dari parameter client. */
export class RecapService {
  constructor(private readonly store: RecapStore) {}

  private scope(viewer: Viewer): Uuid | null {
    return ownerScope(viewer, 'recap');
  }

  async counts(viewer: Viewer, filter: RecapFilter) {
    return this.store.counts(filter, this.scope(viewer));
  }

  async details(viewer: Viewer, filter: RecapFilter) {
    return this.store.details(filter, this.scope(viewer));
  }
}
