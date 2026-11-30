import {
  assertCan,
  assertCanActOn,
  type Clock,
  canRecordAttendance,
  decideRsvpTransition,
  hasScope,
  invitationMessage,
  normalizePhone,
  PermissionDeniedError,
  type RsvpStatus,
  systemClock,
  type Viewer,
} from '@recap/core';
import { NotFoundError, ValidationError } from './errors';
import type { ServiceRepos } from './ports';

/**
 * Use case tulis (dipakai CLI, dan nanti Admin API). Semua menerima Viewer yang SUDAH
 * terautentikasi; cara mendapatkannya (email CLI, cookie, token) urusan adapter.
 * Aturan bisnis & izin dari core, akses data lewat repository. Tidak ada query di sini.
 */
export function adminCommands(
  repos: Pick<ServiceRepos, 'recruiters' | 'channels' | 'recruitment' | 'invitations' | 'settings'>,
  clock: Clock = systemClock,
) {
  const phoneOrThrow = (raw: string) => {
    const p = normalizePhone(raw);
    if (!p) throw new ValidationError(`nomor tidak valid: ${raw}`);
    return p;
  };
  /** Pemilik bot dari undangan; keputusan boleh/tidak tetap di core. */
  const invitationOwner = async (invitationId: string) => {
    const ownerId = await repos.invitations.ownerOf(invitationId);
    if (!ownerId) throw new NotFoundError('undangan tidak ditemukan');
    return ownerId;
  };

  /** Cari viewer dari email — dipakai adapter yang mengidentifikasi user lewat email (CLI). */
  const viewerByEmail = async (email: string): Promise<Viewer> => {
    const v = await repos.recruiters.findViewerByEmail(email);
    if (!v) throw new NotFoundError(`recruiter ${email} tidak ditemukan`);
    return v;
  };

  return {
    viewerByEmail,

    /**
     * Buat bot untuk recruiter `ownerEmail`. Belum ada cek izin (perilaku lama dipertahankan;
     * lihat pertanyaan terbuka di revisi-01 Fase 1).
     */
    async createBot(o: { name: string; ownerEmail: string; phone: string }) {
      const owner = await viewerByEmail(o.ownerEmail);
      return repos.channels.createBot({
        name: o.name,
        ownerId: owner.recruiterId,
        phoneE164: phoneOrThrow(o.phone),
      });
    },

    async moveBotToNumber(
      viewer: Viewer,
      o: { botId: string; phone: string; reason: 'banned' | 'retired' },
    ) {
      assertCan(viewer, 'channel:manage');
      return repos.channels.moveToNumber({
        botId: o.botId,
        phoneE164: phoneOrThrow(o.phone),
        reason: o.reason,
        actorId: viewer.recruiterId,
      });
    },

    async createSlot(viewer: Viewer, o: { position: string; at: string; location?: string }) {
      // Slot belum terikat bot: cukup punya hak undang (own/all).
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      const startsAt = new Date(o.at);
      if (Number.isNaN(startsAt.getTime()))
        throw new ValidationError('format --at tidak valid (ISO dengan zona, mis. +07:00)');
      return repos.recruitment.createSlot({
        positionCode: o.position,
        startsAt,
        location: o.location ?? null,
        createdBy: viewer.recruiterId,
      });
    },

    async invite(
      viewer: Viewer,
      o: { botId: string; slotId: string; phone: string; name?: string },
    ) {
      const ownerId = await repos.channels.ownerOf(o.botId);
      if (!ownerId) throw new NotFoundError(`bot ${o.botId} tidak ditemukan`);
      assertCanActOn(viewer, 'invite', ownerId);
      return repos.recruitment.invite({
        botId: o.botId,
        slotId: o.slotId,
        phoneE164: phoneOrThrow(o.phone),
        ...(o.name ? { name: o.name } : {}),
        renderMessage: (slot) => invitationMessage({ ...slot, name: o.name }),
      });
    },

    async markAttendance(
      viewer: Viewer,
      o: { invitationId: string; status: 'attended' | 'no_show' },
    ) {
      assertCanActOn(viewer, 'attendance', await invitationOwner(o.invitationId));
      const inv = await repos.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      if (!canRecordAttendance(inv.startsAt, clock.now())) {
        throw new ValidationError('kehadiran baru bisa diisi saat/sesudah jadwal');
      }
      await repos.invitations.recordAttendance({
        invitationId: o.invitationId,
        status: o.status,
        previous: inv.attendanceStatus,
        recruiterId: viewer.recruiterId,
      });
    },

    /** Override RSVP manual (mis. hasil cek needs_review) — lewat state machine yang sama. */
    async setRsvp(viewer: Viewer, o: { invitationId: string; to: RsvpStatus; reason?: string }) {
      // Override RSVP = keputusan review (needs_review) → izin review.
      assertCanActOn(viewer, 'review', await invitationOwner(o.invitationId));
      const inv = await repos.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      const recruiterActor = {
        kind: 'recruiter' as const,
        recruiterId: viewer.recruiterId,
        ...(o.reason ? { reason: o.reason } : {}),
      };
      const d = decideRsvpTransition(inv.rsvpStatus, o.to, recruiterActor, 0);
      if (!d.ok) throw new ValidationError(`transisi ditolak: ${d.reason}`);
      await repos.invitations.applyRsvpChange({
        invitationId: o.invitationId,
        from: d.from,
        to: d.to,
        actor: recruiterActor,
      });
    },

    /** `value` berupa teks JSON; bila bukan JSON valid disimpan sebagai string apa adanya. */
    async setSetting(viewer: Viewer, o: { key: string; value: string; botId?: string }) {
      assertCan(viewer, 'settings:manage');
      let value: unknown;
      try {
        value = JSON.parse(o.value);
      } catch {
        value = o.value;
      }
      await repos.settings.set({
        key: o.key,
        value,
        actorId: viewer.recruiterId,
        ...(o.botId ? { botId: o.botId } : {}),
      });
    },
  };
}

export type AdminCommands = ReturnType<typeof adminCommands>;
