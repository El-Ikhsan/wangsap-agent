CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone_e164" text,
	"wa_lid" text,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_phone_e164_unique" UNIQUE("phone_e164"),
	CONSTRAINT "contacts_wa_lid_unique" UNIQUE("wa_lid"),
	CONSTRAINT "contacts_check" CHECK (phone_e164 is not null or wa_lid is not null)
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"escalated_reason" text,
	"last_inbound_at" timestamp with time zone,
	"last_outbound_at" timestamp with time zone,
	CONSTRAINT "conversations_bot_id_contact_id_key" UNIQUE("bot_id","contact_id"),
	CONSTRAINT "conversations_state_check" CHECK (state in ('open', 'escalated', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"wa_account_id" uuid NOT NULL,
	"wa_message_id" text NOT NULL,
	"direction" text NOT NULL,
	"sender_kind" text NOT NULL,
	"type" text DEFAULT 'text' NOT NULL,
	"body" text,
	"delivery_status" text,
	"raw" jsonb,
	"ts" timestamp with time zone NOT NULL,
	CONSTRAINT "messages_wa_account_id_wa_message_id_key" UNIQUE("wa_account_id","wa_message_id"),
	CONSTRAINT "messages_direction_check" CHECK (direction in ('in', 'out')),
	CONSTRAINT "messages_sender_kind_check" CHECK (sender_kind in ('contact', 'bot', 'human')),
	CONSTRAINT "messages_type_check" CHECK (type in ('text', 'image', 'document', 'audio', 'location', 'sticker', 'other')),
	CONSTRAINT "messages_delivery_status_check" CHECK (delivery_status in ('queued', 'sent', 'delivered', 'read', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "bots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recruiters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'recruiter' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recruiters_email_unique" UNIQUE("email"),
	CONSTRAINT "recruiters_role_check" CHECK (role in ('recruiter', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "wa_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"provider" text DEFAULT 'baileys' NOT NULL,
	"phone_e164" text NOT NULL,
	"status" text DEFAULT 'pending_qr' NOT NULL,
	"last_connected_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "wa_accounts_provider_check" CHECK (provider in ('baileys', 'cloud_api')),
	CONSTRAINT "wa_accounts_status_check" CHECK (status in ('pending_qr', 'active', 'banned', 'retired')),
	CONSTRAINT "wa_accounts_phone_e164_check" CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "wa_auth_state" (
	"wa_account_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value_enc" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_auth_state_wa_account_id_key_pk" PRIMARY KEY("wa_account_id","key")
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text NOT NULL,
	"bot_id" uuid,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"recruiter_id" uuid,
	"source" text NOT NULL,
	"action" text NOT NULL,
	"params" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_source_check" CHECK (source in ('mcp', 'admin', 'ui', 'system'))
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"template_key" text,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"not_before" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"message_id" uuid,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "outbox_kind_check" CHECK (kind in ('invitation', 'reminder', 'template', 'agent', 'manual')),
	CONSTRAINT "outbox_status_check" CHECK (status in ('pending', 'sending', 'sent', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "reply_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"bot_id" uuid,
	"keywords" text[] DEFAULT '{}' NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "interview_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position_code" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"location" text,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"actor_kind" text NOT NULL,
	"actor_id" uuid,
	"confidence" numeric(3, 2),
	"classifier" text,
	"model" text,
	"prompt_version" text,
	"note" text,
	"source_message_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_events_field_check" CHECK (field in ('rsvp_status', 'attendance_status', 'needs_review')),
	CONSTRAINT "invitation_events_actor_kind_check" CHECK (actor_kind in ('classifier', 'recruiter', 'system', 'agent'))
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"slot_id" uuid NOT NULL,
	"rsvp_status" text DEFAULT 'invited' NOT NULL,
	"attendance_status" text,
	"needs_review" boolean DEFAULT false NOT NULL,
	"invite_message_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_contact_id_slot_id_key" UNIQUE("contact_id","slot_id"),
	CONSTRAINT "invitations_rsvp_status_check" CHECK (rsvp_status in ('invited', 'confirmed', 'declined', 'reschedule_requested', 'no_response')),
	CONSTRAINT "invitations_attendance_status_check" CHECK (attendance_status in ('attended', 'no_show'))
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"code" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_wa_account_id_wa_accounts_id_fk" FOREIGN KEY ("wa_account_id") REFERENCES "public"."wa_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bots" ADD CONSTRAINT "bots_owner_id_recruiters_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."recruiters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_accounts" ADD CONSTRAINT "wa_accounts_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_auth_state" ADD CONSTRAINT "wa_auth_state_wa_account_id_wa_accounts_id_fk" FOREIGN KEY ("wa_account_id") REFERENCES "public"."wa_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_recruiters_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."recruiters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_recruiter_id_recruiters_id_fk" FOREIGN KEY ("recruiter_id") REFERENCES "public"."recruiters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_templates" ADD CONSTRAINT "reply_templates_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_position_code_positions_code_fk" FOREIGN KEY ("position_code") REFERENCES "public"."positions"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_created_by_recruiters_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."recruiters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_events" ADD CONSTRAINT "invitation_events_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_events" ADD CONSTRAINT "invitation_events_source_message_id_messages_id_fk" FOREIGN KEY ("source_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_slot_id_interview_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."interview_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invite_message_id_messages_id_fk" FOREIGN KEY ("invite_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_conv_ts" ON "messages" USING btree ("conversation_id","ts" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "messages_account_ts" ON "messages" USING btree ("wa_account_id","ts" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "wa_accounts_one_live_per_bot" ON "wa_accounts" USING btree (bot_id) WHERE status in ('pending_qr', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "wa_accounts_phone_live" ON "wa_accounts" USING btree (phone_e164) WHERE status in ('pending_qr', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "app_settings_key_scope" ON "app_settings" USING btree (key,coalesce(bot_id, '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "audit_log_created" ON "audit_log" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "outbox_ready" ON "outbox" USING btree ("not_before") WHERE status = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "reply_templates_key_scope" ON "reply_templates" USING btree (key,coalesce(bot_id, '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "interview_slots_starts" ON "interview_slots" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "invitation_events_inv" ON "invitation_events" USING btree ("invitation_id","created_at");--> statement-breakpoint
CREATE INDEX "invitations_slot" ON "invitations" USING btree ("slot_id");--> statement-breakpoint
CREATE INDEX "invitations_review" ON "invitations" USING btree ("bot_id") WHERE needs_review;--> statement-breakpoint
CREATE VIEW "public"."v_recap" AS (
  select i.id as invitation_id, i.bot_id, b.owner_id as recruiter_id,
         s.position_code, s.starts_at,
         (s.starts_at at time zone 'Asia/Jakarta')::date as interview_date,
         c.name as contact_name, c.phone_e164,
         i.rsvp_status, i.attendance_status, i.needs_review
    from invitations i
    join interview_slots s on s.id = i.slot_id
    join contacts c on c.id = i.contact_id
    join bots b on b.id = i.bot_id
);