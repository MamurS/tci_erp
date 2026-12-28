-- Tests for migration 0135: what the buyers owe, reported and set against the
-- limits.  psql -v ON_ERROR_STOP=1 -f tests/db/buyer_debt.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000135a1', 'debt-junior@t'),
  ('99999999-0000-4000-8000-0000000135a2', 'debt-senior@t'),
  ('99999999-0000-4000-8000-0000000135a3', 'debt-comm@t'),
  ('99999999-0000-4000-8000-0000000135a4', 'debt-sales@t'),
  ('99999999-0000-4000-8000-0000000135a5', 'debt-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000135a1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000135a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000135a3', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000135a4', 'sales'),
  ('99999999-0000-4000-8000-0000000135a5', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'debt-%@t'
on conflict (user_id) do update set must_change_password = false;
insert into tci.authority_grants (user_id, applies_to, grade_band, max_amount, currency_code, valid_from, created_by) values
  ('99999999-0000-4000-8000-0000000135a1', 'credit', 'unrated', 100000, 'UZS', current_date - 1, '99999999-0000-4000-8000-0000000135a1');
insert into tci.authority_level_grants (level_id, grade_band, max_amount, currency_code, valid_from)
select l.id, 'unrated', 1000000, 'UZS', current_date - 1 from tci.authority_levels l where l.stream = 'credit' and l.rank = 3;
insert into tci.authority_level_members (level_id, user_id, valid_from)
select l.id, '99999999-0000-4000-8000-0000000135a2', current_date - 1 from tci.authority_levels l where l.stream = 'credit' and l.rank = 3;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000135a4"}', true);
insert into tci.legal_entities (id, name, country_code, created_by) values
  ('99999999-0000-4000-8000-0000000135e1', 'Debt Holder', 'UZ', '99999999-0000-4000-8000-0000000135a4'),
  ('99999999-0000-4000-8000-0000000135e2', 'Debt Buyer', 'KZ', '99999999-0000-4000-8000-0000000135a4'),
  ('99999999-0000-4000-8000-0000000135e3', 'Debt Other Buyer', 'KZ', '99999999-0000-4000-8000-0000000135a4');
insert into tci.policyholder_users (user_id, entity_id) values
  ('99999999-0000-4000-8000-0000000135a5', '99999999-0000-4000-8000-0000000135e1');
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by) values
  ('99999999-0000-4000-8000-0000000135b1', '99999999-0000-4000-8000-0000000135e1', 'DEBT-1', 'whole_turnover', 'quarterly', 'draft', current_date - 30,
   current_date + 330, 'UZS', 90, 0.3, 1000, 0, 5000, 180, 60, 90, 1000000, '99999999-0000-4000-8000-0000000135a3');
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000135b1';
select set_config('tci.internal_call', '', true);

create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('tci.resolving_validation', '', true);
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
    raise exception 'buyer_debt: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'buyer_debt: % was NOT refused', p_fragment;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'buyer_debt: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_junior constant uuid := '99999999-0000-4000-8000-0000000135a1';
  c_comm   constant uuid := '99999999-0000-4000-8000-0000000135a3';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000135a4';
  c_client constant uuid := '99999999-0000-4000-8000-0000000135a5';
  c_holder constant uuid := '99999999-0000-4000-8000-0000000135e1';
  c_pol    constant uuid := '99999999-0000-4000-8000-0000000135b1';
  c_buyer  constant uuid := '99999999-0000-4000-8000-0000000135e2';
  c_other  constant uuid := '99999999-0000-4000-8000-0000000135e3';
  c_today  constant date := tci.offer_today();
  v jsonb; v_keys text[]; v_marks text[];
begin
  perform pg_temp.act(c_junior);
  perform tci.set_buyer_limit(c_pol, c_buyer, 80000, 'Known payer.');
  perform pg_temp.same('a limit without a report', (select d -> 'outstanding' from tci.buyer_debts(c_buyer) d), 'null'::jsonb);

  -- 1. Who may report, and what is refused by name.
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, ''[]'')', c_pol, c_today), '42501', 'portal users');
  perform pg_temp.refused('select tci.client_buyer_debts()', '42501', 'portal users');
  perform pg_temp.refused(format('select * from tci.buyer_debt_of(false, false)'), '42501', 'permission denied');
  perform pg_temp.act(c_client);
  perform pg_temp.refused('select tci.buyer_debts()', '42501', '');
  perform pg_temp.refused(format('select tci.record_debt_report(%L, %L, ''[]'')', c_pol, c_today), '42501', '');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, ''[]'')', c_pol, c_today), 'P0001', 'debt_empty');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, ''[]'')', c_pol, c_today + 1), 'P0001', 'debt_day');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, ''[]'')', gen_random_uuid(), c_today), 'P0002', 'not found');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, %L)', c_pol, c_today,
    jsonb_build_array(jsonb_build_object('entity_id', c_buyer, 'outstanding', 5, 'overdue', 6))), 'P0001', 'debt_amounts');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, %L)', c_pol, c_today,
    jsonb_build_array(jsonb_build_object('entity_id', c_buyer))), 'P0001', 'debt_amounts');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, %L)', c_pol, c_today,
    jsonb_build_array(jsonb_build_object('entity_id', c_buyer, 'outstanding', 5), jsonb_build_object('entity_id', c_buyer, 'outstanding', 6))),
    'P0001', 'buyer_twice');
  perform pg_temp.refused(format('select tci.client_report_debt(%L, %L, %L)', c_pol, c_today,
    jsonb_build_array(jsonb_build_object('entity_id', c_holder, 'outstanding', 5))), 'P0002', 'buyer not found');

  -- 2. Reported in the portal; the second buyer has no limit, only the DL.
  perform tci.client_report_debt(c_pol, c_today - 40, jsonb_build_array(
    jsonb_build_object('entity_id', c_buyer, 'outstanding', 60000)));
  v := tci.client_report_debt(c_pol, c_today - 5, jsonb_build_array(
    jsonb_build_object('entity_id', c_buyer, 'outstanding', 95000, 'overdue', 12000),
    jsonb_build_object('entity_id', c_other, 'outstanding', 4000)));
  perform pg_temp.same('two lines', (v ->> 'lines')::int, 2);
  -- the limit still in the sales window is not told to the policyholder
  select d into v from tci.client_buyer_debts() d where d ->> 'buyer_id' = c_buyer::text;
  perform pg_temp.same('unreleased limit hidden', v ->> 'limit_amount', null::text);
  perform pg_temp.same('nothing internal', v ?| array['decision_id', 'request_id', 'policyholder_id', 'rate_uzs'], false);
  perform pg_temp.same('no base table for a client', (select count(*)::int from tci.debt_reports), 0);

  perform pg_temp.act(c_sales);
  select d into v from tci.buyer_debts(c_buyer) d;
  perform pg_temp.same('against the limit', array[(v ->> 'cover')::numeric, (v ->> 'over_limit')::numeric, (v ->> 'before_amount')::numeric],
    array[80000, 15000, 60000]::numeric[]);
  perform pg_temp.same('within the discretionary limit', (select (d ->> 'over_limit')::numeric from tci.buyer_debts(c_other) d), 0::numeric);

  -- 3. An older day does not displace the latest; a later report of the same day does.
  perform tci.record_debt_report(c_pol, c_today - 20, jsonb_build_array(jsonb_build_object('entity_id', c_buyer, 'outstanding', 1)));
  perform pg_temp.same('the latest day', (select (d ->> 'outstanding')::numeric from tci.buyer_debts(c_buyer) d), 95000::numeric);
  perform pg_temp.refused('update tci.debt_report_lines set outstanding = 1', '42501', '');
  perform pg_temp.refused(format('insert into tci.debt_reports (policy_id, as_of, currency_code, reported_via) values (%L, %L, ''UZS'', ''staff'')', c_pol, c_today), '42501', '');
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused('update tci.debt_report_lines set outstanding = 1', '42501', 'debt_rows_final');

  -- 4. The early signals hear of it once: the same overrun is no news.
  select array_agg(s.key order by s.key) into v_keys from tci.buyer_signals_of(false, c_buyer) s
   where s.key in ('debt_over_limit', 'overdue_declared');
  perform pg_temp.same('signals', v_keys, array['debt_over_limit', 'overdue_declared']);
  select s.marks into v_marks from tci.buyer_signals_of(false, c_buyer) s where s.key = 'debt_over_limit';
  perform pg_temp.act(c_sales);
  perform tci.record_debt_report(c_pol, c_today - 5, jsonb_build_array(jsonb_build_object('entity_id', c_buyer, 'outstanding', 90000)));
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('the same mark', (select s.marks from tci.buyer_signals_of(false, c_buyer) s where s.key = 'debt_over_limit'), v_marks);
  perform pg_temp.same('nothing past due any more', (select count(*)::int from tci.buyer_signals_of(false, c_buyer) s where s.key = 'overdue_declared'), 0);
  perform pg_temp.act(c_sales);
  perform pg_temp.same('a buyer left out is not reported, not zero', (select count(*)::int from tci.buyer_debts(c_other)), 0);

  -- 5. After a revocation what was shipped keeps its cover: nothing is «above».
  perform pg_temp.act(c_junior);
  perform tci.revoke_effective_limit(c_pol, c_buyer, 'Weaker.');
  select d into v from tci.buyer_debts(c_buyer) d;
  perform pg_temp.same('revoked', array[v ->> 'outcome', v ->> 'cover', v ->> 'over_limit'], array['revoked', null, null]);
  perform pg_temp.act(c_client);
  perform pg_temp.same('the client is told at once', (select d ->> 'outcome' from tci.client_buyer_debts() d where d ->> 'buyer_id' = c_buyer::text), 'revoked');

  -- 6. A renewal starts from the last report of the policy it renews.
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
    insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, renewed_from_id, created_by)
  select '99999999-0000-4000-8000-0000000135b2', entity_id, 'DEBT-2', product_structure, declaration_frequency, 'draft', c_today, c_today + 364, currency_code,
    insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, id, created_by
    from tci.policies where id = c_pol;
  update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000135b2';
  perform pg_temp.act(c_comm);
  perform pg_temp.same('one policy, the new one', (select array_agg(d ->> 'policy_number' || ' ' || (d ->> 'outstanding')) from tci.buyer_debts(c_buyer) d),
    array['DEBT-2 90000.00']);

  raise notice 'buyer_debt: OK — reported, corrected, set against the limit, signalled and carried to a renewal';
end $$;
rollback;
