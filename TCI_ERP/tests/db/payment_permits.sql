-- Tests for migrations 0148-0149: money on the account of a policyholder under
-- sanctions needs both directors; the access log keeps three years.
--   psql -v ON_ERROR_STOP=1 -f tests/db/payment_permits.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000148a1', 'pp-comm@t'), ('99999999-0000-4000-8000-0000000148a2', 'pp-claims@t'), ('99999999-0000-4000-8000-0000000148a3', 'pp-gen@t'), ('99999999-0000-4000-8000-0000000148a4', 'pp-fin@t'), ('99999999-0000-4000-8000-0000000148a5', 'pp-both@t'), ('99999999-0000-4000-8000-0000000148a6', 'pp-client@t'), ('99999999-0000-4000-8000-0000000148a7', 'pp-admin@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000148a1', 'commercial_underwriter'), ('99999999-0000-4000-8000-0000000148a2', 'claims'), ('99999999-0000-4000-8000-0000000148a3', 'general_director'), ('99999999-0000-4000-8000-0000000148a4', 'finance_director'),
  ('99999999-0000-4000-8000-0000000148a5', 'general_director'), ('99999999-0000-4000-8000-0000000148a5', 'finance_director'), ('99999999-0000-4000-8000-0000000148a6', 'client'), ('99999999-0000-4000-8000-0000000148a7', 'admin');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'pp-%@t'
on conflict (user_id) do update set must_change_password = false, full_name = excluded.full_name;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000148a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000148e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000148a1' from (values (1, 'Zzpp Holder'), (2, 'Zzpp Buyer'), (3, 'Zzpp Bank')) v(n, name);
insert into tci.policyholder_users (user_id, entity_id) values ('99999999-0000-4000-8000-0000000148a6', '99999999-0000-4000-8000-0000000148e1');
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by)
select ('99999999-0000-4000-8000-0000000148b' || n)::uuid, '99999999-0000-4000-8000-0000000148e1', 'PP-' || n, 'whole_turnover', 'quarterly', 'draft', current_date - 100, current_date + 264, 'UZS', 90, 0.3, 4000, 0, 5000, 180, 60, 90, 1000000, '99999999-0000-4000-8000-0000000148a1'
  from generate_series(1, 2) n;
update tci.policies set status = 'active' where id in ('99999999-0000-4000-8000-0000000148b1', '99999999-0000-4000-8000-0000000148b2');
insert into tci.claims (id, claim_number, policy_id, entity_id, cause_of_loss, status, claimed_amount, currency_code, approved_indemnity, filed_at, assessed_at, assessed_by, indemnity_trace, afl_consumed)
values ('99999999-0000-4000-8000-0000000148c1', 'PP-CL-1', '99999999-0000-4000-8000-0000000148b1', '99999999-0000-4000-8000-0000000148e2', 'protracted_default', 'approved', 1000, 'UZS', 900, now(), now(), '99999999-0000-4000-8000-0000000148a2', '{}', 0);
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
    raise exception 'payment_permits: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'payment_permits: % was NOT refused', p_fragment;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'payment_permits: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_comm constant uuid := '99999999-0000-4000-8000-0000000148a1'; c_claims constant uuid := '99999999-0000-4000-8000-0000000148a2'; c_gen constant uuid := '99999999-0000-4000-8000-0000000148a3'; c_fin constant uuid := '99999999-0000-4000-8000-0000000148a4';
  c_both constant uuid := '99999999-0000-4000-8000-0000000148a5'; c_client constant uuid := '99999999-0000-4000-8000-0000000148a6'; c_admin constant uuid := '99999999-0000-4000-8000-0000000148a7';
  c_holder constant uuid := '99999999-0000-4000-8000-0000000148e1'; c_bank constant uuid := '99999999-0000-4000-8000-0000000148e3';
  c_claim constant uuid := '99999999-0000-4000-8000-0000000148c1'; c_pol constant uuid := '99999999-0000-4000-8000-0000000148b1'; c_annulled constant uuid := '99999999-0000-4000-8000-0000000148b2';
  v_id uuid; v jsonb; v_flag uuid;
