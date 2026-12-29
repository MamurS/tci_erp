-- 0122: which underwriting roles act together. Apart, a rating and an ADT are
-- the analyst's and the limit the underwriter's; joined, a person acts in all
-- the group's roles they HOLD at once; admin sets it, and only the people
-- admin names receive a missing role.
begin;

insert into auth.users (id, email)
select ('99999999-0000-4000-8000-0000000122a' || n)::uuid, 'rg-' || n || '@t' from generate_series(1, 6) n;
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000122a1', 'admin'),
  ('99999999-0000-4000-8000-0000000122a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000122a3', 'credit_analyst'),
  ('99999999-0000-4000-8000-0000000122a4', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000122a4', 'credit_analyst'),
  ('99999999-0000-4000-8000-0000000122a4', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000122a4', 'sales'),
  ('99999999-0000-4000-8000-0000000122a5', 'client'),
  ('99999999-0000-4000-8000-0000000122a6', 'claims');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select ('99999999-0000-4000-8000-0000000122a' || n)::uuid, 'RG ' || n, false from generate_series(1, 6) n
on conflict (user_id) do update set must_change_password = false;
update tci.workflow_settings set role_grouping = 'separate' where id;

create function pg_temp.act(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '99999999-0000-4000-8000-0000000122a' || n,
    'role', 'authenticated', 'aal', 'aal2', 'session_id', '99999999-0000-4000-8000-0000000122c' || n)::text, true);
  -- The session has to exist: an ended one opens nothing (0146).
  insert into auth.sessions (id, user_id)
  select tci.jwt_session_id(), auth.uid() where tci.jwt_session_id() is not null
  on conflict (id) do update set user_id = excluded.user_id;
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act(int) to authenticated;

create function pg_temp.roles() returns text language sql as $$
  select string_agg(r::text, ',' order by r::text) from tci.current_user_roles() r
$$;
grant execute on function pg_temp.roles() to authenticated;

do $$
declare
  v_state text; v_msg text; v jsonb;
  c_b uuid := '99999999-0000-4000-8000-0000000122e1';
begin
  -- 1. Apart: one role at a time, whoever holds more.
  perform pg_temp.act(4);
  perform tci.set_acting_role('credit_underwriter');
  if pg_temp.roles() <> 'credit_underwriter' or tci.has_capability('rate') then
    raise exception 'role_grouping: apart, a person acts as %', pg_temp.roles();
  end if;

  -- 2. An underwriter sets no ADT; only admin divides the work.
  foreach v_msg in array array[
    format('select tci.set_buyer_adt(%L, 1, ''UZS'', 1)', c_b), format('select tci.disable_buyer_adt(%L)', c_b),
    format('select tci.set_buyer_adt_block(%L, true, ''x'')', c_b), 'select tci.set_role_grouping(''credit'')'] loop
    begin
      execute v_msg; raise exception 'role_grouping: accepted: %', v_msg using errcode = 'P0009';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform pg_temp.act(1);
  begin
    perform tci.set_role_grouping('everything'); raise exception 'accepted' using errcode = 'P0009';
  exception when sqlstate 'P0001' then null;
  end;

  -- 3. Credit joined: what is held acts together, nothing else does.
  v := tci.set_role_grouping('credit');
  if v ->> 'roles_added' <> '0' then raise exception 'role_grouping: roles given to nobody named: %', v; end if;
  perform pg_temp.act(4);
  if pg_temp.roles() <> 'credit_analyst,credit_underwriter' or not tci.has_capability('rate') or not tci.has_capability('decide')
     or tci.has_role('commercial_underwriter') or tci.has_role('sales') then
    raise exception 'role_grouping: credit joined, a person acts as %', pg_temp.roles();
  end if;
  perform tci.set_acting_role('sales');
  if pg_temp.roles() <> 'sales' then raise exception 'role_grouping: sales acts as %', pg_temp.roles(); end if;
  perform tci.set_acting_role('commercial_underwriter');
  if pg_temp.roles() <> 'commercial_underwriter' then raise exception 'role_grouping: commercial was joined to credit'; end if;
  -- whoever holds one role gains nothing
  perform pg_temp.act(2);
  if pg_temp.roles() <> 'credit_underwriter' or tci.has_capability('rate') then
    raise exception 'role_grouping: joining gave a role nobody assigned';
  end if;

  -- 4. All underwriting joined, two people completed by admin: only those
  --    already in the group, a client and a claims handler never.
  perform pg_temp.act(1);
  v := tci.set_role_grouping('underwriting', array[
    '99999999-0000-4000-8000-0000000122a2', '99999999-0000-4000-8000-0000000122a5', '99999999-0000-4000-8000-0000000122a6']::uuid[]);
  if v ->> 'roles_added' <> '2' then raise exception 'role_grouping: added %', v; end if;
  perform pg_temp.act(2);   -- no acting role chosen: nothing to choose between
  if pg_temp.roles() <> 'commercial_underwriter,credit_analyst,credit_underwriter' then
    raise exception 'role_grouping: all joined, a person acts as %', pg_temp.roles();
  end if;
  perform pg_temp.act(3);
  if pg_temp.roles() <> 'credit_analyst' then raise exception 'role_grouping: an unnamed analyst changed'; end if;
  perform pg_temp.act(5);
  if pg_temp.roles() <> 'client' or tci.is_staff() then raise exception 'role_grouping: a client changed'; end if;
  perform pg_temp.act(6);
  if pg_temp.roles() <> 'claims' then raise exception 'role_grouping: a claims handler changed'; end if;

  -- 5. A department's task shows to whoever does its work.
  perform pg_temp.act(4);
  perform tci.set_acting_role('credit_underwriter');
  if not tci.task_is_mine('credit_analyst', null) or not tci.task_is_mine('commercial_underwriter', null)
     or tci.task_is_mine('sales', null) then
    raise exception 'role_grouping: the Agenda does not follow the joined roles';
  end if;

  -- 6. Apart again: the roles stay held, one acts at a time.
  perform pg_temp.act(1);
  perform tci.set_role_grouping('separate');
  perform pg_temp.act(2);
  if coalesce(pg_temp.roles(), '') <> '' then raise exception 'role_grouping: three roles act without a choice'; end if;
  perform tci.set_acting_role('credit_analyst');
  if pg_temp.roles() <> 'credit_analyst' then raise exception 'role_grouping: apart again, acts as %', pg_temp.roles(); end if;

  raise notice 'role_grouping: OK — apart, credit joined, all joined; only held roles act together, only named people gain one';
end $$;

rollback;
