import {
  agentPauseState,
  assertCanActOn,
  compareInbox,
  type InboxFilter,
  type InboxRow,
  type InboxStore,
  type InvitationStore,
  isNoResponse,
  isUnseenReview,
  matchesInboxFilter,
  needsAttention,
  type OutboxStore,
  ownerScope,
  type ReviewKind,
  reviewKind,
  SETTINGS,
  type SettingsReader,
  type Viewer,
} from '@recap/core';
import { NotFoundError, type ServiceContext, ValidationError } from '../shared';

/** Batas baris yang diambil sebelum difilter (skala ≤10 bot). */
const SCAN_LIMIT = 500;
const MESSAGE_LIMIT = 200;
const MAX_REPLY = 2000;

export type InboxItem = InboxRow & {
  /** AI nonaktif di chat ini sekarang (sudah memperhitungkan aktif-lagi-otomatis). */
  agentPaused: boolean;
  /** Kapan AI aktif lagi otomatis; null = tidak dijadwalkan (aktif / hanya manual). */
  aiResumesAt: Date | null;
  noResponse: boolean;
  /** Jenis review untuk label (null = tidak perlu tindakan). */
  review: ReviewKind | null;
  /** Review belum dilihat recruiter di Admin UI (notif ala WhatsApp). */
  unseen: boolean;
};

/**
 * Kotak masuk recruiter: baca semua chat bot sendiri (admin: semua bot), lihat eskalasi
 * asisten, balas dari browser (lewat outbox, tercatat sebagai balasan manusia), tandai selesai.
 * Izin memakai cakupan `review` (recruiter: bot sendiri, admin: semua; supervisor tidak).
 */
export function createInboxService(
  deps: {
    inbox: InboxStore;
    outbox: Pick<OutboxStore, 'enqueue'>;
    invitations: Pick<InvitationStore, 'clearNeedsReview'>;
    settings: SettingsReader;
  },
  ctx: ServiceContext,
) {
  /** Jam aktif-lagi-otomatis per bot (pengaturan bisa berbeda per bot; ≤10 bot). */
  async function resumeHoursFor(rows: InboxRow[]) {
    const map = new Map<string, number>();
    for (const botId of new Set(rows.map((r) => r.botId)))
      map.set(
        botId,
        await deps.settings.get(
          SETTINGS.agentAutoResumeHours.key,
          SETTINGS.agentAutoResumeHours.fallback,
          botId,
        ),
      );
    return map;
  }

  const withFlags = (r: InboxRow, now: Date, hours: Map<string, number>): InboxItem => {
    const pause = agentPauseState(
      r.agentPausedSince,
      hours.get(r.botId) ?? SETTINGS.agentAutoResumeHours.fallback,
      now,
    );
    return {
      ...r,
      noResponse: isNoResponse(r, now),
      review: reviewKind(r),
      unseen: isUnseenReview(r),
      agentPaused: pause.paused,
      aiResumesAt: pause.resumesAt,
    };
  };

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
      const hours = await resumeHoursFor(rows);
      return rows
        .map((r) => withFlags(r, now, hours))
        .filter((r) => matchesInboxFilter(r, filter, now))
        .sort(compareInbox)
        .slice(0, limit);
    },

    /** Angka untuk badge menu & tab filter. */
    async summary(viewer: Viewer) {
      const now = ctx.clock.now();
      const rows = await deps.inbox.list(ownerScope(viewer, 'review'), SCAN_LIMIT);
      const hours = await resumeHoursFor(rows);
      const items = rows.map((r) => withFlags(r, now, hours));
      return {
        attention: rows.filter(needsAttention).length,
        noResponse: rows.filter((r) => isNoResponse(r, now)).length,
        /** Review yang belum dilihat recruiter — badge hijau ala WhatsApp. */
        unseen: rows.filter(isUnseenReview).length,
        /** Chat yang AI-nya nonaktif (tab "AI nonaktif"). */
        aiOff: items.filter((r) => r.agentPaused).length,
      };
    },

    async detail(viewer: Viewer, conversationId: string) {
      const d = await detailOrThrow(viewer, conversationId);
      return { ...d, row: withFlags(d.row, ctx.clock.now(), await resumeHoursFor([d.row])) };
    },

    /**
     * Aktifkan lagi (enabled=true) / matikan balasan AI untuk satu chat. Membalas manual —
     * dari dashboard atau langsung dari WhatsApp — otomatis menonaktifkan AI.
     */
    /**
     * Aktifkan lagi / matikan AI di chat ini. `replyNow` (saat mengaktifkan): AI langsung
     * membalas pesan kandidat yang belum dibalas — tanpa menunggu kandidat menulis lagi.
     */
    async setAgent(viewer: Viewer, conversationId: string, enabled: boolean, replyNow = false) {
      await detailOrThrow(viewer, conversationId);
      await deps.inbox.setAgentPaused(conversationId, !enabled);
      if (enabled && replyNow) await deps.inbox.requestAgentReply(conversationId);
      await ctx.audit(viewer, enabled ? 'messaging:agent_on' : 'messaging:agent_off', {
        conversationId,
        ...(enabled && replyNow ? { replyNow: true } : {}),
      });
    },

    /** Recruiter membuka chat di Admin UI → notif "belum dilihat" hilang (tanpa audit: hanya baca). */
    async markSeen(viewer: Viewer, conversationId: string) {
      await detailOrThrow(viewer, conversationId);
      await deps.inbox.markSeen(conversationId);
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
      // Recruiter mengambil alih → AI di chat ini nonaktif sampai diaktifkan lagi (tanpa jawaban ganda).
      await deps.inbox.setAgentPaused(conversationId, true);
      // Isi pesan tidak dicatat di audit (data kandidat).
      await ctx.audit(viewer, 'messaging:reply', { conversationId, length: body.length });
    },

    /**
     * "Selesai": percakapan sudah ditangani recruiter → eskalasi asisten ditutup DAN review
     * undangan kandidat ini selesai dengan status RSVP tetap (sama dengan "Status sudah benar").
     * Mengubah status RSVP tetap lewat keputusan review (decideRsvpTransition).
     */
    async resolve(viewer: Viewer, conversationId: string) {
      const d = await detailOrThrow(viewer, conversationId);
      await deps.inbox.resolve(conversationId);
      await ctx.audit(viewer, 'messaging:resolve', { conversationId });
      for (const inv of d.invitations.filter((i) => i.needsReview)) {
        if (await deps.invitations.clearNeedsReview(inv.invitationId, viewer.recruiterId))
          await ctx.audit(viewer, 'rsvp:keep', { invitationId: inv.invitationId, conversationId });
      }
    },
  };
}

export type InboxService = ReturnType<typeof createInboxService>;
