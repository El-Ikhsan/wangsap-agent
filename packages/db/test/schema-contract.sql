-- Uji kontrak skema: jaminan yang HARUS dipegang database, apa pun cara skemanya dibuat.
-- Dijalankan setelah migrasi:  bun run db:test   (semua perubahan di-ROLLBACK)
-- Gagal = ada constraint yang hilang/berbeda di hasil `drizzle-kit generate`.
\set ON_ERROR_STOP on
begin;

create temp table _ids (k text primary key, v uuid);

insert into recruiters (name, email, role) values ('T', 'contract@test', 'admin');
with b as (insert into bots (name, owner_id) select 'TB', id from recruiters where email = 'contract@test' returning id)
insert into _ids select 'bot', id from b;
with w as (insert into wa_accounts (bot_id, phone_e164, status)
           select v, '+6281299990001', 'active' from _ids where k = 'bot' returning id)
insert into _ids select 'wa', id from w;
with c as (insert into contacts (phone_e164) values ('+6285799990001') returning id)
insert into _ids select 'contact', id from c;
with cv as (insert into conversations (bot_id, contact_id)
            select (select v from _ids where k='bot'), (select v from _ids where k='contact') returning id)
insert into _ids select 'conv', id from cv;

-- Helper: jalankan SQL dan pastikan GAGAL dengan SQLSTATE tertentu.
create or replace function pg_temp.expect_fail(label text, stmt text, state text) returns void as $$
begin
  execute stmt;
  raise exception 'KONTRAK GAGAL: % — seharusnya ditolak', label;
exception
  when others then
    if sqlstate <> state then
      raise exception 'KONTRAK GAGAL: % — ditolak dengan % (harapan %): %', label, sqlstate, state, sqlerrm;
    end if;
    raise notice 'ok: %', label;
end $$ language plpgsql;

select pg_temp.expect_fail('satu channel hidup per bot',
  format($q$insert into wa_accounts (bot_id, phone_e164) values (%L, '+6281299990002')$q$, (select v from _ids where k='bot')),
  '23505');

select pg_temp.expect_fail('nomor harus E.164',
  format($q$insert into wa_accounts (bot_id, phone_e164, status) values (%L, '081299990003', 'retired')$q$, (select v from _ids where k='bot')),
  '23514');

select pg_temp.expect_fail('status wa_accounts terbatas',
  format($q$update wa_accounts set status = 'hidup' where id = %L$q$, (select v from _ids where k='wa')),
  '23514');

-- Role yang sah = ROLES di skema (recruiter, admin, supervisor); selain itu ditolak.
insert into recruiters (name, email, role) values ('S', 'contract-sup@test', 'supervisor');
select pg_temp.expect_fail('role recruiter terbatas',
  $q$insert into recruiters (name, email, role) values ('X', 'contract-x@test', 'owner')$q$,
  '23514');

select pg_temp.expect_fail('kontak wajib punya nomor atau LID',
  $q$insert into contacts (name) values ('tanpa identitas')$q$, '23514');

insert into messages (conversation_id, wa_account_id, wa_message_id, direction, sender_kind, body, ts)
select (select v from _ids where k='conv'), (select v from _ids where k='wa'), 'CONTRACT-1', 'in', 'contact', 'siap', now();

select pg_temp.expect_fail('pesan idempoten (wa_account_id, wa_message_id)',
  format($q$insert into messages (conversation_id, wa_account_id, wa_message_id, direction, sender_kind, ts)
            values (%L, %L, 'CONTRACT-1', 'in', 'contact', now())$q$,
         (select v from _ids where k='conv'), (select v from _ids where k='wa')),
  '23505');

select pg_temp.expect_fail('sender_kind terbatas',
  format($q$insert into messages (conversation_id, wa_account_id, wa_message_id, direction, sender_kind, ts)
            values (%L, %L, 'CONTRACT-2', 'in', 'robot', now())$q$,
         (select v from _ids where k='conv'), (select v from _ids where k='wa')),
  '23514');

insert into positions (code, title) values ('ZZ', 'Kontrak') on conflict do nothing;
with s as (insert into interview_slots (position_code, starts_at) values ('ZZ', now() + interval '2 days') returning id)
insert into _ids select 'slot', id from s;
insert into invitations (bot_id, contact_id, slot_id)
select (select v from _ids where k='bot'), (select v from _ids where k='contact'), (select v from _ids where k='slot');

select pg_temp.expect_fail('satu undangan per kandidat per slot',
  format($q$insert into invitations (bot_id, contact_id, slot_id) values (%L, %L, %L)$q$,
         (select v from _ids where k='bot'), (select v from _ids where k='contact'), (select v from _ids where k='slot')),
  '23505');

select pg_temp.expect_fail('rsvp_status terbatas',
  $q$update invitations set rsvp_status = 'maybe'$q$, '23514');

select pg_temp.expect_fail('attendance_status terbatas',
  $q$update invitations set attendance_status = 'late'$q$, '23514');

insert into outbox (conversation_id, kind, body, idempotency_key)
select v, 'reminder', 'x', 'contract:1' from _ids where k='conv';
select pg_temp.expect_fail('outbox idempotency_key unik',
  format($q$insert into outbox (conversation_id, kind, body, idempotency_key) values (%L, 'reminder', 'x', 'contract:1')$q$,
         (select v from _ids where k='conv')),
  '23505');

insert into app_settings (key, value) values ('contract.key', '1');
select pg_temp.expect_fail('pengaturan global unik per key (bot_id null)',
  $q$insert into app_settings (key, value) values ('contract.key', '2')$q$, '23505');
-- per-bot boleh berdampingan dengan global
insert into app_settings (key, bot_id, value) select 'contract.key', v, '3' from _ids where k='bot';

-- Upsert dengan target ekspresi harus cocok dengan index (dipakai PgSettingsRepository.set)
insert into app_settings (key, bot_id, value) values ('contract.key', null, '9'::jsonb)
on conflict (key, coalesce(bot_id, '00000000-0000-0000-0000-000000000000'::uuid))
do update set value = excluded.value;
do $$ begin
  if (select value from app_settings where key = 'contract.key' and bot_id is null) <> '9'::jsonb then
    raise exception 'KONTRAK GAGAL: upsert app_settings tidak memakai index ekspresi';
  end if;
  raise notice 'ok: upsert app_settings via index ekspresi';
end $$;

-- View rekap ada dan tanggal dihitung di Asia/Jakarta
do $$ begin
  perform 1 from v_recap where interview_date = (now() at time zone 'Asia/Jakarta')::date + 2 and position_code = 'ZZ';
  if not found then raise exception 'KONTRAK GAGAL: v_recap tidak mengembalikan undangan uji'; end if;
  raise notice 'ok: v_recap';
end $$;

rollback;
\echo 'KONTRAK SKEMA: SEMUA LOLOS'
