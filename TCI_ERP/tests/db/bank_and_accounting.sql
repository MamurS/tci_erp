-- Tests for migration 0129: the payer's tax number on a bank statement and the
-- movements of a period for the accounting department.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/bank_and_accounting.sql
--
-- One transaction, rolled back. One policyholder (tax number 301234560) with
-- two policies in UZS of 1 200 each, twelve bills of 100.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000129a1', 'bk-comm@t'),
  ('99999999-0000-4000-8000-0000000129a2', 'bk-sales@t'),
  ('99999999-0000-4000-8000-0000000129a3', 'bk-client@t'),
  ('99999999-0000-4000-8000-0000000129a4', 'bk-other@t'),
  ('99999999-0000-4000-8000-0000000129a5', 'bk-admin@t'),
  ('99999999-0000-4000-8000-0000000129a6', 'bk-credit@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000129a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000129a2', 'sales'),
  ('99999999-0000-4000-8000-0000000129a3', 'client'),
  ('99999999-0000-4000-8000-0000000129a4', 'client'),
  ('99999999-0000-4000-8000-0000000129a5', 'admin'),
  ('99999999-0000-4000-8000-0000000129a6', 'credit_underwriter');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'bk-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000129a1"}', true);
insert into tci.legal_entities (id, name, country_code, registration_number, created_by)
select ('99999999-0000-4000-8000-0000000129e' || n)::uuid, name, 'UZ', '30123456' || n, '99999999-0000-4000-8000-0000000129a1'
  from (values (0, 'BK Holder'), (1, 'BK Buyer'), (2, 'BK Other Holder')) as t (n, name);
insert into tci.policyholder_users (entity_id, user_id) values
  ('99999999-0000-4000-8000-0000000129e0', '99999999-0000-4000-8000-0000000129a3'),
  ('99999999-0000-4000-8000-0000000129e2', '99999999-0000-4000-8000-0000000129a4');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
select ('99999999-0000-4000-8000-0000000129f' || n)::uuid, '99999999-0000-4000-8000-0000000129e0', 'BK-P' || n, 'whole_turnover', 'draft',
   ((current_date - interval '10 months') - interval '5 days')::date, ((current_date - interval '10 months') - interval '6 days' + interval '1 year')::date,
   'UZS', 90, 0, 1, 1200, 1000000, 30, 60, 90, 'monthly', '99999999-0000-4000-8000-0000000129a1', 10000000
  from (values (1), (2)) as t (n);
select tci.begin_internal_call();
update tci.policies set status = 'active' where policy_number like 'BK-P%';
select set_config('tci.internal_call', '', true);

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '99999999-0000-4000-8000-0000000129a' || p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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
    raise exception 'bank_accounting: % refused with % (%) instead of % %', p_sql, v_state, v_msg, p_state, p_fragment;
  end;
  raise exception 'bank_accounting: NOT refused: %', p_sql;
end $$;
create function pg_temp.same(p_what text, p_is anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_is is distinct from p_want then raise exception 'bank_accounting: % is %, expected %', p_what, p_is, p_want; end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text), pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_p  constant uuid := '99999999-0000-4000-8000-0000000129f1';
  c_p2 constant uuid := '99999999-0000-4000-8000-0000000129f2';
  c_today constant date := tci.offer_today();
  v_res jsonb; v_imp uuid; v_pay uuid; v_row record; v_n int;
