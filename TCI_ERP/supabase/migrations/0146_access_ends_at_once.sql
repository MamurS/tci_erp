-- 0146_access_ends_at_once.sql
--
-- What: 1) disabling an account and ending its sessions close the data AT
--          ONCE, not when the token already issued runs out (up to an hour);
--       2) admin hands the open tasks of a person who no longer works here (or
--          no longer holds the task's role) to a colleague.
-- Why:  the incident plan (2026-12-29) found both: only a password reset
--       closed an open window immediately, and a task addressed to a person
--       could be handed on by nobody but that person. Owner's yes, 2026-12-29.
--
-- The check sits in acting_role(): with no acting role every gate is closed
-- (has_role, is_staff, effective_roles, the client's functions, storage).
-- Admin still decides nothing on a business object (0065): the task changes
-- hands, its rules stay — who may take it is may_take_task, and the steps the
-- rules address (validation, rating proposals) are never handed on.

-- ---------------------------------------------------------------------------
-- 1. Access that has ended
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER: auth.users and auth.sessions are closed to API roles. It
-- answers only for the caller. A token without a session_id is not one Supabase
-- Auth issues to a person, so there is no session to look for.
create or replace function tci.access_ended()
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from auth.users u
                  where u.id = (select auth.uid())
                    and (u.deleted_at is not null or u.banned_until > now()))
      or (tci.jwt_session_id() is not null
          and not exists (select 1 from auth.sessions s
                           where s.id = tci.jwt_session_id() and s.user_id = (select auth.uid())))
$$;
revoke all on function tci.access_ended() from public, anon;
grant execute on function tci.access_ended() to authenticated, service_role;
comment on function tci.access_ended() is
  'The caller''s account is disabled, or the session their token belongs to was ended: every gate is closed at once (0146).';

create or replace function tci.acting_role()
returns tci.user_role language sql stable security definer set search_path to '' as $$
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
   where not tci.access_ended()
$$;

create or replace function tci.set_acting_role(p_role tci.user_role)
returns tci.user_role language plpgsql security definer set search_path to '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_session uuid := tci.jwt_session_id();
  v_changed integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if tci.access_ended() then
    raise exception 'access_ended: the session was ended or the account is disabled' using errcode = '42501';
  end if;
  if v_session is null then
    raise exception 'acting_role_no_session: no sign-in session to set an acting role for'
      using errcode = 'P0001';
  end if;
  if not exists (select 1 from tci.user_roles where user_id = v_uid and role = p_role) then
    raise exception 'acting_role_not_held: you do not hold the role %', p_role using errcode = '42501';
  end if;

  insert into tci.acting_roles (user_id, session_id, role)
  values (v_uid, v_session, p_role)
  on conflict (user_id, session_id) do update
    set role = excluded.role, set_at = now()
    where tci.acting_roles.role is distinct from excluded.role;
  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    perform tci.log_auth_event('session.acting_role', v_uid, v_uid, jsonb_build_object('role', p_role));
  end if;
  return p_role;
end;
$$;

-- «tasks: read mine» asked only WHOSE the task is, so a person whose gates were
-- closed (a password to change, a second factor owed) still read their tasks.
-- The rule is task_is_mine() written out, so that the gate and the roles are
-- asked once per query (`(select …)`), not once per task.
create or replace function tci.access_open()
returns boolean language sql stable security definer set search_path to '' as $$
  select tci.acting_role() is not null
     and not tci.password_rotation_pending()
     and tci.mfa_satisfied()
$$;
revoke all on function tci.access_open() from public, anon;
grant execute on function tci.access_open() to authenticated, service_role;
comment on function tci.access_open() is
  'The caller''s gates are open: an acting role, no password to change, the second factor given (0146).';

alter policy "tasks: read mine" on tci.tasks
  using ((select tci.access_open())
         and (target_user = (select auth.uid()) or (target_user is null and target_role is not null))
         and (target_role is null or target_role in (select tci.current_user_roles())));
alter policy "tasks: admin reads all" on tci.tasks
  using ((select tci.has_role('admin')));

create or replace function tci.is_feed_account(p_scope text)
returns boolean language sql stable security definer set search_path to '' as $$
  select not tci.access_ended() and exists (
    select 1
      from tci.feed_accounts f
      join auth.users u on u.id = f.user_id
     where f.user_id = (select auth.uid())
       and f.scope = p_scope
       and u.deleted_at is null
       and (u.banned_until is null or u.banned_until <= now())
       and not exists (select 1 from tci.user_roles r where r.user_id = f.user_id)
       and not coalesce((select p.must_change_password from tci.user_profiles p where p.user_id = f.user_id), false))
$$;

create or replace function tci.my_auth_status()
returns jsonb language sql stable security definer set search_path to '' as $$
  with me as (select (select auth.uid()) as uid)
  select jsonb_build_object(
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'access_ended', tci.access_ended(),
    'rotation_pending', tci.password_rotation_pending(),
    'mfa_enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = me.uid and f.status = 'verified'),
    'mfa_required', (
      (exists (select 1 from tci.user_roles r where r.user_id = me.uid and r.role = 'admin')
         and coalesce((select mfa_required_for_admin from tci.workflow_settings where id), true))
      or (exists (select 1 from tci.user_roles r where r.user_id = me.uid and r.role not in ('admin', 'client'))
         and (select mfa_staff_enforced_from from tci.workflow_settings where id) is not null
         and current_date >= (select mfa_staff_enforced_from from tci.workflow_settings where id))),
    'mfa_staff_enforced_from', (select mfa_staff_enforced_from from tci.workflow_settings where id),
    'mfa_satisfied', tci.mfa_satisfied(),
    'locked_until', (select l.locked_until from tci.auth_lockouts l
                      where l.user_id = me.uid and l.cleared_at is null and l.locked_until > now()))
  from me
$$;

-- ---------------------------------------------------------------------------
-- 2. The tasks a person left behind
-- ---------------------------------------------------------------------------

-- Left behind = open, addressed to the person, and they cannot work it any
-- more: the account is disabled, or the task's role is not theirs now.
create or replace function tci.task_left_by(p_task tci.tasks, p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_task.target_user = p_user
     and p_task.status = 'open'
     and p_task.is_demo = tci.demo_mode()
     and p_task.target_role is distinct from 'client'
     and not exists (select 1 from tci.user_roles r where r.user_id = p_user and r.role = 'client')
     and (exists (select 1 from auth.users u
                   where u.id = p_user and (u.deleted_at is not null or u.banned_until > now()))
          or not exists (select 1 from tci.user_roles r
                          where r.user_id = p_user
                            and (p_task.target_role is null or r.role = p_task.target_role)))
$$;
revoke all on function tci.task_left_by(tci.tasks, uuid) from public, anon, authenticated;

create or replace function tci.tasks_left_by(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_result jsonb;
begin
  perform tci.require_role('admin');
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  select jsonb_build_object(
    -- Open tasks of a person who still works: theirs to hand over (0092).
    'own', (select count(*) from tci.tasks t
             where t.target_user = p_user and t.status = 'open' and t.is_demo = tci.demo_mode()
               and not tci.task_left_by(t, p_user)),
    -- Steps the rules address: whoever else is eligible answers them.
    'staying', (select count(*) from tci.tasks t
                 where t.target_user = p_user and tci.task_left_by(t, p_user)
                   and tci.task_transfer_blocked(t.task_type)),
    'tasks', coalesce((select jsonb_agg(to_jsonb(t) order by t.due_at nulls last, t.created_at)
                         from tci.tasks t
                        where t.target_user = p_user and tci.task_left_by(t, p_user)
                          and not tci.task_transfer_blocked(t.task_type)), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
                                 'user_id', u.id, 'full_name', p.full_name, 'email', u.email, 'roles', w.roles)
                                 order by coalesce(p.full_name, u.email::text))
                          from auth.users u
                          left join tci.user_profiles p on p.user_id = u.id
                          cross join lateral (
                            select array_agg(r.role order by r.role) as roles
                              from tci.user_roles r
                             where r.user_id = u.id and tci.may_take_task(u.id, r.role)) w
                         where u.id <> p_user and w.roles is not null), '[]'))
    into v_result;
  return v_result;
