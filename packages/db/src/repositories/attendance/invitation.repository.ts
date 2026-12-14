import type {
  Invitation,
  InvitationStore,
  InvitationSummary,
  RsvpChange,
  SlotInvitationRow,
} from '@recap/core';
import { and, asc, eq, gt, ne, sql } from 'drizzle-orm';
import type { Db, Tx } from '../../client';
import {
  bots,
  contacts,
  conversations,
  interviewSlots,
  invitationEvents,
  invitations,
  outbox,
  positions,
} from '../../schema';

export class OptimisticLockError extends Error {}

/** Toleransi: balasan sampai 12 jam setelah jadwal masih dianggap untuk undangan itu. */
const GRACE_MS = 12 * 3600_000;

/** Ubah status RSVP + tulis invitation_events (di dalam transaksi pemanggil). */
async function applyRsvpChangeTx(tx: Tx, c: RsvpChange): Promise<void> {
  const updated = await tx
    .update(invitations)
    .set({ rsvpStatus: c.to, needsReview: false, updatedAt: new Date() })
    // Optimistic: gagal jika status sudah diubah pihak lain sejak dibaca.
    .where(and(eq(invitations.id, c.invitationId), eq(invitations.rsvpStatus, c.from)))
    .returning({ id: invitations.id });
  if (updated.length !== 1)
    throw new OptimisticLockError(`invitation ${c.invitationId} sudah berubah`);

  const a = c.actor;
  await tx.insert(invitationEvents).values({
    invitationId: c.invitationId,
    field: 'rsvp_status',
    oldValue: c.from,
    newValue: c.to,
    actorKind: a.kind,
    actorId: a.kind === 'recruiter' ? a.recruiterId : null,
    confidence: 'confidence' in a ? a.confidence.toFixed(2) : null,
    classifier: a.kind === 'classifier' ? a.classifier : null,
    model: c.model ?? null,
    promptVersion: c.promptVersion ?? null,
    note: a.kind === 'recruiter' ? (a.reason ?? null) : null,
    sourceMessageId: c.sourceMessageId ?? null,
  });
}

/** Adapter Postgres untuk port InvitationStore milik core. */
export class InvitationRepository implements InvitationStore {
  constructor(private readonly db: Db) {}

  async findActive(botId: string, contactId: string, now: Date): Promise<Invitation | null> {
    const [row] = await this.db
      .select({
        id: invitations.id,
        botId: invitations.botId,
        contactId: invitations.contactId,
        slotId: invitations.slotId,
        positionCode: interviewSlots.positionCode,
        startsAt: interviewSlots.startsAt,
        location: interviewSlots.location,
        rsvpStatus: invitations.rsvpStatus,
        attendanceStatus: invitations.attendanceStatus,
        needsReview: invitations.needsReview,
      })
      .from(invitations)
      .innerJoin(interviewSlots, eq(interviewSlots.id, invitations.slotId))
      .where(
        and(
          eq(invitations.botId, botId),
          eq(invitations.contactId, contactId),
          // Undangan yang sudah diganti jadwal baru tidak menerima balasan lagi.
          ne(invitations.rsvpStatus, 'rescheduled'),
          gt(interviewSlots.startsAt, new Date(now.getTime() - GRACE_MS)),
        ),
      )
      .orderBy(asc(interviewSlots.startsAt))
      .limit(1);
    return row ?? null;
  }

  async getById(id: string): Promise<InvitationSummary | null> {
    const [row] = await this.db
      .select({
        slotId: invitations.slotId,
        rsvpStatus: invitations.rsvpStatus,
        attendanceStatus: invitations.attendanceStatus,
        startsAt: interviewSlots.startsAt,
      })
      .from(invitations)
      .innerJoin(interviewSlots, eq(interviewSlots.id, invitations.slotId))
      .where(eq(invitations.id, id));
    return row ?? null;
  }

