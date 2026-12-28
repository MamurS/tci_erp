-- Tests for migration 0138: who a claim is paid to, and the broker's commission.
--   psql -v ON_ERROR_STOP=1 -f tests/db/payees_and_brokers.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000138a1', 'pb-comm@t'), ('99999999-0000-4000-8000-0000000138a2', 'pb-claims@t'),
  ('99999999-0000-4000-8000-0000000138a3', 'pb-sales@t'), ('99999999-0000-4000-8000-0000000138a4', 'pb-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000138a1', 'commercial_underwriter'), ('99999999-0000-4000-8000-0000000138a2', 'claims'),
  ('99999999-0000-4000-8000-0000000138a3', 'sales'), ('99999999-0000-4000-8000-0000000138a4', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'pb-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000138a3"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000138e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000138a3'
  from (values (1, 'Zzpb Holder'), (2, 'Zzpb Buyer'), (3, 'Zzpb Other Buyer'), (4, 'Zzpb Bank'), (5, 'Zzpb Second Bank'), (6, 'Zzpb Broker'), (7, 'Zzpb New Broker')) v(n, name);
insert into tci.policyholder_users (user_id, entity_id) values
  ('99999999-0000-4000-8000-0000000138a4', '99999999-0000-4000-8000-0000000138e1');
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by) values
  ('99999999-0000-4000-8000-0000000138b1', '99999999-0000-4000-8000-0000000138e1', 'PB-1', 'whole_turnover', 'quarterly', 'draft', current_date - 100,
   current_date + 264, 'UZS', 90, 0.3, 4000, 0, 5000, 180, 60, 90, 1000000, '99999999-0000-4000-8000-0000000138a1');
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000138b1';
-- a claim already approved: the payment is what is tested
insert into tci.claims (id, claim_number, policy_id, entity_id, cause_of_loss, status, claimed_amount, currency_code, approved_indemnity, filed_at, assessed_at, assessed_by, indemnity_trace, afl_consumed)
values ('99999999-0000-4000-8000-0000000138c1', 'PB-CL-1', '99999999-0000-4000-8000-0000000138b1', '99999999-0000-4000-8000-0000000138e2',
        'protracted_default', 'approved', 1000, 'UZS', 900, now(), now(), '99999999-0000-4000-8000-0000000138a2', '{}', 0);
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
    raise exception 'payees_and_brokers: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'payees_and_brokers: % was NOT refused', p_fragment;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'payees_and_brokers: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_comm   constant uuid := '99999999-0000-4000-8000-0000000138a1';
  c_claims constant uuid := '99999999-0000-4000-8000-0000000138a2';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000138a3';
  c_client constant uuid := '99999999-0000-4000-8000-0000000138a4';
  c_holder constant uuid := '99999999-0000-4000-8000-0000000138e1';
  c_buyer  constant uuid := '99999999-0000-4000-8000-0000000138e2';
  c_other  constant uuid := '99999999-0000-4000-8000-0000000138e3';
  c_bank   constant uuid := '99999999-0000-4000-8000-0000000138e4';
  c_bank2  constant uuid := '99999999-0000-4000-8000-0000000138e5';
  c_broker constant uuid := '99999999-0000-4000-8000-0000000138e6';
  c_new    constant uuid := '99999999-0000-4000-8000-0000000138e7';
  c_pol    constant uuid := '99999999-0000-4000-8000-0000000138b1';
  c_claim  constant uuid := '99999999-0000-4000-8000-0000000138c1';
  v_all uuid; v_one uuid; v_req uuid; v_ren uuid; v_pay uuid; v jsonb; r record;
