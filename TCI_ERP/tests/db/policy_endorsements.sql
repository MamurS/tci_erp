-- Tests for migrations 0101–0103: policy endorsements and renewals.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/policy_endorsements.sql
--
-- One transaction, rolled back. Commercial underwriting, sales, two clients.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000102a1', 'pe-comm@t'),
  ('99999999-0000-4000-8000-0000000102a2', 'pe-sales@t'),
  ('99999999-0000-4000-8000-0000000102a3', 'pe-client@t'),
  ('99999999-0000-4000-8000-0000000102a4', 'pe-other@t'),
  ('99999999-0000-4000-8000-0000000102a5', 'pe-claims@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000102a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000102a2', 'sales'),
  ('99999999-0000-4000-8000-0000000102a3', 'client'),
  ('99999999-0000-4000-8000-0000000102a4', 'client'),
  ('99999999-0000-4000-8000-0000000102a5', 'claims');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'pe-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000102a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000102e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000102a1'
  from (values (1, 'PE Holder'), (2, 'PE Buyer Approved'), (3, 'PE Buyer Revoked'), (4, 'PE Buyer Unassessed'),
               (5, 'PE Other Holder')) as t (n, name);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000102f1', '99999999-0000-4000-8000-0000000102e1', 'PE-P1', 'whole_turnover', 'draft',
   current_date - 320, current_date + 44, 'UZS', 90, 0, 0.2, 12000, 50000, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000102a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000102f1';
insert into tci.policyholder_users (entity_id, user_id, created_by, created_at) values
  ('99999999-0000-4000-8000-0000000102e1', '99999999-0000-4000-8000-0000000102a3', '99999999-0000-4000-8000-0000000102a1', now() - interval '20 days'),
  ('99999999-0000-4000-8000-0000000102e5', '99999999-0000-4000-8000-0000000102a4', '99999999-0000-4000-8000-0000000102a1', now() - interval '20 days');

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at) values
  ('99999999-0000-4000-8000-0000000102c2', '99999999-0000-4000-8000-0000000102f1', '99999999-0000-4000-8000-0000000102e2', 100000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000102a2', now()),
  ('99999999-0000-4000-8000-0000000102c3', '99999999-0000-4000-8000-0000000102f1', '99999999-0000-4000-8000-0000000102e3', 100000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000102a2', now());
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions (id, request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, released_at, release_kind, payment_terms_days) values
  ('99999999-0000-4000-8000-000000010221', '99999999-0000-4000-8000-0000000102c2', 'approved', 80000, 'UZS', current_date - 100, current_date + 200,
   '99999999-0000-4000-8000-0000000102a2', now() - interval '100 days', now() - interval '100 days', 'immediate', 60),
  ('99999999-0000-4000-8000-000000010231', '99999999-0000-4000-8000-0000000102c3', 'revoked', null, 'UZS', current_date - 50, null,
   '99999999-0000-4000-8000-0000000102a2', now() - interval '50 days', null, null, null);
insert into tci.decision_conditions (decision_id, condition_type, description)
select '99999999-0000-4000-8000-000000010221', (enum_range(null::tci.condition_type))[1], 'PE condition';

-- An unassessed buyer: one shipment before today's change, one after it.
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at)
values ('99999999-0000-4000-8000-0000000102d1', 'CL-PE-1', '99999999-0000-4000-8000-0000000102f1',
        '99999999-0000-4000-8000-0000000102e4', 'UZS', 'submitted', 'insolvency', now());
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code) values
  ('99999999-0000-4000-8000-0000000102d1', 'PE-1', current_date - 20, current_date - 20, current_date + 10, 20000, 'UZS'),
  ('99999999-0000-4000-8000-0000000102d1', 'PE-2', current_date, current_date, current_date + 30, 20000, 'UZS');
-- A closed month, declared but not accepted yet.
insert into tci.declarations (id, policy_id, period_start, period_end, status, currency_code, created_by, submitted_at)
values ('99999999-0000-4000-8000-0000000102b1', '99999999-0000-4000-8000-0000000102f1',
        (date_trunc('month', current_date) - interval '1 month')::date, (date_trunc('month', current_date) - interval '1 day')::date,
        'submitted', 'UZS', '99999999-0000-4000-8000-0000000102a2', now());
