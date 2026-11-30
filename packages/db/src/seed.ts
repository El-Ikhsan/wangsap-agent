import { sql } from 'drizzle-orm';
import type { Db } from './client';

/** Data awal untuk development lokal. Aman dijalankan berulang. Diuji langsung di Postgres. */
export const SEED_DEV_SQL = `
  insert into recruiters (name, email, role) values
    ('Admin Dev', 'admin@example.com', 'admin'),
    ('Sari (Recruiter)', 'sari@example.com', 'recruiter')
  on conflict (email) do nothing;

  insert into positions (code, title) values
    ('A', 'Staff Gudang'), ('B', 'Admin Operasional')
  on conflict (code) do nothing;

  insert into reply_templates (key, keywords, body) values
    ('lokasi', '{lokasi,alamat,dimana,di mana,maps}',
     'Lokasi interview: {{slot.location}}. Jadwal: {{slot.starts_at}}.'),
    ('jam', '{jam berapa,jam,kapan,mulai}',
     'Interview posisi {{slot.position}} dijadwalkan {{slot.starts_at}}. Mohon datang 15 menit lebih awal.')
  on conflict do nothing;

  insert into app_settings (key, value) values
    ('classifier.min_confidence', '0.9'),
    ('ml.enabled', 'false'),
    ('llm.enabled', 'false'),
    ('reply.auto_enabled', 'true'),
    ('reply.human_hold_minutes', '30')
  on conflict do nothing;
`;

export async function seedDev(db: Db) {
  await db.execute(sql.raw(SEED_DEV_SQL));
}
