-- Tests for migration 0113: technical accounts with the reinsurers, their
-- payments and reminders, by hand-checked figures (all in UZS, rate 1).
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/reinsurance_accounts.sql
--
-- One transaction, rolled back.
--
--   quota share 40 %, 25 % commission; excess 50 000 xs 50 000 and
--   100 000 xs 100 000, deposits 1 000 and 100; premium 12 000; a claim of
--   200 000: 100 000 paid, then 50 000 more, then 10 000 recovered

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000113a1', 'ra-comm@t'),
  ('99999999-0000-4000-8000-0000000113a2', 'ra-sales@t'),
  ('99999999-0000-4000-8000-0000000113a3', 'ra-client@t'),
  ('99999999-0000-4000-8000-0000000113a4', 'ra-credit@t'),
  ('99999999-0000-4000-8000-0000000113a5', 'ra-admin@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000113a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000113a2', 'sales'),
  ('99999999-0000-4000-8000-0000000113a3', 'client'),
  ('99999999-0000-4000-8000-0000000113a4', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000113a5', 'admin');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'ra-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000113a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000113e' || n)::uuid, name, cc, '99999999-0000-4000-8000-0000000113a1'
  from (values (0, 'RA Holder', 'UZ'), (1, 'RA Buyer Small', 'KZ'), (2, 'RA Buyer Large', 'KZ'), (3, 'RA Buyer Excluded', 'DE'),
               (7, 'RA Reinsurer One', 'CH'), (8, 'RA Reinsurer Two', 'FR'), (9, 'RA Reinsurer Blocked', 'GB')) as t (n, name, cc);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000113f1', '99999999-0000-4000-8000-0000000113e0', 'RA-P1', 'whole_turnover', 'draft',
   current_date - 60, current_date + 304, 'UZS', 90, 0, 0.2, 12000, 0, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000113a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000113f1';

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select ('99999999-0000-4000-8000-0000000113c' || n)::uuid, '99999999-0000-4000-8000-0000000113f1',
       ('99999999-0000-4000-8000-0000000113e' || n)::uuid, amount, 'UZS', 'decided', '99999999-0000-4000-8000-0000000113a2', now()
  from (values (1, 100000), (2, 500000), (3, 100000)) as t (n, amount);
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions (request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, released_at, release_kind, payment_terms_days)
select r.id, 'approved', r.requested_amount, 'UZS', current_date - 50, current_date + 200,
       '99999999-0000-4000-8000-0000000113a4', now() - interval '50 days', now() - interval '50 days', 'immediate', 60
  from tci.credit_limit_requests r where r.policy_id = '99999999-0000-4000-8000-0000000113f1';

-- One claim: 200 000 approved, 150 000 of it paid nowhere yet; 0 recovered.
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at, approved_indemnity, indemnity_trace, afl_consumed)
values ('99999999-0000-4000-8000-0000000113d1', 'CL-RA-1', '99999999-0000-4000-8000-0000000113f1',
        '99999999-0000-4000-8000-0000000113e2', 'UZS', 'approved', 'insolvency', now(), 200000, '{}', 0);
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code) values
  ('99999999-0000-4000-8000-0000000113d1', 'RI-1', current_date - 40, current_date - 40, current_date - 10, 222222, 'UZS');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "99999999-0000-4000-8000-0000000113%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_like text, p_what text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'accounts: % was accepted', p_what;
exception when others then
  if sqlstate <> p_state or sqlerrm not like p_like || '%' then
    raise exception 'accounts: % answered % %', p_what, sqlstate, sqlerrm;
  end if;
end $$;
create function pg_temp.is(p_got numeric, p_want numeric, p_what text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'accounts: % is %, expected %', p_what, p_got, p_want;
  end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text, text), pg_temp.is(numeric, numeric, text) to authenticated;

insert into tci.claim_payments (claim_id, amount, currency_code, paid_at, reference, created_by) values
  ('99999999-0000-4000-8000-0000000113d1', 100000, 'UZS', current_date - 20, 'PAY-1', '99999999-0000-4000-8000-0000000113a1');

do $$
declare
  e constant text := '99999999-0000-4000-8000-0000000113e';
  panel constant jsonb := jsonb_build_array(
    jsonb_build_object('entity_id', e || '7', 'share_pct', 60, 'is_lead', true),
    jsonb_build_object('entity_id', e || '8', 'share_pct', 40));
  v_qs uuid; v_xl uuid; v_1 uuid; v_2 uuid; v_x uuid; v_p uuid;
  a record; s record; v_n int;
