import { sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../client';

/** Query baca untuk dashboard/MCP. ownerId null = admin (semua bot). */
export class OpsReader {
  constructor(private readonly db: Db) {}

  async needsReview(ownerId: string | null, limit: number) {
    return rowsOf<{
      invitation_id: string;
      position_code: string;
      starts_at: Date;
      rsvp_status: string;
      last_message: string | null;
    }>(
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

  async botHealth(ownerId: string | null) {
    return rowsOf<{
      bot: string;
      status: string;
      last_connected_at: Date | null;
      last_error: string | null;
      in_24h: number;
      out_24h: number;
      outbox_failed: number;
    }>(
      await this.db.execute(sql`
        select b.name as bot, wa.status, wa.last_connected_at, wa.last_error,
               (select count(*) from messages m where m.wa_account_id = wa.id and m.direction = 'in'
                  and m.ts > now() - interval '24 hours')::int as in_24h,
               (select count(*) from messages m where m.wa_account_id = wa.id and m.direction = 'out'
                  and m.ts > now() - interval '24 hours')::int as out_24h,
               (select count(*) from outbox o join conversations cv on cv.id = o.conversation_id
                 where cv.bot_id = b.id and o.status = 'failed')::int as outbox_failed
          from bots b
          join wa_accounts wa on wa.bot_id = b.id and wa.status in ('active', 'pending_qr')
         where (${ownerId}::uuid is null or b.owner_id = ${ownerId}::uuid)
         order by b.name`),
    );
  }
}
