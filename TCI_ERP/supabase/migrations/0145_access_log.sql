-- 0145_access_log.sql
--
-- What: who opened, printed, exported or downloaded what, and when: an
--       append-only log, admin's reading of it, and a security alert when
--       somebody takes far more than they usually do.
-- Why:  the system recorded every change and no reading. A buyer's financials
--       copied out by a person who had no business with that buyer left no
--       trace.
--
-- What it can and cannot prove: the BROWSER reports what it shows, through one
-- function. A person who reads the API by hand past the application is not
-- here; those requests are in the platform's own API log. Nobody can write a
-- row for somebody else, change one, or take one out.
--
-- Rules:
--   * one row per object and quarter of an hour for an opening; every print,
--     export and download is a row.
--   * the label and the companies concerned are taken from the database, never
--     from the browser. An object that does not exist is not recorded.
--   * a client's row is written only for what belongs to their company.
--   * the network address is kept as its /24 (/48), never whole.
--   * it informs: nothing is refused because of the log.

create table tci.access_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default clock_timestamp(),
  user_id     uuid not null,
  role        tci.user_role,
  action      text not null check (action in ('open', 'print', 'export', 'download')),
  object_type text not null check (length(object_type) <= 40),
  object_id   uuid,
  label       text,
  entity_id   uuid,
  holder_id   uuid,
  file_name   text check (length(file_name) <= 200),
  ip_masked   text,
  demo        boolean not null
);
comment on table tci.access_log is
  'Who opened, printed, exported or downloaded what (0145). Append-only; written by tci.record_access, read by admin through access_log_page. No foreign keys: a row outlives the person and the object. demo = seen in the demo world.';
create index access_log_at_ix on tci.access_log (at desc);
create index access_log_user_ix on tci.access_log (user_id, at desc);
create index access_log_entity_ix on tci.access_log (entity_id, at desc);
create index access_log_holder_ix on tci.access_log (holder_id, at desc);
alter table tci.access_log enable row level security;
revoke all on tci.access_log from public, anon, authenticated, service_role;

create function tci.guard_access_log()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'access_log_final: the log is never edited' using errcode = '42501';
end $$;
create trigger access_log_final before update on tci.access_log for each row execute function tci.guard_access_log();

-- Internal: what an object is called and whom it concerns: the company the
-- page is about, and the policyholder behind it.
create function tci.access_subject(p_type text, p_id uuid)
returns table (label text, entity_id uuid, holder_id uuid, demo boolean)
language sql stable security definer set search_path = '' as $$
  select e.name, e.id, null::uuid, e.is_demo from tci.legal_entities e where p_type = 'legal_entity' and e.id = p_id
  union all
  select p.policy_number, null, p.entity_id, p.is_demo from tci.policies p where p_type = 'policy' and p.id = p_id
  union all
  select e.name, r.entity_id, coalesce(p.entity_id, q.entity_id), r.is_demo
    from tci.credit_limit_requests r join tci.legal_entities e on e.id = r.entity_id
    left join tci.policies p on p.id = r.policy_id left join tci.insurance_requests q on q.id = r.insurance_request_id
   where p_type = 'credit_limit_request' and r.id = p_id
  union all
  select c.claim_number, c.entity_id, p.entity_id, c.is_demo
    from tci.claims c join tci.policies p on p.id = c.policy_id where p_type = 'claim' and c.id = p_id
  union all
  select c.case_number, c.entity_id, p.entity_id, c.is_demo
    from tci.collection_cases c join tci.policies p on p.id = c.policy_id where p_type = 'collection_case' and c.id = p_id
  union all
  select e.name, n.entity_id, p.entity_id, n.is_demo
    from tci.overdue_notifications n join tci.policies p on p.id = n.policy_id join tci.legal_entities e on e.id = n.entity_id
   where p_type = 'overdue_notification' and n.id = p_id
  union all
  select p.policy_number || ' · ' || d.period_end, null, p.entity_id, d.is_demo
    from tci.declarations d join tci.policies p on p.id = d.policy_id where p_type = 'declaration' and d.id = p_id
  union all
  select q.request_number, null, q.entity_id, q.is_demo from tci.insurance_requests q where p_type = 'insurance_request' and q.id = p_id
  union all
  select o.offer_number, null, o.entity_id, o.is_demo from tci.commercial_offers o where p_type = 'commercial_offer' and o.id = p_id
  union all
  select d.draft_number, null, coalesce(p.entity_id, q.entity_id), d.is_demo
    from tci.contract_drafts d left join tci.policies p on p.id = d.policy_id
    left join tci.insurance_requests q on q.id = d.insurance_request_id where p_type = 'contract_draft' and d.id = p_id
  union all
  select s.statement_number, null, s.entity_id, s.is_demo from tci.premium_statements s where p_type = 'premium_statement' and s.id = p_id
  union all
  select r.request_number, r.entity_id, null, r.is_demo from tci.entity_requests r where p_type = 'entity_request' and r.id = p_id
  union all
  select t.treaty_number, null, null, t.is_demo from tci.reinsurance_treaties t where p_type = 'reinsurance_treaty' and t.id = p_id
  union all
  select a.account_number, null, null, a.is_demo from tci.reinsurance_accounts a where p_type = 'reinsurance_account' and a.id = p_id
  union all
  select v.valuation_number, null, null, v.is_demo from tci.reserve_valuations v where p_type = 'reserve_valuation' and v.id = p_id
