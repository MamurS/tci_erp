-- 0150_idle_logout.sql
--
-- What: a session nobody works in ends by itself. Each person chooses after how
--       many minutes (user_profiles.idle_logout_minutes), never more than the
--       maximum admin sets for everybody (workflow_settings, 30 by default).
-- Why:  owner, 2026-12-29. Common practice (OWASP, PCI DSS, NIST SP 800-63B)
--       is 15 to 30 minutes for a system with financial data.
--
-- The window warns and signs out; the DATABASE closes as well, so a window that
-- was put to sleep or tampered with reads nothing: the browser reports work at
-- most once a minute (note_activity), and access_ended() — the check inside
-- acting_role() since 0146 — refuses a session silent for longer than its limit
-- plus two minutes for that reporting. A session that never reported (an old
-- window, the sanctions feed) is not judged: there is nothing to judge by.

create function tci.idle_logout_choices()
returns smallint[] language sql immutable set search_path = '' as $$
  select array[5, 10, 15, 20, 30, 45, 60, 120]::smallint[]
$$;
revoke all on function tci.idle_logout_choices() from public, anon;
grant execute on function tci.idle_logout_choices() to authenticated, service_role;

alter table tci.workflow_settings
  add column idle_logout_max_minutes smallint not null default 30
    constraint workflow_settings_idle_logout_check check (idle_logout_max_minutes = any (tci.idle_logout_choices()));
comment on column tci.workflow_settings.idle_logout_max_minutes is
  'The longest time without work after which a session ends, for everybody (0150).';

alter table tci.user_profiles
  add column idle_logout_minutes smallint
    constraint user_profiles_idle_logout_check check (idle_logout_minutes = any (tci.idle_logout_choices()));
comment on column tci.user_profiles.idle_logout_minutes is
  'The person''s own time without work before their session ends; NULL = the maximum for everybody, which always wins (0150).';
grant select (idle_logout_minutes), update (idle_logout_minutes) on tci.user_profiles to authenticated;
grant select (idle_logout_minutes), insert (idle_logout_minutes), update (idle_logout_minutes) on tci.user_profiles to service_role;

-- One row per sign-in, as acting_roles. No policy: only the functions below.
create table tci.session_activity (
  session_id uuid primary key,
  user_id    uuid not null,
  last_seen  timestamptz not null default now()
);
alter table tci.session_activity enable row level security;
revoke all on tci.session_activity from public, anon, authenticated;
comment on table tci.session_activity is 'When a person last worked in a session, to the minute (0150). Closed to every API role.';

create function tci.idle_limit_minutes(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select least(m.top, coalesce((select p.idle_logout_minutes from tci.user_profiles p where p.user_id = p_user), m.top))::integer
    from (select coalesce((select s.idle_logout_max_minutes from tci.workflow_settings s where s.id), 30) as top) m
$$;
revoke all on function tci.idle_limit_minutes(uuid) from public, anon, authenticated;

create function tci.session_idle_ended()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from tci.session_activity a
     where a.session_id = tci.jwt_session_id()
       and a.user_id = (select auth.uid())
       and a.last_seen < now() - make_interval(mins => tci.idle_limit_minutes(a.user_id) + 2))
$$;
revoke all on function tci.session_idle_ended() from public, anon, authenticated;

create or replace function tci.access_ended()
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from auth.users u
                  where u.id = (select auth.uid())
                    and (u.deleted_at is not null or u.banned_until > now()))
      or (tci.jwt_session_id() is not null
          and not exists (select 1 from auth.sessions s
                           where s.id = tci.jwt_session_id() and s.user_id = (select auth.uid())))
      or tci.session_idle_ended()
$$;
comment on function tci.access_ended() is
  'The caller''s account is disabled, the session their token belongs to was ended (0146), or nobody worked in it for longer than allowed (0150): every gate is closed at once.';

