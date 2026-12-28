-- Tests for migration 0134: a credit underwriter sets a buyer's limit on a
-- policy without a request.  psql -v ON_ERROR_STOP=1 -f tests/db/own_initiative_limits.sql
-- One transaction, rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000134a1', 'own-junior@t'),
  ('99999999-0000-4000-8000-0000000134a2', 'own-senior@t'),
  ('99999999-0000-4000-8000-0000000134a3', 'own-comm@t'),
  ('99999999-0000-4000-8000-0000000134a4', 'own-sales@t'),
  ('99999999-0000-4000-8000-0000000134a5', 'own-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000134a1', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000134a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000134a3', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000134a4', 'sales'),
  ('99999999-0000-4000-8000-0000000134a5', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select id, email, false from auth.users where email like 'own-%@t'
on conflict (user_id) do update set must_change_password = false;
insert into tci.authority_grants (user_id, applies_to, grade_band, max_amount, currency_code, valid_from, created_by) values
  ('99999999-0000-4000-8000-0000000134a1', 'credit', 'unrated', 100000, 'UZS', current_date - 1, '99999999-0000-4000-8000-0000000134a1');
insert into tci.authority_level_grants (level_id, grade_band, max_amount, currency_code, valid_from)
select l.id, 'unrated', 1000000, 'UZS', current_date - 1 from tci.authority_levels l where l.stream = 'credit' and l.rank = 3;
insert into tci.authority_level_members (level_id, user_id, valid_from)
select l.id, '99999999-0000-4000-8000-0000000134a2', current_date - 1 from tci.authority_levels l where l.stream = 'credit' and l.rank = 3;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000134a4"}', true);
insert into tci.legal_entities (id, name, country_code, created_by) values
  ('99999999-0000-4000-8000-0000000134e1', 'Own Holder', 'UZ', '99999999-0000-4000-8000-0000000134a4'),
  ('99999999-0000-4000-8000-0000000134e2', 'Own Buyer', 'KZ', '99999999-0000-4000-8000-0000000134a4'),
  ('99999999-0000-4000-8000-0000000134e3', 'Own Other Buyer', 'KZ', '99999999-0000-4000-8000-0000000134a4');
insert into tci.policyholder_users (user_id, entity_id) values
  ('99999999-0000-4000-8000-0000000134a5', '99999999-0000-4000-8000-0000000134e1');
select tci.begin_trusted_call();
insert into tci.policies (id, entity_id, policy_number, product_structure, declaration_frequency, status, inception_date, expiry_date, currency_code,
  insured_percentage, premium_rate_pct, minimum_premium, nql_amount, discretionary_limit, waiting_period_days, max_extension_period_days, max_payment_terms_days, max_liability_amount, created_by) values
  ('99999999-0000-4000-8000-0000000134b1', '99999999-0000-4000-8000-0000000134e1', 'OWN-1', 'whole_turnover', 'quarterly', 'draft', current_date - 30,
   current_date + 330, 'UZS', 90, 0.3, 1000, 0, 0, 180, 60, 90, 1000000, '99999999-0000-4000-8000-0000000134a3');
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000134b1';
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
    raise exception 'own_limits: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'own_limits: % was NOT refused', p_fragment;
end $$;
grant execute on function pg_temp.refused(text, text, text) to authenticated;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'own_limits: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.same(text, anyelement, anyelement) to authenticated;

do $$
declare
  c_junior constant uuid := '99999999-0000-4000-8000-0000000134a1';
  c_senior constant uuid := '99999999-0000-4000-8000-0000000134a2';
  c_comm   constant uuid := '99999999-0000-4000-8000-0000000134a3';
  c_sales  constant uuid := '99999999-0000-4000-8000-0000000134a4';
  c_client constant uuid := '99999999-0000-4000-8000-0000000134a5';
  c_pol    constant uuid := '99999999-0000-4000-8000-0000000134b1';
  c_buyer  constant uuid := '99999999-0000-4000-8000-0000000134e2';
  c_other  constant uuid := '99999999-0000-4000-8000-0000000134e3';
  v jsonb; v_req uuid; v_val uuid; v_n int; v_amount numeric;
begin
  -- 1. Who, and what is refused by name.
  foreach v_req in array array[c_comm, c_sales, c_client] loop
    perform pg_temp.act(v_req);
    perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''x'')', c_pol, c_buyer), '42501', '');
  end loop;
  perform pg_temp.act(c_junior);
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''  '')', c_pol, c_buyer), 'P0001', 'own_limit_reason');
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 0, ''x'')', c_pol, c_buyer), 'P0001', 'own_limit_amount');
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''x'', 120)', c_pol, c_buyer), 'P0001', 'own_limit_terms');
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''x'')', c_pol, '99999999-0000-4000-8000-0000000134e1'), 'P0001', 'own_limit_holder');
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''x'')', gen_random_uuid(), c_buyer), 'P0002', 'not found');

  -- 2. Within authority: decided at once by one person, and marked.
  v := tci.set_buyer_limit(c_pol, c_buyer, 80000, 'Known payer.', 60, current_date, current_date + 180,
         '[{"condition_type": "reporting", "description": "Quarterly statements"}]');
  perform pg_temp.same('decided', v ->> 'result', 'decided');
  v_req := (v ->> 'request_id')::uuid;
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('marked, decided, by the underwriter',
    (select array[own_initiative::text, status::text, requested_by::text, coalesce(decision_due_on::text, '-')] from tci.credit_limit_requests where id = v_req),
    array['true', 'decided', c_junior::text, '-']);
  perform pg_temp.same('in force', (select approved_amount from tci.v_effective_limits where policy_id = c_pol and entity_id = c_buyer), 80000::numeric);
  select count(*) into v_n from tci.tasks where object_id = v_req;
  perform pg_temp.same('no task for the department', v_n, 0);
  select count(*) into v_n from tci.decision_conditions c join tci.credit_limit_decisions d on d.id = c.decision_id where d.request_id = v_req;
  perform pg_temp.same('its condition', v_n, 1);

  -- 3. Commercially the author still changes nothing (own request).
  perform pg_temp.same('commercial four eyes',
    left(tci.limit_four_eyes_refusal(v_req, c_junior, 'commercial'), 21), 'four_eyes_own_request');
  perform pg_temp.same('credit exception', tci.limit_four_eyes_refusal(v_req, c_junior, 'credit'), null::text);

  -- 4. Lowered: a second decision supersedes, and reaches the client at once.
  perform pg_temp.act(c_junior);
  v := tci.set_buyer_limit(c_pol, c_buyer, 50000, 'Weaker year.');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('released at once', (select release_kind::text from tci.credit_limit_decisions where id = (v ->> 'decision_id')::uuid), 'immediate');
  select count(*) into v_n from tci.credit_limit_decisions d join tci.credit_limit_requests r on r.id = d.request_id
   where r.policy_id = c_pol and r.entity_id = c_buyer and d.lifecycle = 'effective';
  perform pg_temp.same('one in force', v_n, 1);

  -- 5. Beyond authority nothing is left behind.
  perform pg_temp.act(c_junior);
  select count(*) into v_n from tci.credit_limit_requests where entity_id = c_buyer;
  v := tci.set_buyer_limit(c_pol, c_buyer, 500000, 'Growing.');
  perform pg_temp.same('needs validation', v ->> 'result', 'needs_validation');
  perform pg_temp.same('no request left', (select count(*)::int from tci.credit_limit_requests where entity_id = c_buyer), v_n);

  -- 6. Sent on: another person answers. A refusal leaves the limit as it was.
  v := tci.set_buyer_limit(c_pol, c_buyer, 500000, 'Growing.', p_validate => true);
  perform pg_temp.same('on validation', v ->> 'result', 'on_validation');
  v_val := (v ->> 'validation_id')::uuid; v_req := (v ->> 'request_id')::uuid;
  perform pg_temp.refused(format('select tci.resolve_limit_validation(%L, ''approve'')', v_val), '42501', 'only a member');
  perform pg_temp.same('a second one leads to it', tci.set_buyer_limit(c_pol, c_buyer, 60000, 'x'),
    jsonb_build_object('result', 'open_request', 'request_id', v_req));
  perform pg_temp.act(c_client);
  perform pg_temp.same('the client sees no request', (select count(*)::int from tci.v_client_limit_requests where id = v_req), 0);
  perform pg_temp.refused(format('select tci.client_withdraw_limit_request(%L)', v_req), 'P0002', 'not found');
  perform pg_temp.act(c_senior);
  perform pg_temp.same('refused', tci.resolve_limit_validation(v_val, 'reject', p_comment => 'Too early.') ->> 'result', 'rejected');
  perform set_config('role', 'postgres', true);
  select approved_amount into v_amount from tci.v_effective_limits where policy_id = c_pol and entity_id = c_buyer;
  perform pg_temp.same('the limit stands', v_amount, 50000::numeric);
  perform pg_temp.same('closed', (select status::text from tci.credit_limit_requests where id = v_req), 'withdrawn');

  -- 7. Returned: the author may decide what they now propose.
  perform pg_temp.act(c_junior);
  v := tci.set_buyer_limit(c_pol, c_buyer, 300000, 'Growing.', p_validate => true);
  v_req := (v ->> 'request_id')::uuid;
  perform pg_temp.act(c_senior);
  perform tci.resolve_limit_validation((v ->> 'validation_id')::uuid, 'return', p_comment => 'Within your own.');
  perform pg_temp.act(c_junior);
  perform pg_temp.same('not one''s own request in the queue', (select own_request from tci.v_limit_request_queue where request_id = v_req), false);
  perform pg_temp.same('decided by the author', tci.decide_limit_request(v_req, 'partial', 90000) ->> 'result', 'decided');
  -- and approved by the other person
  v := tci.set_buyer_limit(c_pol, c_other, 400000, 'New buyer.', p_validate => true);
  perform pg_temp.act(c_senior);
  perform pg_temp.same('approved', tci.resolve_limit_validation((v ->> 'validation_id')::uuid, 'approve') ->> 'result', 'approved');

  -- 8. The exception is not for the taking over REST.
  perform pg_temp.act(c_junior);
  perform pg_temp.refused(format($q$insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code, own_initiative)
    values (%L, %L, 9, 'UZS', true)$q$, c_pol, c_buyer), '42501', 'limit_request_origin');
  insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code)
    values (c_pol, c_buyer, 95000, 'UZS') returning id into v_req;
  perform pg_temp.refused(format('update tci.credit_limit_requests set own_initiative = true where id = %L', v_req), '42501', 'limit_request_origin');
  perform pg_temp.refused(format('update tci.credit_limit_requests set requested_by = %L where id = %L', c_senior, v_req), '42501', 'limit_request_origin');
  perform pg_temp.same('a request one raised is still not one''s own to decide',
    left(tci.limit_four_eyes_refusal(v_req, c_junior, 'credit'), 21), 'four_eyes_own_request');

  -- 9. Sanctions refuse it whatever the authority.
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  insert into tci.sanction_flags (scope, entity_id, regime, source, note, set_by) values ('entity', c_other, 'other', 'test', 'test', c_senior);
  perform pg_temp.act(c_junior);
  perform pg_temp.refused(format('select tci.set_buyer_limit(%L, %L, 5000, ''x'')', c_pol, c_other), 'P0001', 'cover_not_available');

  raise notice 'own_initiative_limits: OK — set, lowered, validated, refused and returned without a request';
end $$;
rollback;