begin
  perform pg_temp.act('a1');
  v_qs := (tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RA Quota', 'kind', 'quota_share', 'currency_code', 'UZS',
    'period_from', current_date - 100, 'period_to', current_date + 60, 'cession_pct', 40, 'max_buyer_liability', 200000,
    'commission_pct', 25), panel)).id;
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date - 15, current_date + 30)', v_qs),
    'P0001', 'account_treaty', 'an account on a draft');
  perform tci.activate_reinsurance_treaty(v_qs, 'Slip A');
  v_xl := (tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RA Excess', 'kind', 'excess_of_loss', 'currency_code', 'UZS',
    'period_from', current_date - 100, 'period_to', current_date + 264), panel,
    '[{"retention": 50000, "layer_limit": 50000, "reinstatements": 1, "deposit_premium": 1000, "rate_pct": 2},
      {"retention": 100000, "layer_limit": 100000, "deposit_premium": 100, "rate_pct": 5}]')).id;
  perform tci.activate_reinsurance_treaty(v_xl, 'Slip B');

  -- Who and what is refused.
  perform pg_temp.act('a4');
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date - 15, current_date + 30)', v_qs), '42501', '', 'credit issuing');
  perform pg_temp.act('a5');
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date - 15, current_date + 30)', v_qs), '42501', '', 'admin issuing');
  perform pg_temp.act('a1');
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date, current_date + 30)', v_qs), 'P0001', 'account_period', 'a period not over');
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date - 15, current_date - 1)', v_qs), 'P0001', 'account_due', 'a past due day');
  perform pg_temp.refused(format('select tci.issue_reinsurance_account(%L, current_date - 15, current_date, ''[{"amount": 5}]'')', v_qs), 'P0001', 'account_other', 'an unnamed item');
  perform pg_temp.refused(format('insert into tci.reinsurance_accounts (treaty_id, period_from, period_to, currency_code, due_on)
    values (%L, current_date, current_date, ''UZS'', current_date)', v_qs), '42501', '', 'a direct insert');

  -- The first account: 4 800 - 1 200 - 40 % of the 100 000 paid.
  v_1 := tci.issue_reinsurance_account(v_qs, current_date - 15, current_date, '[]', 'First');
  select * into a from tci.v_reinsurance_accounts where id = v_1;
  perform pg_temp.is(a.premium, 4800, 'premium');
  perform pg_temp.is(a.commission, 1200, 'commission');
  perform pg_temp.is(a.claims_paid, 40000, 'claims paid');
  perform pg_temp.is(a.balance, -36400, 'the balance');
  if a.state <> 'open' or a.period_from <> current_date - 100 or not a.may_cancel then
    raise exception 'accounts: the first account is %', to_jsonb(a) - 'bordereaux'; end if;
  if jsonb_array_length(a.bordereaux -> 'risks') <> 3 or a.bordereaux #>> '{losses,0,claim_number}' is distinct from 'CL-RA-1' then
    raise exception 'accounts: the bordereaux are %', a.bordereaux; end if;
  select * into s from tci.v_reinsurance_account_shares where account_id = v_1 and is_lead;
  perform pg_temp.is(s.balance, -21840, 'the leader''s part');

  -- More paid, some recovered: the next account carries the difference only.
  perform set_config('role', 'postgres', true);
  insert into tci.claim_payments (claim_id, amount, currency_code, paid_at, reference, created_by)
  values ('99999999-0000-4000-8000-0000000113d1', 50000, 'UZS', current_date - 10, 'PAY-2', '99999999-0000-4000-8000-0000000113a1');
  insert into tci.recoveries (claim_id, received_at, gross_amount, recovery_costs, insurer_share, policyholder_share,
    insurer_borne, policyholder_borne, currency_code, created_by)
  values ('99999999-0000-4000-8000-0000000113d1', current_date - 8, 10000, 0, 10000, 0, 150000, 0, 'UZS', '99999999-0000-4000-8000-0000000113a1');
  perform pg_temp.act('a1');
  v_2 := tci.issue_reinsurance_account(v_qs, current_date - 1, current_date + 30, '[{"description": "Bank charges", "amount": 500}]');
  select * into a from tci.v_reinsurance_accounts where id = v_2;
  perform pg_temp.is(a.premium, 0, 'premium reported before');
  perform pg_temp.is(a.claims_paid, 20000, 'claims paid since');
  perform pg_temp.is(a.recoveries, 4000, 'recoveries');
  perform pg_temp.is(a.balance, -15500, 'the second balance');
  if a.period_from <> current_date - 14 then raise exception 'accounts: the second starts on %', a.period_from; end if;

  -- The excess: the deposits, and layer one on 84 000 net of the quota share.
  v_x := tci.issue_reinsurance_account(v_xl, current_date - 1, current_date + 30);
  select * into a from tci.v_reinsurance_accounts where id = v_x;
  perform pg_temp.is(a.premium, 1100, 'the deposit');
  perform pg_temp.is(a.claims_paid, 34000, 'the excess pays');

  -- Only the latest account is cancelled, and its lines come back next time.
  perform pg_temp.refused(format('select tci.cancel_reinsurance_account(%L, ''x'')', v_1), 'P0001', 'account_not_cancellable', 'cancelling an earlier account');
  perform pg_temp.refused(format('select tci.cancel_reinsurance_account(%L, '' '')', v_2), 'P0001', 'account_reason_required', 'cancelling silently');
  perform tci.cancel_reinsurance_account(v_2, 'Charges were wrong');
  select sum(case when item = 'claim_paid' then amount end) as c, count(*) filter (where item = 'other') as o into s
    from tci.reinsurance_account_items(v_qs, current_date - 1);
  perform pg_temp.is(s.c, 20000, 'what a cancelled account reported');
  perform pg_temp.is(s.o, 0, 'other items carried over');

  -- Paying: part, too much, all, and a reversal.
  perform tci.refresh_agenda();
  if not exists (select 1 from tci.tasks where task_type = 'reinsurance_payment_due' and object_id = v_1 and status = 'open') then
    raise exception 'accounts: no reminder of the payment'; end if;
  if not exists (select 1 from tci.tasks where task_type = 'reinsurance_treaty_ending' and object_id = v_qs and status = 'open')
     or exists (select 1 from tci.tasks where task_type = 'reinsurance_treaty_ending' and object_id = v_xl) then
    raise exception 'accounts: the reminder of an ending treaty is wrong'; end if;
  perform pg_temp.refused(format('select tci.record_reinsurance_payment(%L, %L, 30000, current_date, ''R1'')', v_1, e || '7'), 'P0001', 'reinsurance_payment_exceeds', 'an overpayment');
  perform pg_temp.refused(format('select tci.record_reinsurance_payment(%L, %L, 10, current_date, '''')', v_1, e || '7'), 'P0001', 'reinsurance_payment_terms', 'a payment without a reference');
  v_p := tci.record_reinsurance_payment(v_1, (e || '7')::uuid, 21840, current_date, 'R1');
  select * into a from tci.v_reinsurance_accounts where id = v_1;
  perform pg_temp.is(a.paid, -21840, 'paid');
  perform pg_temp.is(a.outstanding, -14560, 'outstanding');
  if a.state <> 'part_paid' or a.may_cancel then raise exception 'accounts: a part-paid account is %', a.state; end if;
  perform tci.record_reinsurance_payment(v_1, (e || '8')::uuid, 14560, current_date, 'R2');
  select * into a from tci.v_reinsurance_accounts where id = v_1;
  if a.state <> 'settled' then raise exception 'accounts: a paid account is %', a.state; end if;
  if exists (select 1 from tci.tasks where task_type = 'reinsurance_payment_due' and object_id = v_1 and status = 'open') then
    raise exception 'accounts: the reminder outlived the payment'; end if;
  perform tci.reverse_reinsurance_payment(v_p, 'Sent back by the bank');
  perform pg_temp.refused(format('select tci.reverse_reinsurance_payment(%L, ''x'')', v_p), 'P0001', 'reinsurance_payment_reversed', 'a second reversal');
  select * into a from tci.v_reinsurance_accounts where id = v_1;
  perform pg_temp.is(a.outstanding, -21840, 'outstanding after the reversal');

  -- History is final, for the owner too.
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused(format('update tci.reinsurance_accounts set due_on = current_date + 9 where id = %L', v_1), '42501', 'reinsurance_account_final', 'changing an account');
  perform pg_temp.refused(format('update tci.reinsurance_payments set amount = 1 where id = %L', v_p), '42501', 'reinsurance_account_final', 'changing a payment');

  -- Sales and the client see nothing.
  perform pg_temp.act('a2');
  select (select count(*) from tci.v_reinsurance_accounts) + (select count(*) from tci.v_reinsurance_payments)
       + (select count(*) from tci.v_reinsurance_accounts_due) into v_n;
  if v_n <> 0 then raise exception 'accounts: sales read them'; end if;
  perform pg_temp.act('a3');
  select (select count(*) from tci.v_reinsurance_accounts) + (select count(*) from tci.reinsurance_account_lines) into v_n;
  if v_n <> 0 then raise exception 'accounts: the client reads them'; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'reinsurance_accounts: OK — accounts carry only what earlier ones did not, balances and shares come to the hand-checked figures, only the latest unpaid account is cancelled, payments never exceed what is open and are reversed rather than changed, the reminders open and close by themselves, and other roles see nothing';
end $$;

rollback;
