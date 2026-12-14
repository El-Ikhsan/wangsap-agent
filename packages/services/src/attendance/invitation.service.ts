import {
  assertCan,
  assertCanActOn,
  type ChannelStore,
  canRecordAttendance,
  canReschedule,
  DEFAULT_INVITATION_TEMPLATE,
  decideRsvpTransition,
  EMPTY_POSITION_DETAILS,
  hasScope,
  type InvitationStore,
  invitationMessage,
  isSupersededByNewInvite,
  isValidPositionCode,
  maskPhone,
  normalizePhone,
  ownerScope,
  PermissionDeniedError,
  POSITION_DETAIL_FIELDS,
  POSITION_DETAIL_LABEL,
  type Position,
  type PositionDetailField,
  type PositionDetails,
  positionCodeFromTitle,
  RSVP_STATUSES,
  type RsvpStatus,
  type SlotStore,
  unfilledInvitationParts,
  type Viewer,
} from '@recap/core';
import { NotFoundError, phoneOrThrow, type ServiceContext, ValidationError } from '../shared';

/** Maks. nomor dalam satu kali "Undang" (antrean outbox tetap dikirim bertahap oleh gateway). */
const MAX_BATCH = 100;

/** Hasil per nomor pada undangan massal. */
export interface InviteResult {
  /** E.164 bila valid; teks asli bila tidak. */
  phone: string;
  status: 'invited' | 'already_invited' | 'invalid' | 'failed';
  /** Jumlah undangan lama nomor ini yang ditutup karena diundang lagi. */
  replaced?: number;
}

/** Batas panjang teks undangan slot (sama dengan template di Pengaturan). */
const MAX_INVITATION_TEXT = 4000;

/** Teks undangan slot: opsional (null = template Pengaturan); penanda [..] wajib diganti. */
function invitationTextOrThrow(raw: string | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (v.length > MAX_INVITATION_TEXT)
    throw new ValidationError(`pesan undangan maks. ${MAX_INVITATION_TEXT} karakter`);
  const unfilled = unfilledInvitationParts(v);
  if (unfilled.length > 0)
    throw new ValidationError(`lengkapi pesan undangan: ganti ${unfilled.join(' dan ')}`);
  return v;
}

/** WIB = UTC+7 tanpa DST — untuk tanggal kalender Jakarta sebuah jadwal. */
const JAKARTA_OFFSET_MS = 7 * 3600_000;

