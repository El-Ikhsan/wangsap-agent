import type { BotHealthRow, ChannelHealthStore } from '@recap/core';
import { sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';

/** Kesehatan nomor bot (dashboard/MCP). ownerId null = semua bot (izin health:all). */
export class ChannelHealthRepository implements ChannelHealthStore {
  constructor(private readonly db: Db) {}

  async botHealth(ownerId: string | null): Promise<BotHealthRow[]> {
    return rowsOf<BotHealthRow>(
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
