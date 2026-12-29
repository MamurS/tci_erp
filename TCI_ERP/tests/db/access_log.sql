-- Tests for migration 0145: the log of openings and files.
--   psql -v ON_ERROR_STOP=1 -f tests/db/access_log.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000145a1', 'ac-sales@t'), ('99999999-0000-4000-8000-0000000145a2', 'ac-admin@t'),
  ('99999999-0000-4000-8000-0000000145a4', 'ac-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000145a1', 'sales'), ('99999999-0000-4000-8000-0000000145a2', 'admin'),
  ('99999999-0000-4000-8000-0000000145a4', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'ac-%@t'
on conflict (user_id) do update set must_change_password = false, full_name = excluded.full_name;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000145a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000145e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000145a1'
  from (values (1, 'Zzac Holder'), (2, 'Zzac Buyer')) v(n, name);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000001450' || lpad(n::text, 2, '0'))::uuid, 'Zzac Many ' || n || ' ' || md5(n::text), 'UZ', '99999999-0000-4000-8000-0000000145a1'
  from generate_series(1, 45) n;
insert into tci.policyholder_users (user_id, entity_id) values
  ('99999999-0000-4000-8000-0000000145a4', '99999999-0000-4000-8000-0000000145e1');
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, created_by)
values ('99999999-0000-4000-8000-0000000145b1', '99999999-0000-4000-8000-0000000145e1', 'AC-1', 'whole_turnover', 'quarterly', 'draft',
  current_date - 30, current_date + 334, 'UZS', 90, 0.3, 4000, 0, 0, 180, 60, 90, '99999999-0000-4000-8000-0000000145a1');
select set_config('tci.internal_call', '', true);

create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('request.headers', '{"cf-connecting-ip": "203.0.113.77"}', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act(uuid) to authenticated;
create function pg_temp.refused(p_sql text, p_state text, p_fragment text) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state and position(p_fragment in v_msg) > 0 then return; end if;
    raise exception 'access_log: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'access_log: % was NOT refused', p_sql;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'access_log: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000145a1';
  c_admin  constant uuid := '99999999-0000-4000-8000-0000000145a2';
  c_client constant uuid := '99999999-0000-4000-8000-0000000145a4';
  c_holder constant uuid := '99999999-0000-4000-8000-0000000145e1';
  c_buyer  constant uuid := '99999999-0000-4000-8000-0000000145e2';
  c_policy constant uuid := '99999999-0000-4000-8000-0000000145b1';
  r record; n integer;
begin
  -- 1. Opened once per quarter of an hour; every file is a row; nothing invented.
  perform pg_temp.act(c_sales);
  perform tci.record_access('open', 'legal_entity', c_buyer);
  perform tci.record_access('open', 'legal_entity', c_buyer);
  perform tci.record_access('print', 'legal_entity', c_buyer);
  perform tci.record_access('print', 'legal_entity', c_buyer);
  perform tci.record_access('open', 'policy', c_policy);
  perform tci.record_access('export', 'list', null, 'companies.csv');
  perform tci.record_access('open', 'legal_entity', gen_random_uuid());
  perform tci.record_access('open', 'user_roles', c_buyer);
  perform pg_temp.refused('select tci.record_access(''steal'', ''list'')', 'P0001', 'access_kind');
  perform pg_temp.refused('select tci.record_access(''open'', ''list'')', 'P0001', 'access_kind');
  perform pg_temp.refused(format('select tci.record_access(''export'', ''list'', %L)', c_buyer), 'P0001', 'access_kind');

  -- 2. Only admin reads it, nobody touches the table.
  perform pg_temp.refused('select * from tci.access_log', '42501', '');
  perform pg_temp.refused('insert into tci.access_log (user_id, action, object_type, demo) values (gen_random_uuid(), ''open'', ''x'', false)', '42501', '');
  perform pg_temp.refused('select * from tci.access_log_page()', '42501', '');
  perform pg_temp.refused('select * from tci.access_log_people()', '42501', '');
  perform pg_temp.same('nothing for staff', (select count(*)::int from tci.unusual_access(current_date - 5)), 0);
  perform pg_temp.same('alerts stay admin''s', (select count(*)::int from tci.v_admin_security_alerts), 0);

  -- 3. A client: their own company's documents, and no trace of a stranger's.
  perform pg_temp.act(c_client);
  perform tci.record_access('open', 'policy', c_policy);
  perform tci.record_access('open', 'legal_entity', c_buyer);

  perform pg_temp.act(c_admin);
  perform pg_temp.same('sales rows', (select count(*)::int from tci.access_log_page(1, c_sales)), 5);
  perform pg_temp.same('client rows', (select count(*)::int from tci.access_log_page(1, c_client)), 1);
  perform pg_temp.same('files only', (select count(*)::int from tci.access_log_page(1, c_sales, null, true)), 3);
  select * into r from tci.access_log_page(1, c_sales, c_buyer) limit 1;
  perform pg_temp.same('row', array[r.label, r.action, r.role, r.ip_masked, r.person], array['Zzac Buyer', 'print', 'sales', '203.0.113.0/24', 'ac-sales@t']);
  perform pg_temp.same('by policyholder', (select count(*)::int from tci.access_log_page(1, null, c_holder)), 2);
  select * into r from tci.access_log_people(1) p where p.user_id = c_sales;
  perform pg_temp.same('person', array[r.opened, r.companies, r.files], array[2, 2, 3]);
  perform pg_temp.same('usual day', r.unusual is null, true);

  -- 4. Far more than usual is told.
  perform pg_temp.act(c_sales);
  for n in 1..45 loop
    perform tci.record_access('open', 'legal_entity', ('99999999-0000-4000-8000-0000001450' || lpad(n::text, 2, '0'))::uuid);
  end loop;
  perform pg_temp.act(c_admin);
  select * into r from tci.access_log_people(1) p where p.user_id = c_sales;
  perform pg_temp.same('unusual', (r.unusual -> 0 ->> 'opened')::int, 47);
  perform pg_temp.same('alert', (select a.n from tci.v_admin_security_alerts a where a.alert = 'unusual_access') >= 1, true);

  -- 5. Never edited, not even by the owner.
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused(format('update tci.access_log set label = null where user_id = %L', c_sales), '42501', 'access_log_final');
  raise notice 'access_log: OK — recorded once, read by admin only, unusual days told';
end $$;
rollback;
