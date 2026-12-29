-- tests/db/workflow_tables.sql — migration 0151, one transaction rolled back.
--
-- Limit requests, submissions, packages, declarations, their lines and buyer
-- proposals: a direct REST write past its stage is refused for the very roles
-- that hold the write policy, what the screens write directly still works, and
-- so do the functions.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000151c1', 'wt-credit@t'),
  ('99999999-0000-4000-8000-0000000151c2', 'wt-commercial@t'),
  ('99999999-0000-4000-8000-0000000151c4', 'wt-sales@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000151c1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000151c2', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000151c4', 'sales');
select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000151c4"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000151e' || n)::uuid, 'WT Company ' || n, 'AD', '99999999-0000-4000-8000-0000000151c4'
  from generate_series(1, 3) n;
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000151f1', '99999999-0000-4000-8000-0000000151e1', 'WT-1', 'whole_turnover',
  'active', current_date - 60, current_date + 300, 'UZS', 90, 0, 0.1, 1000, 0, 30, 60, 90, 'monthly',
  '99999999-0000-4000-8000-0000000151c2', 100000);
insert into tci.declarations (id, policy_id, period_start, period_end, currency_code, status)
values ('99999999-0000-4000-8000-0000000151d1', '99999999-0000-4000-8000-0000000151f1',
        date_trunc('month', current_date - 40)::date, (date_trunc('month', current_date - 40) + interval '1 month - 1 day')::date, 'UZS', 'accepted');
insert into tci.declaration_lines (declaration_id, entity_id, insurable_turnover)
values ('99999999-0000-4000-8000-0000000151d1', '99999999-0000-4000-8000-0000000151e2', 500);

create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('tci.internal_call', '', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_label text) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  perform set_config('tci.internal_call', '', true);
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state then return; end if;
    raise exception 'workflow_tables: % refused with % (%)', p_label, v_state, v_msg;
  end;
  raise exception 'workflow_tables: % was NOT refused', p_label;
end $$;
grant execute on function pg_temp.act(uuid), pg_temp.owner(), pg_temp.refused(text, text, text) to authenticated;

do $$
declare
  c_credit constant uuid := '99999999-0000-4000-8000-0000000151c1';
  c_comm   constant uuid := '99999999-0000-4000-8000-0000000151c2';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000151c4';
  c_policy constant uuid := '99999999-0000-4000-8000-0000000151f1';
  c_a constant uuid := '99999999-0000-4000-8000-0000000151e1';
  c_b constant uuid := '99999999-0000-4000-8000-0000000151e2';
  c_c constant uuid := '99999999-0000-4000-8000-0000000151e3';
  c_dec constant uuid := '99999999-0000-4000-8000-0000000151d1';
  v_r uuid; v_s uuid; v_d uuid; v_n int;