/** Batas panjang satu kolom detail lowongan. */
const MAX_POSITION_DETAIL = 1000;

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

  /** Bot ada & viewer boleh mengundang lewat bot itu (own: hanya bot sendiri). */
  const assertInviteBot = async (viewer: Viewer, botId: string) => {
    const ownerId = await deps.channels.ownerOf(botId);
    if (!ownerId) throw new NotFoundError(`bot ${botId} tidak ditemukan`);
    assertCanActOn(viewer, 'invite', ownerId);
  };

  const invite = async (
    viewer: Viewer,
    o: { botId: string; slotId: string; phone: string; name?: string },
  ) => {
    await assertInviteBot(viewer, o.botId);
    const phoneE164 = phoneOrThrow(o.phone);
    // Slot lama tanpa teks → pesan slot terakhir; penanda [..] tidak boleh sampai ke kandidat.
    const fallback = (await deps.slots.latestInvitationText()) ?? DEFAULT_INVITATION_TEMPLATE;
    // Diundang lagi (jadwal/lowongan lain) → undangan lama yang masih terbuka ditutup sebagai
    // 'rescheduled' di transaksi yang sama: tidak ada label dobel, konfirmasi lama tidak terbawa.
    const actor = {
      kind: 'recruiter' as const,
      recruiterId: viewer.recruiterId,
      reason: 'diundang ulang ke jadwal/lowongan lain',
    };
    const supersede = (await deps.invitations.listByPhone(o.botId, phoneE164)).flatMap((old) => {
      if (old.slotId === o.slotId || !isSupersededByNewInvite(old)) return [];
      const d = decideRsvpTransition(old.rsvpStatus, 'rescheduled', actor, 0);
      return d.ok ? [{ invitationId: old.id, from: d.from, to: d.to, actor }] : [];
    });
    const res = await deps.invitations.invite({
      botId: o.botId,
      slotId: o.slotId,
      phoneE164,
      ...(o.name ? { name: o.name } : {}),
      ...(supersede.length ? { supersede } : {}),
      renderMessage: (slot) => {
        const text = invitationMessage({
          ...slot,
          name: o.name,
          template: slot.invitationText ?? fallback,
        });
        const unfilled = unfilledInvitationParts(text);
        if (unfilled.length > 0)
          throw new ValidationError(
            `pesan undangan slot ini belum lengkap (${unfilled.join(', ')}) — buat slot baru`,
          );
        return text;
      },
    });
    // Nomor kandidat hanya dalam bentuk tersamar di audit.
    await ctx.audit(viewer, 'invite', {
      invitationId: res.invitationId,
      botId: o.botId,
      slotId: o.slotId,
      phone: maskPhone(phoneE164),
      ...(supersede.length ? { replaced: supersede.map((c) => c.invitationId) } : {}),
    });
    return { ...res, replaced: supersede.length };
  };

  return {
    async createSlot(
      viewer: Viewer,
      o: { position: string; at: string; location?: string; invitationText?: string },
    ) {
      // Slot belum terikat bot: cukup punya hak undang (own/all).
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      const startsAt = new Date(o.at);
      if (Number.isNaN(startsAt.getTime()))
        throw new ValidationError('format --at tidak valid (ISO dengan zona, mis. +07:00)');
      const slot = await deps.slots.createSlot({
        positionCode: o.position,
        startsAt,
        location: o.location ?? null,
        invitationText: invitationTextOrThrow(o.invitationText),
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

    /**
     * Isi awal kolom "Pesan undangan" saat membuat slot: pesan slot terakhir (alamat & link
     * biasanya sama), atau template bawaan bila belum pernah ada.
     */
    async invitationTemplate(viewer: Viewer): Promise<string> {
      if (!hasScope(viewer, 'invite')) throw new PermissionDeniedError('invite');
      return (await deps.slots.latestInvitationText()) ?? DEFAULT_INVITATION_TEMPLATE;
    },

    /** Daftar posisi (dropdown) — untuk siapa pun yang bisa melihat rekap atau mengundang. */
    async listPositions(viewer: Viewer) {
      if (!hasScope(viewer, 'invite') && !hasScope(viewer, 'recap'))
        throw new PermissionDeniedError('invite');
      return deps.slots.listPositions();
    },

    /**
     * Tambah/ubah posisi = lowongan (settings:manage). Kode dipakai di slot & rekap, jadi tetap.
     * Tanpa `code` = lowongan baru dengan kode otomatis dari judul (pengguna cukup mengisi judul).
     * Detail semuanya opsional; field yang tidak dikirim tidak diubah, string kosong = dikosongkan.
     */
    async upsertPosition(
      viewer: Viewer,
      p: {
        code?: string;
        title: string;
        isOpen?: boolean;
        details?: Partial<Record<PositionDetailField, string | null>>;
      },
    ): Promise<Position> {
      assertCan(viewer, 'settings:manage');
      const title = p.title.trim();
      if (!title || title.length > 120) throw new ValidationError('judul posisi wajib (maks. 120)');
      const all = await deps.slots.listPositions();
      const code =
        p.code === undefined
          ? positionCodeFromTitle(
              title,
              all.map((x) => x.code),
            )
          : p.code.trim().toUpperCase();
      if (!isValidPositionCode(code))
        throw new ValidationError('kode posisi 1–20 karakter: huruf, angka, - atau _');
      const existing = all.find((x) => x.code === code);
      const details: PositionDetails = { ...(existing?.details ?? EMPTY_POSITION_DETAILS) };
      for (const f of POSITION_DETAIL_FIELDS) {
        const v = p.details?.[f];
        if (v === undefined) continue;
        const t = v?.trim() || null;
        if (t && t.length > MAX_POSITION_DETAIL)
          throw new ValidationError(
            `${POSITION_DETAIL_LABEL[f]} maks. ${MAX_POSITION_DETAIL} karakter`,
          );
        details[f] = t;
      }
      const position: Position = {
        code,
        title,
        isOpen: p.isOpen ?? existing?.isOpen ?? true,
        details,
      };
      await deps.slots.upsertPosition(position);
      await ctx.audit(viewer, 'position:upsert', { code, isOpen: position.isOpen });
      return position;
    },

    invite,

    /**
     * Undang banyak nomor sekaligus ke satu slot. Tiap nomor diproses sendiri (satu gagal tidak
     * membatalkan yang lain): nomor tidak valid & yang sudah diundang di slot ini dilewati.
     * Izin bot dicek sekali di depan — tanpa izin, tidak ada yang dikirim.
     */
    async inviteMany(
      viewer: Viewer,
      o: { botId: string; slotId: string; recipients: { phone: string; name?: string }[] },
    ): Promise<InviteResult[]> {
      if (o.recipients.length === 0) throw new ValidationError('pilih minimal satu nomor');
      if (o.recipients.length > MAX_BATCH)
        throw new ValidationError(`maks. ${MAX_BATCH} nomor sekali kirim`);
      await assertInviteBot(viewer, o.botId);
      const taken = new Set(await deps.invitations.invitedPhones(o.slotId));
      const results: InviteResult[] = [];
      for (const r of o.recipients) {
        const phone = normalizePhone(r.phone);
        if (!phone) {
          results.push({ phone: r.phone, status: 'invalid' });
          continue;
        }
        if (taken.has(phone)) {
          results.push({ phone, status: 'already_invited' });
          continue;
        }
        taken.add(phone);
        try {
          const res = await invite(viewer, { ...o, phone, ...(r.name ? { name: r.name } : {}) });
          results.push({ phone, status: 'invited', replaced: res.replaced });
        } catch (err) {
          // Gagal di satu nomor (mis. slot dihapus, bentrok bersamaan) → catat, lanjut berikutnya.
          if (err instanceof PermissionDeniedError) throw err;
          results.push({ phone, status: 'failed' });
        }
      }
      return results;
    },

    async markAttendance(
      viewer: Viewer,
      o: { invitationId: string; status: 'attended' | 'no_show' },
    ) {
      assertCanActOn(viewer, 'attendance', await invitationOwner(o.invitationId));
      const inv = await deps.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      if (inv.rsvpStatus === 'rescheduled') {
        throw new ValidationError('undangan ini sudah dijadwalkan ulang — catat di jadwal barunya');
      }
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

    /**
     * Jadwal ulang / pindah lowongan: kandidat diundang ke slot lain (slot yang ada, atau slot
     * baru dari `at` untuk `position` — bawaan lowongan lama — dengan teks undangan slot lama), pesan undangan baru dikirim lewat outbox,
     * dan undangan lama ditutup sebagai 'rescheduled' — semua dalam satu transaksi.
     */
    async reschedule(
      viewer: Viewer,
      o: { invitationId: string; slotId?: string; at?: string; position?: string },
    ): Promise<{ invitationId: string; slotId: string }> {
      if (!o.slotId === !o.at) throw new ValidationError('pilih slot atau isi jadwal baru');
      const ownerId = await invitationOwner(o.invitationId);
      assertCanActOn(viewer, 'invite', ownerId);
      const inv = await deps.invitations.getById(o.invitationId);
      if (!inv) throw new NotFoundError('undangan tidak ditemukan');
      if (!canReschedule(inv))
        throw new ValidationError(
          inv.rsvpStatus === 'rescheduled'
            ? 'undangan ini sudah dijadwalkan ulang'
            : 'kehadiran sudah dicatat — tidak bisa dijadwalkan ulang',
        );
      const oldSlot = await deps.slots.getSlot(inv.slotId);
      if (!oldSlot) throw new NotFoundError('slot lama tidak ditemukan');

      const now = ctx.clock.now();
      let target: { id: string; startsAt: Date; positionCode: string };
      if (o.slotId) {
        const slot = await deps.slots.getSlot(o.slotId);
        if (!slot) throw new NotFoundError('slot tidak ditemukan');
        target = slot;
      } else {
        const startsAt = new Date(o.at ?? '');
        if (Number.isNaN(startsAt.getTime()))
          throw new ValidationError('jadwal baru tidak valid (ISO dengan zona, mis. +07:00)');
        if (startsAt.getTime() <= now.getTime())
          throw new ValidationError('jadwal baru harus di masa depan');
        const positionCode = o.position ?? oldSlot.positionCode;
        // Slot lowongan itu di jam yang sama sudah ada → dipakai ulang, tidak membuat slot kembar.
        const day = new Date(startsAt.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
        const same = (
          await deps.slots.listSlots({ dateFrom: day, dateTo: day, positionCode })
        ).find((s) => s.startsAt.getTime() === startsAt.getTime());
        target = { id: same?.id ?? '', startsAt, positionCode };
      }
      if (target.id === inv.slotId) throw new ValidationError('pilih jadwal yang berbeda');
      if (target.startsAt.getTime() <= now.getTime())
        throw new ValidationError('jadwal baru harus di masa depan');

      const reason = 'jadwal ulang oleh recruiter';
      const actor = { kind: 'recruiter' as const, recruiterId: viewer.recruiterId, reason };
      const d = decideRsvpTransition(inv.rsvpStatus, 'rescheduled', actor, 0);
      if (!d.ok) throw new ValidationError(`transisi ditolak: ${d.reason}`);

      if (!target.id) {
        // Teks undangan memakai isian {{posisi}}, jadi aman dipakai ulang untuk lowongan lain;
        // lokasi hanya disalin bila lowongannya sama.
        const samePosition = target.positionCode === oldSlot.positionCode;
        if (
          !samePosition &&
          !(await deps.slots.listPositions()).some((p) => p.code === target.positionCode)
        )
          throw new NotFoundError(`lowongan ${target.positionCode} tidak ditemukan`);
        const created = await deps.slots.createSlot({
          positionCode: target.positionCode,
          startsAt: target.startsAt,
          location: samePosition ? oldSlot.location : null,
          invitationText: oldSlot.invitationText,
          createdBy: viewer.recruiterId,
        });
        target = { ...target, id: created.id };
        await ctx.audit(viewer, 'slot:create', {
          slotId: created.id,
          position: target.positionCode,
          at: target.startsAt.toISOString(),
        });
      }

      const fallback = (await deps.slots.latestInvitationText()) ?? DEFAULT_INVITATION_TEMPLATE;
      const res = await deps.invitations.reschedule({
        change: { invitationId: o.invitationId, from: d.from, to: d.to, actor },
        newSlotId: target.id,
        renderMessage: (slot) => {
          const text = invitationMessage({
            ...slot,
            name: slot.contactName ?? undefined,
            template: slot.invitationText ?? fallback,
          });
          const unfilled = unfilledInvitationParts(text);
          if (unfilled.length > 0)
            throw new ValidationError(
              `pesan undangan slot ini belum lengkap (${unfilled.join(', ')}) — buat slot baru`,
            );
          return text;
        },
      });
      if (!res) throw new ValidationError('kandidat sudah diundang di jadwal itu');
      await ctx.audit(viewer, 'invite:reschedule', {
        invitationId: o.invitationId,
        newInvitationId: res.invitationId,
        fromSlotId: inv.slotId,
        toSlotId: target.id,
      });
      return { invitationId: res.invitationId, slotId: target.id };
    },

    /** Review selesai tanpa mengubah status RSVP (status sekarang sudah benar). Idempoten. */
    async keepRsvp(viewer: Viewer, invitationId: string) {
      assertCanActOn(viewer, 'review', await invitationOwner(invitationId));
      if (!(await deps.invitations.getById(invitationId)))
        throw new NotFoundError('undangan tidak ditemukan');
      const cleared = await deps.invitations.clearNeedsReview(invitationId, viewer.recruiterId);
      if (cleared) await ctx.audit(viewer, 'rsvp:keep', { invitationId });
    },
  };
}

export type InvitationService = ReturnType<typeof createInvitationService>;
