import type { InboxRow } from './messaging.types';

/** Kandidat dianggap tidak merespons bila pesan terakhir kita tidak dibalas selama ini. */
export const NO_RESPONSE_HOURS = 24;

export const INBOX_FILTERS = ['attention', 'no_response', 'all'] as const;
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

export function matchesInboxFilter(r: InboxRow, filter: InboxFilter, now: Date): boolean {
  if (filter === 'attention') return needsAttention(r);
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
