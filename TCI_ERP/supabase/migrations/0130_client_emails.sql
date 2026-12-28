-- 0130_client_emails.sql
--
-- What: the portal's notices (0100) also reach the policyholder by e-mail. The
--       database decides who is written to about what and keeps the record;
--       the analytics service only takes a letter from the queue, sends it and
--       reports how it went.
--       * tci.client_notices_for(user): the notice feed for one person, taken
--         out of client_notices(), which is now its gated wrapper.
--       * tci.client_emails / client_email_items: the letters, and which notice
--         went into which letter. A notice is written about once per person.
--       * user_profiles.notice_email_level / notice_email_language: what each
--         person wants to be written about, and in which language.
--       * workflow_settings.client_emails_enabled: OFF until the owner has a
--         sender address.
-- Why:  a limit withdrawn at once is shown in the portal, but nobody sits in
--       the portal. Until they look, they keep shipping without cover.
--
-- The rules:
--   * nothing from before the day the letters were switched on is ever sent.
--   * a notice already read in the portal is not written about.
--   * critical notices are always sent; a person chooses only about the rest.
--   * demo accounts are never written to.
--   * the words of a letter are frozen as the notices were when it was queued.

alter table tci.workflow_settings
  add column client_emails_enabled boolean not null default false,
  add column client_emails_since timestamptz,
  add constraint workflow_settings_client_emails_since
    check (not client_emails_enabled or client_emails_since is not null);

alter table tci.user_profiles
  add column notice_email_level text
    constraint user_profiles_notice_email_level check (notice_email_level in ('all', 'important', 'critical')),
  add column notice_email_language text
    constraint user_profiles_notice_email_language check (notice_email_language in ('ru', 'en', 'uz'));
comment on column tci.user_profiles.notice_email_level is 'Which portal notices also come by e-mail (0130); NULL = all.';
comment on column tci.user_profiles.notice_email_language is 'Language of those letters (0130); NULL = ru.';
grant select (notice_email_level, notice_email_language), update (notice_email_level, notice_email_language)
  on tci.user_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 1. The feed for one person
-- ---------------------------------------------------------------------------

-- Rebuilt from its own text, so the feed keeps one definition: who is asking
-- becomes a parameter, and nothing else changes.
do $$
declare
  v_def text := replace(pg_get_functiondef('tci.client_notices()'::regprocedure), chr(13), '');
  r record;
begin
  for r in select * from (values
    ('CREATE OR REPLACE FUNCTION tci.client_notices()', 'CREATE FUNCTION tci.client_notices_for(p_user uuid)', 1),
    ($a$  perform tci.require_role('client');
$a$, '', 1),
    ('(select auth.uid())', 'p_user', 2),
    ('select tci.my_client_entities()', 'select pu.entity_id from tci.policyholder_users pu where pu.user_id = p_user', 4),
    ('from tci.client_premium_instalments() i', 'from tci.v_premium_instalments i', 1),
    ('where i.overdue', $b$where i.derived_status = 'overdue' and i.policy_id = any (coalesce(v_policies, '{}'))$b$, 1)
  ) as x (a, b, n) loop
    if (length(v_def) - length(replace(v_def, r.a, ''))) <> r.n * length(r.a) then
      raise exception '0130: client_notices has another text at «%»', left(btrim(r.a), 50);
    end if;
    v_def := replace(v_def, r.a, r.b);
  end loop;
  execute v_def;
end $$;
revoke execute on function tci.client_notices_for(uuid) from public, anon, authenticated;
comment on function tci.client_notices_for(uuid) is
  'The portal notices of one person (0100, 0130). Internal: client_notices() is the gated way in.';

