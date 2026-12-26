-- Tests for migration 0128: saved list views, and whole lists from the portal
-- (limit requests, declaration lines).
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/lists_and_views.sql
--
-- One transaction, rolled back. Every UPDATE carries a WHERE clause.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000128a1', 'lv-credit@t'),
  ('99999999-0000-4000-8000-0000000128a2', 'lv-sales@t'),
  ('99999999-0000-4000-8000-0000000128a3', 'lv-info@t'),
  ('99999999-0000-4000-8000-0000000128a4', 'lv-client@t'),
  ('99999999-0000-4000-8000-0000000128a5', 'lv-credit2@t'),
  ('99999999-0000-4000-8000-0000000128a6', 'lv-stranger@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000128a1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000128a2', 'sales'),
  ('99999999-0000-4000-8000-0000000128a3', 'information_manager'),
  ('99999999-0000-4000-8000-0000000128a4', 'client'),
  ('99999999-0000-4000-8000-0000000128a5', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000128a6', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password) values
  ('99999999-0000-4000-8000-0000000128a1', 'LV Credit', false),
  ('99999999-0000-4000-8000-0000000128a2', 'LV Sales', false),
  ('99999999-0000-4000-8000-0000000128a3', 'LV Info', false),
  ('99999999-0000-4000-8000-0000000128a4', 'LV Client', false),
  ('99999999-0000-4000-8000-0000000128a5', 'LV Credit 2', false),
  ('99999999-0000-4000-8000-0000000128a6', 'LV Stranger', false)
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000128a2"}', true);
insert into tci.legal_entities (id, name, country_code, created_by, registration_number, address, industry_id) values
  ('99999999-0000-4000-8000-0000000128e1', 'LV Holder', 'UZ', '99999999-0000-4000-8000-0000000128a2', 'LV-H', 'Tashkent',
   (select min(i.code) from tci.industries i)),
  ('99999999-0000-4000-8000-0000000128e2', 'LV Buyer One', 'KZ', '99999999-0000-4000-8000-0000000128a2', 'LV-B1-77', 'Almaty',
   (select min(i.code) from tci.industries i)),
  ('99999999-0000-4000-8000-0000000128e3', 'LV Buyer Two', 'KZ', '99999999-0000-4000-8000-0000000128a2', 'LV-B2', 'Almaty',
   (select min(i.code) from tci.industries i)),
  ('99999999-0000-4000-8000-0000000128e4', 'LV Other Holder', 'UZ', '99999999-0000-4000-8000-0000000128a2', 'LV-H2', 'Tashkent',
   (select min(i.code) from tci.industries i));
insert into tci.financial_statements (id, entity_id, statement_kind, fiscal_year, period_end_date, currency_code, created_by)
values
  ('99999999-0000-4000-8000-0000000128d2', '99999999-0000-4000-8000-0000000128e2', 'annual',
   extract(year from current_date - 120)::int, current_date - 120, 'UZS', '99999999-0000-4000-8000-0000000128a1'),
  ('99999999-0000-4000-8000-0000000128d3', '99999999-0000-4000-8000-0000000128e3', 'annual',
   extract(year from current_date - 120)::int, current_date - 120, 'UZS', '99999999-0000-4000-8000-0000000128a1');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000128f1', '99999999-0000-4000-8000-0000000128e1', 'LV-P1', 'whole_turnover', 'draft',
   current_date - 30, current_date + 330, 'UZS', 90, 0, 0.15, 10000, 50000, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000128a2', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000128f1';
insert into tci.policyholder_users (entity_id, user_id, created_by) values
  ('99999999-0000-4000-8000-0000000128e1', '99999999-0000-4000-8000-0000000128a4', '99999999-0000-4000-8000-0000000128a2'),
  ('99999999-0000-4000-8000-0000000128e4', '99999999-0000-4000-8000-0000000128a6', '99999999-0000-4000-8000-0000000128a2');
select set_config('tci.internal_call', '', true);

create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act(uuid) to authenticated;

create function pg_temp.owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('tci.internal_call', '', true);
end $$;
grant execute on function pg_temp.owner() to authenticated;


do $$
declare
  c_client constant uuid := '99999999-0000-4000-8000-0000000128a4';
  c_stranger constant uuid := '99999999-0000-4000-8000-0000000128a6';
  c_sales constant uuid := '99999999-0000-4000-8000-0000000128a2';
  c_policy constant uuid := '99999999-0000-4000-8000-0000000128f1';
  c_b1 constant uuid := '99999999-0000-4000-8000-0000000128e2';
  c_b2 constant uuid := '99999999-0000-4000-8000-0000000128e3';
  v jsonb; v_dec uuid; v_n int; v_t text;
begin
  -- Saved views: one's own, of the right shape.
  perform pg_temp.act(c_client);
  update tci.user_profiles set ui_saved_views = '[{"id":"a","name":"Мои","path":"/portal/limits","search":"q=LV"}]'
   where user_id = c_client;
  if (select ui_saved_views -> 0 ->> 'name' from tci.user_profiles where user_id = c_client) <> 'Мои' then
    raise exception 'lists: a person could not save a view';
  end if;
  update tci.user_profiles set ui_saved_views = '[]' where user_id = c_sales;
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'lists: another person''s views were changed'; end if;
  foreach v_t in array array['{"a":1}', '[1]', '[{"id":"a","name":"x","path":"https://evil","search":""}]', '[{"id":"a","path":"/x","search":""}]'] loop
    begin
      update tci.user_profiles set ui_saved_views = v_t::jsonb where user_id = c_client;
      raise exception using errcode = 'XX000', message = 'lists: a malformed view was kept: ' || v_t;
    exception when check_violation then null;
    end;
  end loop;

  -- Matching: by number, by name without the legal form; nothing for the rest.
  select jsonb_object_agg(m.ord, m.entity_id) into v from tci.client_match_buyers(
    '[{"name":"whatever","registration_number":"lv b1 77"},{"name":"LLC «LV Buyer Two»"},{"name":"LV Buyer"},{"name":""}]') m;
  if v <> jsonb_build_object('1', c_b1, '2', c_b2) then
    raise exception 'lists: matched %', v;
  end if;

  -- Limits: each row stands alone.
  v := tci.client_request_limits(c_policy, jsonb_build_array(
    jsonb_build_object('entity_id', c_b1, 'amount', 1000, 'payment_terms_days', 60),
    jsonb_build_object('proposed_name', 'LV New Company', 'amount', 2000),
    jsonb_build_object('entity_id', c_b1, 'amount', 3000),
    jsonb_build_object('entity_id', c_b2, 'amount', 0),
    jsonb_build_object('proposed_name', 'lv new company ', 'amount', 2000)));
  if (select string_agg(x ->> 'kind', ',' order by (x ->> 'ord')::int) from jsonb_array_elements(v) x)
     <> 'request,proposal,refused,refused,refused' then
    raise exception 'lists: limits answered %', v;
  end if;
  if v -> 2 ->> 'reason' <> 'already_open' or v -> 4 ->> 'reason' <> 'already_open' then
    raise exception 'lists: an open request is not named: %', v;
  end if;
  perform pg_temp.owner();
  if (select currency_code || requested_payment_terms_days from tci.credit_limit_requests
       where policy_id = c_policy and entity_id = c_b1) <> 'UZS60'
     or not exists (select 1 from tci.tasks where object_id in
          (select id from tci.credit_limit_requests where policy_id = c_policy) and status = 'open') then
    raise exception 'lists: the request did not go the ordinary way';
  end if;

  -- Declaration lines: all or none, and a buyer already there is replaced.
  perform pg_temp.act(c_client);
  v_dec := (tci.client_open_declaration(c_policy, current_date) ->> 'declaration_id')::uuid;
  perform tci.client_save_declaration_line(v_dec, c_b1, 5);
  v := tci.client_save_declaration_lines(v_dec, jsonb_build_array(
    jsonb_build_object('entity_id', c_b1, 'turnover', 700), jsonb_build_object('entity_id', c_b2, 'turnover', 300)));
  if (select total_insurable_turnover from tci.v_client_declarations where id = v_dec) <> 1000 then
    raise exception 'lists: the declaration does not add up';
  end if;
  begin
    perform tci.client_save_declaration_lines(v_dec, jsonb_build_array(
      jsonb_build_object('entity_id', c_b1, 'turnover', 1), jsonb_build_object('entity_id', c_b2, 'turnover', -1)));
    raise exception using errcode = 'XX000', message = 'lists: a negative turnover was saved';
  exception when raise_exception then null;
  end;
  begin
    perform tci.client_save_declaration_lines(v_dec, jsonb_build_array(
      jsonb_build_object('entity_id', c_b1, 'turnover', 1), jsonb_build_object('entity_id', c_b1, 'turnover', 2)));
    raise exception using errcode = 'XX000', message = 'lists: a buyer twice was saved';
  exception when raise_exception then
    if sqlerrm not like 'buyer_twice%' then raise; end if;
  end;
  if (select total_insurable_turnover from tci.v_client_declarations where id = v_dec) <> 1000 then
    raise exception 'lists: a refused list left something behind';
  end if;

  -- Not one's own policy; not a staff entry point.
  perform pg_temp.act(c_stranger);
  begin
    perform tci.client_request_limits(c_policy, '[{"proposed_name":"X","amount":1}]');
    raise exception using errcode = 'XX000', message = 'lists: a stranger raised requests';
  exception when no_data_found then null;
  end;
  begin
    perform tci.client_save_declaration_lines(v_dec, '[]');
    raise exception using errcode = 'XX000', message = 'lists: a stranger wrote a declaration';
  exception when no_data_found then null;
  end;
  perform pg_temp.act(c_sales);
  begin
    perform tci.client_match_buyers('[{"name":"LV Buyer One"}]');
    raise exception using errcode = 'XX000', message = 'lists: staff used the portal matcher';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$ begin raise notice 'lists_and_views: OK — saved views, matched lists, limits and declaration lines at once'; end $$;
rollback;
