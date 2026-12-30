-- Tests for migration 0120: the technical rate by hand-checked figures (UZS,
-- rate 1), who may ask, change the assumptions and keep a calculation.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/tariff.sql
--
-- One transaction, rolled back.
--
--   assumptions of the test: A1 1 %, unrated 2 %, D 50 %, half a limit used,
--   no recoveries, safety 0, expenses 30, commission 10, profit 10
--   two buyers of 200 000 (A1) and 100 000 (nobody rated), 73 days, turnover
--   1 000 000: 200 000 outstanding, 150 000 behind the limits, 50 000 small

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000120a1', 'tf-comm@t'),
  ('99999999-0000-4000-8000-0000000120a2', 'tf-sales@t'),
  ('99999999-0000-4000-8000-0000000120a3', 'tf-client@t'),
  ('99999999-0000-4000-8000-0000000120a4', 'tf-credit@t'),
  ('99999999-0000-4000-8000-0000000120a5', 'tf-admin@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000120a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000120a2', 'sales'),
  ('99999999-0000-4000-8000-0000000120a3', 'client'),
  ('99999999-0000-4000-8000-0000000120a4', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000120a5', 'admin');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'tf-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000120a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000120e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000120a1'
  from (values (0, 'TF Holder'), (1, 'TF Buyer Strong'), (2, 'TF Buyer Unrated')) as t (n, name);
-- no loading of the country may move the figures below
update tci.risk_adjustment_settings set premium_loading_pct = 0 where dimension = 'country';
insert into tci.financial_statements (id, entity_id, statement_kind, fiscal_year, period_end_date, currency_code, created_by)
values ('99999999-0000-4000-8000-000000012011', '99999999-0000-4000-8000-0000000120e1', 'annual', 2025, '2025-12-31', 'UZS', '99999999-0000-4000-8000-0000000120a1');
insert into tci.credit_assessments (entity_id, statement_id, rating_score, rating_grade, suggested_limit, limit_currency,
  inputs_snapshot, calculation_trace, engine_version, created_by)
values ('99999999-0000-4000-8000-0000000120e1', '99999999-0000-4000-8000-000000012011', 10, 'A1', 1, 'UZS', '{}', '{}', 't',
        '99999999-0000-4000-8000-0000000120a1');
insert into tci.insurance_requests (id, entity_id, request_number, status, product_structure, currency_code, insured_percentage,
  premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, max_payment_terms_days, estimated_annual_turnover, created_by)
values ('99999999-0000-4000-8000-0000000120f1', '99999999-0000-4000-8000-0000000120e0', 'TF-1', 'commercial_review', 'whole_turnover',
  'UZS', 80, 0.2, 1000, 0, 20000, 90, 1000000, '99999999-0000-4000-8000-0000000120a1');
insert into tci.insurance_request_buyers (request_id, entity_id, requested_amount, requested_payment_terms_days, resolution_status, created_by)
values ('99999999-0000-4000-8000-0000000120f1', '99999999-0000-4000-8000-0000000120e1', 200000, 73, 'ready', '99999999-0000-4000-8000-0000000120a1'),
       ('99999999-0000-4000-8000-0000000120f1', '99999999-0000-4000-8000-0000000120e2', 100000, 73, 'ready', '99999999-0000-4000-8000-0000000120a1');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "99999999-0000-4000-8000-0000000120%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_like text, p_what text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'tariff: % was accepted', p_what;
exception when others then
  if sqlstate <> p_state or sqlerrm not like p_like || '%' then
    raise exception 'tariff: % answered % %', p_what, sqlstate, sqlerrm;
  end if;
end $$;
create function pg_temp.is(p_got anyelement, p_want anyelement, p_what text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'tariff: % is %, expected %', p_what, p_got, p_want;
  end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text, text), pg_temp.is(anyelement, anyelement, text) to authenticated;

do $$
declare
  c_sub constant uuid := '99999999-0000-4000-8000-0000000120f1';
  a     jsonb;
  v     jsonb;
  n     integer;
begin
  -- ------------------------------------------------ the assumptions are admin's
  select tariff_assumptions into a from tci.workflow_settings where id;
  a := a || '{"default_pct": {"A1": 1, "A2": 1, "A3": 1, "B1": 1, "B2": 1, "C1": 1, "C2": 1, "D1": 50, "D2": 50, "D3": 50, "unrated": 2, "small": 2},
              "usage_pct": 50, "recovery_pct": 0, "safety_pct": 0, "expense_pct": 30, "acquisition_pct": 10,
              "reinsurance_pct": 0, "profit_pct": 10, "minimum_rate_pct": 0, "credibility_years": 1}'::jsonb;
  perform pg_temp.act('a1');
  perform pg_temp.refused(format('select tci.set_tariff_assumptions(%L)', a), '42501', '', 'commercial changing the assumptions');
  perform pg_temp.act('a5');
  perform pg_temp.refused(format('select tci.set_tariff_assumptions(%L)', a || '{"profit_pct": 41}'), 'P0001',
    'tariff_assumptions_invalid', 'loadings of 81 per cent');
  perform pg_temp.refused(format('select tci.set_tariff_assumptions(%L)', jsonb_set(a, '{default_pct,C1}', '0.5')), 'P0001',
    'tariff_assumptions_invalid', 'a worse grade defaulting less');
  perform pg_temp.refused(format('select tci.set_tariff_assumptions(%L)', a - 'usage_pct'), 'P0001',
    'tariff_assumptions_invalid', 'a missing assumption');
  perform tci.set_tariff_assumptions(a);

  -- ------------------------------------------------ the model by hand
  perform pg_temp.act('a2');
  v := tci.tariff_quote(c_sub, null);
  -- 100 000 × 80 % × 1 % = 800; 50 000 × 80 % × 2 % = 800; small 50 000 × 80 % × 2 % = 800
  perform pg_temp.is((v #>> '{model,days}')::numeric, 73::numeric, 'the days');
  perform pg_temp.is((v #>> '{model,outstanding}')::numeric, 200000::numeric, 'the debt outstanding');
  perform pg_temp.is((v #>> '{model,named_debt}')::numeric, 150000::numeric, 'the debt behind the limits');
  perform pg_temp.is((v #>> '{model,small_debt}')::numeric, 50000::numeric, 'the small debts');
  perform pg_temp.is((v #>> '{model,net}')::numeric, 2400::numeric, 'the expected claims');
  perform pg_temp.is((v #>> '{model,claims_expected}')::numeric, 0.13::numeric, 'the number of claims'); -- 0.01 + 0.02 + 5 × 0.02
  -- 0.24 % / (1 − 0.5) = 0.48; / (1 − 0.4) = 0.4
  perform pg_temp.is((v ->> 'technical_rate')::numeric, 0.48::numeric, 'the technical rate');
  perform pg_temp.is((v ->> 'break_even_rate')::numeric, 0.4::numeric, 'the break-even rate');
  perform pg_temp.is(v ->> 'verdict', 'short', 'the verdict at 0.2');
  perform pg_temp.is((v ->> 'loss_ratio_pct')::numeric, 120::numeric, 'the loss ratio at 0.2');
  perform pg_temp.is((v ->> 'technical_premium')::numeric, 4800::numeric, 'the technical premium');
  perform pg_temp.is((v ->> 'minimum_premium')::numeric, 3840::numeric, 'the minimum premium');
  perform pg_temp.is((select sum(x.value::numeric) from jsonb_each_text(v -> 'parts') x), 0.48::numeric, 'the parts together');

  -- ------------------------------------------------ the terms being typed
  perform pg_temp.is(tci.tariff_quote(c_sub, null, '{"premium_rate_pct": 0.4}') ->> 'verdict', 'thin', 'the verdict at 0.4');
  perform pg_temp.is(tci.tariff_quote(c_sub, null, '{"premium_rate_pct": 0.48}') ->> 'verdict', 'enough', 'the technical rate itself');
  -- the threshold: 50 000 equals it and qualifies, 10 000 does not
  perform pg_temp.is((tci.tariff_quote(c_sub, null, '{"nql_amount": 50000}') #>> '{model,net}')::numeric, 1600::numeric, 'with an NQL of 50 000');
  -- the deductible after the percentage: 70 000 × 1 % + 30 000 × 2 % + 0
  perform pg_temp.is((tci.tariff_quote(c_sub, null, '{"deductible_each_loss": 10000}') #>> '{model,net}')::numeric, 1300::numeric, 'with a deductible');
  -- no discretionary limit: small buyers have no cover
  v := tci.tariff_quote(c_sub, null, '{"discretionary_limit": 0}');
  perform pg_temp.is((v #>> '{model,net}')::numeric, 1600::numeric, 'without a discretionary limit');
  perform pg_temp.is((v #>> '{model,small_uncovered}')::boolean, true, 'the uncovered small debts');
  -- the limits together never owe more than the turnover leaves outstanding
  v := tci.tariff_quote(c_sub, null, '{"estimated_annual_turnover": 500000}');
  perform pg_temp.is((v #>> '{model,capped}')::boolean, true, 'the cap by turnover');
  perform pg_temp.is((v #>> '{model,named_debt}')::numeric, 100000::numeric, 'the debt under the cap');
  -- the aggregates only ever lower the claims
  if (tci.tariff_quote(c_sub, null, '{"aggregate_first_loss": 10000}') #>> '{model,net}')::numeric not between 1 and 2399
     or (tci.tariff_quote(c_sub, null, '{"max_liability_amount": 10000}') #>> '{model,net}')::numeric not between 1 and 2399
     or (tci.tariff_quote(c_sub, null, '{"max_liability_amount": 1000000000}') #>> '{model,net}')::numeric <> 2400 then
    raise exception 'tariff: the aggregates do not lower the claims';
  end if;
  -- what is missing is named, and there is no rate
  v := tci.tariff_quote(c_sub, null, '{"estimated_annual_turnover": null, "insured_percentage": null}');
  perform pg_temp.is(v ->> 'missing', '["estimated_annual_turnover", "insured_percentage"]', 'what is missing');
  perform pg_temp.is(v ->> 'technical_rate', null::text, 'a rate without a turnover');

  -- ------------------------------------------------ who may ask and keep
  perform pg_temp.refused(format('select tci.keep_tariff(%L, null)', c_sub), '42501', '', 'sales keeping a calculation');
  perform pg_temp.refused(format('select tci.tariff_quote(%L, %L)', c_sub, c_sub), 'P0001', 'tariff_scope', 'two scopes');
  perform pg_temp.refused('select tci.tariff_quote(gen_random_uuid(), null)', 'P0002', '', 'an unknown submission');
  perform pg_temp.refused(format('select tci.tariff_calculate(%L, null, null)', c_sub), '42501', '', 'the calculation itself');
  perform pg_temp.act('a4');
  perform pg_temp.refused(format('select tci.tariff_quote(%L, null)', c_sub), '42501', '', 'credit underwriting');
  perform pg_temp.act('a3');
  perform pg_temp.refused(format('select tci.tariff_quote(%L, null)', c_sub), '42501', '', 'a client');
  perform pg_temp.act('a1');
  perform tci.keep_tariff(c_sub, null, '  market price  ');
  perform pg_temp.is((select note from tci.tariff_calculations where insurance_request_id = c_sub), 'market price', 'the note');
  perform pg_temp.refused('insert into tci.tariff_calculations (insurance_request_id, occasion, result) values (''99999999-0000-4000-8000-0000000120f1'', ''kept'', ''{}'')',
    '42501', '', 'a direct write');
  -- finishing the review keeps one by itself
  perform tci.advance_insurance_request(c_sub, 'sales_confirmation');
  perform pg_temp.act('a2');
  perform pg_temp.is((select count(*)::integer from tci.tariff_calculations where insurance_request_id = c_sub
                       and occasion = 'review_finished' and technical_rate = 0.48 and verdict = 'short'), 1, 'the calculation kept at the review');
  perform pg_temp.act('a3');
  perform pg_temp.is((select count(*)::integer from tci.tariff_calculations), 0, 'what a client reads');
end $$;

-- ------------------------------------------------ the policyholder's own years
set local role postgres;
select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000120a1", "role": "authenticated", "aal": "aal2"}', true);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000120b1', '99999999-0000-4000-8000-0000000120e0', 'TF-P1', 'whole_turnover', 'draft',
   current_date - 730, current_date - 1, 'UZS', 80, 0, 0.2, 1000, 0, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000120a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000120b1';
select tci.begin_trusted_call();
insert into tci.declarations (id, policy_id, period_start, period_end, status, currency_code, created_by)
values ('99999999-0000-4000-8000-0000000120d1', '99999999-0000-4000-8000-0000000120b1', current_date - 400, current_date - 370, 'accepted', 'UZS', '99999999-0000-4000-8000-0000000120a1');
insert into tci.premium_entries (declaration_id, policy_id, covered_turnover, rate_used, amount, currency_code)
values ('99999999-0000-4000-8000-0000000120d1', '99999999-0000-4000-8000-0000000120b1', 1000000, 0.2, 2000, 'UZS');

do $$
declare v jsonb;
begin
  perform pg_temp.act('a1');
  v := tci.tariff_quote('99999999-0000-4000-8000-0000000120f1', null);
  -- two years insured, but one year's turnover covered; k = 1: half on 0 %, half on 0.24 %
  perform pg_temp.is((v #>> '{experience,years}')::numeric, 2.0::numeric, 'the years of experience');
  perform pg_temp.is((v #>> '{experience,weight_pct}')::numeric, 50::numeric, 'the weight of experience');
  perform pg_temp.is((v ->> 'technical_rate')::numeric, 0.24::numeric, 'the rate with clean experience');
  perform pg_temp.is(v ->> 'verdict', 'thin', 'the verdict with clean experience'); -- break-even 0.12 / 0.6
  perform pg_temp.refused($q$update tci.tariff_calculations set note = 'x'$q$, '42501', '', 'editing a calculation');
end $$;
set local role postgres;
do $$
begin
  begin
    update tci.tariff_calculations set note = 'x' where insurance_request_id = '99999999-0000-4000-8000-0000000120f1';
    raise exception 'tariff: a kept calculation was changed';
  exception when insufficient_privilege then null;
  end;
  raise notice 'tariff: OK — the rate by hand, the terms typed, own experience, roles, the calculation kept';
end $$;
rollback;
