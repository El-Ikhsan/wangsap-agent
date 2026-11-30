import type { Db } from './client';
import { ChannelRepository, WaAuthRepository } from './repositories/channel.repository';
import { ConversationRepository } from './repositories/conversation.repository';
import { PgInvitationRepository } from './repositories/invitation.repository';
import { MessageRepository } from './repositories/message.repository';
import { OpsReader } from './repositories/ops.reader';
import { OutboxRepository } from './repositories/outbox.repository';
import { PgRecapReader } from './repositories/recap.reader';
import { RecruiterRepository } from './repositories/recruiter.repository';
import { RecruitmentRepository } from './repositories/recruitment.repository';
import { RemindersRepository } from './repositories/reminders.repository';
import { SessionRepository } from './repositories/session.repository';
import { PgSettingsRepository } from './repositories/settings.repository';

export { createDb, type Db, type DbHandle } from './client';
export { runMigrations } from './migrate';
export { OptimisticLockError } from './repositories/invitation.repository';
export type { SavedInbound } from './repositories/message.repository';
export type { ClaimedOutbox } from './repositories/outbox.repository';
export type { SessionRecord } from './repositories/session.repository';
export { seedDev } from './seed';

/**
 * Satu-satunya pintu ke database untuk apps. Apps tidak mengimpor drizzle-orm/pg
 * secara langsung (dijaga oleh `bun run arch`).
 */
export function createRepositories(db: Db) {
  return {
    channels: new ChannelRepository(db),
    waAuth: new WaAuthRepository(db),
    messages: new MessageRepository(db),
    outbox: new OutboxRepository(db),
    conversations: new ConversationRepository(db),
    invitations: new PgInvitationRepository(db),
    recruitment: new RecruitmentRepository(db),
    reminders: new RemindersRepository(db),
    recruiters: new RecruiterRepository(db),
    recap: new PgRecapReader(db),
    ops: new OpsReader(db),
    settings: new PgSettingsRepository(db),
    sessions: new SessionRepository(db),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
