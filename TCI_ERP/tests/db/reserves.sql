-- Tests for migration 0117: insurance reserves, by hand-checked figures (all
-- in UZS, rate 1), who may write, and how a fixed calculation turns out.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/reserves.sql
--
-- One transaction, rolled back.
--
--   quota share 40 %, 25 % commission; excess 50 000 xs 50 000 and
--   100 000 xs 100 000; a policy of 365 days on its 100th, minimum premium
--   36 500; a claim of 200 000 approved and half paid; one filed for 30 000;
--   an account of 40 000 overdue for 45 days

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000117a1', 'rs-comm@t'),
  ('99999999-0000-4000-8000-0000000117a2', 'rs-sales@t'),
  ('99999999-0000-4000-8000-0000000117a3', 'rs-client@t'),
  ('99999999-0000-4000-8000-0000000117a4', 'rs-credit@t'),
  ('99999999-0000-4000-8000-0000000117a5', 'rs-admin@t'),
  ('99999999-0000-4000-8000-0000000117a6', 'rs-claims@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000117a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000117a2', 'sales'),
  ('99999999-0000-4000-8000-0000000117a3', 'client'),
  ('99999999-0000-4000-8000-0000000117a4', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000117a5', 'admin'),
  ('99999999-0000-4000-8000-0000000117a6', 'claims');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'rs-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000117a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000117e' || n)::uuid, name, cc, '99999999-0000-4000-8000-0000000117a1'
  from (values (0, 'RS Holder', 'UZ'), (1, 'RS Buyer Small', 'KZ'), (2, 'RS Buyer Large', 'KZ'), (3, 'RS Buyer Excluded', 'DE'),
               (7, 'RS Reinsurer One', 'CH'), (8, 'RS Reinsurer Two', 'FR'), (9, 'RS Reinsurer Blocked', 'GB')) as t (n, name, cc);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000117f1', '99999999-0000-4000-8000-0000000117e0', 'RS-P1', 'whole_turnover', 'draft',
   current_date - 99, current_date + 265, 'UZS', 90, 0, 0.2, 36500, 0, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000117a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000117f1';

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select ('99999999-0000-4000-8000-0000000117c' || n)::uuid, '99999999-0000-4000-8000-0000000117f1',
       ('99999999-0000-4000-8000-0000000117e' || n)::uuid, amount, 'UZS', 'decided', '99999999-0000-4000-8000-0000000117a2', now()
  from (values (1, 100000), (2, 500000), (3, 100000)) as t (n, amount);
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions (request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, released_at, release_kind, payment_terms_days)
select r.id, 'approved', r.requested_amount, 'UZS', current_date - 50, current_date + 200,
       '99999999-0000-4000-8000-0000000117a4', now() - interval '50 days', now() - interval '50 days', 'immediate', 60
  from tci.credit_limit_requests r where r.policy_id = '99999999-0000-4000-8000-0000000117f1';

-- One claim: 200 000 approved, 150 000 of it paid nowhere yet; 0 recovered.
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at, approved_indemnity, indemnity_trace, afl_consumed)
values ('99999999-0000-4000-8000-0000000117d1', 'CL-RS-1', '99999999-0000-4000-8000-0000000117f1',
        '99999999-0000-4000-8000-0000000117e2', 'UZS', 'approved', 'insolvency', now() - interval '25 days', 200000, '{}', 0);
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code) values
  ('99999999-0000-4000-8000-0000000117d1', 'RI-1', current_date - 40, current_date - 40, current_date - 10, 222222, 'UZS');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "99999999-0000-4000-8000-0000000117%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_like text, p_what text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'reserves: % was accepted', p_what;
exception when others then
  if sqlstate <> p_state or sqlerrm not like p_like || '%' then
    raise exception 'reserves: % answered % %', p_what, sqlstate, sqlerrm;
  end if;
