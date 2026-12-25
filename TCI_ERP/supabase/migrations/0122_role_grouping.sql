-- 0122_role_grouping.sql
--
-- What: how the underwriting jobs are divided is ONE admin setting,
--       workflow_settings.role_grouping:
--         separate      credit analysts rate buyers and set ADTs, credit
--                       underwriters decide limits, commercial underwriters
--                       keep policies — three workspaces, two people for a
--                       rating and the limit based on it
--         credit        credit analysis and credit underwriting are one job
--         underwriting  all three are one job
--       In a joined group a person acts in ALL the group's roles they hold at
--       once, in one workspace. Rating and ADT belong to the credit analyst's
--       role, the limit decision to the credit underwriter's, always.
-- Why:  owner 2026-12-25: the rating tool and the ADT are the analyst's, the
--       limit is the underwriter's; a small team, where the same people do
--       everything, must be able to join the roles.
--
-- Joining never widens anybody's access by itself: only roles a person HOLDS
-- act together. Whoever lacks one is named by set_role_grouping's caller, and
-- gets it as an ordinary, visible row of tci.user_roles.
-- Replaces the credit analysis mode of 0069 (credit_analysis_mode() is now
-- derived: separate, else combined).

-- 1. The setting ----------------------------------------------------------
alter table tci.workflow_settings
  add column role_grouping text not null default 'separate'
    constraint workflow_settings_role_grouping check (role_grouping in ('separate', 'credit', 'underwriting'));
comment on column tci.workflow_settings.role_grouping is
  'Which underwriting roles act together: separate | credit (analyst + credit underwriter) | underwriting (and commercial). Set by admin through tci.set_role_grouping.';

create function tci.role_group(p_grouping text)
returns tci.user_role[]
language sql immutable
set search_path = ''
as $$
  select case p_grouping
    when 'credit' then array['credit_analyst', 'credit_underwriter']::tci.user_role[]
    when 'underwriting' then array['credit_analyst', 'credit_underwriter', 'commercial_underwriter']::tci.user_role[]
    else '{}'::tci.user_role[]
  end
$$;
revoke all on function tci.role_group(text) from public, anon;
grant execute on function tci.role_group(text) to authenticated, service_role;

-- SECURITY DEFINER: not every role reads workflow_settings; the switch is not
-- sensitive and the screens mirror it.
create function tci.role_grouping()
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select s.role_grouping from tci.workflow_settings s where s.id), 'separate')
$$;
revoke all on function tci.role_grouping() from public, anon;
grant execute on function tci.role_grouping() to authenticated, service_role;

create or replace function tci.credit_analysis_mode()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case when tci.role_grouping() = 'separate' then 'separate' else 'combined' end
$$;

-- 2. What a person acts as ------------------------------------------------
-- As 0063, and: whoever holds only roles of one joined group has nothing to
-- choose between, so acts without choosing.
create or replace function tci.acting_role()
returns tci.user_role
language sql stable security definer
set search_path = ''
as $$
  with held as (
    select r.role from tci.user_roles r where r.user_id = (select auth.uid())
  )
  select coalesce(
    (select a.role
       from tci.acting_roles a
      where a.user_id = (select auth.uid())
        and a.session_id = tci.jwt_session_id()
        and a.role in (select h.role from held h)),
    (select min(h.role::text)::tci.user_role from held h
     having count(*) = 1
         or bool_and(h.role = any (tci.role_group(tci.role_grouping())))))
$$;

-- The acting role; in a joined group, every role of the group they hold.
-- SECURITY DEFINER like has_role, which is built on it: it reads only the
-- caller's own rows.
create function tci.effective_roles()
returns tci.user_role[]
language sql stable security definer
set search_path = ''
as $$
  select case
           when a.role is null then null
           when a.role = any (g.roles) then
             array(select r.role from tci.user_roles r
                    where r.user_id = (select auth.uid()) and r.role = any (g.roles)
                    order by r.role)
           else array[a.role]
         end
    from (select tci.acting_role() as role) a,
         (select tci.role_group(tci.role_grouping()) as roles) g
$$;
revoke all on function tci.effective_roles() from public, anon;
grant execute on function tci.effective_roles() to authenticated, service_role;

