import type { ReminderStore } from '@recap/core';
import { sql } from 'drizzle-orm';
import { type Db, rowsOf } from '../../client';

/**
 * Untuk interview besok (WIB):
 * - invited → no_response (aksi sistem, tercatat di invitation_events)
 * - antrekan pengingat ke outbox (idempotency_key mencegah dobel jika job jalan ulang)
 * SQL ini diuji langsung di Postgres.
 */
export const H1_REMINDER_SQL = `
  with due as (
    select i.id, i.rsvp_status, cv.id as conversation_id, s.position_code, s.starts_at, s.location
      from invitations i
      join interview_slots s on s.id = i.slot_id
      join conversations cv on cv.bot_id = i.bot_id and cv.contact_id = i.contact_id
     where (s.starts_at at time zone 'Asia/Jakarta')::date
         = (now() at time zone 'Asia/Jakarta')::date + 1
       and i.rsvp_status in ('invited', 'confirmed')
  ),
  marked as (
    update invitations i set rsvp_status = 'no_response', updated_at = now()
      from due where i.id = due.id and due.rsvp_status = 'invited'
    returning i.id
  ),
  ev as (
    insert into invitation_events (invitation_id, field, old_value, new_value, actor_kind, note)
    select id, 'rsvp_status', 'invited', 'no_response', 'system', 'H-1 tanpa balasan' from marked
  ),
  queued as (
    insert into outbox (conversation_id, kind, body, idempotency_key)
    select conversation_id, 'reminder',
           'Halo, mengingatkan jadwal interview posisi ' || position_code || ' besok pukul '
             || to_char(starts_at at time zone 'Asia/Jakarta', 'HH24:MI') || ' WIB di '
             || coalesce(location, '-') || '. Mohon balas "hadir" atau "tidak bisa". Terima kasih.',
           'reminder:' || id
      from due
    on conflict (idempotency_key) do nothing
    returning 1
  )
  select count(*)::int as count from queued`;

export class ReminderRepository implements ReminderStore {
  constructor(private readonly db: Db) {}

  async runH1(): Promise<number> {
    const [row] = rowsOf<{ count: number }>(await this.db.execute(sql.raw(H1_REMINDER_SQL)));
    return row?.count ?? 0;
  }
}
