-- Tests for migration 0156: a person sets their own sizes per screen, only to
-- offered values, and nobody else's.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/ui_screens.sql
--
-- One transaction, rolled back. Every UPDATE carries a WHERE clause.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000156a1', 'us-staff@t'),
  ('99999999-0000-4000-8000-0000000156a2', 'us-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000156a1', 'sales'),
  ('99999999-0000-4000-8000-0000000156a2', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password) values
  ('99999999-0000-4000-8000-0000000156a1', 'US Staff', false),
  ('99999999-0000-4000-8000-0000000156a2', 'US Client', false)
on conflict (user_id) do update set must_change_password = false;

create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act(uuid) to authenticated;

do $$
declare
  c_staff  constant uuid := '99999999-0000-4000-8000-0000000156a1';
  c_client constant uuid := '99999999-0000-4000-8000-0000000156a2';
  v_n int;
  v_bad text;
begin
  -- Each sets and reads their own, a size left out or every size left out.
  perform pg_temp.act(c_staff);
  update tci.user_profiles set ui_screens = '{"1920x1080": {"scale": 125, "text": 110}, "1512x982": {"text": 100}, "844x390": {}}' where user_id = c_staff;
  if (select ui_screens #>> '{1920x1080,scale}' from tci.user_profiles where user_id = c_staff) <> '125' then
    raise exception 'ui_screens: staff could not set their own sizes';
  end if;
  perform pg_temp.act(c_client);
  update tci.user_profiles set ui_screens = '{}' where user_id = c_client;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'ui_screens: a client could not set their own sizes'; end if;

  -- Nobody else's: the row is invisible, so nothing changes.
  update tci.user_profiles set ui_screens = null where user_id = c_staff;
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'ui_screens: a client changed another person''s sizes'; end if;

  -- Only screens and offered sizes.
  foreach v_bad in array array[
    '[]', '5', '{"laptop": {"scale": 100}}', '{"1920x1080": 125}', '{"1920x1080": {"scale": 130}}',
    '{"1920x1080": {"scale": "125"}}', '{"1920x1080": {"text": 175}}', '{"1920x1080": {"zoom": 100}}',
    (select jsonb_object_agg((1000 + n) || 'x800', '{}'::jsonb)::text from generate_series(1, 21) n)]
  loop
    begin
      update tci.user_profiles set ui_screens = v_bad::jsonb where user_id = c_client;
      raise exception 'ui_screens: % was accepted', left(v_bad, 60);
    exception when check_violation then null;
    end;
  end loop;

  -- The rotation flag stays closed to the person themselves.
  begin
    update tci.user_profiles set must_change_password = true where user_id = c_client;
    raise exception 'ui_screens: must_change_password became writable';
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'postgres', true);
  if has_column_privilege('anon', 'tci.user_profiles', 'ui_screens', 'select') then
    raise exception 'ui_screens: anon may read it';
  end if;
  raise notice 'ui_screens: OK — each person sets and reads their own sizes per screen (staff and client), only offered ones, nobody else''s, the 0048 closure unchanged';
end;
$$;

rollback;
