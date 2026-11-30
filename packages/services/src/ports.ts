import type { RecapReader } from '@recap/core';
import type { Repositories } from '@recap/db';

/**
 * Bagian repository yang dipakai services. Dibentuk dengan Pick supaya selalu sinkron
 * dengan @recap/db, dan supaya tes cukup memalsukan method yang benar-benar dipakai.
 */
export interface ServiceRepos {
  recruiters: Pick<Repositories['recruiters'], 'findViewerByEmail'>;
  channels: Pick<Repositories['channels'], 'createBot' | 'moveToNumber' | 'ownerOf'>;
  recruitment: Pick<Repositories['recruitment'], 'createSlot' | 'invite'>;
  invitations: Pick<
    Repositories['invitations'],
    'getById' | 'ownerOf' | 'recordAttendance' | 'applyRsvpChange'
  >;
  settings: Pick<Repositories['settings'], 'set'>;
  recap: RecapReader;
  ops: Pick<Repositories['ops'], 'needsReview' | 'botHealth'>;
}
