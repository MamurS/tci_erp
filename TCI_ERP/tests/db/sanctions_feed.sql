-- tests/db/sanctions_feed.sql — migration 0153, one transaction rolled back.
--
-- The service imports the official lists with its own key, may not confirm a
-- shrunken one, and writes down how each check ended; the reminder follows.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000153a1', 'sfd-analyst@t'), ('99999999-0000-4000-8000-0000000153a2', 'sfd-sales@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000153a1', 'credit_analyst'), ('99999999-0000-4000-8000-0000000153a2', 'sales');
update tci.sanctions_list_imports set status = 'superseded' where status = 'active';
delete from tci.sanctions_list_checks where true;
update tci.tasks set status = 'done', completed_at = now() where task_type = 'sanctions_list_due' and status = 'open';
update tci.workflow_settings set sanctions_required_lists = '{un}', sanctions_list_stale_days = 30 where id;

create function pg_temp.act(p_user uuid, p_role text default 'authenticated') returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', p_user, 'role', p_role, 'aal', 'aal2'))::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', p_role, true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_fragment text) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state and position(p_fragment in v_msg) > 0 then return; end if;
    raise exception 'sanctions_feed: [%] refused with % (%)', p_sql, v_state, v_msg;
  end;
  raise exception 'sanctions_feed: [%] was NOT refused', p_sql;
end $$;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'sanctions_feed: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.act(uuid, text), pg_temp.refused(text, text, text), pg_temp.same(text, anyelement, anyelement) to authenticated, service_role;

do $$
declare
  c_analyst constant uuid := '99999999-0000-4000-8000-0000000153a1'; c_sales constant uuid := '99999999-0000-4000-8000-0000000153a2';
  v_rows jsonb; v_id uuid; v_small uuid; v jsonb;
begin
  select jsonb_agg(jsonb_build_object('ref', 'SFD-' || g, 'kind', 'entity', 'names', jsonb_build_array(jsonb_build_object('n', 'SFD PARTY ' || g, 'p', true))))
    into v_rows from generate_series(1, 10) g;

  -- 1. The service imports a list, published long ago: nobody's name on it.
  perform pg_temp.act(null, 'service_role');
  v_id := tci.begin_sanctions_list_import('un', null, current_date - 60, 'un.xml', repeat('b', 64));
  perform tci.add_sanctions_list_entries(v_id, v_rows);
  v := tci.finish_sanctions_list_import(v_id);
  perform pg_temp.same('parties', (v ->> 'entries')::int, 10);
  perform pg_temp.same('screening', tci.rescreen_sanctions_due(5) ->> 'screened' is not null, true);
  perform pg_temp.refused(format('select tci.begin_sanctions_list_import(''un'', null, current_date, ''un.xml'', %L)', repeat('b', 64)), 'P0001', 'sanctions_list_same');

  perform pg_temp.act(c_analyst);
  perform pg_temp.same('nobody''s name', (select imported_by from tci.v_sanctions_lists where list_key = 'un'), null::uuid);
  perform pg_temp.same('old and not checked: stale', (select stale from tci.v_sanctions_lists where list_key = 'un'), true);
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('reminder', (select count(*)::int from tci.tasks where task_type = 'sanctions_list_due' and status = 'open'), 1);

  -- 2. The publisher confirms it unchanged: fresh, and the reminder goes.
  perform pg_temp.act(null, 'service_role');
  perform tci.record_sanctions_list_check('un', 'unchanged');
  perform pg_temp.act(c_analyst);
  perform pg_temp.same('fresh', (select row(stale, check_outcome)::text from tci.v_sanctions_lists where list_key = 'un'), '(f,unchanged)');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('no reminder', (select count(*)::int from tci.tasks where task_type = 'sanctions_list_due' and status = 'open'), 0);

  -- 3. One failed day is no work for anybody; three days are.
  perform pg_temp.act(null, 'service_role');
  perform tci.record_sanctions_list_check('un', 'failed');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('one failure', tci.sanctions_list_stale('un'), false);
  update tci.sanctions_list_checks set failing_since = now() - interval '4 days' where list = 'un';
  perform pg_temp.act(null, 'service_role');
  perform tci.record_sanctions_list_check('un', 'failed');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('four days', (select count(*)::int from tci.tasks where task_type = 'sanctions_list_due' and status = 'open'), 1);

  -- 4. A shrunken list waits for a person.
  perform pg_temp.act(null, 'service_role');
  v_small := tci.begin_sanctions_list_import('un', null, current_date, 'un.xml', repeat('c', 64));
  perform tci.add_sanctions_list_entries(v_small, jsonb_build_array(v_rows -> 0));
  perform pg_temp.refused(format('select tci.finish_sanctions_list_import(%L)', v_small), 'P0001', 'sanctions_list_shrunk');
  perform pg_temp.refused(format('select tci.finish_sanctions_list_import(%L, true)', v_small), '42501', 'sanctions_shrink_needs_person');
  perform tci.record_sanctions_list_check('un', 'shrunk');
  perform pg_temp.same('stale at once', tci.sanctions_list_stale('un'), true);
  perform pg_temp.act(c_analyst);
  perform pg_temp.same('a person confirms', (tci.finish_sanctions_list_import(v_small, true) ->> 'delisted')::int, 9);

  -- 5. Everybody else is gated as before.
  perform pg_temp.act(c_sales);
  perform pg_temp.refused('select tci.begin_sanctions_list_import(''un'', null, current_date, ''x'')', '42501', 'sanctions_import_only');
  perform pg_temp.refused('select tci.record_sanctions_list_check(''un'', ''unchanged'')', '42501', 'permission denied');
  perform pg_temp.refused('update tci.sanctions_list_checks set outcome = ''unchanged'' where true', '42501', 'permission denied');
  perform pg_temp.same('staff read the checks', (select count(*)::int from tci.sanctions_list_checks), 1);

  perform set_config('role', 'postgres', true);
  raise notice 'sanctions_feed: OK — the service imports and records its checks, a person confirms a shrunken list, the reminder follows';
end $$;
rollback;
