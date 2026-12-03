import {
  assertCan,
  assertCanActOn,
  type ChannelStore,
  canRecordAttendance,
  decideRsvpTransition,
  hasScope,
  type InvitationStore,
  invitationMessage,
  maskPhone,
  ownerScope,
  PermissionDeniedError,
  RSVP_STATUSES,
  type RsvpStatus,
  type SlotStore,
  type Viewer,
} from '@recap/core';
import { NotFoundError, phoneOrThrow, type ServiceContext, ValidationError } from '../shared';

/**
 * Slot, undangan, kehadiran, override RSVP (CLI & Admin API).
 * Semua menerima Viewer yang SUDAH terautentikasi. Aturan & izin dari core, data lewat port.
 * Setiap aksi tulis tercatat di audit_log dengan `source` adapter.
 */
export function createInvitationService(
  deps: {
    invitations: InvitationStore;
    slots: SlotStore;
    channels: Pick<ChannelStore, 'ownerOf'>;
  },
  ctx: ServiceContext,
) {
  /** Pemilik bot dari undangan; keputusan boleh/tidak tetap di core. */
  const invitationOwner = async (invitationId: string) => {
    const ownerId = await deps.invitations.ownerOf(invitationId);
    if (!ownerId) throw new NotFoundError('undangan tidak ditemukan');
    return ownerId;
  };

  return {
    async createSlot(viewer: Viewer, o: { position: string; at: string; location?: string }) {
      // Slot belum terikat bot: cukup punya hak undang (own/all).
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      const startsAt = new Date(o.at);
      if (Number.isNaN(startsAt.getTime()))
        throw new ValidationError('format --at tidak valid (ISO dengan zona, mis. +07:00)');
      const slot = await deps.slots.createSlot({
        positionCode: o.position,
        startsAt,
        location: o.location ?? null,
        createdBy: viewer.recruiterId,
      });
      await ctx.audit(viewer, 'slot:create', { slotId: slot.id, position: o.position, at: o.at });
      return slot;
    },

    /**
     * Slot interview (belum terikat bot) — untuk yang berhak mengundang.
     * `counts` = jumlah undangan per status RSVP, hanya undangan di bot dalam scope viewer.
     */
    async listSlots(
      viewer: Viewer,
      range: { dateFrom: string; dateTo: string; positionCode?: string },
    ) {
      const ownerId = ownerScope(viewer, 'invite');
      const slots = await deps.slots.listSlots(range);
      const counts = await deps.slots.invitationCounts(
        slots.map((s) => s.id),
        ownerId,
      );
      return slots.map((s) => {
        const c = Object.fromEntries(RSVP_STATUSES.map((st) => [st, 0])) as Record<
          RsvpStatus,
          number
        >;
        for (const r of counts) if (r.slotId === s.id) c[r.rsvpStatus] += r.count;
        return { ...s, counts: c };
      });
    },

    /** Satu slot + undangannya (hanya bot dalam scope invite viewer). */
    async slotInvitations(viewer: Viewer, slotId: string) {
      const ownerId = ownerScope(viewer, 'invite');
      const slot = await deps.slots.getSlot(slotId);
      if (!slot) throw new NotFoundError('slot tidak ditemukan');
      return { slot, invitations: await deps.invitations.listBySlot(slotId, ownerId) };
    },

    /** Daftar posisi (dropdown) — untuk siapa pun yang bisa melihat rekap atau mengundang. */
    async listPositions(viewer: Viewer) {
      if (!hasScope(viewer, 'invite') && !hasScope(viewer, 'recap'))
        throw new PermissionDeniedError('invite');
      return deps.slots.listPositions();
    },

    /** Tambah posisi / ubah judulnya (settings:manage). Kode dipakai di slot & rekap, jadi tetap. */
    async upsertPosition(viewer: Viewer, p: { code: string; title: string }) {
      assertCan(viewer, 'settings:manage');
      const code = p.code.trim().toUpperCase();
      const title = p.title.trim();
      if (!/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(code))
        throw new ValidationError('kode posisi 1–20 karakter: huruf, angka, - atau _');
      if (!title) throw new ValidationError('judul posisi wajib diisi');
      await deps.slots.upsertPosition({ code, title });
      await ctx.audit(viewer, 'position:upsert', { code });
      return { code, title };
    },

    async invite(
      viewer: Viewer,
      o: { botId: string; slotId: string; phone: string; name?: string },
    ) {
      const ownerId = await deps.channels.ownerOf(o.botId);
      if (!ownerId) throw new NotFoundError(`bot ${o.botId} tidak ditemukan`);
      assertCanActOn(viewer, 'invite', ownerId);
      const phoneE164 = phoneOrThrow(o.phone);
      const res = await deps.invitations.invite({
        botId: o.botId,
        slotId: o.slotId,
        phoneE164,
        ...(o.name ? { name: o.name } : {}),
        renderMessage: (slot) => invitationMessage({ ...slot, name: o.name }),
      });
      // Nomor kandidat hanya dalam bentuk tersamar di audit.
      await ctx.audit(viewer, 'invite', {
        invitationId: res.invitationId,
        botId: o.botId,
        slotId: o.slotId,
        phone: maskPhone(phoneE164),
      });
      return res;
    },

    async markAttendance(
      viewer: Viewer,
      o: { invitationId: string; status: 'attended' | 'no_show' },
    ) {
      assertCanActOn(viewer, 'attendance', await invitationOwner(o.invitationId));
      const inv = await deps.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      if (!canRecordAttendance(inv.startsAt, ctx.clock.now())) {
        throw new ValidationError('kehadiran baru bisa diisi saat/sesudah jadwal');
      }
      await deps.invitations.recordAttendance({
        invitationId: o.invitationId,
        status: o.status,
        previous: inv.attendanceStatus,
        recruiterId: viewer.recruiterId,
      });
      await ctx.audit(viewer, 'attendance:mark', {
        invitationId: o.invitationId,
        status: o.status,
      });
    },

    /** Override RSVP manual (mis. hasil cek needs_review) — lewat state machine yang sama. */
    async setRsvp(viewer: Viewer, o: { invitationId: string; to: RsvpStatus; reason?: string }) {
      // Override RSVP = keputusan review (needs_review) → izin review.
      assertCanActOn(viewer, 'review', await invitationOwner(o.invitationId));
      const inv = await deps.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      const recruiterActor = {
        kind: 'recruiter' as const,
        recruiterId: viewer.recruiterId,
        ...(o.reason ? { reason: o.reason } : {}),
      };
      const d = decideRsvpTransition(inv.rsvpStatus, o.to, recruiterActor, 0);
      if (!d.ok) throw new ValidationError(`transisi ditolak: ${d.reason}`);
      await deps.invitations.applyRsvpChange({
        invitationId: o.invitationId,
        from: d.from,
        to: d.to,
        actor: recruiterActor,
      });
      await ctx.audit(viewer, 'rsvp:set', { invitationId: o.invitationId, from: d.from, to: d.to });
    },
  };
}

export type InvitationService = ReturnType<typeof createInvitationService>;
