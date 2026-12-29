-- tests/db/idle_logout.sql — migration 0150: a session nobody works in closes,
-- the person's own time never exceeds the maximum. Role impersonation, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000150a1', 'idl-cu1@t'),
  ('99999999-0000-4000-8000-0000000150a2', 'idl-cu2@t'),
  ('99999999-0000-4000-8000-0000000150a3', 'idl-sales@t'),
  ('99999999-0000-4000-8000-0000000150a4', 'idl-admin@t'),
  ('99999999-0000-4000-8000-0000000150a5', 'idl-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000150a1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000150a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000150a3', 'sales'),
  ('99999999-0000-4000-8000-0000000150a4', 'admin'),
  ('99999999-0000-4000-8000-0000000150a5', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, 'IDL ' || split_part(u.email, '@', 1), false from auth.users u where u.email like 'idl-%@t'
on conflict (user_id) do update set must_change_password = false;
-- One sign-in each; cu1 has two devices.
insert into auth.sessions (id, user_id)
select u.id, u.id from auth.users u where u.email like 'idl-%@t';
insert into auth.sessions (id, user_id)
values ('99999999-0000-4000-8000-0000000150b1', '99999999-0000-4000-8000-0000000150a1');
create function pg_temp.act(p_user uuid, p_session uuid default null) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2',
    'session_id', coalesce(p_session, p_user))::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act(uuid, uuid) to authenticated;

create function pg_temp.owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('tci.internal_call', '', true);
end $$;
grant execute on function pg_temp.owner() to authenticated;

create function pg_temp.refused(p_sql text, p_state text, p_label text, p_fragment text default null) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state and (p_fragment is null or position(p_fragment in v_msg) > 0) then return; end if;
    raise exception 'access_ends: % refused with % (%) instead of % %', p_label, v_state, v_msg, p_state, coalesce(p_fragment, '');
  end;
  raise exception 'access_ends: % was NOT refused', p_label;
end $$;
grant execute on function pg_temp.refused(text, text, text, text) to authenticated;


do $$
declare
  c_cu1    constant uuid := '99999999-0000-4000-8000-0000000150a1';
  c_dev2   constant uuid := '99999999-0000-4000-8000-0000000150b1';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000150a3';
  c_admin  constant uuid := '99999999-0000-4000-8000-0000000150a4';
  c_client constant uuid := '99999999-0000-4000-8000-0000000150a5';
begin
  -- A session that never reported is not judged; the default is thirty.
  perform pg_temp.act(c_cu1);
  if not tci.is_staff() or tci.my_idle_logout() <> '{"minutes": 30, "own": null, "max": 30}'::jsonb then
    raise exception 'idle: the default — %', tci.my_idle_logout();
  end if;
  perform tci.note_activity();
  perform pg_temp.act(c_cu1, c_dev2); perform tci.note_activity();

  -- 31 minutes: inside the reporting allowance. 33: closed, and only there.
  perform pg_temp.owner();
  update tci.session_activity set last_seen = now() - interval '31 minutes' where session_id = c_cu1;
  perform pg_temp.act(c_cu1);
  if not tci.is_staff() then raise exception 'idle: closed too early'; end if;
  perform pg_temp.owner();
  update tci.session_activity set last_seen = now() - interval '33 minutes' where session_id = c_cu1;
  perform pg_temp.act(c_cu1);
  if tci.is_staff() or tci.acting_role() is not null
     or not (tci.my_auth_status() ->> 'access_ended')::boolean or not (tci.my_auth_status() ->> 'idle_ended')::boolean then
    raise exception 'idle: an idle session is still open — %', tci.my_auth_status();
  end if;
  perform pg_temp.refused('select tci.note_activity()', '42501', 'reviving an idle session', 'access_ended');
  perform pg_temp.act(c_cu1, c_dev2);
  if not tci.is_staff() or (tci.my_auth_status() ->> 'idle_ended')::boolean then raise exception 'idle: the other device closed too'; end if;

  -- One's own shorter time counts; a longer one does not beat the maximum.
  update tci.user_profiles set idle_logout_minutes = 10 where user_id = c_cu1;
  if tci.my_idle_logout() ->> 'minutes' <> '10' then raise exception 'idle: own time ignored'; end if;
  update tci.user_profiles set idle_logout_minutes = 120 where user_id = c_cu1;
  if tci.my_idle_logout() ->> 'minutes' <> '30' then raise exception 'idle: the maximum was passed'; end if;
  perform pg_temp.refused($q$update tci.user_profiles set idle_logout_minutes = 7 where user_id = (select auth.uid())$q$, '23514', 'a time not offered');
  perform pg_temp.refused('select * from tci.session_activity', '42501', 'reading the activity table');
  perform pg_temp.refused('select tci.set_idle_logout_max(60)', '42501', 'staff setting the maximum');

  -- The client is under the same rule.
  perform pg_temp.act(c_client); perform tci.note_activity();
  perform pg_temp.owner();
  update tci.session_activity set last_seen = now() - interval '40 minutes' where session_id = c_client;
  perform pg_temp.act(c_client);
  if tci.has_role('client') then raise exception 'idle: the client''s idle session is open'; end if;

  -- Admin moves the maximum for everybody.
  perform pg_temp.act(c_admin);
  perform pg_temp.refused('select tci.set_idle_logout_max(1000)', 'P0001', 'a maximum not offered', 'idle_logout_choice');
  perform tci.set_idle_logout_max(15);
  perform pg_temp.act(c_sales);
  if tci.my_idle_logout() <> '{"minutes": 15, "own": null, "max": 15}'::jsonb then
    raise exception 'idle: the new maximum does not hold — %', tci.my_idle_logout();
  end if;
  perform pg_temp.owner();
  if not exists (select 1 from tci.auth_events where event_type = 'settings.idle_logout' and user_id = c_admin) then
    raise exception 'idle: the change was not recorded';
  end if;
  raise notice 'idle_logout: OK — closes on time, per session, own time within the maximum, clients too';
end $$;
rollback;
