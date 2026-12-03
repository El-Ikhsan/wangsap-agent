import {
  assertCanActOn,
  compareInbox,
  type InboxFilter,
  type InboxRow,
  type InboxStore,
  isNoResponse,
  matchesInboxFilter,
  needsAttention,
  type OutboxStore,
  ownerScope,
  type Viewer,
} from '@recap/core';
import { NotFoundError, type ServiceContext, ValidationError } from '../shared';

/** Batas baris yang diambil sebelum difilter (skala ≤10 bot). */
const SCAN_LIMIT = 500;
const MESSAGE_LIMIT = 200;
const MAX_REPLY = 2000;

export type InboxItem = InboxRow & { noResponse: boolean };

/**
 * Kotak masuk recruiter: baca semua chat bot sendiri (admin: semua bot), lihat eskalasi
 * asisten, balas dari browser (lewat outbox, tercatat sebagai balasan manusia), tandai selesai.
 * Izin memakai cakupan `review` (recruiter: bot sendiri, admin: semua; supervisor tidak).
 */
export function createInboxService(
  deps: { inbox: InboxStore; outbox: Pick<OutboxStore, 'enqueue'> },
  ctx: ServiceContext,
) {
  const withFlags = (r: InboxRow, now: Date): InboxItem => ({
    ...r,
    noResponse: isNoResponse(r, now),
  });

  async function detailOrThrow(viewer: Viewer, conversationId: string) {
    const d = await deps.inbox.detail(conversationId, MESSAGE_LIMIT);
    if (!d) throw new NotFoundError('percakapan tidak ditemukan');
    assertCanActOn(viewer, 'review', d.row.ownerId);
    return d;
  }

  return {
    async list(viewer: Viewer, filter: InboxFilter, limit = 100): Promise<InboxItem[]> {
      const now = ctx.clock.now();
      const rows = await deps.inbox.list(ownerScope(viewer, 'review'), SCAN_LIMIT);
      return rows
        .filter((r) => matchesInboxFilter(r, filter, now))
        .sort(compareInbox)
        .slice(0, limit)
        .map((r) => withFlags(r, now));
    },

    /** Angka untuk badge menu & tab filter. */
    async summary(viewer: Viewer) {
      const now = ctx.clock.now();
      const rows = await deps.inbox.list(ownerScope(viewer, 'review'), SCAN_LIMIT);
      return {
        attention: rows.filter(needsAttention).length,
        noResponse: rows.filter((r) => isNoResponse(r, now)).length,
      };
    },

    async detail(viewer: Viewer, conversationId: string) {
      const d = await detailOrThrow(viewer, conversationId);
      return { ...d, row: withFlags(d.row, ctx.clock.now()) };
    },

    /**
     * Balas kandidat dari browser. `clientId` (UUID dari UI) mencegah kirim ganda saat klik
     * berulang/retry. Membalas = menangani → eskalasi yang menunggu selesai.
     */
    async reply(viewer: Viewer, conversationId: string, text: string, clientId: string) {
      const body = text.trim();
      if (!body) throw new ValidationError('pesan kosong');
      if (body.length > MAX_REPLY) throw new ValidationError(`pesan maks. ${MAX_REPLY} karakter`);
      await detailOrThrow(viewer, conversationId);
      await deps.outbox.enqueue({
        conversationId,
        kind: 'manual',
        body,
        idempotencyKey: `manual:${clientId}`,
      });
      await deps.inbox.resolve(conversationId);
      // Isi pesan tidak dicatat di audit (data kandidat).
      await ctx.audit(viewer, 'messaging:reply', { conversationId, length: body.length });
    },

    async resolve(viewer: Viewer, conversationId: string) {
      await detailOrThrow(viewer, conversationId);
      await deps.inbox.resolve(conversationId);
      await ctx.audit(viewer, 'messaging:resolve', { conversationId });
    },
  };
}

export type InboxService = ReturnType<typeof createInboxService>;
