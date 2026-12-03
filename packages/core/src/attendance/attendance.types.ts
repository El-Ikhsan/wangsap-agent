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

/** Posisi yang dibuka (dropdown UI). */
export interface Position {
  code: string;
  title: string;
}

/** Jumlah undangan satu slot per status RSVP (hanya bot dalam scope viewer). */
export interface SlotInvitationCount {
  slotId: Uuid;
  rsvpStatus: RsvpStatus;
  count: number;
}

/** Undangan dalam satu slot — nomor sudah tersamar di repository. */
export interface SlotInvitationRow {
  invitationId: Uuid;
  botId: Uuid;
  botName: string;
  contactName: string | null;
  /** Tersamar; '(LID)' bila nomor tidak diketahui. */
  phoneMasked: string;
  rsvpStatus: RsvpStatus;
  attendanceStatus: AttendanceStatus | null;
  needsReview: boolean;
}

/** Undangan yang ditandai needs_review (baris SQL mentah, snake_case). */
export interface NeedsReviewRow {
  invitation_id: Uuid;
  /** Percakapan kandidat di bot ini (untuk "Buka chat"); null bila belum ada pesan. */
  conversation_id: Uuid | null;
  position_code: string;
  starts_at: Date;
  rsvp_status: string;
  last_message: string | null;
  /** Hanya untuk UI recruiter — services membuangnya dari output MCP (jangan kirim ke LLM). */
  contact_name: string | null;
  /** Sudah tersamar (maskPhone) di repository; '(LID)' bila nomor tidak diketahui. */
  phone_masked: string;
}
