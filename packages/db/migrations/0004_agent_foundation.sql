ALTER TABLE "reply_templates" ADD COLUMN "question" text;--> statement-breakpoint
ALTER TABLE "reply_templates" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bots_owner_unique" ON "bots" USING btree ("owner_id");