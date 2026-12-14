import type {
  AuditLog,
  ChannelHealthStore,
  ChannelStore,
  FaqStore,
  InboxStore,
  InvitationStore,
  OutboxStore,
  RecapStore,
  RecruiterStore,
  ReviewStore,
  SessionStore,
  SettingsStore,
  SlotStore,
} from '@recap/core';
import { createAuthService } from './access/auth.service';
import { createUsersService } from './access/users.service';
import { createInvitationService } from './attendance/invitation.service';
import { createReviewService } from './attendance/review.service';
import { createChannelService } from './channels/channel.service';
import { createAssistantService } from './messaging/assistant.service';
import { createInboxService } from './messaging/inbox.service';
import { RecapService } from './recap/recap.service';
import { createSettingsService } from './settings/settings.service';
import { type ServiceOptions, serviceContext } from './shared';

export * from './access/auth.service';
export * from './access/users.service';
export * from './attendance/inbound.service';
export * from './attendance/invitation.service';
export * from './attendance/review.service';
export * from './channels/channel.service';
export * from './messaging/agent-reply.service';
export * from './messaging/assistant.service';
export * from './messaging/inbox.service';
export * from './recap/recap.service';
export * from './settings/settings.service';
export {
  ConflictError,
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
    channels: Pick<
      ChannelStore,
      'createBot' | 'moveToNumber' | 'ownerOf' | 'linkState' | 'relink' | 'botUsingPhone'
    >;
    health: ChannelHealthStore;
  };
  attendance: { invitations: InvitationStore; slots: SlotStore; review: ReviewStore };
  recap: { recap: RecapStore };
  settings: { settings: SettingsStore };
  messaging: { faq: FaqStore; inbox: InboxStore; outbox: Pick<OutboxStore, 'enqueue'> };
}

/**
 * Wiring use case CLI/MCP/API, dikelompokkan per modul.
 * `source` = asal aksi untuk audit: 'admin' (CLI) atau 'ui' (Admin API).
 * InboundService & AgentReplyService dirakit langsung oleh worker (butuh klasifier/logger).
 */
export function createServices(deps: ServiceDeps, opts: ServiceOptions = {}) {
  const ctx = serviceContext(deps.access.audit, opts);
  return {
    access: {
      auth: createAuthService(deps.access, opts.clock ? { clock: opts.clock } : {}),
      users: createUsersService(deps.access, ctx),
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
    messaging: {
      assistant: createAssistantService(
        {
          settings: deps.settings.settings,
          faq: deps.messaging.faq,
          channels: deps.channels.channels,
        },
        ctx,
      ),
      inbox: createInboxService(
        {
          ...deps.messaging,
          invitations: deps.attendance.invitations,
          settings: deps.settings.settings,
        },
        ctx,
      ),
    },
  };
}

export type Services = ReturnType<typeof createServices>;
