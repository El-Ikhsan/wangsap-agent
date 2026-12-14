import { type SQL, sql } from 'drizzle-orm';

/**
 * Awal "AI nonaktif" (timestamptz, null = aktif) untuk percakapan beralias `cv`: yang terbaru dari
 *  - tombol "Matikan AI" (agent_paused_at) yang belum diikuti "Aktifkan AI" (agent_resumed_at);
 *  - balasan teks recruiter terakhir (sender_kind 'human': dashboard maupun langsung dari HP)
 *    sesudah kandidat pernah menulis dan sesudah terakhir diaktifkan lagi.
 * Pesan recruiter sebelum kandidat menulis apa pun (mis. undangan dari HP) tidak dihitung.
 * Aktif lagi otomatis (N jam) dihitung di service. Dihitung saat dibaca: gema pesan bot yang sempat
 * tercatat 'human' dikoreksi outbox → ikut benar.
 */
export const AGENT_PAUSED_SINCE_SQL: SQL = sql`greatest(
  case when cv.agent_paused_at > coalesce(cv.agent_resumed_at, '-infinity')
       then cv.agent_paused_at end,
  (select max(h.ts) from messages h
    where h.conversation_id = cv.id and h.sender_kind = 'human' and h.body is not null
      and h.ts > coalesce(cv.agent_resumed_at, '-infinity')
      and exists (select 1 from messages i
                   where i.conversation_id = cv.id and i.direction = 'in' and i.ts < h.ts))
)`;
