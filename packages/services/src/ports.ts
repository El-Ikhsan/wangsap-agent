import type { RecapReader } from '@recap/core';
import type { Repositories } from '@recap/db';

/**
 * Bagian repository yang dipakai services. Dibentuk dengan Pick supaya selalu sinkron
 * dengan @recap/db, dan supaya tes cukup memalsukan method yang benar-benar dipakai.
 */
export interface ServiceRepos {
  recruiters: Pick<
    Repositories['recruiters'],
    'findViewerByEmail' | 'findCredentialsByEmail' | 'setPasswordHash' | 'audit'
  >;
  sessions: Pick<
    Repositories['sessions'],
    'create' | 'findValid' | 'touch' | 'revoke' | 'revokeAllFor' | 'purgeExpired'
  >;
  channels: Pick<Repositories['channels'], 'createBot' | 'moveToNumber' | 'ownerOf'>;
  recruitment: Pick<Repositories['recruitment'], 'createSlot' | 'invite' | 'listSlots'>;
  invitations: Pick<
    Repositories['invitations'],
    'getById' | 'ownerOf' | 'recordAttendance' | 'applyRsvpChange'
  >;
  settings: Pick<Repositories['settings'], 'set' | 'list'>;
  recap: RecapReader;
  ops: Pick<Repositories['ops'], 'needsReview' | 'botHealth'>;
}

/** Asal aksi untuk audit_log: CLI operator = 'admin', Admin UI/API = 'ui'. */
export type AuditSource = 'admin' | 'ui';
