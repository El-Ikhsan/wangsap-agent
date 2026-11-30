import type { SlotRow, SlotStore } from '@recap/core';
import { asc, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { interviewSlots } from '../../schema';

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
  async listSlots(o: { dateFrom: string; dateTo: string }): Promise<SlotRow[]> {
    return this.db
      .select({
        id: interviewSlots.id,
        positionCode: interviewSlots.positionCode,
        startsAt: interviewSlots.startsAt,
        location: interviewSlots.location,
      })
      .from(interviewSlots)
      .where(
        sql`(${interviewSlots.startsAt} at time zone 'Asia/Jakarta')::date between ${o.dateFrom}::date and ${o.dateTo}::date`,
      )
      .orderBy(asc(interviewSlots.startsAt));
  }
}
