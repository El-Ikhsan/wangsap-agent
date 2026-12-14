-- Satu kolom "Pesan undangan" per slot menggantikan link Maps terpisah (alamat & link ditulis
-- langsung di teks). Kolom maps_url baru dibuat di 0013 dan belum pernah dipakai produksi.
ALTER TABLE "interview_slots" RENAME COLUMN "maps_url" TO "invitation_text";