end $$;
revoke all on function tci.tasks_left_by(uuid) from public, anon;
grant execute on function tci.tasks_left_by(uuid) to authenticated;
comment on function tci.tasks_left_by(uuid) is
  'Admin: the open tasks a person can no longer work, and who may take them (0146).';

create or replace function tci.hand_over_tasks(p_from uuid, p_tasks uuid[], p_to uuid, p_note text default null)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_me     uuid := (select auth.uid());
  v_task   tci.tasks%rowtype;
  v_id     uuid;
  v_role   tci.user_role;
  v_merged boolean;
  v_note   text := nullif(btrim(p_note), '');
  v_count  integer := 0;
begin
  perform tci.require_role('admin');
  if p_tasks is null or cardinality(p_tasks) = 0 then
    raise exception 'task_transfer_none: choose the tasks to hand over' using errcode = 'P0001';
  end if;
  if cardinality(p_tasks) > 200 then
    raise exception 'task_transfer_too_many: at most 200 tasks at a time' using errcode = 'P0001';
  end if;
  if p_to is null or p_to = p_from then
    raise exception 'task_handover_same_person: choose another person' using errcode = 'P0001';
  end if;
  if v_note is not null and char_length(v_note) > 2000 then
    raise exception 'task_transfer_note_too_long' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();

  foreach v_id in array (select array_agg(distinct x) from unnest(p_tasks) x) loop
    select * into v_task from tci.tasks t where t.id = v_id for update;
    if not found or v_task.target_user is distinct from p_from or v_task.is_demo <> tci.demo_mode() then
      raise exception 'task_handover_not_theirs: % is not a task of this person', v_id using errcode = 'P0001';
    end if;
    if v_task.status <> 'open' then
      raise exception 'task_transfer_closed: the task is no longer open' using errcode = 'P0001';
    end if;
    if tci.task_transfer_blocked(v_task.task_type) then
      raise exception 'task_transfer_not_allowed: this task goes to whoever the rules make eligible'
        using errcode = 'P0001';
    end if;
    if not tci.task_left_by(v_task, p_from) then
      raise exception 'task_handover_still_works: the person works and hands the task over themselves'
        using errcode = 'P0001';
    end if;
    -- A task for the person alone (a result notice) stays personal; the
    -- colleague only has to be an active member of staff.
    select min(r.role) into v_role
      from tci.user_roles r
     where r.user_id = p_to and tci.may_take_task(p_to, r.role)
       and (v_task.target_role is null or r.role = v_task.target_role);
    if v_role is null then
      raise exception 'task_transfer_wrong_colleague: the colleague does not work in this department'
        using errcode = 'P0001';
    end if;

    v_merged := exists (select 1 from tci.tasks t
                         where t.task_type = v_task.task_type and t.object_id = v_task.object_id
                           and t.target_user = p_to and t.status = 'open' and t.id <> v_task.id);
    if v_merged then
      update tci.tasks
         set status = 'cancelled', completed_at = now(), completed_by = v_me
       where id = v_task.id;
    else
      update tci.tasks
         set target_user = p_to, snoozed_until = null, snoozed_by = null
       where id = v_task.id;
    end if;

    insert into tci.task_transfers (task_id, from_user, from_role, to_user, to_role, merged, note, transferred_by)
    values (v_task.id, p_from, v_task.target_role, p_to, v_role, v_merged, v_note, v_me);
    if v_note is not null and not v_merged then
      insert into tci.task_comments (task_id, author_id, body) values (v_task.id, v_me, v_note);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function tci.hand_over_tasks(uuid, uuid[], uuid, text) from public, anon;
