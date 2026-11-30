import {
  assertCan,
  assertCanActOn,
  type Clock,
  canRecordAttendance,
  decideRsvpTransition,
  hasScope,
  invitationMessage,
  maskPhone,
  normalizePhone,
  PermissionDeniedError,
  type RsvpStatus,
  SETTINGS,
  systemClock,
  type Viewer,
} from '@recap/core';
import { NotFoundError, ValidationError } from './errors';
import type { AuditSource, ServiceRepos } from './ports';

const KNOWN_SETTINGS = new Map<string, unknown>(
  Object.values(SETTINGS).map((s) => [s.key, s.fallback]),
);

/** Hanya kunci yang dikenal core, dengan tipe nilai sama dengan nilai bawaannya. */
function validateSetting(key: string, value: unknown) {
  if (!KNOWN_SETTINGS.has(key)) {
    throw new ValidationError(
      `kunci pengaturan tidak dikenal: ${key} (pilihan: ${[...KNOWN_SETTINGS.keys()].join(', ')})`,
    );
  }
  const expected = typeof KNOWN_SETTINGS.get(key);
  if (typeof value !== expected || (expected === 'number' && !Number.isFinite(value))) {
    throw new ValidationError(`nilai ${key} harus bertipe ${expected}`);
  }
}

/**
 * Use case tulis (CLI & Admin API). Semua menerima Viewer yang SUDAH terautentikasi;
 * cara mendapatkannya (email CLI, cookie, token) urusan adapter.
 * Aturan bisnis & izin dari core, akses data lewat repository. Tidak ada query di sini.
 * Setiap aksi tulis tercatat di audit_log dengan `source` adapter ('admin' = CLI, 'ui' = API).
 */