begin
  -- 1. Naming a beneficiary: commercial underwriting only, refused by name.
  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, null, ''A-1'', current_date)', c_pol, c_bank), '42501', '');
  perform pg_temp.refused(format('insert into tci.policy_payees (policy_id, entity_id, all_buyers, reference, valid_from) values (%L, %L, true, ''x'', current_date)', c_pol, c_bank), '42501', '');
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, null, '' '', current_date)', c_pol, c_bank), 'P0001', 'payee_reference');
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, null, ''A-1'', current_date)', c_pol, c_holder), 'P0001', 'payee_self');
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, null, ''A-1'', current_date)', c_pol, gen_random_uuid()), 'P0002', 'party_not_found');
  v_all := tci.add_policy_payee(c_pol, c_bank, null, 'A-1', current_date - 50);
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, null, ''A-2'', current_date)', c_pol, c_bank2), 'P0001', 'payee_overlap');
  v_one := tci.add_policy_payee(c_pol, c_bank2, array[c_other], 'A-3', current_date - 50);
  perform pg_temp.refused(format('select tci.add_policy_payee(%L, %L, array[%L::uuid], ''A-4'', current_date)', c_pol, c_bank, c_other), 'P0001', 'payee_overlap');
  perform pg_temp.refused('update tci.policy_payees set reference = ''x'' where true', '42501', '');

  -- 2. The claim is paid to the bank by default; past it only with a reason.
  perform pg_temp.act(c_claims);
  v := tci.claim_payee(c_claim);
  perform pg_temp.same('due to the bank', v ->> 'payee_name', 'Zzpb Bank');
  perform pg_temp.same('nobody before the assignment', tci.claim_payee(c_claim, current_date - 60) ->> 'payee_id', null::text);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 100, current_date, ''P'', %L)', c_claim, c_holder), 'P0001', 'claim_payee_reason');
  perform pg_temp.refused(format('select tci.pay_claim(%L, 100, current_date, ''P'', %L, ''why not'')', c_claim, c_bank2), 'P0001', 'claim_payee_unknown');
  select * into r from tci.record_claim_payment(c_claim, 100, current_date, 'old screen');
  perform pg_temp.same('the old call pays the bank too', r.payee_entity_id, c_bank);
  select * into r from tci.pay_claim(c_claim, 100, current_date, 'P-2', c_holder, 'The bank agreed in writing.');
  perform pg_temp.same('with a reason', array[r.payee_entity_id::text, r.payee_reason], array[c_holder::text, 'The bank agreed in writing.']);
  select * into r from tci.record_claim_payment(c_claim, 100, current_date, 'P-3');
  perform pg_temp.same('the choice does not stick', r.payee_entity_id, c_bank);
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 100, current_date, ''P'')', c_claim), '42501', '');

  -- 3. The policyholder sees the bank; nothing of the tables.
  perform pg_temp.act(c_client);
  perform pg_temp.same('portal payees', (select array_agg(p ->> 'name' order by p ->> 'name') from tci.client_policy_parties() p where p ->> 'kind' = 'payee'),
    array['Zzpb Bank', 'Zzpb Second Bank']);
  perform pg_temp.same('portal payment', (select count(*)::int from tci.v_client_claim_payments where payee_name = 'Zzpb Bank'), 2);
  perform pg_temp.same('no base table', (select count(*)::int from tci.policy_payees), 0);
  perform pg_temp.refused(format('select tci.claim_payee(%L)', c_claim), '42501', '');

  -- 4. A sanctioned bank is not paid; the release needs its ground.
  perform set_config('role', 'postgres', true);
  insert into tci.sanction_flags (scope, entity_id, regime, source, effective_from, set_by) values ('entity', c_bank, 'other', 'test', current_date, c_comm);
  perform pg_temp.act(c_claims);
  perform pg_temp.same('blocked is told', (tci.claim_payee(c_claim) ->> 'blocked')::boolean, true);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 100, current_date, ''P'')', c_claim), 'P0001', 'party_sanctioned');
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.end_policy_payee(%L, current_date, '''')', v_all), 'P0001', 'payee_end_reason');
  perform tci.end_policy_payee(v_all, current_date - 1, 'Release letter 5');
  perform pg_temp.refused(format('select tci.end_policy_payee(%L, current_date, ''again'')', v_all), 'P0001', 'payee_ended');
  perform pg_temp.act(c_claims);
  select * into r from tci.pay_claim(c_claim, 100, current_date, 'P-4');
  perform pg_temp.same('back to the policyholder', array[r.payee_entity_id::text, r.payee_reason], array[c_holder::text, null]);

  -- 5. A broker: put right freely before premium, by the day after it.
  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('select tci.set_broker(%L, null, %L, 10)', c_pol, c_broker), '42501', '');
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.set_broker(%L, null, %L, 60)', c_pol, c_broker), 'P0001', 'broker_commission');
  perform pg_temp.refused(format('select tci.set_broker(%L, null, %L, 5)', c_pol, c_holder), 'P0001', 'broker_self');
  perform pg_temp.refused(format('select tci.set_broker(%L, null, null, null)', c_pol), 'P0001', 'broker_none');
  perform tci.set_broker(c_pol, null, c_broker, 12, 'B-1');
  perform tci.set_broker(c_pol, null, c_broker, 10, 'B-1');
  perform tci.record_premium_payment(c_pol, 1000, current_date - 20, null, 'IN-1');
  perform pg_temp.refused(format('select tci.set_broker(%L, null, %L, 5)', c_pol, c_new), 'P0001', 'broker_from_required');
  perform tci.set_broker(c_pol, null, c_new, 5, null, current_date - 10);
  perform tci.record_premium_payment(c_pol, 1000, current_date - 5, null, 'IN-2');
  select a.commission, a.balance into r from tci.v_broker_accounts a where a.broker_id = c_broker;
  perform pg_temp.same('ten per cent of the first payment', array[r.commission, r.balance], array[100, 100]::numeric[]);
  perform pg_temp.same('five of the second', (select a.commission from tci.v_broker_accounts a where a.broker_id = c_new), 50::numeric);

  -- 6. Paid within the balance; a reversed premium takes its commission back.
  perform pg_temp.refused(format('select tci.record_broker_payment(%L, ''UZS'', 100.01, current_date, ''O-1'')', c_broker), 'P0001', 'broker_over_balance');
  perform pg_temp.refused(format('select tci.record_broker_payment(%L, ''USD'', 1, current_date, ''O-1'')', c_broker), 'P0002', 'broker not found');
  v_pay := tci.record_broker_payment(c_broker, 'UZS', 100, tci.offer_today(), 'O-1');
  perform tci.reverse_broker_payment(v_pay, 'Wrong account');
  perform pg_temp.refused(format('select tci.reverse_broker_payment(%L, ''again'')', v_pay), 'P0001', 'broker_reversed');
  perform tci.record_broker_payment(c_broker, 'UZS', 100, tci.offer_today(), 'O-2');
  perform tci.reverse_premium_payment((select id from tci.premium_payments where reference = 'IN-1'), 'Returned by the bank');
  perform pg_temp.same('the broker owes it back', (select a.balance from tci.v_broker_accounts a where a.broker_id = c_broker), -100::numeric);
  perform pg_temp.refused('update tci.broker_payments set amount = 1 where true', '42501', '');
  perform pg_temp.same('for accounting', (select array_agg(distinct m.kind order by m.kind) from tci.accounting_movements(current_date - 30, current_date) m
     where m.kind like 'broker%'), array['broker_commission', 'broker_payment']);
  perform pg_temp.same('the claim money went to the bank', (select sum(m.amount) from tci.accounting_movements(current_date - 1, current_date) m
     where m.kind = 'claim_payment' and m.counterparty = 'Zzpb Bank'), 200::numeric);

  -- 7. A renewal takes both along; a submission's broker goes on to its policy.
  v_ren := tci.renew_policy(c_pol, 'PB-2', current_date + 265, current_date + 629);
  perform pg_temp.same('renewed broker', (select array[b.entity_id::text, b.commission_pct::text] from tci.policy_brokers b where b.policy_id = v_ren), array[c_new::text, '5.000']);
  perform pg_temp.same('renewed bank, its buyer only', (select array[y.entity_id, b.entity_id] from tci.policy_payees y
     join tci.policy_payee_buyers b on b.payee_id = y.id where y.policy_id = v_ren), array[c_bank2, c_other]);
  perform pg_temp.act(c_sales);
  v_req := (tci.create_insurance_request(c_holder, 'UZS', null, jsonb_build_array(jsonb_build_object('entity_id', c_buyer, 'requested_amount', 10, 'requested_payment_terms_days', 30)))).id;
  perform tci.set_broker(null, v_req, c_broker, 7);
  perform tci.set_broker(null, v_req, c_new, 8);
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('one broker on the submission', (select array_agg(b.entity_id) from tci.policy_brokers b where b.insurance_request_id = v_req and b.replaced_at is null), array[c_new]);
  perform tci.begin_trusted_call();
  insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
    insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by)
  select '99999999-0000-4000-8000-0000000138b3', entity_id, 'PB-3', product_structure, declaration_frequency, 'draft', inception_date, expiry_date, currency_code,
    insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by
    from tci.policies where id = c_pol;
  update tci.insurance_requests set bound_policy_id = '99999999-0000-4000-8000-0000000138b3' where id = v_req;
  perform pg_temp.same('bound with its broker', (select b.entity_id from tci.policy_brokers b where b.policy_id = '99999999-0000-4000-8000-0000000138b3'), c_new);
  perform pg_temp.act(c_sales);
  perform pg_temp.same('told in the registry', (select array[x.is_broker, x.is_beneficiary] from tci.v_entity_roles x where x.entity_id = c_bank2), array[false, true]);

  raise notice 'payees_and_brokers: OK — paid to the bank, past it with a reason, commission earned, paid and taken back, carried on';
end $$;
rollback;