insert into tci.declaration_lines (declaration_id, entity_id, insurable_turnover)
values ('99999999-0000-4000-8000-0000000102b1', '99999999-0000-4000-8000-0000000102e4', 45000);

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Runs a statement that must be refused with the named rule.
create function pg_temp.refused(p_sql text, p_code text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_code or sqlerrm not like p_name || '%' then
      raise exception 'policy_endorsements: % was refused with % %, not % %', p_sql, sqlstate, sqlerrm, p_code, p_name;
    end if;
    return;
  end;
  raise exception 'policy_endorsements: not refused (%): %', p_name, p_sql;
end $$;

do $$
declare
  c_comm   constant text := '99999999-0000-4000-8000-0000000102a1';
  c_sales  constant text := '99999999-0000-4000-8000-0000000102a2';
  c_client constant text := '99999999-0000-4000-8000-0000000102a3';
  c_other  constant text := '99999999-0000-4000-8000-0000000102a4';
  c_claims constant text := '99999999-0000-4000-8000-0000000102a5';
  p        constant uuid := '99999999-0000-4000-8000-0000000102f1';
  q        constant text := '''99999999-0000-4000-8000-0000000102f1''';
  c_claim  constant uuid := '99999999-0000-4000-8000-0000000102d1';
  c_dec    constant uuid := '99999999-0000-4000-8000-0000000102b1';
  v_id     uuid;
  v_id2    uuid;
  v_new    uuid;
  v_pol    tci.policies%rowtype;
  v_json   jsonb;
  v_n      integer;
  v_sum    numeric;
  v_txt    text;
begin
  -- 1. An active policy is not overwritten; its note still is.
  perform pg_temp.act(c_comm);
  perform pg_temp.refused('update tci.policies set insured_percentage = 95 where id = ' || q, '42501', 'policy_terms_need_endorsement');
  perform pg_temp.refused('update tci.policies set expiry_date = expiry_date + 30 where id = ' || q, '42501', 'policy_terms_need_endorsement');
  update tci.policies set notes = 'a note' where id = p;
  perform pg_temp.refused(format('insert into tci.policy_endorsements (policy_id, endorsement_number, changes, reason, effective_date) values (%s, 1, ''{"nql_amount":{"to":1}}'', ''x'', current_date)', q), '42501', 'permission denied');

  -- 2. What may be proposed, and by whom.
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, current_date - 5, ''{"insured_percentage": 80}'', ''x'')', q), 'P0001', 'endorsement_in_the_past');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"currency_code": "USD"}'', ''x'')', q), 'P0001', 'endorsement_term_not_endorsable');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"insured_percentage": 90.00}'', ''x'')', q), 'P0001', 'endorsement_unchanged');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"insured_percentage": 40}'', ''x'')', q), 'P0001', 'endorsement_term_invalid');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"nql_amount": "abc"}'', ''x'')', q), 'P0001', 'endorsement_term_invalid');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"insured_percentage": 80}'', '' '')', q), 'P0001', 'endorsement_reason_required');
  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"insured_percentage": 80}'', ''x'')', q), '42501', '');

  perform pg_temp.act(c_comm);
  v_id := tci.propose_policy_endorsement(p, tci.offer_today(),
    '{"insured_percentage": 80, "discretionary_limit": 30000, "minimum_premium": 15000, "nql_amount": 0}', 'Loss experience');
  select changes into v_json from tci.policy_endorsements where id = v_id;
  if (select array_agg(k order by k) from jsonb_object_keys(v_json) k)
     is distinct from array['discretionary_limit', 'insured_percentage', 'minimum_premium'] then
    raise exception 'policy_endorsements: the changes read % — an unchanged term must not be listed', v_json;
  end if;
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today(), ''{"insured_percentage": 70}'', ''x'')', q), 'P0001', 'endorsement_open');
  if (select insured_percentage from tci.policies where id = p) <> 90 then
    raise exception 'policy_endorsements: a proposal already changed the policy';
  end if;

  -- 3. Only the policyholder answers for the policyholder.
  perform pg_temp.refused(format('select tci.record_endorsement_answer(%L, true, tci.offer_today(), ''signed'')', v_id), '42501', 'endorsement_four_eyes');
  perform pg_temp.refused(format('select tci.client_answer_endorsement(%L, true)', v_id), '42501', '');
  perform pg_temp.act(c_other);
  perform pg_temp.refused(format('select tci.client_answer_endorsement(%L, true)', v_id), 'P0002', 'endorsement not found');
  if exists (select 1 from tci.v_client_endorsements) or exists (select 1 from tci.policy_endorsements)
     or (tci.policy_terms_at(p, current_date)).id is not null then
    raise exception 'policy_endorsements: another policyholder sees this one''s policy';
  end if;
  perform pg_temp.act(c_client);
  if not exists (select 1 from tci.client_notices() where kind = 'endorsement_proposed') then
    raise exception 'policy_endorsements: the policyholder was not told';
  end if;
  perform pg_temp.refused(format('select tci.client_answer_endorsement(%L, false)', v_id), 'P0001', 'endorsement_comment_required');
  perform tci.client_answer_endorsement(v_id, true);
  perform pg_temp.refused(format('select tci.client_answer_endorsement(%L, false, ''changed my mind'')', v_id), 'P0001', 'endorsement_answered');
  if (select insured_percentage from tci.v_client_policies where id = p) <> 80 then
    raise exception 'policy_endorsements: the portal still shows the old percentage';
  end if;
  if exists (select 1 from tci.client_notices() where kind = 'endorsement_proposed')
     or not exists (select 1 from tci.client_notices() where kind = 'endorsement_agreed') then
    raise exception 'policy_endorsements: the notice did not follow the answer';
  end if;

  -- 4. In force from its day, never before; the schedule follows the premium.
  perform pg_temp.act(c_comm);
  select * into v_pol from tci.policies where id = p;
  if v_pol.insured_percentage <> 80 or v_pol.discretionary_limit <> 30000 or v_pol.minimum_premium <> 15000 then
    raise exception 'policy_endorsements: the policy does not carry the agreed terms';
  end if;
  if (tci.policy_terms_at(p, current_date - 1)).insured_percentage <> 90 or (tci.policy_terms_at(p, current_date - 1)).minimum_premium <> 12000 then
    raise exception 'policy_endorsements: yesterday reads today''s terms';
  end if;
  select sum(amount) into v_sum from tci.premium_instalments where policy_id = p and status <> 'cancelled';
  if v_sum <> 15000 then raise exception 'policy_endorsements: the schedule sums to %, not 15000', v_sum; end if;
  if not exists (select 1 from tci.tasks where object_id = v_id and task_type = 'endorsement_answered' and target_user = c_comm::uuid and status = 'open') then
    raise exception 'policy_endorsements: the author did not learn the answer';
  end if;

  -- 5. A claim across the change: each shipment under its own terms.
  perform pg_temp.act(c_claims);
  perform tci.verify_claim_coverage(c_claim);
  select string_agg(v.system_covered_amount::text, '/' order by i.shipment_date) into v_txt
    from tci.claim_invoice_verdicts v join tci.claim_invoices i on i.id = v.claim_invoice_id where v.claim_id = c_claim;
  if v_txt <> '20000.00/10000.00' then
    raise exception 'policy_endorsements: covered % — the DL was 50000 at the first shipment and 30000 at the second', v_txt;
  end if;
  v_json := tci.calculate_indemnity(c_claim);
  if (v_json ->> 'payable')::numeric <> 26000 then    -- 20000 x 90% + 10000 x 80%
    raise exception 'policy_endorsements: payable % — each shipment keeps its insured percentage', v_json ->> 'payable';
  end if;

  -- 6. A declared month keeps the terms it was traded under.
  perform pg_temp.act(c_comm);
  if (select covered_amount from tci.v_declaration_lines where declaration_id = c_dec) <> 45000 then
    raise exception 'policy_endorsements: an open declaration is split by a later discretionary limit';
  end if;
  perform tci.accept_declaration(c_dec);
  if (select covered_turnover from tci.premium_entries where declaration_id = c_dec) <> 45000 then
    raise exception 'policy_endorsements: the accepted declaration was split by a later discretionary limit';
  end if;

  -- 7. A change to come, recorded from paper by somebody else.
  v_id2 := tci.propose_policy_endorsement(p, tci.offer_today() + 10, '{"premium_rate_pct": 0.3}', 'Rate review');
  perform pg_temp.act(c_sales);
  perform pg_temp.refused(format('select tci.record_endorsement_answer(%L, true, tci.offer_today() - 3, ''letter 5'')', v_id2), 'P0001', 'endorsement_consent_date');
  perform pg_temp.refused(format('select tci.record_endorsement_answer(%L, true, tci.offer_today(), '''')', v_id2), 'P0001', 'endorsement_comment_required');
  perform tci.record_endorsement_answer(v_id2, true, tci.offer_today(), 'Letter No. 5');
  if (select premium_rate_pct from tci.policies where id = p) <> 0.2
     or (tci.policy_terms_at(p, tci.offer_today() + 10)).premium_rate_pct <> 0.3 then
    raise exception 'policy_endorsements: a future endorsement is not dated';
  end if;
  perform pg_temp.act(c_comm);
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today() + 5, ''{"nql_amount": 10}'', ''x'')', q), 'P0001', 'endorsement_before_previous');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today() + 60, ''{"nql_amount": 10}'', ''x'')', q), 'P0001', 'endorsement_after_expiry');
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today() + 12, jsonb_build_object(''expiry_date'', tci.offer_today() + 11), ''x'')', q), 'P0001', 'endorsement_expiry_before_effect');
  perform set_config('role', 'postgres', true);
  perform pg_temp.refused(format('update tci.policy_endorsements set reason = ''other'' where id = %L', v_id2), 'P0001', 'endorsement_immutable');

  -- 8. Billed premium does not shrink; unbilled does, from the end.
  perform pg_temp.act(c_comm);
  perform tci.invoice_premium_instalment((select id from tci.premium_instalments where policy_id = p order by sequence limit 1), 'PE-INV-1', current_date);
  perform pg_temp.refused(format('select tci.propose_policy_endorsement(%s, tci.offer_today() + 10, ''{"minimum_premium": 100}'', ''x'')', q), 'P0001', 'endorsement_premium_billed');
  v_id := tci.propose_policy_endorsement(p, tci.offer_today() + 10, '{"minimum_premium": 9000}', 'Lower turnover');
  perform tci.withdraw_policy_endorsement(v_id, 'Not agreed inside');
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  perform tci.adjust_premium_schedule(p, -6000, current_date);
  if (select sum(amount) from tci.premium_instalments where policy_id = p and status <> 'cancelled') <> 9000 then
    raise exception 'policy_endorsements: the lower premium did not reach the schedule';
  end if;

  -- 9. The reminder, and a renewal prepared from the terms the policy ends on.
  perform pg_temp.act(c_comm);
  perform tci.refresh_agenda();
  if not exists (select 1 from tci.tasks where object_id = p and task_type = 'policy_renewal_due' and status = 'open') then
    raise exception 'policy_endorsements: no reminder 44 days before the end';
  end if;
  perform tci.decline_policy_renewal(p, 'Business sold');
  if exists (select 1 from tci.tasks where object_id = p and task_type = 'policy_renewal_due' and status = 'open') then
    raise exception 'policy_endorsements: the reminder stays after the decision not to renew';
  end if;
  perform tci.refresh_agenda();
  if exists (select 1 from tci.tasks where object_id = p and task_type = 'policy_renewal_due' and status = 'open') then
    raise exception 'policy_endorsements: the reminder came back';
  end if;
  perform pg_temp.refused(format('select tci.renew_policy(%s, ''PE-P2'', current_date + 44, current_date + 400)', q), 'P0001', 'renewal_overlaps');
  perform pg_temp.refused(format('select tci.renew_policy(%s, ''PE-P1'', current_date + 45, current_date + 409)', q), 'P0001', 'renewal_number_taken');
  v_new := tci.renew_policy(p, 'PE-P2', current_date + 45, current_date + 409);
  perform pg_temp.refused(format('select tci.renew_policy(%s, ''PE-P3'', current_date + 45, current_date + 409)', q), 'P0001', 'renewal_exists');
  select * into v_pol from tci.policies where id = v_new;
  if v_pol.status <> 'draft' or v_pol.premium_rate_pct <> 0.3 or v_pol.insured_percentage <> 80 or v_pol.renewed_from_id <> p then
    raise exception 'policy_endorsements: the renewal reads %', to_jsonb(v_pol);
  end if;
  if (select renewal_declined_at from tci.policies where id = p) is not null then
    raise exception 'policy_endorsements: renewed and declined at once';
  end if;
  -- The draft is edited as any draft, and its schedule follows.
  update tci.policies set minimum_premium = 24000 where id = v_new;
  if (select sum(amount) from tci.premium_instalments where policy_id = v_new) <> 24000 then
    raise exception 'policy_endorsements: the draft''s schedule kept the old minimum premium';
  end if;
  perform pg_temp.act(c_comm);   -- a new request carries no token
  perform pg_temp.refused(format('update tci.policies set renewed_from_id = null where id = %L', v_new), '42501', '');
  perform pg_temp.act(c_client);
  if exists (select 1 from tci.v_client_policies where id = v_new) then
    raise exception 'policy_endorsements: the client sees a draft policy';
  end if;

  -- 10. Activation carries the limits — the refusal as well — counted once.
  perform pg_temp.act(c_comm);
  select exposure_uzs into v_sum from tci.v_buyer_exposure where entity_id = '99999999-0000-4000-8000-0000000102e2';
  perform tci.change_policy_status(v_new, 'active', null);
  if (select exposure_uzs from tci.v_buyer_exposure where entity_id = '99999999-0000-4000-8000-0000000102e2') <> v_sum
     or (select count(*) from tci.v_credit_portfolio where buyer_entity_id = '99999999-0000-4000-8000-0000000102e2') <> 1 then
    raise exception 'policy_endorsements: the buyer''s exposure doubled with the renewal';
  end if;
  select count(*) into v_n from tci.v_effective_limits where policy_id = v_new;
  if v_n <> 2 then raise exception 'policy_endorsements: % limits carried, not 2', v_n; end if;
  if (select conditions_count from tci.v_effective_limits where policy_id = v_new and entity_id = '99999999-0000-4000-8000-0000000102e2') <> 1 then
    raise exception 'policy_endorsements: the condition stayed behind';
  end if;
  if (select approved_amount from tci.limit_in_force_at(v_new, '99999999-0000-4000-8000-0000000102e2', current_date + 45)) <> 80000
     or (select outcome from tci.limit_in_force_at(v_new, '99999999-0000-4000-8000-0000000102e3', current_date + 45)) <> 'revoked' then
    raise exception 'policy_endorsements: cover on the first day of the renewal is wrong';
  end if;
  if exists (select 1 from tci.tasks t join tci.credit_limit_requests r on r.id = t.object_id where r.policy_id = v_new and t.status = 'open')
     or exists (select 1 from tci.tasks t join tci.credit_limit_decisions d on d.id = t.object_id join tci.credit_limit_requests r on r.id = d.request_id
                 where r.policy_id = v_new and t.status = 'open') then
    raise exception 'policy_endorsements: carrying limits opened work for people';
  end if;
  perform pg_temp.act(c_client);
  if exists (select 1 from tci.client_notices() where policy_id = v_new and kind like 'limit%')
     or not exists (select 1 from tci.client_notices() where policy_id = v_new and kind = 'policy_renewed')
     or exists (select 1 from tci.client_notices() where kind = 'policy_expiring') then
    raise exception 'policy_endorsements: the policyholder reads % ', (select array_agg(kind) from tci.client_notices());
  end if;

  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  if exists (select 1 from tci.v_policy_portfolio where policy_id = v_new and limits_count <> 1) then
    raise exception 'policy_endorsements: the portfolio lost the carried limit';
  end if;
  raise notice 'policy_endorsements: OK — dated terms, consent, four eyes, claims and declarations across a change, renewal with its limits';
end $$;

rollback;