export function adminCommands(
  repos: Pick<ServiceRepos, 'access' | 'channels' | 'attendance' | 'settings'>,
  opts: { clock?: Clock; source?: AuditSource } = {},
) {
  const clock = opts.clock ?? systemClock;
  const source = opts.source ?? 'admin';
  const audit = (viewer: Viewer, action: string, params: Record<string, unknown>) =>
    repos.access.audit.audit({ recruiterId: viewer.recruiterId, source, action, params });

  const phoneOrThrow = (raw: string) => {
    const p = normalizePhone(raw);
    if (!p) throw new ValidationError(`nomor tidak valid: ${raw}`);
    return p;
  };
  /** Pemilik bot dari undangan; keputusan boleh/tidak tetap di core. */
  const invitationOwner = async (invitationId: string) => {
    const ownerId = await repos.attendance.invitations.ownerOf(invitationId);
    if (!ownerId) throw new NotFoundError('undangan tidak ditemukan');
    return ownerId;
  };

  /** Cari viewer dari email — dipakai adapter yang mengidentifikasi user lewat email (CLI). */
  const viewerByEmail = async (email: string): Promise<Viewer> => {
    const v = await repos.access.recruiters.findViewerByEmail(email);
    if (!v) throw new NotFoundError(`recruiter ${email} tidak ditemukan`);
    return v;
  };

  /** API: nilai sudah berupa JSON. */
  const setSettingValue = async (
    viewer: Viewer,
    o: { key: string; value: unknown; botId?: string },
  ) => {
    assertCan(viewer, 'settings:manage');
    validateSetting(o.key, o.value);
    await repos.settings.settings.set({
      key: o.key,
      value: o.value,
      actorId: viewer.recruiterId,
      source, // repository mencatat audit dalam transaksi yang sama
      ...(o.botId ? { botId: o.botId } : {}),
    });
  };

  return {
    viewerByEmail,

    /**
     * Buat bot untuk recruiter `ownerEmail`. Belum ada cek izin (perilaku lama dipertahankan;
     * lihat pertanyaan terbuka di revisi-01 Fase 1).
     */
    async createBot(o: { name: string; ownerEmail: string; phone: string }) {
      const owner = await viewerByEmail(o.ownerEmail);
      return repos.channels.channels.createBot({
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
      return repos.channels.channels.moveToNumber({
        botId: o.botId,
        phoneE164: phoneOrThrow(o.phone),
        reason: o.reason,
        actorId: viewer.recruiterId,
        source, // repository mencatat audit dalam transaksi yang sama
      });
    },

    async createSlot(viewer: Viewer, o: { position: string; at: string; location?: string }) {
      // Slot belum terikat bot: cukup punya hak undang (own/all).
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      const startsAt = new Date(o.at);
      if (Number.isNaN(startsAt.getTime()))
        throw new ValidationError('format --at tidak valid (ISO dengan zona, mis. +07:00)');
      const slot = await repos.attendance.slots.createSlot({
        positionCode: o.position,
        startsAt,
        location: o.location ?? null,
        createdBy: viewer.recruiterId,
      });
      await audit(viewer, 'slot:create', { slotId: slot.id, position: o.position, at: o.at });
      return slot;
    },

    async invite(
      viewer: Viewer,
      o: { botId: string; slotId: string; phone: string; name?: string },
    ) {
      const ownerId = await repos.channels.channels.ownerOf(o.botId);
      if (!ownerId) throw new NotFoundError(`bot ${o.botId} tidak ditemukan`);
      assertCanActOn(viewer, 'invite', ownerId);
      const phoneE164 = phoneOrThrow(o.phone);
      const res = await repos.attendance.invitations.invite({
        botId: o.botId,
        slotId: o.slotId,
        phoneE164,
        ...(o.name ? { name: o.name } : {}),
        renderMessage: (slot) => invitationMessage({ ...slot, name: o.name }),
      });
      // Nomor kandidat hanya dalam bentuk tersamar di audit.
      await audit(viewer, 'invite', {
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
      const inv = await repos.attendance.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      if (!canRecordAttendance(inv.startsAt, clock.now())) {
        throw new ValidationError('kehadiran baru bisa diisi saat/sesudah jadwal');
      }
      await repos.attendance.invitations.recordAttendance({
        invitationId: o.invitationId,
        status: o.status,
        previous: inv.attendanceStatus,
        recruiterId: viewer.recruiterId,
      });
      await audit(viewer, 'attendance:mark', { invitationId: o.invitationId, status: o.status });
    },

    /** Override RSVP manual (mis. hasil cek needs_review) — lewat state machine yang sama. */
    async setRsvp(viewer: Viewer, o: { invitationId: string; to: RsvpStatus; reason?: string }) {
      // Override RSVP = keputusan review (needs_review) → izin review.
      assertCanActOn(viewer, 'review', await invitationOwner(o.invitationId));
      const inv = await repos.attendance.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      const recruiterActor = {
        kind: 'recruiter' as const,
        recruiterId: viewer.recruiterId,
        ...(o.reason ? { reason: o.reason } : {}),
      };
      const d = decideRsvpTransition(inv.rsvpStatus, o.to, recruiterActor, 0);
      if (!d.ok) throw new ValidationError(`transisi ditolak: ${d.reason}`);
      await repos.attendance.invitations.applyRsvpChange({
        invitationId: o.invitationId,
        from: d.from,
        to: d.to,
        actor: recruiterActor,
      });
      await audit(viewer, 'rsvp:set', { invitationId: o.invitationId, from: d.from, to: d.to });
    },

    /** CLI: `value` berupa teks JSON; bila bukan JSON valid disimpan sebagai string apa adanya. */
    async setSetting(viewer: Viewer, o: { key: string; value: string; botId?: string }) {
      let value: unknown;
      try {
        value = JSON.parse(o.value);
      } catch {
        value = o.value;
      }
      await setSettingValue(viewer, { key: o.key, value, ...(o.botId ? { botId: o.botId } : {}) });
    },

    setSettingValue,
  };
}

export type AdminCommands = ReturnType<typeof adminCommands>;
