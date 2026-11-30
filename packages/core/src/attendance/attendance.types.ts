import type { Uuid } from '../shared';

export const RSVP_STATUSES = [
  'invited',
  'confirmed',
  'declined',
  'reschedule_requested',
  'no_response',
] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export type Actor =
  | { kind: 'classifier'; confidence: number; classifier: string }
  | { kind: 'agent'; confidence: number }
  | { kind: 'recruiter'; recruiterId: string; reason?: string }
  | { kind: 'system' };

/** Fakta kehadiran hari-H — hanya diisi recruiter. */
export const ATTENDANCE_STATUSES = ['attended', 'no_show'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
/** Kolom yang dicatat di invitation_events. */
export const EVENT_FIELDS = ['rsvp_status', 'attendance_status', 'needs_review'] as const;
export const ACTOR_KINDS = ['classifier', 'recruiter', 'system', 'agent'] as const;

export interface Invitation {
  id: Uuid;
  botId: Uuid;
  contactId: Uuid;
  slotId: Uuid;
  positionCode: string;
  startsAt: Date;
  location: string | null;
  rsvpStatus: RsvpStatus;
  attendanceStatus: AttendanceStatus | null;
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

/** Ringkasan undangan untuk keputusan recruiter (getById). */
export interface InvitationSummary {
  rsvpStatus: RsvpStatus;
  attendanceStatus: AttendanceStatus | null;
  startsAt: Date;
}

export interface SlotRow {
  id: Uuid;
  positionCode: string;
  startsAt: Date;
  location: string | null;
}

/** Undangan yang ditandai needs_review (baris SQL mentah, snake_case). */
export interface NeedsReviewRow {
  invitation_id: Uuid;
  position_code: string;
  starts_at: Date;
  rsvp_status: string;
  last_message: string | null;
}
