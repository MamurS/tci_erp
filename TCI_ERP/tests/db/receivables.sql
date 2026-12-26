-- Tests for migration 0124: settling the premium with the policyholders.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/receivables.sql
--
-- One transaction, rolled back. All in UZS. A policy with a minimum premium of
-- 1 200 (12 bills of 100, the first ten past due), rate 1 %; turnover of
-- 200 000 covered = 2 000 earned, corrected to 150 000 = 1 500.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000124a1', 'rc-comm@t'),
  ('99999999-0000-4000-8000-0000000124a2', 'rc-sales@t'),
  ('99999999-0000-4000-8000-0000000124a3', 'rc-client@t'),
  ('99999999-0000-4000-8000-0000000124a4', 'rc-other@t'),
  ('99999999-0000-4000-8000-0000000124a5', 'rc-admin@t'),
  ('99999999-0000-4000-8000-0000000124a6', 'rc-credit@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000124a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000124a2', 'sales'),
  ('99999999-0000-4000-8000-0000000124a3', 'client'),
  ('99999999-0000-4000-8000-0000000124a4', 'client'),
  ('99999999-0000-4000-8000-0000000124a5', 'admin'),
  ('99999999-0000-4000-8000-0000000124a6', 'credit_underwriter');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'rc-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000124a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000124e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000124a1'
  from (values (0, 'RC Holder'), (1, 'RC Buyer'), (2, 'RC Other Holder')) as t (n, name);
insert into tci.policyholder_users (entity_id, user_id) values
  ('99999999-0000-4000-8000-0000000124e0', '99999999-0000-4000-8000-0000000124a3'),
  ('99999999-0000-4000-8000-0000000124e2', '99999999-0000-4000-8000-0000000124a4');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
select ('99999999-0000-4000-8000-0000000124f' || n)::uuid, '99999999-0000-4000-8000-0000000124e0', 'RC-P' || n, 'whole_turnover', 'draft',
   ((current_date - interval '10 months') - interval '5 days')::date, ((current_date - interval '10 months') - interval '6 days' + interval '1 year')::date,
   'UZS', 90, 0, 1, 1200, 1000000, 30, 60, 90, 'monthly', '99999999-0000-4000-8000-0000000124a1', 10000000
  from (values (1), (2)) as t (n);
select tci.begin_internal_call();
update tci.policies set status = 'active' where policy_number like 'RC-P%';
select set_config('tci.internal_call', '', true);

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '99999999-0000-4000-8000-0000000124a' || p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_fragment text) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state and position(p_fragment in v_msg) > 0 then return; end if;
    raise exception 'receivables: % refused with % (%) instead of % %', p_sql, v_state, v_msg, p_state, p_fragment;
  end;
  raise exception 'receivables: NOT refused: %', p_sql;
end $$;
create function pg_temp.same(p_what text, p_is anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_is is distinct from p_want then raise exception 'receivables: % is %, expected %', p_what, p_is, p_want; end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text), pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_h  constant uuid := '99999999-0000-4000-8000-0000000124e0';
  c_p  constant uuid := '99999999-0000-4000-8000-0000000124f1';
  c_p2 constant uuid := '99999999-0000-4000-8000-0000000124f2';
  c_today constant date := tci.offer_today();
  v_d uuid; v_d2 uuid; v_i uuid; v_s uuid; v_s2 uuid; v_f jsonb; v_pay uuid; v_start date;
