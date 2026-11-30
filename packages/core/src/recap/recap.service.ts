import type { Uuid, Viewer } from '../shared/types';

export interface RecapFilter {
  dateFrom: string; // YYYY-MM-DD (Asia/Jakarta)
  dateTo: string;
  positionCode?: string;
  botId?: Uuid;
}

export interface RecapRow {
  interviewDate: string;
  positionCode: string;
  rsvpStatus: string;
  attendanceStatus: string | null;
  count: number;
}

export interface RecapDetailRow {
  contactName: string | null;
  phoneMasked: string;
  positionCode: string;
  startsAt: Date;
  rsvpStatus: string;
  attendanceStatus: string | null;
  needsReview: boolean;
}

/** Port baca untuk rekap; ownerId null = tanpa batasan (admin). */
export interface RecapReader {
  counts(filter: RecapFilter, ownerId: Uuid | null): Promise<RecapRow[]>;
  details(filter: RecapFilter, ownerId: Uuid | null): Promise<RecapDetailRow[]>;
}

export class RecapService {
  constructor(private readonly reader: RecapReader) {}

  /** Scope ditentukan server dari Viewer, bukan dari parameter client. */
  private scope(viewer: Viewer): Uuid | null {
    return viewer.role === 'admin' ? null : viewer.recruiterId;
  }

  counts(viewer: Viewer, filter: RecapFilter) {
    return this.reader.counts(filter, this.scope(viewer));
  }

  details(viewer: Viewer, filter: RecapFilter) {
    return this.reader.details(filter, this.scope(viewer));
  }
}
