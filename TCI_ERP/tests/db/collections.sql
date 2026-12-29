-- Tests for migration 0142: collecting a debt.
--   psql -v ON_ERROR_STOP=1 -f tests/db/collections.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000142a1', 'cl-comm@t'), ('99999999-0000-4000-8000-0000000142a2', 'cl-claims@t'),
  ('99999999-0000-4000-8000-0000000142a4', 'cl-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000142a1', 'commercial_underwriter'), ('99999999-0000-4000-8000-0000000142a2', 'claims'),
  ('99999999-0000-4000-8000-0000000142a4', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'cl-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000142a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000142e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000142a1'
  from (values (1, 'Zzcl Holder'), (2, 'Zzcl Debtor'), (3, 'Zzcl Second Debtor'), (4, 'Zzcl Lawyers')) v(n, name);
insert into tci.policyholder_users (user_id, entity_id) values
  ('99999999-0000-4000-8000-0000000142a4', '99999999-0000-4000-8000-0000000142e1');
insert into tci.fx_rates (rate_date, currency_code, rate_to_uzs, source) values (current_date - 400, 'USD', 10000, 'manual') on conflict do nothing;
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by) values
  ('99999999-0000-4000-8000-0000000142b1', '99999999-0000-4000-8000-0000000142e1', 'CL-1', 'whole_turnover', 'quarterly', 'draft', current_date - 300,
   current_date + 64, 'UZS', 90, 0.3, 4000, 0, 5000, 180, 60, 90, 1000000, '99999999-0000-4000-8000-0000000142a1');
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000142b1';
insert into tci.claims (id, claim_number, policy_id, entity_id, cause_of_loss, status, claimed_amount, currency_code, approved_indemnity, filed_at, assessed_at, assessed_by, indemnity_trace, afl_consumed) values
  ('99999999-0000-4000-8000-0000000142c1', 'CL-CL-1', '99999999-0000-4000-8000-0000000142b1', '99999999-0000-4000-8000-0000000142e2',
   'protracted_default', 'approved', 1000, 'UZS', 900, now(), now(), '99999999-0000-4000-8000-0000000142a2', '{}', 0);
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code) values
  ('99999999-0000-4000-8000-0000000142c1', 'I-1', current_date - 250, current_date - 250, current_date - 200, 1000, 'UZS');
insert into tci.overdue_notifications (id, policy_id, entity_id, first_due_date, overdue_amount, currency_code, reported_by) values
  ('99999999-0000-4000-8000-0000000142d1', '99999999-0000-4000-8000-0000000142b1', '99999999-0000-4000-8000-0000000142e3', current_date - 1040, 500, 'UZS', '99999999-0000-4000-8000-0000000142a2');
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
    raise exception 'collections: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'collections: % was NOT refused', p_fragment;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'collections: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_comm   constant uuid := '99999999-0000-4000-8000-0000000142a1';
  c_claims constant uuid := '99999999-0000-4000-8000-0000000142a2';
  c_client constant uuid := '99999999-0000-4000-8000-0000000142a4';
  c_debtor constant uuid := '99999999-0000-4000-8000-0000000142e2';
  c_firm   constant uuid := '99999999-0000-4000-8000-0000000142e4';
  c_claim  constant uuid := '99999999-0000-4000-8000-0000000142c1';
  c_noa    constant uuid := '99999999-0000-4000-8000-0000000142d1';
  v_case uuid; v_noa uuid; v_cost uuid; r record; v jsonb;