end $$;
create function pg_temp.is(p_got numeric, p_want numeric, p_what text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'reserves: % is %, expected %', p_what, p_got, p_want;
  end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text, text), pg_temp.is(numeric, numeric, text) to authenticated;

insert into tci.claim_payments (claim_id, amount, currency_code, paid_at, reference, created_by) values
  ('99999999-0000-4000-8000-0000000117d1', 100000, 'UZS', current_date - 20, 'PAY-1', '99999999-0000-4000-8000-0000000117a1');
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at, claimed_amount)
values ('99999999-0000-4000-8000-0000000117d2', 'CL-RS-2', '99999999-0000-4000-8000-0000000117f1',
        '99999999-0000-4000-8000-0000000117e1', 'UZS', 'submitted', 'insolvency', now() - interval '2 days', 30000);
insert into tci.overdue_notifications (id, policy_id, entity_id, first_due_date, overdue_amount, currency_code, reported_at, status)
values ('99999999-0000-4000-8000-0000000117b1', '99999999-0000-4000-8000-0000000117f1',
        '99999999-0000-4000-8000-0000000117e3', current_date - 45, 40000, 'UZS', now() - interval '40 days', 'open');

create function pg_temp.line(p_on date, p_component text, p_what text, s numeric, e numeric, cs numeric, ce numeric, p_claim text default null)
returns void language plpgsql as $$
declare r record;
begin
  select coalesce(sum(i.statutory), 0) as s, coalesce(sum(i.estimate), 0) as e, coalesce(sum(i.ceded_statutory), 0) as cs, coalesce(sum(i.ceded_estimate), 0) as ce
    into r from tci.reserve_items(p_on) i
   where i.component = p_component and i.policy_id = '99999999-0000-4000-8000-0000000117f1' and (p_claim is null or i.claim_id::text like '%' || p_claim);
  if (r.s, r.e, r.cs, r.ce) is distinct from (s, e, cs, ce) then
    raise exception 'reserves: % is % / % ceded % / %, expected % / % ceded % / %', p_what, r.s, r.e, r.cs, r.ce, s, e, cs, ce;
  end if;
end $$;
grant execute on function pg_temp.line(date, text, text, numeric, numeric, numeric, numeric, text) to authenticated;

do $$
declare
  e constant text := '99999999-0000-4000-8000-0000000117e';
  d2 constant uuid := '99999999-0000-4000-8000-0000000117d2';
  d1 constant uuid := '99999999-0000-4000-8000-0000000117d1';
  panel constant jsonb := jsonb_build_array(
    jsonb_build_object('entity_id', e || '7', 'share_pct', 60, 'is_lead', true),
    jsonb_build_object('entity_id', e || '8', 'share_pct', 40));
  v_id uuid; v_1 uuid; v_2 uuid; r record; v_n int;
