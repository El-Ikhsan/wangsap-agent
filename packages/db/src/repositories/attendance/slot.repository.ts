import type { Position, SlotInvitationCount, SlotRow, SlotStore } from '@recap/core';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { bots, interviewSlots, invitations, positions } from '../../schema';

const slotColumns = {
  id: interviewSlots.id,
  positionCode: interviewSlots.positionCode,
  startsAt: interviewSlots.startsAt,
  location: interviewSlots.location,
};

export class SlotRepository implements SlotStore {
  constructor(private readonly db: Db) {}

  async createSlot(o: {
    positionCode: string;
    startsAt: Date;
    location?: string | null;
    createdBy?: string;
  }) {
    const [row] = await this.db
      .insert(interviewSlots)
      .values({
        positionCode: o.positionCode,
        startsAt: o.startsAt,
        location: o.location ?? null,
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

  async listPositions(): Promise<Position[]> {
    return this.db
      .select({ code: positions.code, title: positions.title })
      .from(positions)
      .orderBy(asc(positions.code));
  }

  async upsertPosition(p: Position) {
    await this.db
      .insert(positions)
      .values(p)
      .onConflictDoUpdate({ target: positions.code, set: { title: p.title } });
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