begin
  -- 1. A claim we paid on asks to be collected.
  perform pg_temp.act(c_claims);
  perform tci.record_claim_payment(c_claim, 900, current_date, 'P-1');
  perform tci.refresh_agenda();
  perform pg_temp.same('told to open', (select count(*)::int from tci.tasks where task_type = 'collection_to_open' and object_id = c_claim and status = 'open'), 1);

  -- 2. Opening it: the claims desk only, refused by name.
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.open_collection(%L, null, ''insurer'')', c_claim), '42501', '');
  perform pg_temp.refused(format('insert into tci.collection_cases (case_number, policy_id, entity_id, claim_id, currency_code, conducted_by, first_due_on, limitation_on) select ''x'', policy_id, entity_id, id, ''UZS'', ''insurer'', current_date, current_date from tci.claims where id = %L', c_claim), '42501', '');
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.open_collection(%L, null, ''agent'')', c_claim), 'P0001', 'collection_conduct');
  perform pg_temp.refused(format('select tci.open_collection(%L, null, ''agent'', %L)', c_claim, c_debtor), 'P0001', 'collection_agent_self');
  perform pg_temp.refused('select tci.open_collection(null, null, ''insurer'')', 'P0001', 'collection_target');
  v_case := tci.open_collection(c_claim, null, 'insurer', null, null, 'Letter before action', current_date + 5);
  perform pg_temp.refused(format('select tci.open_collection(%L, null, ''insurer'')', c_claim), 'P0001', 'collection_exists');
  select * into r from tci.v_collection_cases where id = v_case;
  perform pg_temp.same('debt', array[r.debt, r.collected, r.remaining], array[1000, 0, 1000]::numeric[]);
  perform pg_temp.same('three years', r.limitation_on, (current_date - 200 + interval '3 years')::date);
  perform pg_temp.same('task answered', (select status::text from tci.tasks where task_type = 'collection_to_open' and object_id = c_claim), 'done');

  -- 3. The journal: what was done, the stage it leads to, what comes next.
  perform pg_temp.refused(format('select tci.record_collection_step(%L, ''letter'', current_date + 1)', v_case), 'P0001', 'collection_step_day');
  perform pg_temp.refused(format('select tci.record_collection_step(%L, ''note'', current_date)', v_case), 'P0001', 'collection_step_note');
  perform pg_temp.refused(format('select tci.record_collection_step(%L, ''debtor_paid'', current_date, null, 10)', v_case), 'P0001', 'collection_use_recovery');
  perform tci.record_collection_step(v_case, 'call', current_date, 'Staff only: evasive.');
  perform tci.record_collection_step(v_case, 'lawsuit', current_date, 'Filed in Tashkent.', null, true, 'legal', '4-1001/26', 'Hearing', current_date);
  select * into r from tci.v_collection_cases where id = v_case;
  perform pg_temp.same('in court', array[r.stage, r.court_reference, r.next_action], array['legal', '4-1001/26', 'Hearing']);
  perform pg_temp.same('step due', (select params ->> 'why' from tci.tasks where task_type = 'collection_step_due' and object_id = v_case and status = 'open'), 'next');
  perform tci.record_collection_step(v_case, 'hearing', current_date, null, null, true, null, null, 'Judgment', current_date + 20);
  perform pg_temp.same('step done', (select count(*)::int from tci.tasks where task_type = 'collection_step_due' and object_id = v_case and status = 'open'), 0);
  perform pg_temp.refused('update tci.collection_steps set note = ''x'' where true', '42501', '');

  -- 4. Costs, in any currency; a recovery covers the booked ones first and
  --    accounting counts each once.
  perform pg_temp.refused(format('select tci.record_collection_cost(%L, ''lawyer'', 0, ''UZS'', current_date, ''X'')', v_case), 'P0001', 'collection_cost');
  perform tci.record_collection_cost(v_case, 'court_fee', 40, 'UZS', current_date, 'C-1');
  v_cost := tci.record_collection_cost(v_case, 'lawyer', 30, 'UZS', current_date, 'C-2');
  perform tci.reverse_collection_cost(v_cost, 'Typed twice');
  perform pg_temp.refused(format('select tci.reverse_collection_cost(%L, ''again'')', v_cost), 'P0001', 'collection_cost_reversed');
  perform pg_temp.same('open costs', (select costs_open from tci.v_collection_cases where id = v_case), 40::numeric);

  -- 5. The plan is paid by what comes in, oldest first.
  perform pg_temp.refused(format('select tci.agree_collection_plan(%L, current_date, %L)', v_case, '[{"due_on":"2099-01-01","amount":1001}]'), 'P0001', 'collection_plan_amount');
  perform pg_temp.refused(format('select tci.agree_collection_plan(%L, current_date, ''[]'')', v_case), 'P0001', 'collection_plan_rows');
  perform tci.agree_collection_plan(v_case, current_date - 10, jsonb_build_array(
    jsonb_build_object('due_on', current_date - 3, 'amount', 200), jsonb_build_object('due_on', current_date + 30, 'amount', 300)));
  perform pg_temp.same('missed', (select plan_missed from tci.v_collection_cases where id = v_case), 200::numeric);
  perform pg_temp.same('told of the plan', (select params ->> 'why' from tci.tasks where task_type = 'collection_step_due' and object_id = v_case and status = 'open'), 'plan');
  perform tci.record_recovery(c_claim, 250, 60, current_date);
  perform pg_temp.same('booked part of the costs', (select costs_recorded from tci.recoveries where claim_id = c_claim), 40::numeric);
  select * into r from tci.v_collection_cases where id = v_case;
  perform pg_temp.same('after a recovery', array[r.collected, r.remaining, r.plan_paid, r.plan_missed, r.plan_next_amount, r.costs_open], array[250, 750, 250, 0, 250, 0]::numeric[]);
  perform pg_temp.act(c_comm);
  perform pg_temp.same('costs counted once', (select sum(amount) from tci.accounting_movements(current_date - 1, current_date) where kind = 'recovery_costs' and claim_number = 'CL-CL-1'), 60::numeric);

  -- 6. The policyholder reads its stage and the shared steps only.
  perform pg_temp.act(c_client);
  select c into v from tci.client_collections() c;
  perform pg_temp.same('portal', array[v ->> 'stage', v ->> 'remaining'], array['legal', '750.00']);
  if v::text ~ 'evasive|Judgment|costs' then raise exception 'collections: the portal says too much: %', v; end if;
  perform pg_temp.same('no base table', (select count(*)::int from tci.collection_steps), 0);
  perform pg_temp.same('no view', (select count(*)::int from tci.v_collection_cases), 0);

  -- 7. Closing: paid only when nothing is left; reopened with a reason.
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.close_collection(%L, ''paid'', null)', v_case), 'P0001', 'collection_not_paid');
  perform pg_temp.refused(format('select tci.close_collection(%L, ''uncollectable'', '' '')', v_case), 'P0001', 'collection_reason');
  perform tci.close_collection(v_case, 'uncollectable', 'Liquidated');
  perform pg_temp.refused(format('select tci.record_collection_step(%L, ''call'', current_date)', v_case), 'P0001', 'collection_closed');
  perform tci.reopen_collection(v_case, 'Assets found');

  -- 8. Before a claim: on the notification, the limitation period running out.
  v_noa := tci.open_collection(null, c_noa, 'agent', c_firm, '10% of what comes back', null, null);
  perform tci.refresh_agenda();
  perform pg_temp.same('limitation task', (select count(*)::int from tci.tasks where task_type = 'collection_limitation' and object_id = v_noa and status = 'open'), 1);
  perform pg_temp.refused(format('select tci.set_collection_limitation(%L, current_date + 900, '''')', v_noa), 'P0001', 'collection_limitation');
  perform tci.set_collection_limitation(v_noa, current_date + 900, 'The debtor acknowledged the debt in writing.');
  perform pg_temp.same('no longer', (select count(*)::int from tci.tasks where task_type = 'collection_limitation' and object_id = v_noa and status = 'open'), 0);
  perform pg_temp.refused(format('select tci.record_collection_step(%L, ''debtor_paid'', current_date, null, 501)', v_noa), 'P0001', 'collection_paid_amount');
  perform tci.record_collection_step(v_noa, 'debtor_paid', current_date, null, 100);
  perform pg_temp.same('less owed', (select remaining from tci.v_collection_cases where id = v_noa), 400::numeric);
  perform tci.resolve_overdue_notification(c_noa, 'resolved_paid', 'Paid in full');
  select * into r from tci.v_collection_cases where id = v_noa;
  perform pg_temp.same('closed with it', array[r.outcome, r.remaining::text], array['paid', '0.00']);

  -- 9. A sanctioned firm collects nothing for us.
  perform set_config('role', 'postgres', true);
  insert into tci.sanction_flags (scope, entity_id, regime, source, effective_from, set_by) values ('entity', c_firm, 'other', 'test', current_date, c_comm);
  perform pg_temp.act(c_claims);
  perform pg_temp.refused(format('select tci.set_collection_conduct(%L, ''agent'', %L)', v_case, c_firm), 'P0001', 'party_sanctioned');

  raise notice 'collections: OK — opened, stepped, planned, costed once, told in time, closed with the debt';
end $$;
rollback;
