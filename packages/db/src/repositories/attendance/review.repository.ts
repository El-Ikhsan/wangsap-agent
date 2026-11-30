import type { NeedsReviewRow, ReviewStore } from '@recap/core';
import { sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';

/** Antrean review manual. ownerId null = semua bot (izin review:all). */
export class ReviewRepository implements ReviewStore {
  constructor(private readonly db: Db) {}

  async needsReview(ownerId: string | null, limit: number): Promise<NeedsReviewRow[]> {
    return rowsOf<NeedsReviewRow>(
      await this.db.execute(sql`
        select i.id as invitation_id, s.position_code, s.starts_at, i.rsvp_status,
               (select m.body from messages m
                  join conversations cv on cv.id = m.conversation_id
                 where cv.bot_id = i.bot_id and cv.contact_id = i.contact_id and m.direction = 'in'
                 order by m.ts desc limit 1) as last_message
          from invitations i
          join interview_slots s on s.id = i.slot_id
          join bots b on b.id = i.bot_id
         where i.needs_review and (${ownerId}::uuid is null or b.owner_id = ${ownerId}::uuid)
         order by s.starts_at
         limit ${limit}`),
    );
  }
}