$$;

create function tci.record_access(p_action text, p_object_type text, p_object_id uuid default null, p_file_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user constant uuid := (select auth.uid());
  v_staff constant boolean := tci.is_staff();
  v_s    record;
begin
  if not (v_staff or tci.has_role('client')) then
    raise exception 'not permitted: signed-in people only' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('open', 'print', 'export', 'download')
     or (p_object_id is null) <> (coalesce(p_object_type, 'list') = 'list') or (p_action = 'open' and p_object_id is null) then
    raise exception 'access_kind: unknown action or object' using errcode = 'P0001';
  end if;
  if p_object_id is null then
    insert into tci.access_log (user_id, role, action, object_type, file_name, ip_masked, demo)
    values (v_user, tci.acting_role(), p_action, 'list', left(btrim(p_file_name), 200), tci.request_ip_masked(), tci.demo_mode());
    return;
  end if;
  select * into v_s from tci.access_subject(p_object_type, p_object_id);
  if not found or v_s.demo <> tci.demo_mode() then return; end if;
  if not v_staff and (v_s.holder_id is null or v_s.holder_id not in (select tci.my_client_entities())) then return; end if;
  if p_action = 'open' and exists (select 1 from tci.access_log l
       where l.user_id = v_user and l.action = 'open' and l.object_type = p_object_type and l.object_id = p_object_id
         and l.at > now() - interval '15 minutes') then
    return;
  end if;
  insert into tci.access_log (user_id, role, action, object_type, object_id, label, entity_id, holder_id, file_name, ip_masked, demo)
  values (v_user, tci.acting_role(), p_action, p_object_type, p_object_id, v_s.label, v_s.entity_id, v_s.holder_id,
          left(nullif(btrim(p_file_name), ''), 200), tci.request_ip_masked(), v_s.demo);
end $$;
comment on function tci.record_access(text, text, uuid, text) is
  'The application reports what it showed the caller (0145). Always in the caller''s own name.';

-- Days on which a person took far more than usual: 15 files or more, or 40
-- different objects or more and over three times their own average day of the
-- thirty days before. Empty for anybody but admin.
create function tci.unusual_access(p_since date)
returns table (user_id uuid, day date, opened integer, files integer, usual numeric)
language sql stable security definer set search_path = '' as $$
  with days as (
    select l.user_id, (l.at at time zone 'Asia/Tashkent')::date as day,
           count(distinct l.object_id) filter (where l.action = 'open')::integer as opened,
           count(*) filter (where l.action <> 'open')::integer as files
      from tci.access_log l
     where tci.has_role('admin') and l.demo = tci.demo_mode() and l.at >= (p_since - 31)::timestamptz
     group by 1, 2)
  select d.user_id, d.day, d.opened, d.files, coalesce(u.usual, 0)
    from days d
    cross join lateral (select round(avg(b.opened), 1) as usual from days b
                         where b.user_id = d.user_id and b.day < d.day and b.day >= d.day - 30) u
   where d.day >= p_since and (d.files >= 15 or (d.opened >= 40 and d.opened > 3 * coalesce(u.usual, 0)))
$$;

create function tci.access_log_people(p_days integer default 30)
returns table (user_id uuid, person text, email text, role text, opened integer, companies integer, files integer,
               last_at timestamptz, unusual jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v_since constant date := tci.offer_today() - (least(greatest(coalesce(p_days, 30), 1), 366) - 1);
begin
  perform tci.require_role('admin');
  return query
    select l.user_id, max(f.full_name), max(u.email::text), (array_agg(l.role::text order by l.at desc))[1],
           count(distinct l.object_id) filter (where l.action = 'open')::integer,
           count(distinct c.id)::integer,
           count(distinct l.id) filter (where l.action <> 'open')::integer, max(l.at),
           (select jsonb_agg(jsonb_build_object('day', x.day, 'opened', x.opened, 'files', x.files, 'usual', x.usual) order by x.day desc)
              from tci.unusual_access(v_since) x where x.user_id = l.user_id)
      from tci.access_log l
      left join auth.users u on u.id = l.user_id
      left join tci.user_profiles f on f.user_id = l.user_id
      left join lateral (values (l.entity_id), (l.holder_id)) c(id) on c.id is not null
     where l.demo = tci.demo_mode() and (l.at at time zone 'Asia/Tashkent')::date >= v_since
     group by l.user_id
     order by max(l.at) desc;
end $$;

create function tci.access_log_page(p_days integer default 30, p_user_id uuid default null, p_entity_id uuid default null,
                                    p_files_only boolean default false, p_before bigint default null)
returns table (id bigint, at timestamptz, user_id uuid, person text, email text, role text, action text, object_type text,
               object_id uuid, label text, company text, file_name text, ip_masked text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  return query
    select l.id, l.at, l.user_id, f.full_name, u.email::text, l.role::text, l.action, l.object_type, l.object_id, l.label,
           coalesce(h.name, case when l.object_type <> 'legal_entity' then e.name end), l.file_name, l.ip_masked
      from tci.access_log l
      left join auth.users u on u.id = l.user_id
      left join tci.user_profiles f on f.user_id = l.user_id
      left join tci.legal_entities e on e.id = l.entity_id
      left join tci.legal_entities h on h.id = l.holder_id
     where l.demo = tci.demo_mode()
       and (l.at at time zone 'Asia/Tashkent')::date > tci.offer_today() - least(greatest(coalesce(p_days, 30), 1), 366)
       and (p_user_id is null or l.user_id = p_user_id)
       and (p_entity_id is null or l.entity_id = p_entity_id or l.holder_id = p_entity_id)
       and (not coalesce(p_files_only, false) or l.action <> 'open')
       and (p_before is null or l.id < p_before)
     order by l.id desc limit 200;
end $$;

-- The security alerts gain one: people with an unusual day today or yesterday.
create or replace view tci.v_admin_security_alerts as
select alert, severity, n, since from (
  select 'lockout_burst'::text as alert, 'high'::text as severity,
         count(*)::int as n, min(at) as since
    from tci.auth_events where event_type = 'lockout.started' and at > now() - interval '1 hour'
  union all
  select 'failed_login_spike', 'medium', count(*)::int, min(at)
    from tci.auth_events where event_type = 'sign_in.failure' and at > now() - interval '15 minutes'
  union all
  select 'admin_role_granted', 'high', count(*)::int, min(at)
    from tci.auth_events where event_type = 'user.role_granted' and details ->> 'role' = 'admin'
     and at > now() - interval '24 hours'
  union all
  select 'unusual_access', 'high', count(distinct x.user_id)::int, min(x.day)::timestamptz
    from tci.unusual_access(tci.offer_today() - 1) x
) x
where tci.has_role('admin')
  and n >= case alert when 'lockout_burst' then 3 when 'failed_login_spike' then 20 else 1 end;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'tci'::regnamespace
            and p.proname in ('guard_access_log', 'access_subject', 'record_access', 'unusual_access', 'access_log_people', 'access_log_page') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ 'guard_access_log|access_subject' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
  if has_table_privilege('authenticated', 'tci.access_log', 'select') or has_table_privilege('service_role', 'tci.access_log', 'insert')
     or has_function_privilege('authenticated', 'tci.access_subject(text, uuid)', 'execute')
     or has_function_privilege('anon', 'tci.record_access(text, text, uuid, text)', 'execute') then
    raise exception '0145: the log is open to somebody it must not be';
  end if;
end $$;