grant execute on function tci.hand_over_tasks(uuid, uuid[], uuid, text) to authenticated;
comment on function tci.hand_over_tasks(uuid, uuid[], uuid, text) is
  'Admin: hands the tasks a person left behind to a colleague of the same department; recorded in task_transfers (0146).';

-- ---------------------------------------------------------------------------
-- 3. The allow-list of ungated definer functions
-- ---------------------------------------------------------------------------

do $do$
declare
  v_src text := pg_get_functiondef('tci.definer_gate_allowlist()'::regprocedure);
  v_at  constant text := $q$    ('held_roles',               'returns only the caller''s own roles'),$q$;
begin
  if (length(v_src) - length(replace(v_src, v_at, ''))) <> length(v_at) then
    raise exception '0146: the allow-list is not the one this was written for';
  end if;
  execute replace(v_src, v_at, v_at || $q$
    ('access_ended',             'answers only whether the caller''s own account or session has ended; part of the gate (0146)'),
    ('access_open',              'answers only whether the caller''s own gates are open; part of the gate (0146)'),$q$);
end $do$;

do $$
begin
  if position('access_ended' in (select prosrc from pg_proc where oid = 'tci.acting_role()'::regprocedure)) = 0 then
    raise exception '0146: acting_role does not ask whether access has ended';
  end if;
  if (select count(*) from tci.definer_gate_allowlist() where proname in ('access_ended', 'access_open')) <> 2 then
    raise exception '0146: the new gate functions are not on the allow-list';
  end if;
  if has_function_privilege('anon', 'tci.access_ended()', 'execute')
     or has_function_privilege('anon', 'tci.access_open()', 'execute')
     or has_function_privilege('anon', 'tci.tasks_left_by(uuid)', 'execute')
     or has_function_privilege('anon', 'tci.hand_over_tasks(uuid, uuid[], uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'tci.task_left_by(tci.tasks, uuid)', 'execute') then
    raise exception '0146: a new function is open to the wrong role';
  end if;
end $$;
