-- Isi nama kontak yang masih kosong dari nama profil WhatsApp (pushName) pesan masuk terakhir.
-- Nama yang sudah ada (mis. diisi recruiter saat mengundang) tidak diubah.
UPDATE contacts c
   SET name = left(trim(x.push_name), 100)
  FROM (
    SELECT DISTINCT ON (cv.contact_id) cv.contact_id, m.raw->>'pushName' AS push_name
      FROM messages m
      JOIN conversations cv ON cv.id = m.conversation_id
     WHERE m.direction = 'in' AND coalesce(trim(m.raw->>'pushName'), '') <> ''
     ORDER BY cv.contact_id, m.ts DESC
  ) x
 WHERE c.id = x.contact_id AND c.name IS NULL;