create or replace function tci.has_role(variadic p_roles tci.user_role[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(tci.effective_roles() && p_roles, false)
  and not tci.password_rotation_pending()
  and tci.mfa_satisfied()
$$;

create or replace function tci.current_user_roles()
returns setof tci.user_role
language sql stable security definer
set search_path = ''
as $$
  select unnest(tci.effective_roles())
$$;

-- 3. Rating and ADT are the analyst's, the decision the underwriter's -------
create or replace function tci.has_capability(p_capability text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  -- SECURITY DEFINER for the same reason as has_role: it is called from RLS
  -- policies. It answers only for the caller.
  select case p_capability
    when 'rate' then tci.has_role('credit_analyst')
    when 'confirm_rating' then tci.has_role('credit_analyst')
    when 'decide' then tci.has_role('credit_underwriter')
    else false
  end
$$;

create or replace function tci.rating_task_role(p_mode text default null)
returns tci.user_role
language sql stable
set search_path = ''
as $$
  select 'credit_analyst'::tci.user_role
$$;

-- One textual change each; every one must apply exactly once.
do $$
declare
  v_def text;
  c     record;
begin
  for c in select * from (values
    ('tci.set_buyer_adt(uuid, numeric, character, integer, uuid, text)',
     $q$tci.require_role('credit_underwriter', 'credit_analyst')$q$, $q$tci.require_role('credit_analyst')$q$),
    ('tci.disable_buyer_adt(uuid, text)',
     $q$tci.require_role('credit_underwriter', 'credit_analyst')$q$, $q$tci.require_role('credit_analyst')$q$),
    ('tci.set_buyer_adt_block(uuid, boolean, text)',
     $q$tci.require_role('credit_underwriter', 'credit_analyst')$q$, $q$tci.require_role('credit_analyst')$q$),
    ('tci.handle_adt_event()',
     $q$'credit_underwriter'::tci.user_role, null, null, 'high', new.id);$q$,
     $q$'credit_analyst'::tci.user_role, null, null, 'high', new.id);$q$),
    ('tci.rating_colleagues_excluding(uuid[])',
     $q$(r.role = 'credit_analyst'
            or (r.role = 'credit_underwriter' and tci.credit_analysis_mode() = 'combined'))$q$,
     $q$r.role = 'credit_analyst'$q$),
    ('tci.definer_gate_allowlist()',
     $q$    ('has_capability', $q$,
     $q$    ('role_grouping',            'one non-sensitive workflow_settings switch the UI mirrors (0122)'),
    ('effective_roles',          'answers only the caller''s own roles that act now; part of the gate (0122)'),
    ('has_capability', $q$)
  ) x(fn, old, new) loop
    v_def := replace(pg_get_functiondef(c.fn::regprocedure), chr(13), '');
    if (length(v_def) - length(replace(v_def, c.old, ''))) / length(c.old) <> 1 then
      raise exception '0122: % has another text', c.fn;
    end if;
    execute replace(v_def, c.old, c.new);
  end loop;
end $$;

-- Open work follows the job.
update tci.tasks t
   set target_role = 'credit_analyst'
 where t.status = 'open' and t.target_user is null and t.target_role = 'credit_underwriter'
   and t.task_type in ('buyer_needs_rating', 'rating_stale', 'rating_new_statements', 'adt_review');

-- 4. Setting it -------------------------------------------------------------
create function tci.set_role_grouping(p_grouping text, p_people uuid[] default '{}')
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_group tci.user_role[];
  v_row   record;
  v_added integer := 0;
begin
  perform tci.require_role('admin');
  if p_grouping is null or p_grouping not in ('separate', 'credit', 'underwriting') then
    raise exception 'role_grouping_invalid: choose separate, credit or underwriting' using errcode = 'P0001';
  end if;
  v_group := tci.role_group(p_grouping);
  update tci.workflow_settings
     set role_grouping = p_grouping, updated_by = (select auth.uid()), updated_at = now()
   where id;
  perform tci.log_auth_event('settings.role_grouping', null, (select auth.uid()),
                             jsonb_build_object('grouping', p_grouping));

  -- The people admin named get the roles they lack; only people who already
  -- do one of the joined jobs.
  for v_row in
    select u.id as user_id, g.role
      from auth.users u
      cross join unnest(v_group) g(role)
     where u.id = any (coalesce(p_people, '{}'))
       and exists (select 1 from tci.user_roles r where r.user_id = u.id and r.role = any (v_group))
       and not exists (select 1 from tci.user_roles r where r.user_id = u.id and r.role = g.role)
  loop
    insert into tci.user_roles (user_id, role) values (v_row.user_id, v_row.role);
    v_added := v_added + 1;
  end loop;
  return jsonb_build_object('grouping', p_grouping, 'roles_added', v_added);
end;
$$;
revoke all on function tci.set_role_grouping(text, uuid[]) from public, anon;
grant execute on function tci.set_role_grouping(text, uuid[]) to authenticated, service_role;

-- The switch of 0069 stays callable for a page opened before this release.
create or replace function tci.set_credit_analysis_mode(p_mode text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  perform tci.require_role('admin');
  if p_mode is null or p_mode not in ('combined', 'separate') then
    raise exception 'credit_analysis_mode_invalid: the mode must be combined or separate' using errcode = 'P0001';
  end if;
  perform tci.set_role_grouping(case p_mode when 'separate' then 'separate' else 'credit' end);
  return tci.my_capabilities() || jsonb_build_object('tasks_moved', 0);
end;
$$;

-- 5. What the ratings section reads --------------------------------------------
-- Every rated buyer with the grade in force, and every live ADT. SECURITY
-- INVOKER: the tables' own policies decide who sees a row.
create view tci.v_current_ratings with (security_invoker = true) as
select e.id as entity_id, e.name as buyer_name, e.country_code as buyer_country,
       a.id as assessment_id, a.rating_grade as grade, a.engine_grade, a.source, a.rating_score as score,
       a.suggested_limit, a.limit_currency, a.created_at as rated_at, a.confirmed_at,
       a.group_rating_id is not null as group_capped,
       (select count(*) from tci.v_effective_limits v
         where v.entity_id = e.id and v.outcome in ('approved', 'partial'))::integer as limits_in_force
  from tci.legal_entities e
  join lateral (select ca.* from tci.credit_assessments ca
                 where ca.entity_id = e.id order by ca.created_at desc limit 1) a on true;
comment on view tci.v_current_ratings is 'The grade in force of every rated buyer (0122).';
revoke all on tci.v_current_ratings from public, anon;
grant select on tci.v_current_ratings to authenticated, service_role;

create view tci.v_live_adts with (security_invoker = true) as
select a.id, a.entity_id, e.name as buyer_name, e.country_code as buyer_country, a.status,
       a.max_amount, a.currency_code, a.total_count,
       (select count(*) from tci.credit_limit_decisions d where d.adt_id = a.id)::integer as used,
       a.grade_band, a.suspended_reason, a.set_at,
       (select ca.rating_grade from tci.credit_assessments ca
         where ca.entity_id = a.entity_id order by ca.created_at desc limit 1) as grade
  from tci.buyer_adt a
  join tci.legal_entities e on e.id = a.entity_id
 where a.status in ('active', 'suspended');
comment on view tci.v_live_adts is 'Every live auto decision threshold with what is used of it (0122).';
revoke all on tci.v_live_adts from public, anon;
grant select on tci.v_live_adts to authenticated, service_role;

-- 6. Assertions ---------------------------------------------------------------
do $$
declare v_bad text;
begin
  select string_agg(p.proname, ', ') into v_bad from pg_proc p
   where p.pronamespace = 'tci'::regnamespace
     and p.proname in ('role_grouping', 'role_group', 'effective_roles', 'set_role_grouping')
     and has_function_privilege('anon', p.oid, 'execute');
  if v_bad is not null then raise exception '0122: open to anon: %', v_bad; end if;
  if exists (select 1 from pg_proc where pronamespace = 'tci'::regnamespace
              and proname in ('set_buyer_adt', 'disable_buyer_adt', 'set_buyer_adt_block')
              and prosrc ~ 'credit_underwriter') then
    raise exception '0122: credit underwriting may still set an ADT';
  end if;
end $$;