create function tci.my_idle_logout()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'minutes', tci.idle_limit_minutes((select auth.uid())),
    'own', (select p.idle_logout_minutes from tci.user_profiles p where p.user_id = (select auth.uid())),
    'max', coalesce((select s.idle_logout_max_minutes from tci.workflow_settings s where s.id), 30))
$$;
revoke all on function tci.my_idle_logout() from public, anon;
grant execute on function tci.my_idle_logout() to authenticated;
comment on function tci.my_idle_logout() is 'The caller''s own idle limit, their choice and the maximum (0150).';

-- «I am working.» Never brings an ended session back: that takes a sign-in.
create function tci.note_activity()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_session uuid := tci.jwt_session_id();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if tci.access_ended() then
    raise exception 'access_ended: the session was ended or the account is disabled' using errcode = '42501';
  end if;
  if v_session is not null then
    insert into tci.session_activity as a (session_id, user_id) values (v_session, v_uid)
    on conflict (session_id) do update set last_seen = now() where a.user_id = v_uid;
  end if;
  return tci.my_idle_logout();
end $$;
revoke all on function tci.note_activity() from public, anon;
grant execute on function tci.note_activity() to authenticated;
comment on function tci.note_activity() is 'The caller worked in this session just now (0150).';

create function tci.set_idle_logout_max(p_minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if p_minutes is null or not (p_minutes = any (tci.idle_logout_choices()::integer[])) then
    raise exception 'idle_logout_choice: choose one of the offered times' using errcode = 'P0001';
  end if;
  update tci.workflow_settings set idle_logout_max_minutes = p_minutes where id;
  perform tci.log_auth_event('settings.idle_logout', (select auth.uid()), (select auth.uid()),
    jsonb_build_object('minutes', p_minutes));
end $$;
revoke all on function tci.set_idle_logout_max(integer) from public, anon;
grant execute on function tci.set_idle_logout_max(integer) to authenticated;

-- The window says WHY it closed, so the status names the reason.
do $do$
declare
  v_src text := replace(pg_get_functiondef('tci.my_auth_status()'::regprocedure), chr(13), '');
  v_at  constant text := $q$'access_ended', tci.access_ended(),$q$;
  v_lst text := replace(pg_get_functiondef('tci.definer_gate_allowlist()'::regprocedure), chr(13), '');
  v_l   constant text := $q$    ('held_roles',               'returns only the caller''s own roles'),$q$;
begin
  if (length(v_src) - length(replace(v_src, v_at, ''))) <> length(v_at)
     or (length(v_lst) - length(replace(v_lst, v_l, ''))) <> length(v_l) then
    raise exception '0150: a function is not the one this was written for';
  end if;
  execute replace(v_src, v_at, v_at || $q$
    'idle_ended', tci.session_idle_ended(),$q$);
  execute replace(v_lst, v_l, v_l || $q$
    ('my_idle_logout',           'answers only the caller''s own idle limit and the maximum for everybody (0150)'),
    ('note_activity',            'stamps only the caller''s own session, and never one that has ended (0150)'),$q$);
end $do$;

do $$
begin
  if tci.idle_limit_minutes(gen_random_uuid()) <> 30 then
    raise exception '0150: the default is not thirty minutes';
  end if;
  if has_table_privilege('authenticated', 'tci.session_activity', 'select')
     or has_function_privilege('authenticated', 'tci.idle_limit_minutes(uuid)', 'execute')
     or has_function_privilege('anon', 'tci.note_activity()', 'execute')
     or has_function_privilege('anon', 'tci.my_idle_logout()', 'execute')
     or has_function_privilege('anon', 'tci.set_idle_logout_max(integer)', 'execute') then
    raise exception '0150: a new object is open to the wrong role';
  end if;
  if has_column_privilege('authenticated', 'tci.user_profiles', 'must_change_password', 'update') then
    raise exception '0150: the 0048 column closure was widened';
  end if;
end $$;