begin
  -- 1. Not under sanctions: paid as before, and no permit can be asked for.
  perform pg_temp.act(c_claims);
  perform pg_temp.same('clear', tci.payment_clearance(c_claim) ->> 'block', null::text);
  perform tci.pay_claim(c_claim, 100, current_date, 'P-1');
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, null, 100, ''x'')', c_claim), 'P0001', 'permit_not_needed');

  -- 2. An unreviewed match stops it; so does the flag, on every path and
  --    whoever receives the money.
  perform set_config('role', 'postgres', true);
  insert into tci.sanction_flags (scope, entity_id, regime, source, effective_from, set_by) values ('entity', c_holder, 'other', 'test', current_date, c_comm)
  returning id into v_flag;
  perform pg_temp.act(c_comm);
  perform tci.add_policy_payee(c_pol, c_bank, null, 'A-1', current_date - 50);
  perform pg_temp.act(c_claims);
  perform pg_temp.same('company', tci.payment_clearance(c_claim) ->> 'block', 'company');
  perform pg_temp.refused(format('select tci.pay_claim(%L, 100, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');
  perform pg_temp.refused(format('select tci.record_claim_payment(%L, 100, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');

  -- 3. Asking: the claims desk, with a reason, within what is owed, once.
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, null, 100, ''x'')', c_claim), '42501', '');
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, %L, 100, ''x'')', c_claim, c_pol), 'P0001', 'permit_target');
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, null, 100, '' '')', c_claim), 'P0001', 'permit_reason');
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, null, 801, ''x'')', c_claim), 'P0001', 'permit_amount');
  v_id := tci.request_payment_permit(c_claim, null, 300, 'The regime exempts insurance indemnities.');
  perform pg_temp.refused(format('select tci.request_payment_permit(%L, null, 100, ''x'')', c_claim), 'P0001', 'permit_open');
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, ''x'')', v_id), '42501', '');
  perform pg_temp.refused(format('update tci.payment_permits set status = ''approved'' where id = %L', v_id), '42501', '');
  perform pg_temp.refused(format('insert into tci.payment_permit_answers (permit_id, role, user_id, allowed, reason) values (%L, ''general_director'', %L, true, ''x'')', v_id, c_gen), '42501', '');

  -- 4. Admin and the client have no say; one director is not enough.
  perform pg_temp.act(c_admin);
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, ''x'')', v_id), '42501', '');
  perform pg_temp.act(c_client);
  perform pg_temp.refused('select * from tci.payment_permit_list()', '42501', '');
  perform pg_temp.same('client sees no permits', (select count(*)::int from tci.payment_permits), 0);
  perform pg_temp.act(c_gen);
  perform pg_temp.same('the director''s task', (select count(*)::int from tci.tasks where task_type = 'payment_permit_general' and object_id = v_id and status = 'open'), 1);
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, '''')', v_id), 'P0001', 'permit_reason');
  perform pg_temp.same('one of two', tci.answer_payment_permit(v_id, true, 'Lawful, see the opinion.'), 'requested');
  perform pg_temp.same('done', (select status::text from tci.tasks where task_type = 'payment_permit_general' and object_id = v_id), 'done');
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, ''again'')', v_id), 'P0001', 'permit_answered');
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 300, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');
  perform pg_temp.act(c_fin);
  perform pg_temp.same('both', tci.answer_payment_permit(v_id, true, 'Funds are available.'), 'approved');

  -- 5. That amount, once.
  perform pg_temp.act(c_claims);
  perform pg_temp.same('told', (select count(*)::int from tci.tasks where task_type = 'payment_permit_answered' and object_id = v_id and status = 'open'), 1);
  perform tci.complete_task((select id from tci.tasks where task_type = 'payment_permit_answered' and object_id = v_id));
  perform pg_temp.refused(format('select tci.pay_claim(%L, 299, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');
  perform tci.pay_claim(c_claim, 300, current_date, 'P-2');
  perform pg_temp.same('used', (select status from tci.payment_permits where id = v_id), 'used');
  perform pg_temp.refused(format('select tci.pay_claim(%L, 300, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');
  select x into v from tci.payment_permit_list(c_claim) x;
  perform pg_temp.same('both answers are read', jsonb_array_length(v -> 'answers'), 2);
  perform pg_temp.same('with the flag', jsonb_array_length(v -> 'flags'), 1);

  -- 6. One person in both roles is one person. A refusal ends it for both.
  v_id := tci.request_payment_permit(c_claim, null, 500, 'The rest.');
  perform pg_temp.act(c_both);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', c_both, 'role', 'authenticated', 'aal', 'aal2', 'session_id', '99999999-0000-4000-8000-0000000148d1')::text, true);
  perform set_config('role', 'postgres', true);
  insert into auth.sessions (id, user_id) values ('99999999-0000-4000-8000-0000000148d1', c_both);
  perform set_config('role', 'authenticated', true);
  perform tci.set_acting_role('general_director');
  perform tci.answer_payment_permit(v_id, true, 'As general director.');
  perform tci.set_acting_role('finance_director');
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, ''As finance director.'')', v_id), '42501', 'permit_two_people');
  perform pg_temp.act(c_fin);
  perform pg_temp.same('refused', tci.answer_payment_permit(v_id, false, 'No licence.'), 'refused');
  perform pg_temp.same('nobody is asked any more', (select count(*)::int from tci.tasks where task_type in ('payment_permit_general', 'payment_permit_finance') and object_id = v_id and status = 'open'), 0);
  perform pg_temp.act(c_gen);
  perform pg_temp.refused(format('select tci.answer_payment_permit(%L, true, ''x'')', v_id), 'P0001', 'permit_closed');
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 500, current_date, ''P'')', c_claim), 'P0001', 'payment_permit_required');

  -- 7. Taken back by the desk that asked; a sanctioned bank stays refused
  --    even with a permit.
  v_id := tci.request_payment_permit(c_claim, null, 200, 'Again.');
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.cancel_payment_permit(%L)', v_id), '42501', '');
  perform pg_temp.act(c_claims);
  perform tci.cancel_payment_permit(v_id);
  v_id := tci.request_payment_permit(c_claim, null, 200, 'Again.');
  perform pg_temp.act(c_gen); perform tci.answer_payment_permit(v_id, true, 'ok');
  perform pg_temp.act(c_fin); perform tci.answer_payment_permit(v_id, true, 'ok');
  perform set_config('role', 'postgres', true);
  insert into tci.sanction_flags (scope, entity_id, regime, source, effective_from, set_by) values ('entity', c_bank, 'other', 'test', current_date, c_comm);
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.pay_claim(%L, 200, current_date, ''P'')', c_claim), 'P0001', 'party_sanctioned');
  perform pg_temp.same('a refused payment uses nothing', (select status from tci.payment_permits where id = v_id), 'approved');

  -- 8. A premium refund is money too: asked for by commercial underwriting.
  perform pg_temp.act(c_comm);
  perform tci.record_premium_payment(c_annulled, 1000, current_date - 5, null, 'IN-1');
  perform tci.change_policy_status(c_annulled, 'annulled', 'test');
  perform pg_temp.refused(format('select tci.record_premium_refund(%L, 1000, current_date, ''R-1'')', c_annulled), 'P0001', 'payment_permit_required');
  perform pg_temp.refused(format('select tci.request_payment_permit(null, %L, 1001, ''x'')', c_annulled), 'P0001', 'permit_amount');
  v_id := tci.request_payment_permit(null, c_annulled, 1000, 'The policy is void.');
  perform pg_temp.act(c_gen); perform tci.answer_payment_permit(v_id, true, 'ok');
  perform pg_temp.act(c_fin); perform tci.answer_payment_permit(v_id, true, 'ok');
  perform pg_temp.act(c_comm);
  perform pg_temp.same('refunded', tci.record_premium_refund(c_annulled, 1000, current_date, 'R-1'), 0::numeric);
  perform pg_temp.same('used by the refund', (select status from tci.payment_permits where id = v_id), 'used');

  -- 9. The flag lifted: paid as before.
  perform set_config('role', 'postgres', true);
  update tci.sanction_flags set lifted_at = now(), lifted_by = c_comm, lift_reason = 'test' where entity_id in (c_holder, c_bank);
  perform pg_temp.act(c_claims);
  perform tci.pay_claim(c_claim, 50, current_date, 'P-9');

  -- 10. The access log forgets what is older than three years, nothing else.
  perform set_config('role', 'postgres', true);
  insert into tci.access_log (at, user_id, action, object_type, demo) values (now() - interval '3 years 1 day', c_gen, 'export', 'list', false),
    (now() - interval '2 years 360 days', c_gen, 'export', 'list', false);
  perform pg_temp.act(c_gen);
  perform tci.record_access('export', 'list', null, 'x.csv');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('two are left', (select count(*)::int from tci.access_log where user_id = c_gen), 2);
end $$;

do $$ begin raise notice 'payment_permits: OK — both directors, one payment, one amount; the log keeps three years'; end $$;
rollback;
