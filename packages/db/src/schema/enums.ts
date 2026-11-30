import type { Role } from '@recap/core';

/**
 * Nilai status disimpan sebagai text + CHECK (bukan pgEnum) supaya menambah nilai
 * cukup dengan migrasi biasa. Konstanta ini dipakai untuk CHECK dan untuk tipe TS.
 */
export const ROLES = ['recruiter', 'admin', 'supervisor'] as const satisfies readonly Role[];
/** Gagal compile bila ada Role di core yang belum masuk ROLES (CHECK di DB). */
export type RolesCoverCoreRoles =
  Exclude<Role, (typeof ROLES)[number]> extends never ? true : never;
const _rolesCoverCore: RolesCoverCoreRoles = true;
void _rolesCoverCore;
export const PROVIDERS = ['baileys', 'cloud_api'] as const;
export const WA_STATUSES = ['pending_qr', 'active', 'banned', 'retired'] as const;
export const CONVERSATION_STATES = ['open', 'escalated', 'closed'] as const;
export const DIRECTIONS = ['in', 'out'] as const;
export const SENDER_KINDS = ['contact', 'bot', 'human'] as const;
export const MESSAGE_TYPES = [
  'text',
  'image',
  'document',
  'audio',
  'location',
  'sticker',
  'other',
] as const;
export const DELIVERY_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed'] as const;
export const RSVP_STATUSES = [
  'invited',
  'confirmed',
  'declined',
  'reschedule_requested',
  'no_response',
] as const;
export const ATTENDANCE_STATUSES = ['attended', 'no_show'] as const;
export const EVENT_FIELDS = ['rsvp_status', 'attendance_status', 'needs_review'] as const;
export const ACTOR_KINDS = ['classifier', 'recruiter', 'system', 'agent'] as const;
export const OUTBOX_KINDS = ['invitation', 'reminder', 'template', 'agent', 'manual'] as const;
export const OUTBOX_STATUSES = ['pending', 'sending', 'sent', 'failed', 'cancelled'] as const;
export const AUDIT_SOURCES = ['mcp', 'admin', 'ui', 'system'] as const;

export type WaStatus = (typeof WA_STATUSES)[number];
export type OutboxKind = (typeof OUTBOX_KINDS)[number];