begin
  perform pg_temp.act('a1');
  v_id := (tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RS Quota', 'kind', 'quota_share', 'currency_code', 'UZS',
    'period_from', current_date - 100, 'period_to', current_date + 60, 'cession_pct', 40, 'max_buyer_liability', 200000,
    'commission_pct', 25), panel)).id;
  perform tci.activate_reinsurance_treaty(v_id, 'Slip A');
  v_id := (tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RS Excess', 'kind', 'excess_of_loss', 'currency_code', 'UZS',
    'period_from', current_date - 100, 'period_to', current_date + 264), panel,
    '[{"retention": 50000, "layer_limit": 50000, "reinstatements": 1, "deposit_premium": 1000, "rate_pct": 2},
      {"retention": 100000, "layer_limit": 100000, "deposit_premium": 100, "rate_pct": 5}]')).id;
  perform tci.activate_reinsurance_treaty(v_id, 'Slip B');

  -- The whole base premium until expiry against 265 of 365 days; the quota
  -- share less its commission: 40 % x 75 %.
  perform pg_temp.line(current_date, 'unearned', 'the unearned premium', 36500, 26500, 10950, 7950);
  -- 10 % of the year's base premium; half of the 10 000 earned lately.
  perform pg_temp.line(current_date, 'ibnr', 'the unreported part', 3650, 5000, 1095, 2000);
  -- 100 000 still owed: 40 % to the quota share; the net loss goes from 60 000
  -- to 120 000, so the excess pays 70 000 where it paid 10 000.
  perform pg_temp.line(current_date, 'reported', 'the approved claim', 100000, 100000, 100000, 100000, '17d1');
  -- 90 % of the 30 000 claimed, nothing assessed yet.
  perform pg_temp.line(current_date, 'reported', 'the filed claim', 27000, 27000, 10800, 10800, '17d2');
  -- 40 000 within the limit, 90 % insured, 25 % likely at 45 days.
  perform pg_temp.line(current_date, 'notified', 'the overdue account', 0, 9000, 0, 3600);
  perform pg_temp.line(current_date, 'handling', 'the handling', 3810, 4080, 0, 0);

  -- The day before the payment, and before the second claim was filed.
  perform pg_temp.line(current_date - 22, 'reported', 'the claim before its payment', 200000, 200000, 150000, 150000);
  perform pg_temp.line(current_date - 22, 'notified', 'the account at 23 days', 0, 3600, 0, 1440);

  -- The handler's own estimate moves the estimate, never the statutory side.
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, 1, null, ''x'')', d2), '42501', '', 'underwriting estimating a claim');
  perform pg_temp.act('a5');
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, 1, null, ''x'')', d2), '42501', '', 'admin estimating a claim');
  perform pg_temp.act('a6');
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, 1, null, '' '')', d2), 'P0001', 'estimate_reason', 'an estimate without a reason');
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, 30001, null, ''x'')', d2), 'P0001', 'estimate_amount', 'more than was claimed');
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, 1, null, ''x'')', d1), 'P0001', 'estimate_loss_status', 'a loss estimate on an approved claim');
  perform pg_temp.refused(format('select tci.set_claim_estimate(%L, null, 1, ''x'')', d2), 'P0001', 'estimate_recovery', 'a recovery before a payment');
  perform tci.set_claim_estimate(d2, 10000, null, 'The debtor pays two of three invoices.');
  perform pg_temp.line(current_date, 'reported', 'the estimated claim', 27000, 10000, 10800, 4000, '17d2');
  perform tci.set_claim_estimate(d1, null, 5000, 'A lien on the stock.');
  perform pg_temp.line(current_date, 'recovery', 'the recovery', 0, 5000, 0, 2000);
  perform tci.set_claim_estimate(d2, null, null, 'Back to the calculation.');
  perform pg_temp.line(current_date, 'reported', 'the claim after its estimate', 27000, 27000, 10800, 10800, '17d2');
  perform pg_temp.refused(format('insert into tci.claim_estimates (claim_id, currency_code, reason) values (%L, ''UZS'', ''x'')', d2), '42501', '', 'a direct insert');

  -- Fixing a day.
  perform pg_temp.refused('select tci.fix_reserve_valuation(current_date)', '42501', '', 'claims fixing a calculation');
  perform pg_temp.act('a1');
  perform tci.refresh_agenda();
  select count(*) into v_n from tci.tasks where task_type = 'reserve_valuation_due' and status = 'open';
  if v_n <> (select count(*) from (select 1 from tci.policies where not is_demo and status not in ('draft', 'annulled')
              and inception_date < date_trunc('quarter', tci.offer_today()::timestamp)::date limit 1) x) then
    raise exception 'reserves: % reminders', v_n;
  end if;
  perform pg_temp.refused('select tci.fix_reserve_valuation(current_date + 1)', 'P0001', 'valuation_day', 'a day to come');
  perform pg_temp.refused('select tci.fix_reserve_valuation(current_date - 201)', 'P0001', 'valuation_day', 'a day long gone');
  v_1 := tci.fix_reserve_valuation(current_date - 22, 'First');
  perform pg_temp.refused('select tci.fix_reserve_valuation(current_date - 22)', 'P0001', 'valuation_exists', 'the same day twice');
  v_2 := tci.fix_reserve_valuation(current_date);
  -- Put by: 200 000 + 3 600 + half of 78 days' premium (3 900). Paid since:
  -- 100 000. Still expected on those losses: 100 000 + 9 000.
  select * into r from tci.reserve_runoff() where valuation_id = v_1;
  if (r.reserved, r.paid_since, r.remaining, r.result) is distinct from (207500.00, 100000.00, 109000.00, -1500.00) then
    raise exception 'reserves: the run-off is %', r;
  end if;
  select * into r from tci.v_reserve_valuations where id = v_1;
  if r.may_cancel or jsonb_array_length(r.components) <> 6 then
    raise exception 'reserves: the first calculation reads %', r;
  end if;
  perform pg_temp.refused(format('select tci.cancel_reserve_valuation(%L, ''x'')', v_1), 'P0001', 'valuation_not_cancellable', 'an earlier calculation');
  perform pg_temp.refused(format('select tci.cancel_reserve_valuation(%L, '' '')', v_2), 'P0001', 'valuation_reason', 'a cancellation without a reason');
  perform tci.cancel_reserve_valuation(v_2, 'A payment was missing.');
  if exists (select 1 from tci.tasks where task_type = 'reserve_valuation_due' and status = 'open'
                and (params ->> 'as_of')::date <= current_date - 22 and object_id = tci.reserve_task_object(current_date - 22, false)) then
    raise exception 'reserves: the reminder stayed open';
  end if;

  -- The rows are final for everyone.
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused(format('update tci.reserve_valuation_lines set estimate = 1 where valuation_id = %L', v_1), '42501', 'reserve_rows_final', 'a changed line');
  perform pg_temp.refused(format('update tci.reserve_valuations set note = ''x'' where id = %L', v_1), '42501', 'reserve_rows_final', 'a changed calculation');

  -- The assumptions are admin's, within the Regulation's bounds.
  perform pg_temp.act('a1');
  perform pg_temp.refused('select tci.set_reserve_assumptions(''{}'')', '42501', '', 'underwriting setting the assumptions');
  perform pg_temp.act('a5');
  perform pg_temp.refused($q$select tci.set_reserve_assumptions('{"acquisition_pct": 0, "prevention_pct": 0, "handling_pct": 3, "ibnr_min_pct": 5,
    "loss_ratio_pct": 50, "reporting_lag_months": 6, "overdue_pct": [10, 25, 50, 75]}')$q$, 'P0001', 'reserve_assumptions_invalid', 'less than 10 % unreported');
  perform tci.set_reserve_assumptions('{"acquisition_pct": 10, "prevention_pct": 10, "handling_pct": 3, "ibnr_min_pct": 10,
    "loss_ratio_pct": 50, "reporting_lag_months": 6, "overdue_pct": [10, 25, 50, 75]}');
  perform pg_temp.line(current_date, 'unearned', 'the base premium less deductions', 29200, 26500, 8760, 7950);

  -- Sales computes nothing, and with the policyholder reads nothing.
  perform pg_temp.act('a2');
  if exists (select 1 from tci.reserve_items(current_date)) then raise exception 'reserves: sales computes them'; end if;
  foreach v_id in array array['99999999-0000-4000-8000-0000000117a2', '99999999-0000-4000-8000-0000000117a3']::uuid[] loop
    perform pg_temp.act(right(v_id::text, 2));
    select count(*) into v_n from tci.v_reserve_valuations;
    if v_n <> 0 then raise exception 'reserves: % reads the calculations', v_id; end if;
  end loop;
  perform set_config('role', 'postgres', true);
  raise notice 'reserves: OK — both bases, the reinsurers'' part, estimates, fixing, run-off, refusals';
end $$;
rollback;
