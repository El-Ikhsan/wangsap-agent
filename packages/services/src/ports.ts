import type {
  AuditLog,
  ChannelHealthStore,
  ChannelStore,
  InvitationStore,
  RecapStore,
  RecruiterStore,
  ReviewStore,
  SessionStore,
  SettingsStore,
  SlotStore,
} from '@recap/core';

/**
 * Port yang dipakai services, dikelompokkan per modul (sama seperti createRepositories).
 * Semua tipe dari @recap/core — services tidak bergantung pada tipe @recap/db.
 */
export interface ServiceRepos {
  access: { recruiters: RecruiterStore; sessions: SessionStore; audit: AuditLog };
  channels: {
    channels: Pick<ChannelStore, 'createBot' | 'moveToNumber' | 'ownerOf'>;
    health: ChannelHealthStore;
  };
  attendance: { invitations: InvitationStore; slots: SlotStore; review: ReviewStore };
  recap: { recap: RecapStore };
  settings: { settings: SettingsStore };
}

/** Asal aksi untuk audit_log: CLI operator = 'admin', Admin UI/API = 'ui'. */
export type AuditSource = 'admin' | 'ui';
