import type { InboxRow } from './messaging.types';

/** Kandidat dianggap tidak merespons bila pesan terakhir kita tidak dibalas selama ini. */
export const NO_RESPONSE_HOURS = 24;

/** `ai_off` = chat yang AI-nya nonaktif (recruiter menangani sendiri). */
export const INBOX_FILTERS = ['attention', 'ai_off', 'no_response', 'all'] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

type Times = Pick<InboxRow, 'lastInboundAt' | 'lastOutboundAt'>;

/**
 * Pesan terakhir dari kita (bot/recruiter) belum dibalas kandidat ≥ 24 jam.
 * Dihitung saat dibaca (tidak disimpan): begitu kandidat membalas, label hilang sendiri.
 */
export function isNoResponse(r: Times, now: Date, hours = NO_RESPONSE_HOURS): boolean {
  if (!r.lastOutboundAt) return false;
  if (r.lastInboundAt && r.lastInboundAt >= r.lastOutboundAt) return false;
  return now.getTime() - r.lastOutboundAt.getTime() >= hours * 3_600_000;
}

/** Perlu tindakan recruiter: diteruskan asisten atau RSVP perlu dicek. */
export function needsAttention(r: Pick<InboxRow, 'escalation' | 'needsReview'>): boolean {
  return r.escalation !== null || r.needsReview;
}

export function matchesInboxFilter(
  r: InboxRow & { agentPaused: boolean },
  filter: InboxFilter,
  now: Date,
): boolean {
  if (filter === 'attention') return needsAttention(r);
  if (filter === 'ai_off') return r.agentPaused;
  if (filter === 'no_response') return isNoResponse(r, now);
  return true;
}

/** Urutan kotak masuk: perlu tindakan dulu (eskalasi terlama di atas), lalu pesan terbaru. */
export function compareInbox(a: InboxRow, b: InboxRow): number {
  const rank = (r: InboxRow) => (r.escalation ? 0 : r.needsReview ? 1 : 2);
  const d = rank(a) - rank(b);
  if (d !== 0) return d;
  if (a.escalation && b.escalation)
    return a.escalation.since.getTime() - b.escalation.since.getTime();
  return (b.lastMessage?.at.getTime() ?? 0) - (a.lastMessage?.at.getTime() ?? 0);
}

/**
 * Jenis review di kotak masuk (label untuk recruiter):
 *  - off_hours: diteruskan asisten di luar jam kerja — kandidat sudah dibalas otomatis
 *    "di luar jam kerja", tetap perlu dijawab recruiter;
 *  - unanswered: diteruskan asisten di jam kerja — asisten diam, kandidat BELUM dibalas;
 *  - rsvp: konfirmasi kehadiran perlu dicek (needs_review undangan).
 */
export const REVIEW_KINDS = ['unanswered', 'off_hours', 'rsvp'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

export const REVIEW_LABEL: Record<ReviewKind, string> = {
  unanswered: 'Review · belum dibalas',
  off_hours: 'Review · di luar jam kerja',
  rsvp: 'Review · konfirmasi kehadiran',
};

export function reviewKind(r: Pick<InboxRow, 'escalation' | 'needsReview'>): ReviewKind | null {
  if (r.escalation) return r.escalation.offHours ? 'off_hours' : 'unanswered';
  return r.needsReview ? 'rsvp' : null;
}

/**
 * Review yang belum dilihat recruiter di Admin UI (seperti chat belum dibaca di WhatsApp):
 * perlu tindakan dan belum pernah dibuka, atau ada pesan kandidat / eskalasi baru sesudah
 * terakhir dibuka.
 */
export function isUnseenReview(
  r: Pick<InboxRow, 'escalation' | 'needsReview' | 'seenAt' | 'lastInboundAt'>,
): boolean {
  if (!needsAttention(r)) return false;
  if (!r.seenAt) return true;
  const seen = r.seenAt.getTime();
  return (
    (r.lastInboundAt !== null && r.lastInboundAt.getTime() > seen) ||
    (r.escalation !== null && r.escalation.since.getTime() > seen)
  );
}

/**
 * Status AI di satu chat. `since` = awal AI nonaktif (balasan manual terakhir recruiter atau
 * tombol "Matikan AI"), null = AI aktif. Aktif lagi otomatis `hours` jam sesudahnya;
 * `hours` ≤ 0 = hanya lewat tombol "Aktifkan AI".
 */
export function agentPauseState(
  since: Date | null,
  hours: number,
  now: Date,
): { paused: boolean; resumesAt: Date | null } {
  if (!since) return { paused: false, resumesAt: null };
  if (!(hours > 0)) return { paused: true, resumesAt: null };
  const resumesAt = new Date(since.getTime() + hours * 3_600_000);
  return resumesAt > now ? { paused: true, resumesAt } : { paused: false, resumesAt: null };
}
