import {
  type BotHealthRow,
  type BotOverviewRow,
  type ChannelHealthStore,
  maskPhone,
  type WaStatus,
} from '@recap/core';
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

  /** Semua bot dalam scope + nomor terakhir yang hidup (atau terakhir dibuat) & statistik 24 jam. */
  async listBots(ownerId: string | null): Promise<BotOverviewRow[]> {
    const rows = rowsOf<{
      id: string;
      name: string;
      owner_id: string;
      owner_name: string;
      phone_e164: string | null;
      status: WaStatus | null;
      last_connected_at: Date | string | null;
      last_error: string | null;
      in_24h: number;
      out_24h: number;
      outbox_failed: number;
    }>(
      await this.db.execute(sql`
        select b.id, b.name, b.owner_id, r.name as owner_name, wa.phone_e164, wa.status,
               wa.last_connected_at, wa.last_error,
               (select count(*) from messages m join conversations cv on cv.id = m.conversation_id
                 where cv.bot_id = b.id and m.direction = 'in'
                   and m.ts > now() - interval '24 hours')::int as in_24h,
               (select count(*) from messages m join conversations cv on cv.id = m.conversation_id
                 where cv.bot_id = b.id and m.direction = 'out'
                   and m.ts > now() - interval '24 hours')::int as out_24h,
               (select count(*) from outbox o join conversations cv on cv.id = o.conversation_id
                 where cv.bot_id = b.id and o.status = 'failed')::int as outbox_failed
          from bots b
          join recruiters r on r.id = b.owner_id
          left join lateral (
            select w.phone_e164, w.status, w.last_connected_at, w.last_error
              from wa_accounts w
             where w.bot_id = b.id
             order by (w.status in ('active', 'pending_qr')) desc, w.created_at desc
             limit 1
          ) wa on true
         where (${ownerId}::uuid is null or b.owner_id = ${ownerId}::uuid)
         order by b.name`),
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      phoneMasked: r.phone_e164 ? maskPhone(r.phone_e164) : null,
      status: r.status,
      lastConnectedAt: r.last_connected_at ? new Date(r.last_connected_at) : null,
      lastError: r.last_error,
      in24h: r.in_24h,
      out24h: r.out_24h,
      outboxFailed: r.outbox_failed,
    }));
  }
}