begin
  -- the bills by age
  perform pg_temp.act('1');
  perform pg_temp.same('bills', (select count(*)::int from tci.v_premium_receivables where policy_id = c_p), 12);
  perform pg_temp.same('overdue', (select sum(outstanding) from tci.v_premium_receivables where policy_id = c_p and days_overdue > 0), 1000.00);
  perform pg_temp.same('older than 90', (select sum(outstanding) from tci.v_premium_receivables where policy_id = c_p and bucket = 'older'), 700.00);
  perform tci.record_premium_payment(c_p, 1200, c_today - 2, 'UZS', 'PO-1');
  perform pg_temp.same('paid', (select count(*)::int from tci.v_premium_receivables where policy_id = c_p), 0);
  perform pg_temp.refused(format('select tci.record_premium_payment(%L, 1, current_date)', c_p), 'P0001', 'payment_exceeds_outstanding');
  perform pg_temp.refused(format('select tci.bill_additional_premium(%L, ''X'', current_date)', c_p), 'P0001', 'additional_nothing');

  -- premium above the minimum: 2 000 earned, 1 200 billed
  perform set_config('role', 'postgres', true);
  v_start := date_trunc('month', c_today - interval '2 months')::date;
  insert into tci.declarations (policy_id, period_start, period_end, status, currency_code)
  values (c_p, v_start, (v_start + interval '1 month' - interval '1 day')::date, 'draft', 'UZS') returning id into v_d;
  insert into tci.declaration_lines (declaration_id, entity_id, insurable_turnover) values (v_d, '99999999-0000-4000-8000-0000000124e1', 200000);
  perform pg_temp.act('1');
  perform tci.submit_declaration(v_d);
  perform tci.accept_declaration(v_d);
  perform pg_temp.same('to bill', (select unbilled from tci.v_additional_premium where policy_id = c_p), 800.00);
  perform tci.refresh_receivable_tasks();
  perform pg_temp.same('task to bill', (select count(*)::int from tci.tasks where task_type = 'additional_premium_due' and object_id = c_p and status = 'open'), 1);
  perform pg_temp.refused(format('select tci.bill_additional_premium(%L, ''X'', current_date - 3)', c_p), 'P0001', 'additional_due');
  perform tci.bill_additional_premium(c_p, 'RC-INV-1', c_today + 10);
  perform pg_temp.same('billed', (select count(*)::int from tci.v_additional_premium where policy_id = c_p), 0);
  perform pg_temp.same('task answered', (select count(*)::int from tci.tasks where task_type = 'additional_premium_due' and object_id = c_p and status = 'open'), 0);
  select instalment_id into v_i from tci.v_premium_receivables where policy_id = c_p and origin = 'additional';
  perform pg_temp.same('its amount', (select amount from tci.v_premium_instalments where id = v_i), 800.00);
  perform pg_temp.same('additional bill', v_i is not null, true);
  perform pg_temp.refused(format('select tci.cancel_premium_instalment(%L, ''x'')', v_i), 'P0001', 'instalment_still_owed');

  -- the correction replaces the premium of the period, it does not add to it
  v_d2 := (tci.correct_declaration(v_d, null) ->> 'declaration_id')::uuid;
  perform set_config('role', 'postgres', true);
  update tci.declaration_lines set insurable_turnover = 150000 where declaration_id = v_d2;
  perform pg_temp.act('1');
  perform tci.submit_declaration(v_d2);
  perform tci.accept_declaration(v_d2);
  perform pg_temp.same('earned once', (select earned_premium from tci.v_policy_premium where policy_id = c_p), 1500.00);
  perform pg_temp.same('written once', tci.policy_premium_written(c_p, current_date), 1500.00);
  -- 2 000 billed for 1 500: the additional bill is cancelled and billed again
  perform tci.cancel_premium_instalment(v_i, 'The turnover was corrected');
  perform pg_temp.same('to bill again', (select unbilled from tci.v_additional_premium where policy_id = c_p), 300.00);
  perform tci.bill_additional_premium(c_p, 'RC-INV-2', c_today + 10);

  -- a higher minimum premium does not charge the additional 300 twice
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  update tci.policies set minimum_premium = 1700 where id = c_p;
  perform tci.adjust_premium_schedule(c_p, 500, current_date);
  perform pg_temp.same('billed after a higher minimum', (select instalments_total from tci.v_policy_premium where policy_id = c_p), 1700.00);
  update tci.policies set minimum_premium = 1900 where id = c_p;
  perform tci.adjust_premium_schedule(c_p, 200, current_date);
  perform pg_temp.same('and after the next one', (select instalments_total from tci.v_policy_premium where policy_id = c_p), 1900.00);

  -- the statement: billed by the invoice or the due date, the earlier
  perform pg_temp.act('1');
  v_f := tci.premium_statement_preview(c_h, 'UZS', c_today - 1000, c_today);
  perform pg_temp.same('debit', (v_f ->> 'debit')::numeric, 2300.00);      -- 2 × 10 bills past due + 300 invoiced
  perform pg_temp.same('credit', (v_f ->> 'credit')::numeric, 1200.00);
  perform pg_temp.same('closing', (v_f ->> 'closing')::numeric, 1100.00);
  v_f := tci.premium_statement_preview(c_h, 'UZS', c_today - 1, c_today);
  perform pg_temp.same('opening', (v_f ->> 'opening')::numeric, 800.00);   -- 2 000 billed, 1 200 paid two days ago
  perform pg_temp.refused(format('select tci.issue_premium_statement(%L, ''UZS'', current_date, current_date + 3)', c_h), 'P0001', 'statement_period');
  perform pg_temp.refused(format('select tci.issue_premium_statement(%L, ''USD'', current_date - 9, current_date - 1)', c_h), 'P0001', 'statement_empty');
  v_s := tci.issue_premium_statement(c_h, 'UZS', c_today - 1000, c_today, 'Please confirm');
  perform pg_temp.refused(format('select tci.issue_premium_statement(%L, ''UZS'', current_date - 9, current_date - 1)', c_h), 'P0001', 'statement_waiting');
  perform pg_temp.refused(format('update tci.premium_statements set note = ''x'' where id = %L', v_s), '42501', 'permission denied');

  -- the policyholder reads their own and answers once
  perform pg_temp.act('4');
  perform pg_temp.same('another policyholder', (select count(*)::int from tci.v_client_premium_statements), 0);
  perform pg_temp.refused(format('select tci.client_answer_premium_statement(%L, true)', v_s), 'P0002', 'statement_not_found');
  perform pg_temp.act('3');
  perform pg_temp.same('own statement', (select closing_balance from tci.v_client_premium_statements where id = v_s), 1100.00);
  perform pg_temp.same('no base table', (select count(*)::int from tci.premium_statements), 0);
  perform pg_temp.same('the notice', (select count(*)::int from tci.client_notices() where kind = 'premium_statement' and object_id = v_s), 1);
  perform pg_temp.refused(format('select tci.client_answer_premium_statement(%L, false, 900)', v_s), 'P0001', 'statement_comment');
  perform tci.client_answer_premium_statement(v_s, false, 900, 'PO-2 of 200 is missing');
  perform pg_temp.refused(format('select tci.client_answer_premium_statement(%L, true)', v_s), 'P0001', 'statement_answered');
  perform pg_temp.refused(format('select tci.record_premium_statement_answer(%L, true)', v_s), '42501', '');

  perform pg_temp.act('1');
  perform pg_temp.same('dispute task', (select count(*)::int from tci.tasks where task_type = 'premium_statement_disputed' and object_id = v_s and status = 'open'), 1);
  perform tci.cancel_premium_statement(v_s, 'The payment is found');
  perform pg_temp.same('dispute closed', (select count(*)::int from tci.tasks where object_id = v_s and status = 'open'), 0);
  v_s2 := tci.issue_premium_statement(c_h, 'UZS', c_today - 1000, c_today);
  perform pg_temp.act('3');
  perform pg_temp.same('a cancelled one is gone', (select count(*)::int from tci.v_client_premium_statements), 1);
  perform tci.client_answer_premium_statement(v_s2, true);
  perform pg_temp.act('1');
  perform pg_temp.refused(format('select tci.cancel_premium_statement(%L, ''x'')', v_s2), 'P0001', 'statement_answered');
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused(format('update tci.premium_statements set closing_balance = 1 where id = %L', v_s2), '42501', 'premium_rows_final');

  -- a promise not kept comes back as work, a new contact answers it
  perform pg_temp.act('2');
  perform pg_temp.refused(format('select tci.record_premium_followup(%L, ''call'', ''x'', current_date - 2)', c_h), 'P0001', 'followup_dates');
  perform pg_temp.refused(format('select tci.record_premium_followup(%L, ''call'', '' '')', c_h), 'P0001', 'followup_note');
  perform tci.record_premium_followup(c_h, 'call', 'Will pay', c_today + 3);
  perform tci.refresh_receivable_tasks();
  perform pg_temp.same('promise still open', (select count(*)::int from tci.v_broken_promises where entity_id = c_h), 0);
  perform set_config('role', 'postgres', true);
  insert into tci.premium_followups (entity_id, channel, contacted_on, note, promised_on, recorded_as)
  values (c_h, 'call', c_today - 9, 'Will pay by the weekend', c_today - 3, 'sales');
  perform pg_temp.act('2');
  perform tci.refresh_receivable_tasks();
  perform pg_temp.same('promise broken', (select target_role::text from tci.tasks where task_type = 'premium_promise_broken' and object_id = c_h and status = 'open'), 'sales');
  perform tci.record_premium_followup(c_h, 'letter', 'A formal reminder was sent');
  perform pg_temp.same('promise answered', (select count(*)::int from tci.tasks where task_type = 'premium_promise_broken' and object_id = c_h and status = 'open'), 0);

  -- an annulled policy bills nothing; what was paid goes back
  perform pg_temp.act('1');
  perform tci.record_premium_payment(c_p2, 250, c_today - 5, 'UZS', 'PO-9');
  perform pg_temp.refused(format('select tci.record_premium_refund(%L, 10, current_date, ''R'')', c_p2), 'P0001', 'refund_amount');
  perform tci.change_policy_status(c_p2, 'annulled', 'Void');
  perform set_config('tci.internal_call', '', true);
  perform pg_temp.same('nothing owed', (select count(*)::int from tci.v_premium_receivables where policy_id = c_p2), 0);
  perform pg_temp.same('to return', (select credit from tci.v_premium_to_return where policy_id = c_p2), 250.00);
  perform pg_temp.refused(format('select tci.record_premium_refund(%L, 251, current_date, ''R'')', c_p2), 'P0001', 'refund_amount');
  perform tci.record_premium_refund(c_p2, 250, c_today, 'PO-77');
  perform pg_temp.same('returned', (select count(*)::int from tci.v_premium_to_return where policy_id = c_p2), 0);
  select id into v_pay from tci.premium_payments where policy_id = c_p2 and kind = 'refund';
  perform pg_temp.refused(format('select tci.reverse_premium_payment(%L, ''x'')', v_pay), 'P0001', 'payment_is_reversal');
  -- both sides of it are in the ledger, and it closes at what the first policy owes
  perform pg_temp.same('ledger after the refund',
    (tci.premium_statement_preview(c_h, 'UZS', c_today - 1000, c_today) ->> 'closing')::numeric, 100.00);

  -- who may not
  perform pg_temp.act('2');
  perform pg_temp.refused(format('select tci.issue_premium_statement(%L, ''UZS'', current_date - 9, current_date)', c_h), '42501', '');
  perform pg_temp.refused(format('select tci.bill_additional_premium(%L, ''X'', current_date)', c_p), '42501', '');
  perform pg_temp.act('5');
  perform pg_temp.same('admin reads', (select count(*)::int from tci.premium_statements where entity_id = c_h), 2);
  perform pg_temp.refused(format('select tci.record_premium_followup(%L, ''call'', ''x'')', c_h), '42501', '');
  perform pg_temp.act('6');
  perform pg_temp.same('credit underwriting reads no journal', (select count(*)::int from tci.premium_followups), 0);
  perform set_config('role', 'postgres', true);
  raise notice 'receivables: OK — bills by age, additional premium, corrections counted once, refunds, statements, promises, roles';
end $$;
rollback;
