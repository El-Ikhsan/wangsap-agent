import {
  maskPhone,
  type RecapDetailRow,
  type RecapFilter,
  type RecapRow,
  type RecapStore,
} from '@recap/core';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { vRecap } from '../../schema';

/** Membaca view v_recap (tanggal interview sudah dalam zona Asia/Jakarta). */
export class RecapRepository implements RecapStore {
  constructor(private readonly db: Db) {}

  private where(f: RecapFilter, ownerId: string | null) {
    return and(
      gte(vRecap.interviewDate, f.dateFrom),
      lte(vRecap.interviewDate, f.dateTo),
      f.positionCode ? eq(vRecap.positionCode, f.positionCode) : undefined,
      f.botId ? eq(vRecap.botId, f.botId) : undefined,
      ownerId ? eq(vRecap.recruiterId, ownerId) : undefined,
    );
  }

  async counts(filter: RecapFilter, ownerId: string | null): Promise<RecapRow[]> {
    return this.db
      .select({
        interviewDate: vRecap.interviewDate,
        positionCode: vRecap.positionCode,
        rsvpStatus: vRecap.rsvpStatus,
        attendanceStatus: vRecap.attendanceStatus,
        count: sql<number>`count(*)::int`,
      })
      .from(vRecap)
      .where(this.where(filter, ownerId))
      .groupBy(
        vRecap.interviewDate,
        vRecap.positionCode,
        vRecap.rsvpStatus,
        vRecap.attendanceStatus,
      )
      .orderBy(asc(vRecap.interviewDate), asc(vRecap.positionCode));
  }

  async details(filter: RecapFilter, ownerId: string | null): Promise<RecapDetailRow[]> {
    const rows = await this.db
      .select()
      .from(vRecap)
      .where(this.where(filter, ownerId))
      .orderBy(asc(vRecap.startsAt), asc(vRecap.contactName));
    return rows.map((r) => ({
      contactName: r.contactName,
      phoneMasked: r.phoneE164 ? maskPhone(r.phoneE164) : '(LID)',
      positionCode: r.positionCode,
      startsAt: r.startsAt,
      rsvpStatus: r.rsvpStatus,
      attendanceStatus: r.attendanceStatus,
      needsReview: r.needsReview,
    }));
  }
}
