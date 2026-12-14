import type { Position, SlotInvitationCount, SlotRow, SlotStore } from '@recap/core';
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { bots, interviewSlots, invitations, positions } from '../../schema';

const slotColumns = {
  id: interviewSlots.id,
  positionCode: interviewSlots.positionCode,
  startsAt: interviewSlots.startsAt,
  location: interviewSlots.location,
  invitationText: interviewSlots.invitationText,
};

export class SlotRepository implements SlotStore {
  constructor(private readonly db: Db) {}

  async createSlot(o: {
    positionCode: string;
    startsAt: Date;
    location?: string | null;
    invitationText?: string | null;
    createdBy?: string;
  }) {
    const [row] = await this.db
      .insert(interviewSlots)
      .values({
        positionCode: o.positionCode,
        startsAt: o.startsAt,
        location: o.location ?? null,
        invitationText: o.invitationText ?? null,
        createdBy: o.createdBy ?? null,
      })
      .returning({ id: interviewSlots.id });
    return row!;
  }

  /** Slot dengan tanggal (Asia/Jakarta) dalam rentang [dateFrom, dateTo], urut waktu. */
  async listSlots(o: {
    dateFrom: string;
    dateTo: string;
    positionCode?: string;
  }): Promise<SlotRow[]> {
    return this.db
      .select(slotColumns)
      .from(interviewSlots)
      .where(
        and(
          sql`(${interviewSlots.startsAt} at time zone 'Asia/Jakarta')::date between ${o.dateFrom}::date and ${o.dateTo}::date`,
          o.positionCode ? eq(interviewSlots.positionCode, o.positionCode) : undefined,
        ),
      )
      .orderBy(asc(interviewSlots.startsAt));
  }

  async getSlot(id: string): Promise<SlotRow | null> {
    const [row] = await this.db
      .select(slotColumns)
      .from(interviewSlots)
      .where(eq(interviewSlots.id, id));
    return row ?? null;
  }

  async latestInvitationText(): Promise<string | null> {
    const [row] = await this.db
      .select({ text: interviewSlots.invitationText })
      .from(interviewSlots)
      .where(isNotNull(interviewSlots.invitationText))
      .orderBy(desc(interviewSlots.createdAt))
      .limit(1);
    return row?.text ?? null;
  }

  async listPositions(): Promise<Position[]> {
    const rows = await this.db.select().from(positions).orderBy(asc(positions.code));
    return rows.map((r) => ({
      code: r.code,
      title: r.title,
      isOpen: r.isOpen,
      details: {
        placement: r.placement,
        salary: r.salary,
        requirements: r.requirements,
        workingHours: r.workingHours,
        benefits: r.benefits,
        jobDescription: r.jobDescription,
        notes: r.notes,
      },
    }));
  }

  async upsertPosition(p: Position) {
    const row = { title: p.title, isOpen: p.isOpen, ...p.details, updatedAt: new Date() };
    await this.db
      .insert(positions)
      .values({ code: p.code, ...row })
      .onConflictDoUpdate({ target: positions.code, set: row });
  }

  async invitationCounts(
    slotIds: readonly string[],
    ownerId: string | null,
  ): Promise<SlotInvitationCount[]> {
    if (slotIds.length === 0) return [];
    return this.db
      .select({
        slotId: invitations.slotId,
        rsvpStatus: invitations.rsvpStatus,
        count: sql<number>`count(*)::int`,
      })
      .from(invitations)
      .innerJoin(bots, eq(bots.id, invitations.botId))
      .where(
        and(
          inArray(invitations.slotId, [...slotIds]),
          ownerId ? eq(bots.ownerId, ownerId) : undefined,
        ),
      )
      .groupBy(invitations.slotId, invitations.rsvpStatus);
  }
}
