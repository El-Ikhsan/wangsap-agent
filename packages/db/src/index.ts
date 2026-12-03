import type { Db } from './client';
import { AuditRepository } from './repositories/access/audit.repository';
import { RecruiterRepository } from './repositories/access/recruiter.repository';
import { SessionRepository } from './repositories/access/session.repository';
import { InvitationRepository } from './repositories/attendance/invitation.repository';
import { ReminderRepository } from './repositories/attendance/reminder.repository';
import { ReviewRepository } from './repositories/attendance/review.repository';
import { SlotRepository } from './repositories/attendance/slot.repository';
import { ChannelRepository } from './repositories/channels/channel.repository';
import { ChannelHealthRepository } from './repositories/channels/channel-health.repository';
import { WaAuthRepository } from './repositories/channels/wa-auth.repository';
import { ConversationRepository } from './repositories/messaging/conversation.repository';
import { FaqRepository } from './repositories/messaging/faq.repository';
import { InboxRepository } from './repositories/messaging/inbox.repository';
import { MessageRepository } from './repositories/messaging/message.repository';
import { OutboxRepository } from './repositories/messaging/outbox.repository';
import { RecapRepository } from './repositories/recap/recap.repository';
import { SettingsRepository } from './repositories/settings/settings.repository';

export { createDb, type Db, type DbHandle } from './client';
export { OptimisticLockError } from './repositories/attendance/invitation.repository';
/** Koneksi sendiri (di luar pool) — buat dengan DATABASE_URL, hanya di composition root wa-gateway. */
export { GatewayLockRepository } from './repositories/channels/gateway-lock.repository';
export { runMigrations } from './run-migrations';
export { seedDev } from './seed';

/**
 * Satu-satunya pintu ke database untuk apps (hanya dari composition root: src/index.ts, src/bin/).
 * Dikelompokkan per modul; setiap repository mengimplementasikan port @recap/core.
 */
export function createRepositories(db: Db) {
  return {
    access: {
      recruiters: new RecruiterRepository(db),
      sessions: new SessionRepository(db),
      audit: new AuditRepository(db),
    },
    channels: {
      channels: new ChannelRepository(db),
      waAuth: new WaAuthRepository(db),
      health: new ChannelHealthRepository(db),
    },
    messaging: {
      conversations: new ConversationRepository(db),
      faq: new FaqRepository(db),
      inbox: new InboxRepository(db),
      messages: new MessageRepository(db),
      outbox: new OutboxRepository(db),
    },
    attendance: {
      invitations: new InvitationRepository(db),
      slots: new SlotRepository(db),
      reminders: new ReminderRepository(db),
      review: new ReviewRepository(db),
    },
    recap: { recap: new RecapRepository(db) },
    settings: { settings: new SettingsRepository(db) },
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
