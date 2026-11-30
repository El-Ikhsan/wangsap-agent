import type { Uuid } from '../shared/types';
import type { Actor, RsvpStatus } from './rsvp-state-machine';

export interface Invitation {
  id: Uuid;
  botId: Uuid;
  contactId: Uuid;
  slotId: Uuid;
  positionCode: string;
  startsAt: Date;
  location: string | null;
  rsvpStatus: RsvpStatus;
  attendanceStatus: 'attended' | 'no_show' | null;
  needsReview: boolean;
}

export interface RsvpChange {
  invitationId: Uuid;
  from: RsvpStatus;
  to: RsvpStatus;
  actor: Actor;
  sourceMessageId?: Uuid;
  model?: string;
  promptVersion?: string;
}

/** Port: diimplementasikan oleh packages/db. Core tidak tahu SQL. */
export interface InvitationRepository {
  /** Undangan terdekat yang belum lewat untuk pasangan bot–kontak. */
  findActive(botId: Uuid, contactId: Uuid, now: Date): Promise<Invitation | null>;
  /** Update status + tulis invitation_events dalam satu transaksi. Gagal jika status sudah berubah (optimistic). */
  applyRsvpChange(change: RsvpChange): Promise<void>;
  markNeedsReview(
    invitationId: Uuid,
    sourceMessageId: Uuid | undefined,
    note: string,
  ): Promise<void>;
}