create or replace function tci.client_notices()
returns table (notice_key text, kind text, severity text, at timestamptz, policy_id uuid, policy_number text,
               object_id uuid, params jsonb, seen_at timestamptz, unread boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('client');
  return query select * from tci.client_notices_for((select auth.uid()));
end $$;

-- ---------------------------------------------------------------------------
-- 2. The letters
-- ---------------------------------------------------------------------------

create table tci.client_emails (
  id              uuid primary key default gen_random_uuid(),
  -- No foreign key on purpose: the record outlives the account.
  user_id         uuid not null,
  address         text,
  language        text not null check (language in ('ru', 'en', 'uz')),
  severity        text not null check (severity in ('critical', 'important', 'info')),
  notices         jsonb not null check (jsonb_typeof(notices) = 'array'),
  status          text not null default 'queued'
                  check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts        integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at      timestamptz,
  sent_at         timestamptz,
  message_id      text,
  last_error      text,
  created_at      timestamptz not null default now(),
  constraint client_emails_sent check ((status = 'sent') = (sent_at is not null))
);
create index client_emails_waiting_idx on tci.client_emails (next_attempt_at) where status in ('queued', 'sending');
create index client_emails_created_idx on tci.client_emails (created_at desc);
comment on table tci.client_emails is
  'Letters to portal users about their notices (0130). «sent» = the mail server took it, which is not proof that it was read.';

-- One row per person and notice, whatever happened to it. No letter = the
-- person did not want one, so choosing «all» later does not bring old ones.
create table tci.client_email_items (
  user_id    uuid not null,
  notice_key text not null,
  email_id   uuid references tci.client_emails (id),
  primary key (user_id, notice_key)
);
create index client_email_items_key_idx on tci.client_email_items (notice_key);
create index client_email_items_email_idx on tci.client_email_items (email_id);

alter table tci.client_emails enable row level security;
alter table tci.client_email_items enable row level security;
create policy "client_emails: admin read" on tci.client_emails
  for select to authenticated using (tci.has_role('admin'));
create policy "client_email_items: admin read" on tci.client_email_items
  for select to authenticated using (tci.has_role('admin'));
revoke all on tci.client_emails, tci.client_email_items from public, anon, authenticated;
grant select on tci.client_emails, tci.client_email_items to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The queue (service role only)
-- ---------------------------------------------------------------------------

-- Who can be written to: a client with a working account and a real address.
create function tci.client_email_recipients()
returns table (user_id uuid, address text, full_name text, level text, language text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, nullif(btrim(p.full_name), ''),
         coalesce(p.notice_email_level, 'all'), coalesce(p.notice_email_language, 'ru')
    from auth.users u
    join tci.user_roles r on r.user_id = u.id and r.role = 'client'
    left join tci.user_profiles p on p.user_id = u.id
   where exists (select 1 from tci.policyholder_users pu where pu.user_id = u.id)
     and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
     and not coalesce(p.is_demo_user, false)
     and coalesce(u.email, '') like '%@%' and u.email::text not like '%.invalid'
$$;

-- Puts new notices into letters, one letter per person, and answers how many
-- letters wait. Cheap when there is nothing to do: the schedule asks this
-- before it wakes the service.
create function tci.client_emails_due()
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_since timestamptz;
  v_wait integer;
  v_new uuid;
  u record;
  v_notices jsonb;
begin
  perform tci.require_service_role();
  select s.client_emails_since into v_since from tci.workflow_settings s where s.id and s.client_emails_enabled;
  if v_since is null then
    return 0;
  end if;
  -- Two runs at once would write the same letter twice.
  perform pg_advisory_xact_lock(hashtext('tci.client_emails'));

  for u in select * from tci.client_email_recipients() loop
    insert into tci.client_email_items (user_id, notice_key)
    select u.user_id, n.notice_key
      from tci.client_notices_for(u.user_id) n
     where n.unread and n.at >= v_since
       and ((u.level = 'important' and n.severity = 'info') or (u.level = 'critical' and n.severity <> 'critical'))
    on conflict do nothing;

    select jsonb_agg(jsonb_build_object('notice_key', n.notice_key, 'kind', n.kind, 'severity', n.severity, 'at', n.at,
             'policy_number', n.policy_number, 'object_id', n.object_id, 'params', n.params)
             order by array_position(array['critical', 'important', 'info'], n.severity), n.at)
      into v_notices
      from tci.client_notices_for(u.user_id) n
     where n.unread and n.at >= v_since
       and not exists (select 1 from tci.client_email_items i
                        where i.user_id = u.user_id and i.notice_key = n.notice_key);
    continue when v_notices is null;

    insert into tci.client_emails (user_id, address, language, severity, notices)
    values (u.user_id, u.address, u.language, v_notices->0->>'severity', v_notices)
    returning id into v_new;
    insert into tci.client_email_items (user_id, notice_key, email_id)
    select u.user_id, x->>'notice_key', v_new from jsonb_array_elements(v_notices) x;
  end loop;

  select count(*)::integer into v_wait from tci.client_emails e
   where (e.status = 'queued' and e.next_attempt_at <= now())
      or (e.status = 'sending' and e.claimed_at < now() - interval '10 minutes');
  return v_wait;
end $$;

-- Hands letters to the service. One taken and never reported on (the service
-- stopped half way) is handed out again after ten minutes: a second copy is
-- better than a letter nobody sent.
create function tci.client_emails_claim(p_limit integer default 10)
returns table (id uuid, address text, full_name text, language text, severity text, notices jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform tci.require_service_role();
  if not exists (select 1 from tci.workflow_settings s where s.id and s.client_emails_enabled) then
    return;
  end if;
  -- The account was closed since: nobody to write to.
  update tci.client_emails e set status = 'failed', last_error = 'no_recipient'
   where e.status in ('queued', 'sending')
     and not exists (select 1 from tci.client_email_recipients() r where r.user_id = e.user_id);
  -- Handed out again and again without a report: the service stops on it.
  update tci.client_emails e set status = 'failed', last_error = 'no_report'
   where e.status = 'sending' and e.attempts >= 12 and e.claimed_at < now() - interval '10 minutes';
  return query
  with taken as (
    select e.id from tci.client_emails e
     where (e.status = 'queued' and e.next_attempt_at <= now())
        or (e.status = 'sending' and e.claimed_at < now() - interval '10 minutes')
     order by array_position(array['critical', 'important', 'info'], e.severity), e.created_at
     limit least(greatest(coalesce(p_limit, 10), 1), 50)
     for update skip locked
  ), done as (
    update tci.client_emails e
       set status = 'sending', claimed_at = now(), attempts = e.attempts + 1, address = r.address
      from taken t, tci.client_email_recipients() r
     where e.id = t.id and r.user_id = e.user_id
    returning e.id, e.address, r.full_name, e.language, e.severity, e.notices
  )
  select d.id, d.address, d.full_name, d.language, d.severity, d.notices from done d;
end $$;

-- How it went. A passing trouble is tried again after 5, 10, 20, 40, 80 and then
-- every 160 minutes, for about a day; a refused address is not.
create function tci.client_email_result(p_id uuid, p_ok boolean, p_message_id text default null,
                                        p_error text default null, p_permanent boolean default false)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  perform tci.require_service_role();
  update tci.client_emails e
     set status = case when p_ok then 'sent' when p_permanent or e.attempts >= 12 then 'failed' else 'queued' end,
         sent_at = case when p_ok then now() end,
         message_id = left(p_message_id, 200),
         last_error = case when not p_ok then left(coalesce(p_error, 'unknown'), 300) end,
         next_attempt_at = now() + make_interval(mins => 5 * (2 ^ least(e.attempts - 1, 5))::integer)
   where e.id = p_id and e.status = 'sending'
  returning e.status into v_status;
  return v_status;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Admin
-- ---------------------------------------------------------------------------

create function tci.set_client_emails(p_on boolean)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if p_on is null then
    raise exception 'client_emails: on or off' using errcode = 'P0001';
  end if;
  -- Switched on = from now on; what waited when it was switched off is not sent.
  update tci.workflow_settings s
     set client_emails_since = case when p_on and not s.client_emails_enabled then now() else s.client_emails_since end,
         client_emails_enabled = p_on, updated_by = auth.uid(), updated_at = now()
   where s.id;
  if not p_on then
    update tci.client_emails e set status = 'cancelled' where e.status = 'queued';
  end if;
  return p_on;
end $$;

create function tci.retry_client_email(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  update tci.client_emails e set status = 'queued', attempts = 0, next_attempt_at = now()
   where e.id = p_id and e.status = 'failed';
  if not found then
    raise exception 'client_email_not_failed: only a letter that was not sent can be sent again' using errcode = 'P0001';
  end if;
end $$;

create function tci.client_email_state()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  return (select jsonb_build_object(
    'enabled', s.client_emails_enabled,
    'since', s.client_emails_since,
    'recipients', (select count(*) from tci.client_email_recipients()),
    'sent', (select count(*) from tci.client_emails e where e.status = 'sent' and e.sent_at > now() - interval '30 days'),
    'waiting', (select count(*) from tci.client_emails e where e.status in ('queued', 'sending')),
    'waiting_since', (select min(e.created_at) from tci.client_emails e where e.status in ('queued', 'sending')),
    'failed', (select count(*) from tci.client_emails e where e.status = 'failed' and e.created_at > now() - interval '30 days'))
    from tci.workflow_settings s where s.id);
end $$;

create function tci.client_email_log(p_limit integer default 100)
returns table (id uuid, created_at timestamptz, sent_at timestamptz, address text, person text, company text,
               language text, severity text, status text, attempts integer, last_error text, notices jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform tci.require_role('admin');
  return query
  select e.id, e.created_at, e.sent_at, e.address, nullif(btrim(p.full_name), ''),
         (select string_agg(le.name, ', ' order by le.name) from tci.policyholder_users pu
            join tci.legal_entities le on le.id = pu.entity_id where pu.user_id = e.user_id),
         e.language, e.severity, e.status, e.attempts, e.last_error, e.notices
    from tci.client_emails e left join tci.user_profiles p on p.user_id = e.user_id
   order by e.created_at desc, e.id
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- Staff, on the limit request: which decisions went out by letter. Next to
-- limit_notice_receipts (0100), which says who read them in the portal.
create function tci.limit_notice_emails(p_request_id uuid)
returns table (decision_id uuid, person text, status text, sent_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform tci.require_staff();
  return query
  select d.id, coalesce(nullif(btrim(p.full_name), ''), e.address), e.status, e.sent_at
    from tci.credit_limit_requests r
    join tci.credit_limit_decisions d on d.request_id = r.id
    join tci.client_email_items i on i.notice_key = 'limit:' || d.id
    join tci.client_emails e on e.id = i.email_id
    left join tci.user_profiles p on p.user_id = e.user_id
   where r.id = p_request_id and r.is_demo = tci.demo_mode() and e.status <> 'cancelled'
   order by e.created_at desc;
end $$;

-- The portal's own account page: are letters sent at all, and what this person
-- chose. The settings table itself is not a client's to read.
create function tci.client_email_settings()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('client');
  return (select jsonb_build_object('enabled', s.client_emails_enabled,
            'level', coalesce(p.notice_email_level, 'all'), 'language', coalesce(p.notice_email_language, 'ru'))
    from tci.workflow_settings s left join tci.user_profiles p on p.user_id = (select auth.uid()) where s.id);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Grants and closing assertions
-- ---------------------------------------------------------------------------

do $$
declare f text;
begin
  revoke execute on function tci.client_email_recipients() from public, anon, authenticated;
  foreach f in array array['client_emails_due()', 'client_emails_claim(integer)',
                           'client_email_result(uuid, boolean, text, text, boolean)'] loop
    execute format('revoke execute on function tci.%s from public, anon, authenticated', f);
    execute format('grant execute on function tci.%s to service_role', f);
  end loop;
  foreach f in array array['set_client_emails(boolean)', 'retry_client_email(uuid)', 'client_email_state()',
                           'client_email_log(integer)', 'limit_notice_emails(uuid)', 'client_email_settings()'] loop
    execute format('revoke execute on function tci.%s from public, anon', f);
    execute format('grant execute on function tci.%s to authenticated', f);
  end loop;
  if has_function_privilege('authenticated', 'tci.client_notices_for(uuid)', 'execute')
     or has_function_privilege('authenticated', 'tci.client_emails_claim(integer)', 'execute')
     or has_table_privilege('authenticated', 'tci.client_emails', 'insert, update') then
    raise exception '0130: the letters are open to the wrong role';
  end if;
  if exists (select 1 from tci.workflow_settings s where s.client_emails_enabled) then
    raise exception '0130: the letters must start switched off';
  end if;
end $$;
