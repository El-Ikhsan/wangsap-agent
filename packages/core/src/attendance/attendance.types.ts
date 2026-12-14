import type { Uuid } from '../shared';

export const RSVP_STATUSES = [
  'invited',
  'confirmed',
  'declined',
  'reschedule_requested',
  'no_response',
  /** Undangan lama yang sudah diganti undangan di slot lain (final; lihat `reschedule`). */
  'rescheduled',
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
  slotId: Uuid;
  rsvpStatus: RsvpStatus;
  attendanceStatus: AttendanceStatus | null;
  startsAt: Date;
}

export interface SlotRow {
  id: Uuid;
  positionCode: string;
  startsAt: Date;
  location: string | null;
  /** Teks undangan slot (template dengan isian {{...}}); null = template Pengaturan. */
  invitationText: string | null;
}

/**
 * Detail lowongan per posisi — semuanya opsional. Kolom kosong = asisten menjawab "akan
 * diinformasikan saat interview". Urutan di sini = urutan tampil di form & prompt asisten.
 */
export const POSITION_DETAIL_FIELDS = [
  'placement',
  'salary',
  'requirements',
  'workingHours',
  'benefits',
  'jobDescription',
  'notes',
] as const;
export type PositionDetailField = (typeof POSITION_DETAIL_FIELDS)[number];
export type PositionDetails = Record<PositionDetailField, string | null>;

/** Label Indonesia untuk form & prompt asisten. */
export const POSITION_DETAIL_LABEL: Record<PositionDetailField, string> = {
  placement: 'Penempatan',
  salary: 'Gaji',
  requirements: 'Syarat / kualifikasi',
  workingHours: 'Jam & hari kerja',
  benefits: 'Fasilitas / tunjangan',
  jobDescription: 'Tugas / deskripsi pekerjaan',
  notes: 'Info lain',
};

export const EMPTY_POSITION_DETAILS: PositionDetails = {
  placement: null,
  salary: null,
  requirements: null,
  workingHours: null,
  benefits: null,
  jobDescription: null,
  notes: null,
};

/** Posisi = lowongan: kode & judul (slot, rekap) + status dibuka + detail untuk asisten. */
export interface Position {
  code: string;
  title: string;
  /** Lowongan masih menerima pelamar. */
  isOpen: boolean;
  details: PositionDetails;
}

/** Jumlah undangan satu slot per status RSVP (hanya bot dalam scope viewer). */
export interface SlotInvitationCount {
  slotId: Uuid;
  rsvpStatus: RsvpStatus;
  count: number;
}

/** Undangan dalam satu slot — nomor lengkap (bukan untuk LLM). */
export interface SlotInvitationRow {
  invitationId: Uuid;
  botId: Uuid;
  botName: string;
  contactName: string | null;
  /** Nomor lengkap E.164 (keputusan pemilik produk 2026-12-14); '(LID)' bila tidak diketahui. */
  phone: string;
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
