-- 0153_sanctions_lists_by_the_service.sql
--
-- What: the analytics service brings the official sanctions lists every day,
--       with the key it already holds, and writes down how each check ended.
--       The feed account of 0095, a sign-in with a password, is gone.
-- Why:  the feed signed in as a person from GitHub, which needs three secrets
--       there and breaks the day a CAPTCHA guards the sign-in page. Its secrets
--       were never set, so the lists stood still from 28 October on, and nothing
--       on the screen said so.
--
-- A list the publisher has just confirmed unchanged is fresh, however long ago it
-- was published. One that could not be read for three days, or that shrank by
-- more than a tenth, is a task for a credit analyst: a service never confirms a
-- shrunken list.

-- Internal: the call carries the service key. Asked by definer functions only.
create function tci.is_service_call() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
$$;
revoke all on function tci.is_service_call() from public, anon, authenticated, service_role;

-- 1. How the last check of each list ended ------------------------------------

create table tci.sanctions_list_checks (
  list       text primary key check (list in ('ofac_sdn', 'un', 'eu', 'uk')),
  checked_at timestamptz not null default now(),
  outcome    text not null check (outcome in ('imported', 'unchanged', 'shrunk', 'failed')),
  -- when the publisher's file was last read and is the one in use
  current_at timestamptz,
  -- since when it has not been
  failing_since timestamptz,
  check ((outcome in ('shrunk', 'failed')) = (failing_since is not null))
);
comment on table tci.sanctions_list_checks is
  '0153: the last daily check of each official sanctions list, written by the analytics service.';
alter table tci.sanctions_list_checks enable row level security;
create policy "sanctions_list_checks: staff read" on tci.sanctions_list_checks for select to authenticated
  using ((select tci.is_staff()));
grant select on tci.sanctions_list_checks to authenticated, service_role;

-- A list that needs a person: no current file, or its check goes wrong.
create function tci.sanctions_list_stale(p_list_key text) returns boolean
language sql stable set search_path = '' as $$
  select not exists (
           select 1 from tci.sanctions_list_imports i
             left join tci.sanctions_list_checks c on c.list = i.list_key
            where i.list_key = p_list_key and i.status = 'active'
              and greatest(i.published_at, (c.current_at at time zone 'Asia/Tashkent')::date)
                  >= current_date - (select s.sanctions_list_stale_days::integer from tci.workflow_settings s where s.id))
      or exists (select 1 from tci.sanctions_list_checks c
                  where c.list = p_list_key
                    and (c.outcome = 'shrunk' or c.failing_since < now() - interval '3 days'))
$$;
revoke all on function tci.sanctions_list_stale(text) from public, anon;
grant execute on function tci.sanctions_list_stale(text) to authenticated, service_role;

-- 2. The import accepts the service in place of the feed account ----------------
--
-- Rebuilt from their own definitions by one change each, as 0095 did.

alter table tci.sanctions_list_imports alter column imported_by drop not null;
comment on column tci.sanctions_list_imports.imported_by is 'Who imported the file; null: the service (0153).';

do $$
declare
  v_fn  regprocedure;
  v_def text;
begin
  foreach v_fn in array array[
    'tci.begin_sanctions_list_import(text, text, date, text, text)'::regprocedure,
    'tci.add_sanctions_list_entries(uuid, jsonb)'::regprocedure,
    'tci.finish_sanctions_list_import(uuid, boolean)'::regprocedure,
    'tci.rescreen_sanctions_due(integer)'::regprocedure]
  loop
    v_def := pg_get_functiondef(v_fn);
    if position('tci.is_feed_account(''sanctions_lists'')' in v_def) = 0 then
      raise exception '0153: no feed gate in %', v_fn;
    end if;
    execute replace(v_def, 'tci.is_feed_account(''sanctions_lists'')', 'tci.is_service_call()');
    execute format('grant execute on function %s to service_role', v_fn);
  end loop;

  v_def := pg_get_functiondef('tci.refresh_sanctions_list_task()'::regprocedure);
  if position('not exists (select 1 from tci.sanctions_list_imports i' in v_def) = 0 then
    raise exception '0153: the reminder is not as it was written';
  end if;
  execute regexp_replace(v_def,
    'not exists \(select 1 from tci\.sanctions_list_imports i.*?current_date - v_days\)',
    'tci.sanctions_list_stale(l)');
end $$;

create function tci.record_sanctions_list_check(p_list text, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_service_role();
  insert into tci.sanctions_list_checks as c (list, outcome, current_at, failing_since)
  values (p_list, p_outcome,
          case when p_outcome in ('imported', 'unchanged') then now() end,
          case when p_outcome in ('shrunk', 'failed') then now() end)
  on conflict (list) do update
     set checked_at = now(), outcome = excluded.outcome,
         current_at = coalesce(excluded.current_at, c.current_at),
         failing_since = case when excluded.failing_since is not null then coalesce(c.failing_since, now()) end;
  perform tci.begin_trusted_call();
  perform tci.refresh_sanctions_list_task();
end $$;
revoke all on function tci.record_sanctions_list_check(text, text) from public, anon, authenticated;
grant execute on function tci.record_sanctions_list_check(text, text) to service_role;

create or replace view tci.v_sanctions_lists with (security_invoker = true) as
with k as (
  select list_key, bool_or(required) as required
    from (select unnest(s.sanctions_required_lists) as list_key, true as required from tci.workflow_settings s where s.id
          union
          select i.list_key, false from tci.sanctions_list_imports i where i.status = 'active') keys
   group by list_key)
select k.list_key, k.required, i.id as import_id, i.list_name, i.published_at, i.file_name, i.entry_count,
       i.name_count, i.delisted_count, i.imported_by, i.activated_at,
       tci.sanctions_list_stale(k.list_key) as stale,
       c.checked_at, c.outcome as check_outcome
  from k
  left join tci.sanctions_list_imports i on i.list_key = k.list_key and i.status = 'active'
  left join tci.sanctions_list_checks c on c.list = k.list_key;

-- 3. The feed account goes ------------------------------------------------------

update tci.sanctions_list_imports set imported_by = null
 where imported_by in (select f.user_id from tci.feed_accounts f);
drop function tci.is_feed_account(text);
drop table tci.feed_accounts;

-- 4. Checks -----------------------------------------------------------------------

do $$
declare v_bad text;
begin
  select string_agg(p.proname, ', ') into v_bad from pg_proc p
   where p.pronamespace = 'tci'::regnamespace and p.prosrc like '%feed_account%';
  if v_bad is not null then raise exception '0153: the feed account is still named in %', v_bad; end if;
  if (select prosrc from pg_proc where oid = 'tci.refresh_sanctions_list_task()'::regprocedure) not like '%where tci.sanctions_list_stale(l);%' then
    raise exception '0153: the reminder does not ask for stale lists';
  end if;
  if (select prosrc from pg_proc where oid = 'tci.finish_sanctions_list_import(uuid, boolean)'::regprocedure)
       not like '%and tci.is_service_call() then%sanctions_shrink_needs_person%' then
    raise exception '0153: the service may confirm a shrunken list';
  end if;
  if has_function_privilege('authenticated', 'tci.is_service_call()', 'execute')
     or has_function_privilege('authenticated', 'tci.record_sanctions_list_check(text, text)', 'execute')
     or has_function_privilege('anon', 'tci.sanctions_list_stale(text)', 'execute')
     or has_table_privilege('authenticated', 'tci.sanctions_list_checks', 'insert, update, delete') then
    raise exception '0153: the grants are not what they must be';
  end if;
end $$;
