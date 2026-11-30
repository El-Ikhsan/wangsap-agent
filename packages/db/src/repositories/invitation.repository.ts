import type { Invitation, InvitationStore, RsvpChange } from '@recap/core';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { Db } from '../client';
import { bots, interviewSlots, invitationEvents, invitations } from '../schema';

export class OptimisticLockError extends Error {}

/** Toleransi: balasan sampai 12 jam setelah jadwal masih dianggap untuk undangan itu. */
const GRACE_MS = 12 * 3600_000;

/** Adapter Postgres untuk port InvitationRepository milik core. */
export class PgInvitationRepository
  implements Pick<InvitationStore, 'findActive' | 'applyRsvpChange' | 'markNeedsReview'>
{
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
          gt(interviewSlots.startsAt, new Date(now.getTime() - GRACE_MS)),
        ),
      )
      .orderBy(asc(interviewSlots.startsAt))
      .limit(1);
    return row ?? null;
  }

  async getById(id: string) {
    const [row] = await this.db
      .select({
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
    await this.db.transaction(async (tx) => {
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
    });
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
}