begin
  -- 1. A limit request: raised as a draft, then moved by functions only.
  perform pg_temp.act(c_sales);
  insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code)
  values (c_policy, c_b, 1000, 'UZS') returning id into v_r;
  perform pg_temp.refused(format('insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code, status) values (%L, %L, 1, %L, %L)', c_policy, c_c, 'UZS', 'submitted'), '42501', 'a request born submitted');
  perform pg_temp.refused(format('update tci.credit_limit_requests set requested_amount = 9 where id = %L', v_r), '42501', 'the amount');
  perform pg_temp.refused(format('update tci.credit_limit_requests set entity_id = %L where id = %L', c_c, v_r), '42501', 'the buyer');
  perform pg_temp.refused(format('update tci.credit_limit_requests set status = %L where id = %L', 'decided', v_r), '42501', 'the status');
  perform tci.submit_limit_request(v_r);
  perform pg_temp.owner();
  update tci.credit_limit_requests set status = 'submitted' where id = v_r;  -- past information gathering
  perform pg_temp.act(c_credit);
  perform pg_temp.refused(format('update tci.credit_limit_requests set policy_id = null where id = %L', v_r), '42501', 'the policy, by credit');
  perform tci.start_limit_review(v_r);
  perform pg_temp.act(c_sales);
  perform tci.withdraw_limit_request(v_r, 'not needed');
  if (select status from tci.credit_limit_requests where id = v_r) <> 'withdrawn' then
    raise exception 'workflow_tables: the functions no longer move a request';
  end if;

  -- 2. A submission: terms by commercial underwriting until the policyholder has them.
  perform pg_temp.act(c_sales);
  v_s := (tci.create_insurance_request(c_a, 'UZS', null, jsonb_build_array(jsonb_build_object('entity_id', c_b, 'requested_amount', 100)))).id;
  update tci.insurance_requests set notes = 'a note' where id = v_s;
  update tci.insurance_request_buyers set requested_amount = 200 where request_id = v_s;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'workflow_tables: the package of a draft does not change'; end if;
  perform pg_temp.refused(format('update tci.insurance_requests set status = %L where id = %L', 'accepted', v_s), '42501', 'the submission status');
  perform pg_temp.refused(format('update tci.insurance_requests set bound_policy_id = %L where id = %L', c_policy, v_s), '42501', 'the bound policy');
  perform pg_temp.refused(format('update tci.insurance_requests set premium_rate_pct = 0.01 where id = %L', v_s), '42501', 'the rate, by sales');
  perform pg_temp.refused(format('update tci.insurance_request_buyers set resolution_status = %L where request_id = %L', 'limit_done', v_s), '42501', 'the progress of a buyer');
  perform pg_temp.refused(format('delete from tci.insurance_requests where id = %L', v_s), '42501', 'removing a submission');
  perform pg_temp.act(c_comm);
  update tci.insurance_requests set premium_rate_pct = 0.3 where id = v_s;
  if (select premium_rate_pct from tci.insurance_requests where id = v_s) <> 0.3 then
    raise exception 'workflow_tables: commercial underwriting cannot set the terms';
  end if;
  perform pg_temp.owner();
  update tci.insurance_requests set status = 'accepted' where id = v_s;
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('update tci.insurance_requests set premium_rate_pct = 0.2 where id = %L', v_s), 'P0001', 'an agreed rate');
  perform pg_temp.refused(format('update tci.insurance_requests set premium_rate_pct = null where id = %L', v_s), 'P0001', 'an agreed rate removed');
  perform pg_temp.refused(format('update tci.insurance_requests set deductible_each_loss = 5 where id = %L', v_s), 'P0001', 'a deductible added after the agreement');
  update tci.insurance_requests set minimum_premium = 700 where id = v_s;  -- never stated: may be filled in
  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('update tci.insurance_request_buyers set requested_amount = 5 where request_id = %L', v_s), 'P0001', 'the package after underwriting');
  perform pg_temp.refused(format('insert into tci.insurance_request_buyers (request_id, entity_id, requested_amount) values (%L, %L, 5)', v_s, c_c), 'P0001', 'a buyer added after underwriting');
  perform pg_temp.refused(format('delete from tci.insurance_request_buyers where request_id = %L', v_s), 'P0001', 'a buyer removed after underwriting');

  -- 3. Declarations: an accepted one is closed, a draft is worked as before.
  perform pg_temp.refused(format('update tci.declarations set status = %L where id = %L', 'draft', c_dec), '42501', 'the declaration status');
  perform pg_temp.refused(format('update tci.declaration_lines set insurable_turnover = 1 where declaration_id = %L', c_dec), 'P0001', 'an accepted line');
  perform pg_temp.refused(format('delete from tci.declaration_lines where declaration_id = %L', c_dec), 'P0001', 'removing an accepted line');
  insert into tci.declarations (policy_id, period_start, period_end, currency_code)
  values (c_policy, date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date, 'UZS')
  returning id into v_d;
  insert into tci.declaration_lines (declaration_id, entity_id, insurable_turnover) values (v_d, c_b, 10), (v_d, c_c, 20);
  perform pg_temp.refused(format('update tci.declaration_lines set declaration_id = %L where declaration_id = %L and entity_id = %L', v_d, c_dec, c_b), '42501', 'moving a line');
  delete from tci.declaration_lines where declaration_id = v_d and entity_id = c_c;
  perform tci.submit_declaration(v_d);
  if (select total_insurable_turnover from tci.declarations where id = v_d) <> 10 then
    raise exception 'workflow_tables: the draft declaration is not worked as before';
  end if;
  perform pg_temp.owner();

  -- 4. Nobody removes a company, a policy or a submission through the API.
  if has_table_privilege('authenticated', 'tci.legal_entities', 'delete')
     or has_table_privilege('authenticated', 'tci.policies', 'delete')
     or has_table_privilege('authenticated', 'tci.insurance_requests', 'delete') then
    raise exception 'workflow_tables: a removal is still granted';
  end if;

  raise notice 'workflow_tables: OK — requests, submissions, packages, declarations and lines move by their functions; drafts, packages before underwriting and terms before the agreement are written as before; agreed terms are final, a missing one may be filled in';
end $$;
rollback;
