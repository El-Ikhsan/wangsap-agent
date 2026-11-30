import {
  assertCan,
  assertCanActOn,
  canRecordAttendance,
  decideRsvpTransition,
  hasScope,
  invitationMessage,
  normalizePhone,
  type Permission,
  PermissionDeniedError,
  type RsvpStatus,
  systemClock,
  type Viewer,
} from '@recap/core';
import type { Repositories } from '@recap/db';

/**
 * Use case admin. Aturan bisnis dari core, akses data lewat repository.
 * Tidak ada query di sini.
 */
export function adminCommands(repos: Repositories) {
  const phoneOrThrow = (raw: string) => {
    const p = normalizePhone(raw);
    if (!p) throw new Error(`nomor tidak valid: ${raw}`);
    return p;
  };
  /** Cari viewer dari email; bila `permission` diberikan, viewer wajib memilikinya. */
  const actor = async (email: string, permission?: Permission): Promise<Viewer> => {
    const v = await repos.recruiters.findViewerByEmail(email);
    if (!v) throw new Error(`recruiter ${email} tidak ditemukan`);
    if (permission) assertCan(v, permission);
    return v;
  };
  /** Pemilik bot dari undangan; keputusan boleh/tidak tetap di core. */
  const invitationOwner = async (invitationId: string) => {
    const ownerId = await repos.invitations.ownerOf(invitationId);
    if (!ownerId) throw new Error('undangan tidak ditemukan');
    return ownerId;
  };

  return {
    async createBot(o: { name: string; ownerEmail: string; phone: string }) {
      const owner = await actor(o.ownerEmail);
      return repos.channels.createBot({
        name: o.name,
        ownerId: owner.recruiterId,
        phoneE164: phoneOrThrow(o.phone),
      });
    },

    async moveBotToNumber(o: {
      botId: string;
      phone: string;
      reason: 'banned' | 'retired';
      actorEmail: string;
    }) {
      const a = await actor(o.actorEmail, 'channel:manage');
      return repos.channels.moveToNumber({
        botId: o.botId,
        phoneE164: phoneOrThrow(o.phone),
        reason: o.reason,
        actorId: a.recruiterId,
      });
    },

    async createSlot(o: { position: string; at: string; location?: string; actorEmail: string }) {
      const a = await actor(o.actorEmail);
      // Slot belum terikat bot: cukup punya hak undang (own/all).
      if (!hasScope(a, 'invite')) throw new PermissionDeniedError('invite');
      const startsAt = new Date(o.at);
      if (Number.isNaN(startsAt.getTime()))
        throw new Error('format --at tidak valid (ISO dengan zona, mis. +07:00)');
      return repos.recruitment.createSlot({
        positionCode: o.position,
        startsAt,
        location: o.location ?? null,
        createdBy: a.recruiterId,
      });
    },

    async invite(o: {
      botId: string;
      slotId: string;
      phone: string;
      name?: string;
      actorEmail: string;
    }) {
      const a = await actor(o.actorEmail);
      const ownerId = await repos.channels.ownerOf(o.botId);
      if (!ownerId) throw new Error(`bot ${o.botId} tidak ditemukan`);
      assertCanActOn(a, 'invite', ownerId);
      return repos.recruitment.invite({
        botId: o.botId,
        slotId: o.slotId,
        phoneE164: phoneOrThrow(o.phone),
        ...(o.name ? { name: o.name } : {}),
        renderMessage: (slot) => invitationMessage({ ...slot, name: o.name }),
      });
    },

    async markAttendance(o: {
      invitationId: string;
      status: 'attended' | 'no_show';
      actorEmail: string;
    }) {
      const a = await actor(o.actorEmail);
      assertCanActOn(a, 'attendance', await invitationOwner(o.invitationId));
      const inv = await repos.invitations.getById(o.invitationId);
      if (!inv) throw new Error('undangan tidak ditemukan');
      if (!canRecordAttendance(inv.startsAt, systemClock.now())) {
        throw new Error('kehadiran baru bisa diisi saat/sesudah jadwal');
      }
      await repos.invitations.recordAttendance({
        invitationId: o.invitationId,
        status: o.status,
        previous: inv.attendanceStatus,
        recruiterId: a.recruiterId,
      });
    },

    /** Override RSVP manual (mis. hasil cek needs_review) — lewat state machine yang sama. */
    async setRsvp(o: {
      invitationId: string;
      to: RsvpStatus;
      actorEmail: string;
      reason?: string;
    }) {
      const a = await actor(o.actorEmail);
      // Override RSVP = keputusan review (needs_review) → izin review.
      assertCanActOn(a, 'review', await invitationOwner(o.invitationId));
      const inv = await repos.invitations.getById(o.invitationId);
      if (!inv) throw new Error('undangan tidak ditemukan');
      const recruiterActor = {
        kind: 'recruiter' as const,
        recruiterId: a.recruiterId,
        ...(o.reason ? { reason: o.reason } : {}),
      };
      const d = decideRsvpTransition(inv.rsvpStatus, o.to, recruiterActor, 0);
      if (!d.ok) throw new Error(`transisi ditolak: ${d.reason}`);
      await repos.invitations.applyRsvpChange({
        invitationId: o.invitationId,
        from: d.from,
        to: d.to,
        actor: recruiterActor,
      });
    },

    async setSetting(o: { key: string; value: string; botId?: string; actorEmail: string }) {
      const a = await actor(o.actorEmail, 'settings:manage');
      let value: unknown;
      try {
        value = JSON.parse(o.value);
      } catch {
        value = o.value;
      }
      await repos.settings.set({
        key: o.key,
        value,
        actorId: a.recruiterId,
        ...(o.botId ? { botId: o.botId } : {}),
      });
    },
  };
}