begin
  perform pg_temp.act('1');
  -- two policies could take it: a person chooses
  v_res := tci.import_bank_statement(null, 'a.txt', jsonb_build_array(jsonb_build_object(
    'value_date', c_today, 'amount', 100, 'currency', 'UZS', 'purpose', 'Оплата', 'reference', '1', 'payer_tax_id', '301234560')));
  perform pg_temp.same('two policies', (select match_reason || ' ' || status from tci.bank_statement_lines
    where import_id = (v_res->>'import_id')::uuid), 'ambiguous unmatched');

  -- the second policy paid in full: the payer names the first
  perform tci.record_premium_payment(c_p2, 1200, c_today, 'UZS', 'PO-2');
  v_res := tci.import_bank_statement(null, 'b.txt', jsonb_build_array(
    jsonb_build_object('value_date', c_today, 'amount', 100, 'currency', 'UZS', 'purpose', 'Премия', 'reference', '2',
                       'payer', 'BK Holder', 'payer_tax_id', 'ИНН 301 234 560', 'payer_account', '20208000900000000001'),
    jsonb_build_object('value_date', c_today, 'amount', 100, 'currency', 'UZS', 'purpose', 'Премия', 'reference', '3', 'payer_tax_id', '999999999'),
    jsonb_build_object('value_date', c_today, 'amount', 100, 'currency', 'USD', 'purpose', 'Премия', 'reference', '4', 'payer_tax_id', '301234560'),
    jsonb_build_object('value_date', c_today, 'amount', 1201, 'currency', 'UZS', 'purpose', 'Премия', 'reference', '5', 'payer_tax_id', '301234560'),
    jsonb_build_object('value_date', c_today, 'amount', 100, 'currency', 'UZS', 'purpose', 'Полис BK-P1', 'reference', '6', 'payer_tax_id', '999999999'),
    jsonb_build_object('value_date', c_today, 'amount', 100, 'currency', 'UZS', 'purpose', 'Премия', 'reference', '7', 'payer_tax_id', '')));
  v_imp := (v_res->>'import_id')::uuid;
  perform pg_temp.same('reasons', (select string_agg(match_reason, ',' order by line_no) from tci.bank_statement_lines where import_id = v_imp),
    'payer,no_reference,no_reference,no_reference,' || (select match_reason from tci.bank_statement_lines where import_id = v_imp and line_no = 5) || ',no_reference');
  select * into v_row from tci.bank_statement_lines where import_id = v_imp and line_no = 1;
  perform pg_temp.same('suggested, never recorded', v_row.status::text, 'suggested');
  perform pg_temp.same('the policy', v_row.match_policy_id, c_p);
  perform pg_temp.same('kept', v_row.payer_account, '20208000900000000001');
  -- the text names the policy: it wins over the payer
  perform pg_temp.same('text first', (select match_policy_id from tci.bank_statement_lines where import_id = v_imp and line_no = 5), c_p);
  perform pg_temp.same('confirmed', (select result from tci.confirm_bank_lines(array[v_row.id])), 'recorded');

  -- an integration does not record what only the payer suggests
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'service_role', true);
  v_res := tci.record_premium_payment_import(jsonb_build_object('payments', jsonb_build_array(jsonb_build_object(
    'external_id', 'BK1', 'value_date', c_today, 'amount', 55, 'currency', 'UZS', 'payer_tax_id', '301234560'))));
  perform pg_temp.same('integration', v_res->'results'->0->>'result', 'queued');

  -- the movements
  perform pg_temp.act('1');
  perform * from tci.invoice_premium_instalment((select id from tci.premium_instalments where policy_id = c_p and sequence = 12), 'BK-INV-12', c_today);
  select id into v_pay from tci.premium_payments where policy_id = c_p2;
  perform * from tci.reverse_premium_payment(v_pay, 'wrong policy');
  select count(*)::int into v_n from tci.accounting_movements(c_today, c_today);
  perform pg_temp.same('rows', v_n, 4);
  perform pg_temp.same('received', (select sum(amount) from tci.accounting_movements(c_today, c_today) where flow = 'received'), 100.00);
  perform pg_temp.same('billed', (select amount || ' ' || document || ' ' || tax_id from tci.accounting_movements(c_today, c_today) where kind = 'premium_bill'),
    '100.00 BK-INV-12 301234560');
  perform pg_temp.same('ids are the same twice', (select count(distinct movement_id)::int from (
    select movement_id from tci.accounting_movements(c_today, c_today) union all
    select movement_id from tci.accounting_movements(c_today - 5, c_today)) x), 4);

  -- the policy is annulled: its bill is taken back on its own row
  perform tci.change_policy_status(c_p, 'annulled', 'test');
  perform pg_temp.same('bill taken back', (select amount from tci.accounting_movements(c_today, c_today) where kind = 'premium_bill_void'), -100.00);
  perform pg_temp.same('and the bill stays', (select amount from tci.accounting_movements(c_today, c_today) where kind = 'premium_bill'), 100.00);

  perform pg_temp.refused('select * from tci.accounting_movements(current_date, current_date - 1)', 'P0001', 'movements_period');
  perform pg_temp.refused('select * from tci.accounting_movements(current_date - 400, current_date)', 'P0001', 'movements_period');
  perform pg_temp.act('2');
  perform pg_temp.refused('select * from tci.accounting_movements(current_date, current_date)', '42501', '');
  perform pg_temp.act('3');
  perform pg_temp.refused('select * from tci.accounting_movements(current_date, current_date)', '42501', '');
  perform pg_temp.act('5');
  perform pg_temp.same('admin reads', (select count(*)::int from tci.accounting_movements(c_today, c_today)), 5);

  raise notice 'bank_and_accounting: OK — the payer''s tax number suggests the one policy that owes, never records; movements keep their ids, corrections are rows of their own; sales and clients refused';
end $$;
rollback;
