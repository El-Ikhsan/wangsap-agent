ALTER TABLE "positions" ADD COLUMN "is_open" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "placement" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "salary" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "requirements" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "working_hours" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "benefits" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "job_description" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;