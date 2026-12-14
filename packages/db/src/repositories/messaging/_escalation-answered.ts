import { type SQL, sql } from 'drizzle-orm';

/**
 * Eskalasi percakapan beralias `alias` sudah dijawab recruiter: ada pesan teks recruiter
 * (sender_kind 'human': dashboard maupun langsung dari HP) sesudah pesan kandidat terakhir yang
 * memicu eskalasi (pesan masuk terakhir sebelum `escalated_at`) — atau sesudah `escalated_at`
 * bila tidak ada.
 *
 * Bukan sekadar "sesudah escalated_at": saat service mati, pesan kandidat & balasan recruiter dari
 * HP baru masuk ketika gateway tersambung lagi, dan eskalasi bisa tercatat (escalated_at = waktu
 * job diproses) SESUDAH balasan itu — padahal pesan terakhir di chat adalah balasan recruiter.
 */
export function escalationAnsweredSql(alias: 'c' | 'cv'): SQL {
  const cv = sql.raw(alias);
  return sql`exists (
    select 1 from messages h
     where h.conversation_id = ${cv}.id and h.sender_kind = 'human' and h.body is not null
       and h.ts > coalesce(
         (select max(i.ts) from messages i
           where i.conversation_id = ${cv}.id and i.direction = 'in'
             and i.ts <= ${cv}.escalated_at),
         ${cv}.escalated_at))`;
}
