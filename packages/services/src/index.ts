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
import { createAuthService } from './access/auth.service';
import { createInvitationService } from './attendance/invitation.service';
import { createReviewService } from './attendance/review.service';
import { createChannelService } from './channels/channel.service';
import { RecapService } from './recap/recap.service';
import { createSettingsService } from './settings/settings.service';
import { type ServiceOptions, serviceContext } from './shared';

export * from './access/auth.service';
export * from './attendance/inbound.service';
export * from './attendance/invitation.service';
export * from './attendance/review.service';
export * from './channels/channel.service';
export * from './messaging/auto-reply.service';
export * from './recap/recap.service';
export * from './settings/settings.service';
export {
  NotFoundError,
  type ServiceLogger,
  type ServiceOptions,
  type ServiceSource,
  ValidationError,
} from './shared';

/**
 * Port yang dibutuhkan createServices, dikelompokkan per modul (sama seperti
 * createRepositories di @recap/db, yang memenuhinya). Semua tipe dari @recap/core.
 */
export interface ServiceDeps {
  access: { recruiters: RecruiterStore; sessions: SessionStore; audit: AuditLog };
  channels: {
    channels: Pick<ChannelStore, 'createBot' | 'moveToNumber' | 'ownerOf'>;
    health: ChannelHealthStore;
  };
  attendance: { invitations: InvitationStore; slots: SlotStore; review: ReviewStore };
  recap: { recap: RecapStore };
  settings: { settings: SettingsStore };
}

/**
 * Wiring use case CLI/MCP/API, dikelompokkan per modul.
 * `source` = asal aksi untuk audit: 'admin' (CLI) atau 'ui' (Admin API).
 * InboundService & AutoReplyService dirakit langsung oleh worker (butuh klasifier/logger).
 */
export function createServices(deps: ServiceDeps, opts: ServiceOptions = {}) {
  const ctx = serviceContext(deps.access.audit, opts);
  return {
    access: {
      auth: createAuthService(deps.access, opts.clock ? { clock: opts.clock } : {}),
    },
    channels: {
      channels: createChannelService({ ...deps.channels, recruiters: deps.access.recruiters }, ctx),
    },
    attendance: {
      invitations: createInvitationService(
        { ...deps.attendance, channels: deps.channels.channels },
        ctx,
      ),
      review: createReviewService(deps.attendance),
    },
    recap: { recap: new RecapService(deps.recap.recap) },
    settings: { settings: createSettingsService(deps.settings, ctx) },
  };
}

export type Services = ReturnType<typeof createServices>;
