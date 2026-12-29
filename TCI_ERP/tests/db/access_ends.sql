-- tests/db/access_ends.sql — migration 0146: a disabled account and an ended
-- session close the data at once, and admin hands on the tasks a person left
-- behind. Role impersonation, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000146a1', 'acc-cu1@t'),
  ('99999999-0000-4000-8000-0000000146a2', 'acc-cu2@t'),
  ('99999999-0000-4000-8000-0000000146a3', 'acc-sales@t'),
  ('99999999-0000-4000-8000-0000000146a4', 'acc-admin@t'),
  ('99999999-0000-4000-8000-0000000146a5', 'acc-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000146a1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000146a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000146a3', 'sales'),
  ('99999999-0000-4000-8000-0000000146a4', 'admin'),
  ('99999999-0000-4000-8000-0000000146a5', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, 'ACC ' || split_part(u.email, '@', 1), false from auth.users u where u.email like 'acc-%@t'
on conflict (user_id) do update set must_change_password = false;
-- One sign-in each; cu1 has two devices.
insert into auth.sessions (id, user_id)
select u.id, u.id from auth.users u where u.email like 'acc-%@t';
insert into auth.sessions (id, user_id)
values ('99999999-0000-4000-8000-0000000146b1', '99999999-0000-4000-8000-0000000146a1');
insert into tci.legal_entities (id, name, country_code, created_by) values
  ('99999999-0000-4000-8000-0000000146c1', 'ACC Holder', 'UZ', '99999999-0000-4000-8000-0000000146a3');
insert into tci.policyholder_users (entity_id, user_id, created_by) values
  ('99999999-0000-4000-8000-0000000146c1', '99999999-0000-4000-8000-0000000146a5', '99999999-0000-4000-8000-0000000146a4');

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

-- Whether the person acting now gets anything at all.
create function pg_temp.sees(p_label text, p_expect boolean) returns void language plpgsql as $$
declare v_open boolean; v_rows integer; v_tasks integer;
begin
  v_open := tci.is_staff() or tci.has_role('client');
  select count(*) into v_rows from tci.legal_entities where name = 'ACC Holder';
  select count(*) into v_tasks from tci.tasks;
  if v_open <> p_expect
     or (tci.acting_role() is not null) <> p_expect
     or ((tci.my_auth_status() ->> 'access_ended')::boolean) = p_expect
     or (not p_expect and (v_rows > 0 or v_tasks > 0 or exists (select 1 from tci.my_client_entities()))) then
    raise exception 'access_ends: % — open %, rows %, tasks %, ended %', p_label, v_open, v_rows, v_tasks,
      tci.my_auth_status() ->> 'access_ended';
  end if;
end $$;
grant execute on function pg_temp.sees(text, boolean) to authenticated;

do $$
declare
  c_cu1    constant uuid := '99999999-0000-4000-8000-0000000146a1';
  c_dev2   constant uuid := '99999999-0000-4000-8000-0000000146b1';
  c_cu2    constant uuid := '99999999-0000-4000-8000-0000000146a2';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000146a3';
  c_admin  constant uuid := '99999999-0000-4000-8000-0000000146a4';
  c_client constant uuid := '99999999-0000-4000-8000-0000000146a5';
  o1 constant uuid := '99999999-0000-4000-8000-0000000146f1';
  o2 constant uuid := '99999999-0000-4000-8000-0000000146f2';
  o3 constant uuid := '99999999-0000-4000-8000-0000000146f3';
  o4 constant uuid := '99999999-0000-4000-8000-0000000146f4';
  t1 uuid; t2 uuid; t_note uuid; t_val uuid;
  v jsonb; v_n integer;
begin
  perform pg_temp.owner();
  perform tci.begin_trusted_call();
  perform tci.open_task('limit_needs_decision', 'credit_limit_request', o1, 'agenda.tasks.limit_needs_decision', '{}'::jsonb, 'credit_underwriter', c_cu1, null, 'normal', null);
  perform tci.open_task('limit_needs_decision', 'credit_limit_request', o2, 'agenda.tasks.limit_needs_decision', '{}'::jsonb, 'credit_underwriter', c_cu1, null, 'normal', null);
  perform tci.open_task('limit_needs_decision', 'credit_limit_request', o2, 'agenda.tasks.limit_needs_decision', '{}'::jsonb, 'credit_underwriter', c_cu2, null, 'normal', null);
  perform tci.open_task('entity_request_resolved', 'entity_request', o3, 'agenda.tasks.entity_request_resolved_created', '{}'::jsonb, null, c_cu1, null, 'normal', null);
  perform tci.open_task('limit_validation', 'limit_validation', o4, 'agenda.tasks.limit_validation', '{"stream": "credit"}'::jsonb, 'credit_underwriter', c_cu1, null, 'high', null);
  select id into t1 from tci.tasks where object_id = o1;
  select id into t2 from tci.tasks where object_id = o2 and target_user = c_cu1;
  select id into t_note from tci.tasks where object_id = o3;
  select id into t_val from tci.tasks where object_id = o4;

  -- --- one session ended: that device is closed, the other works on ---------
  perform pg_temp.act(c_cu1);          perform pg_temp.sees('first device before', true);
  perform pg_temp.act(c_cu1, c_dev2);  perform pg_temp.sees('second device before', true);
  perform pg_temp.owner();
  delete from auth.sessions where id = c_dev2;
  perform pg_temp.act(c_cu1, c_dev2);  perform pg_temp.sees('ended device', false);
  perform pg_temp.refused('select tci.set_acting_role(''credit_underwriter'')', '42501', 'a role on an ended session', 'access_ended');
  perform pg_temp.refused('select tci.require_staff()', '42501', 'the staff gate on an ended session');
  perform pg_temp.act(c_cu1);          perform pg_temp.sees('the other device', true);
  -- Somebody else's session id opens nothing.
  perform pg_temp.act(c_cu1, c_cu2);   perform pg_temp.sees('a stranger''s session', false);

  -- --- admin ends all sessions of the client: the portal closes at once -----
  perform pg_temp.act(c_client);       perform pg_temp.sees('client before', true);
  perform pg_temp.act(c_admin);
  if tci.revoke_user_sessions(c_client, false) <> 1 then
    raise exception 'access_ends: the client''s session was not ended';
  end if;
  perform pg_temp.act(c_client);       perform pg_temp.sees('client after', false);
  perform pg_temp.refused('select tci.client_notices()', '42501', 'the portal on an ended session');

  -- --- a password to change closes the person's own tasks too ---------------
  perform pg_temp.owner();
  update tci.user_profiles set must_change_password = true where user_id = c_cu1;
  perform pg_temp.act(c_cu1);
  select count(*) into v_n from tci.tasks;
  if v_n <> 0 then raise exception 'access_ends: % tasks readable with a password to change', v_n; end if;
  perform pg_temp.owner();
  update tci.user_profiles set must_change_password = false where user_id = c_cu1;

  -- --- while the person works, admin moves nothing --------------------------
  perform pg_temp.act(c_admin);
  v := tci.tasks_left_by(c_cu1);
  if (v ->> 'own')::int <> 4 or jsonb_array_length(v -> 'tasks') <> 0 then
    raise exception 'access_ends: a working person''s tasks were offered: %', v;
  end if;
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_cu1, t1, c_cu2), 'P0001', 'tasks of a working person', 'task_handover_still_works');

  -- --- disabled: closed at once, the tasks can be handed on -----------------
  perform pg_temp.owner();
  update auth.users set banned_until = now() + interval '100 years' where id = c_cu1;
  perform pg_temp.act(c_cu1);          perform pg_temp.sees('disabled account', false);

  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('select tci.tasks_left_by(%L)', c_cu1), '42501', 'sales reading another person''s tasks');
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_cu1, t1, c_cu2), '42501', 'sales handing tasks over');

  perform pg_temp.act(c_admin);
  v := tci.tasks_left_by(c_cu1);
  if (v ->> 'own')::int <> 0 or (v ->> 'staying')::int <> 1 or jsonb_array_length(v -> 'tasks') <> 3 then
    raise exception 'access_ends: left behind: %', v;
  end if;
  if not exists (select 1 from jsonb_array_elements(v -> 'people') p
                  where p ->> 'user_id' = c_cu2::text and p -> 'roles' ? 'credit_underwriter')
     or exists (select 1 from jsonb_array_elements(v -> 'people') p where p ->> 'user_id' in (c_cu1::text, c_client::text)) then
    raise exception 'access_ends: people offered: %', v -> 'people';
  end if;
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_cu1, t1, c_sales), 'P0001', 'a colleague of another department', 'task_transfer_wrong_colleague');
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_cu1, t_val, c_cu2), 'P0001', 'a validation step', 'task_transfer_not_allowed');
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_cu1, t1, c_cu1), 'P0001', 'to the same person', 'task_handover_same_person');
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[%L]::uuid[], %L)', c_sales, t1, c_cu2), 'P0001', 'a task of somebody else', 'task_handover_not_theirs');
  perform pg_temp.refused(format('select tci.hand_over_tasks(%L, array[]::uuid[], %L)', c_cu1, c_cu2), 'P0001', 'nothing chosen', 'task_transfer_none');

  if tci.hand_over_tasks(c_cu1, array[t1, t2], c_cu2, 'Left the company') <> 2
     or tci.hand_over_tasks(c_cu1, array[t_note], c_sales) <> 1 then
    raise exception 'access_ends: wrong number of tasks moved';
  end if;
  perform pg_temp.owner();
  if not exists (select 1 from tci.tasks where id = t1 and target_user = c_cu2 and target_role = 'credit_underwriter' and status = 'open')
     or not exists (select 1 from tci.tasks where id = t2 and target_user = c_cu1 and status = 'cancelled')
     or not exists (select 1 from tci.tasks where id = t_note and target_user = c_sales and target_role is null and status = 'open')
     or not exists (select 1 from tci.tasks where id = t_val and target_user = c_cu1 and status = 'open')
     or (select count(*) from tci.task_transfers where from_user = c_cu1 and transferred_by = c_admin) <> 3
     or (select count(*) from tci.task_comments where task_id = t1 and body = 'Left the company') <> 1 then
    raise exception 'access_ends: the tasks did not end where they should';
  end if;
  perform pg_temp.act(c_cu2);
  if not exists (select 1 from tci.tasks where id = t1) then
    raise exception 'access_ends: the colleague does not see the task';
  end if;

  -- --- a role taken away leaves its tasks behind, no other ------------------
  perform pg_temp.owner();
  insert into tci.user_roles (user_id, role) values (c_cu2, 'credit_analyst');
  delete from tci.user_roles where user_id = c_cu2 and role = 'credit_underwriter';
  perform pg_temp.act(c_admin);
  v := tci.tasks_left_by(c_cu2);
  if jsonb_array_length(v -> 'tasks') <> 2 then
    raise exception 'access_ends: tasks of a role no longer held: %', v;
  end if;

  -- --- enabled again, on a new sign-in --------------------------------------
  perform pg_temp.owner();
  update auth.users set banned_until = null where id = c_cu1;
  perform pg_temp.act(c_cu1);          perform pg_temp.sees('enabled again', true);
  perform pg_temp.owner();
end $$;

do $$ begin raise notice 'access_ends: OK — ended sessions and disabled accounts close at once; tasks left behind are handed on by admin'; end $$;
rollback;
