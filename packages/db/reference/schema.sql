-- REFERENSI (bukan migrasi): skema yang sudah diuji manual. Dipakai untuk mereview
-- hasil `bun run db:generate` — SQL hasil Drizzle harus setara dengan file ini.
-- Skema awal Recruiter Recap Bot. Lihat dokumen desain untuk alasan tiap keputusan.

-- ---------- Pengguna & bot ----------
create table recruiters (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text unique not null,
  role        text not null default 'recruiter'
              check (role in ('recruiter','admin')),
  created_at  timestamptz not null default now()
);

create table bots (                       -- identitas permanen
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  owner_id         uuid not null references recruiters(id),
  created_at       timestamptz not null default now()
);

create table wa_accounts (                -- channel, bisa berganti
  id                uuid primary key default gen_random_uuid(),
  bot_id            uuid not null references bots(id),
  provider          text not null default 'baileys'
                    check (provider in ('baileys','cloud_api')),
  phone_e164        text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  status            text not null default 'pending_qr'
                    check (status in ('pending_qr','active','banned','retired')),
  last_connected_at timestamptz,
  last_error        text,
  created_at        timestamptz not null default now(),
  retired_at        timestamptz
);
-- maksimal satu channel hidup per bot
create unique index wa_accounts_one_live_per_bot
  on wa_accounts(bot_id) where status in ('pending_qr','active');
-- satu nomor tidak boleh hidup di dua bot
create unique index wa_accounts_phone_live
  on wa_accounts(phone_e164) where status in ('pending_qr','active');

create table wa_auth_state (              -- pengganti folder auth di disk
  wa_account_id uuid not null references wa_accounts(id),
  key           text not null,
  value_enc     bytea not null,           -- terenkripsi di aplikasi
  updated_at    timestamptz not null default now(),
  primary key (wa_account_id, key)
);

-- ---------- Kontak & percakapan ----------
create table contacts (
  id          uuid primary key default gen_random_uuid(),
  phone_e164  text unique,                -- bisa null jika hanya LID yang diketahui
  wa_lid      text unique,
  name        text,
  created_at  timestamptz not null default now(),
  check (phone_e164 is not null or wa_lid is not null)
);

create table conversations (
  id               uuid primary key default gen_random_uuid(),
  bot_id           uuid not null references bots(id),
  contact_id       uuid not null references contacts(id),
  state            text not null default 'open'
                   check (state in ('open','escalated','closed')),
  escalated_reason text,
  last_inbound_at  timestamptz,
  last_outbound_at timestamptz,
  unique (bot_id, contact_id)
);

create table messages (                   -- log mentah, sumber kebenaran
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id),
  wa_account_id   uuid not null references wa_accounts(id),
  wa_message_id   text not null,
  direction       text not null check (direction in ('in','out')),
  sender_kind     text not null check (sender_kind in ('contact','bot','human')),
  type            text not null default 'text'
                  check (type in ('text','image','document','audio','location','sticker','other')),
  body            text,
  delivery_status text check (delivery_status in ('queued','sent','delivered','read','failed')),
  raw             jsonb,
  ts              timestamptz not null,
  unique (wa_account_id, wa_message_id)  -- idempoten saat Baileys redeliver
);
create index messages_conv_ts on messages(conversation_id, ts desc);
create index messages_account_ts on messages(wa_account_id, ts desc);

-- ---------- Jadwal & undangan ----------
create table positions (
  code  text primary key,                 -- 'A', 'B', ...
  title text not null
);

create table interview_slots (
  id            uuid primary key default gen_random_uuid(),
  position_code text not null references positions(code),
  starts_at     timestamptz not null,
  location      text,
  notes         text,
  created_by    uuid references recruiters(id),
  created_at    timestamptz not null default now()
);
create index interview_slots_starts on interview_slots(starts_at);

create table invitations (
  id                 uuid primary key default gen_random_uuid(),
  bot_id             uuid not null references bots(id),
  contact_id         uuid not null references contacts(id),
  slot_id            uuid not null references interview_slots(id),
  rsvp_status        text not null default 'invited'
                     check (rsvp_status in ('invited','confirmed','declined',
                                            'reschedule_requested','no_response')),
  attendance_status  text check (attendance_status in ('attended','no_show')),
  needs_review       boolean not null default false,
  invite_message_id  uuid references messages(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (contact_id, slot_id)
);
create index invitations_slot on invitations(slot_id);
create index invitations_review on invitations(bot_id) where needs_review;

create table invitation_events (          -- riwayat append-only
  id                uuid primary key default gen_random_uuid(),
  invitation_id     uuid not null references invitations(id),
  field             text not null check (field in ('rsvp_status','attendance_status','needs_review')),
  old_value         text,
  new_value         text,
  actor_kind        text not null check (actor_kind in ('classifier','recruiter','system','agent')),
  actor_id          uuid,                 -- recruiter id jika manusia
  confidence        numeric(3,2),
  classifier        text,                 -- 'rules' | 'onnx' | 'gemini' | null
  model             text,
  prompt_version    text,
  note              text,
  source_message_id uuid references messages(id),
  created_at        timestamptz not null default now()
);
create index invitation_events_inv on invitation_events(invitation_id, created_at);

-- ---------- Pesan keluar ----------
create table outbox (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id),
  kind            text not null check (kind in ('invitation','reminder','template','agent','manual')),
  template_key    text,
  body            text not null,
  status          text not null default 'pending'
                  check (status in ('pending','sending','sent','failed','cancelled')),
  not_before      timestamptz not null default now(),   -- jeda acak / jam kerja
  attempts        int not null default 0,
  message_id      uuid references messages(id),         -- terisi setelah terkirim
  idempotency_key text unique,
  created_at      timestamptz not null default now()
);
create index outbox_ready on outbox(not_before) where status = 'pending';

-- ---------- FAQ / template ----------
create table reply_templates (
  id       uuid primary key default gen_random_uuid(),
  key      text not null,                  -- 'lokasi', 'jam', 'dresscode'
  bot_id   uuid references bots(id),       -- null = global
  keywords text[] not null default '{}',
  body     text not null                   -- boleh berisi {{slot.location}} dsb.
);
create unique index reply_templates_key_scope
  on reply_templates(key, coalesce(bot_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------- Pengaturan runtime & audit ----------
create table app_settings (
  key        text not null,
  bot_id     uuid references bots(id),       -- null = global
  value      jsonb not null,
  updated_by uuid references recruiters(id),
  updated_at timestamptz not null default now()
);
create unique index app_settings_key_scope
  on app_settings(key, coalesce(bot_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table audit_log (
  id           bigint generated always as identity primary key,
  recruiter_id uuid references recruiters(id),
  source       text not null check (source in ('mcp','admin','ui','system')),
  action       text not null,
  params       jsonb,
  created_at   timestamptz not null default now()
);
create index audit_log_created on audit_log(created_at desc);

-- ---------- View rekap ----------
create view v_recap as
select i.id as invitation_id, i.bot_id, b.owner_id as recruiter_id,
       s.position_code, s.starts_at,
       (s.starts_at at time zone 'Asia/Jakarta')::date as interview_date,
       c.name as contact_name, c.phone_e164,
       i.rsvp_status, i.attendance_status, i.needs_review
  from invitations i
  join interview_slots s on s.id = i.slot_id
  join contacts c on c.id = i.contact_id
  join bots b on b.id = i.bot_id;

