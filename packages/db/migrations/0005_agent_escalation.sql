ALTER TABLE "conversations" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
-- Eskalasi lama dianggap mulai saat migrasi; saklar lama digantikan agent.profile.enabled.
UPDATE "conversations" SET "escalated_at" = now() WHERE "state" = 'escalated';--> statement-breakpoint
DELETE FROM "app_settings" WHERE "key" = 'reply.auto_enabled';
