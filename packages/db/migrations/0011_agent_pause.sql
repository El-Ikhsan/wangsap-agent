ALTER TABLE "conversations" ADD COLUMN "agent_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "agent_resumed_at" timestamp with time zone;--> statement-breakpoint
-- Mulai bersih: balasan recruiter sebelum fitur ini tidak menonaktifkan AI di chat lama.
UPDATE conversations SET agent_resumed_at = now();--> statement-breakpoint
-- Pengganti jeda N menit: AI nonaktif per chat sampai diaktifkan lagi.
DELETE FROM app_settings WHERE key = 'reply.human_hold_minutes';
