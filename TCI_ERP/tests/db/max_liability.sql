-- Tests for migration 0106: the maximum liability as a multiple of the
-- minimum premium caps the claim payment.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/max_liability.sql
--
-- One transaction, rolled back.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values ('99999999-0000-4000-8000-0000000106a1', 'ml-claims@t');
insert into tci.user_roles (user_id, role) values ('99999999-0000-4000-8000-0000000106a1', 'claims');
insert into tci.user_profiles (user_id, full_name, must_change_password)
values ('99999999-0000-4000-8000-0000000106a1', 'ML Claims', false)
on conflict (user_id) do update set must_change_password = false;
select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000106a1"}', true);

insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000106e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000106a1'
  from (values (1, 'ML Holder'), (2, 'ML Buyer')) t (n, name);
-- f1: 5 × 2 000 = 10 000; f2: the amount wins; f3: no minimum to count from.
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by,
  max_liability_amount, max_liability_premium_multiple)
select ('99999999-0000-4000-8000-0000000106f' || n)::uuid, '99999999-0000-4000-8000-0000000106e1', 'ML-P' || n,
       'whole_turnover', 'draft', current_date - 100, current_date + 264, 'UZS', 90, 0, 0.2, minimum, 50000, 30, 60, 90,
       'monthly', '99999999-0000-4000-8000-0000000106a1', amount, 5
  from (values (1, 2000, null), (2, 2000, 7000), (3, 0, null)) t (n, minimum, amount);
update tci.policies set status = 'active' where policy_number like 'ML-P%';

select tci.begin_trusted_call();
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at)
select ('99999999-0000-4000-8000-0000000106d' || n)::uuid, 'CL-ML-' || n, ('99999999-0000-4000-8000-0000000106f' || n)::uuid,
       '99999999-0000-4000-8000-0000000106e2', 'UZS', 'submitted', 'insolvency', now()
  from generate_series(1, 3) n;
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code)
select ('99999999-0000-4000-8000-0000000106d' || n)::uuid, 'ML-' || n, current_date - 50, current_date - 50, current_date - 20, 20000, 'UZS'
  from generate_series(1, 3) n;

do $$
declare
  v_expected numeric[] := array[10000, 7000, 18000];  -- 20 000 × 90 % = 18 000 before the cap
  v_cap      numeric[] := array[10000, 7000, null];
  v_claim    uuid;
  v_json     jsonb;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('tci.internal_call', '', true);
  for n in 1..3 loop
    v_claim := ('99999999-0000-4000-8000-0000000106d' || n)::uuid;
    perform tci.verify_claim_coverage(v_claim);
    v_json := tci.calculate_indemnity(v_claim);
    if (v_json ->> 'payable')::numeric is distinct from v_expected[n] then
      raise exception 'max_liability: policy % pays %, expected %', n, v_json ->> 'payable', v_expected[n];
    end if;
    if (select max_liability_amount from tci.v_claims where id = v_claim) is distinct from v_cap[n]
       or (select max_liability_amount from tci.v_policy_liability
            where policy_id = ('99999999-0000-4000-8000-0000000106f' || n)::uuid) is distinct from v_cap[n] then
      raise exception 'max_liability: the screens of policy % show another cap', n;
    end if;
  end loop;
  raise notice 'max_liability: OK — a multiple of the minimum premium caps the payment, an amount wins, no minimum means no cap';
end $$;
rollback;
