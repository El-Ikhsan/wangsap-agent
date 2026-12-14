ALTER TABLE "contacts" ADD COLUMN "wa_name" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "wa_username" text;--> statement-breakpoint
-- Nama profil WhatsApp (pushName) dipisah dari nama tersimpan: isi wa_name dari pesan masuk terakhir.
UPDATE contacts c
   SET wa_name = left(trim(x.push_name), 100)
  FROM (
    SELECT DISTINCT ON (cv.contact_id) cv.contact_id, m.raw->>'pushName' AS push_name
      FROM messages m
      JOIN conversations cv ON cv.id = m.conversation_id
     WHERE m.direction = 'in' AND coalesce(trim(m.raw->>'pushName'), '') <> ''
     ORDER BY cv.contact_id, m.ts DESC
  ) x
 WHERE c.id = x.contact_id;--> statement-breakpoint
-- Username WhatsApp (@…) dari pesan yang sudah tersimpan, bila ada.
UPDATE contacts c
   SET wa_username = left(ltrim(trim(x.username), '@'), 60)
  FROM (
    SELECT DISTINCT ON (cv.contact_id) cv.contact_id, m.raw->'key'->>'remoteJidUsername' AS username
      FROM messages m
      JOIN conversations cv ON cv.id = m.conversation_id
     WHERE coalesce(trim(m.raw->'key'->>'remoteJidUsername'), '') <> ''
     ORDER BY cv.contact_id, m.ts DESC
  ) x
 WHERE c.id = x.contact_id;--> statement-breakpoint
-- Nama yang dulu diisi otomatis dari pushName (migrasi 0007 / pesan masuk) dikosongkan, kecuali
-- kontak yang pernah diundang (namanya bisa diketik recruiter).
UPDATE contacts c
   SET name = NULL
 WHERE c.name IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM invitations i WHERE i.contact_id = c.id)
   AND EXISTS (
     SELECT 1 FROM messages m
       JOIN conversations cv ON cv.id = m.conversation_id
      WHERE cv.contact_id = c.id AND m.direction = 'in'
        AND left(trim(m.raw->>'pushName'), 100) = c.name
   );
