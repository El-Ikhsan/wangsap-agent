import type { Uuid } from '../shared';
import type { RecapDetailRow, RecapFilter, RecapRow } from './recap.types';

/** Port baca untuk rekap; ownerId null = tanpa batasan (izin recap:all). */
export interface RecapStore {
  counts(filter: RecapFilter, ownerId: Uuid | null): Promise<RecapRow[]>;
  details(filter: RecapFilter, ownerId: Uuid | null): Promise<RecapDetailRow[]>;
}