  /** Pemilik bot dari undangan; null bila undangan tidak ada. */
  async ownerOf(invitationId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ ownerId: bots.ownerId })
      .from(invitations)
      .innerJoin(bots, eq(bots.id, invitations.botId))
      .where(eq(invitations.id, invitationId));
    return row?.ownerId ?? null;
  }

  async applyRsvpChange(c: RsvpChange): Promise<void> {
    await this.db.transaction((tx) => applyRsvpChangeTx(tx, c));
  }

  async markNeedsReview(invitationId: string, sourceMessageId: string | undefined, note: string) {
    await this.db.transaction(async (tx) => {
      await tx
        .update(invitations)
        .set({ needsReview: true, updatedAt: new Date() })
        .where(eq(invitations.id, invitationId));
      await tx.insert(invitationEvents).values({
        invitationId,
        field: 'needs_review',
        newValue: 'true',
        actorKind: 'system',
        note,
        sourceMessageId: sourceMessageId ?? null,
      });
    });
  }

  async clearNeedsReview(invitationId: string, recruiterId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const updated = await tx
        .update(invitations)
        .set({ needsReview: false, updatedAt: new Date() })
        .where(and(eq(invitations.id, invitationId), eq(invitations.needsReview, true)))
        .returning({ id: invitations.id });
      if (updated.length !== 1) return false;
      await tx.insert(invitationEvents).values({
        invitationId,
        field: 'needs_review',
        oldValue: 'true',
        newValue: 'false',
        actorKind: 'recruiter',
        actorId: recruiterId,
        note: 'status sudah benar',
      });
      return true;
    });
  }

  /** Hari-H: hanya recruiter. Aturan waktu dicek di core (canRecordAttendance). */
  async recordAttendance(o: {
    invitationId: string;
    status: 'attended' | 'no_show';
    previous: 'attended' | 'no_show' | null;
    recruiterId: string;
  }) {
    await this.db.transaction(async (tx) => {
      await tx
        .update(invitations)
        .set({ attendanceStatus: o.status, updatedAt: new Date() })
        .where(eq(invitations.id, o.invitationId));
      await tx.insert(invitationEvents).values({
        invitationId: o.invitationId,
        field: 'attendance_status',
        oldValue: o.previous,
        newValue: o.status,
        actorKind: 'recruiter',
        actorId: o.recruiterId,
      });
    });
  }

  /**
   * Buat undangan + antrekan pesan undangan ke outbox dalam satu transaksi.
   * `renderMessage` disediakan pemanggil supaya teks undangan tidak hidup di lapisan DB.
   */
  async invite(o: {
    botId: string;
    slotId: string;
    phoneE164: string;
    name?: string;
    supersede?: readonly RsvpChange[];
    renderMessage: (slot: {
      positionTitle: string;
      startsAt: Date;
      location: string | null;
      invitationText: string | null;
    }) => string;
  }) {
    return this.db.transaction(async (tx) => {
      const [slot] = await tx
        .select({
          positionTitle: positions.title,
          startsAt: interviewSlots.startsAt,
          location: interviewSlots.location,
          invitationText: interviewSlots.invitationText,
        })
        .from(interviewSlots)
        .innerJoin(positions, eq(positions.code, interviewSlots.positionCode))
        .where(eq(interviewSlots.id, o.slotId));
      if (!slot) throw new Error(`slot ${o.slotId} tidak ditemukan`);

      const [contact] = await tx
        .insert(contacts)
        .values({ phoneE164: o.phoneE164, name: o.name ?? null })
        .onConflictDoUpdate({
          target: contacts.phoneE164,
          set: { name: sql`coalesce(excluded.name, ${contacts.name})` },
        })
        .returning({ id: contacts.id });

      const [conv] = await tx
        .insert(conversations)
        .values({ botId: o.botId, contactId: contact!.id })
        .onConflictDoUpdate({
          target: [conversations.botId, conversations.contactId],
          set: { state: 'open' },
        })
        .returning({ id: conversations.id });

      const [inv] = await tx
        .insert(invitations)
        .values({ botId: o.botId, contactId: contact!.id, slotId: o.slotId })
        .returning({ id: invitations.id });

      await tx.insert(outbox).values({
        conversationId: conv!.id,
        kind: 'invitation',
        body: o.renderMessage(slot),
        idempotencyKey: `invite:${inv!.id}`,
      });
      // Undangan lama ditutup sesudah undangan baru pasti tersimpan (gagal → semua batal).
      for (const change of o.supersede ?? []) await applyRsvpChangeTx(tx, change);
      return { invitationId: inv!.id };
    });
  }

  async reschedule(o: {
    change: RsvpChange;
    newSlotId: string;
    renderMessage: (slot: {
      positionTitle: string;
      startsAt: Date;
      location: string | null;
      invitationText: string | null;
      contactName: string | null;
    }) => string;
  }): Promise<{ invitationId: string } | null> {
    return this.db.transaction(async (tx) => {
      const [old] = await tx
        .select({
          botId: invitations.botId,
          contactId: invitations.contactId,
          contactName: sql<string | null>`coalesce(${contacts.name}, ${contacts.waName})`,
        })
        .from(invitations)
        .innerJoin(contacts, eq(contacts.id, invitations.contactId))
        .where(eq(invitations.id, o.change.invitationId));
      if (!old) throw new Error(`invitation ${o.change.invitationId} tidak ditemukan`);

      const [slot] = await tx
        .select({
          positionTitle: positions.title,
          startsAt: interviewSlots.startsAt,
          location: interviewSlots.location,
          invitationText: interviewSlots.invitationText,
        })
        .from(interviewSlots)
        .innerJoin(positions, eq(positions.code, interviewSlots.positionCode))
        .where(eq(interviewSlots.id, o.newSlotId));
      if (!slot) throw new Error(`slot ${o.newSlotId} tidak ditemukan`);

      const [inv] = await tx
        .insert(invitations)
        .values({ botId: old.botId, contactId: old.contactId, slotId: o.newSlotId })
        .onConflictDoNothing({ target: [invitations.contactId, invitations.slotId] })
        .returning({ id: invitations.id });
      if (!inv) return null;

      const [conv] = await tx
        .insert(conversations)
        .values({ botId: old.botId, contactId: old.contactId })
        .onConflictDoUpdate({
          target: [conversations.botId, conversations.contactId],
          set: { state: 'open' },
        })
        .returning({ id: conversations.id });

      await tx.insert(outbox).values({
        conversationId: conv!.id,
        kind: 'invitation',
        body: o.renderMessage({ ...slot, contactName: old.contactName }),
        idempotencyKey: `invite:${inv.id}`,
      });
      await applyRsvpChangeTx(tx, o.change);
      return { invitationId: inv.id };
    });
  }

  async listByPhone(botId: string, phoneE164: string) {
    return this.db
      .select({
        id: invitations.id,
        slotId: invitations.slotId,
        rsvpStatus: invitations.rsvpStatus,
        attendanceStatus: invitations.attendanceStatus,
      })
      .from(invitations)
      .innerJoin(contacts, eq(contacts.id, invitations.contactId))
      .where(
        and(
          eq(invitations.botId, botId),
          eq(contacts.phoneE164, phoneE164),
          ne(invitations.rsvpStatus, 'rescheduled'),
        ),
      );
  }

  /** Undangan dalam satu slot (nomor lengkap); ownerId null = semua bot. */
  async invitedPhones(slotId: string): Promise<string[]> {
    const rows = await this.db
      .select({ phone: contacts.phoneE164 })
      .from(invitations)
      .innerJoin(contacts, eq(contacts.id, invitations.contactId))
      .where(eq(invitations.slotId, slotId));
    return rows.flatMap((r) => (r.phone ? [r.phone] : []));
  }

  async listBySlot(slotId: string, ownerId: string | null): Promise<SlotInvitationRow[]> {
    const rows = await this.db
      .select({
        invitationId: invitations.id,
        botId: invitations.botId,
        botName: bots.name,
        contactName: contacts.name,
        phoneE164: contacts.phoneE164,
        rsvpStatus: invitations.rsvpStatus,
        attendanceStatus: invitations.attendanceStatus,
        needsReview: invitations.needsReview,
      })
      .from(invitations)
      .innerJoin(bots, eq(bots.id, invitations.botId))
      .innerJoin(contacts, eq(contacts.id, invitations.contactId))
      .where(and(eq(invitations.slotId, slotId), ownerId ? eq(bots.ownerId, ownerId) : undefined))
      .orderBy(asc(contacts.name), asc(invitations.createdAt));
    return rows.map(({ phoneE164, ...r }) => ({
      ...r,
      phone: phoneE164 ?? '(LID)',
    }));
  }
}
